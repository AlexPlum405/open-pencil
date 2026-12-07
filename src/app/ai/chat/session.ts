import { Chat } from '@ai-sdk/vue'
import { isToolUIPart } from 'ai'
import type { ChatTransport, FinishReason, UIMessage } from 'ai'
import type { ComputedRef, Ref } from 'vue'
import { shallowRef } from 'vue'

import { acpAgentFor, AI_PROVIDERS } from '@open-pencil/core/constants'
import type { AIProviderID } from '@open-pencil/core/constants'

import { agentOwnChoices, type AgentChoices } from '@/app/ai/agents/acp/options'
import type { HarnessAuth } from '@/app/ai/agents/pi/process'
import { readPiAccount } from '@/app/ai/agents/pi/settings'
import { agentWorkspace } from '@/app/ai/agents/setup/native'
import { AgentSetupError, assertAgentReady } from '@/app/ai/agents/setup/readiness'
import {
  classifyAIChatError,
  classifyAIChatFinish,
  type AIChatFailure
} from '@/app/ai/chat/failure'
import { notifyReplyEnded } from '@/app/ai/chat/notifications'
import { hasSteeringMessage } from '@/app/ai/chat/queue'
import { systemPrompt } from '@/app/ai/chat/system-prompt'
import {
  agentSessionChoices,
  chatAgentChoices,
  chatThinkingLevel,
  chooseAgentOptions
} from '@/app/ai/chat/thinking'
import {
  createAIModelRuntime,
  designModelProfile,
  resolveModelConnectionAPIKey,
  type AIModelProfileId
} from '@/app/ai/models'
import { profileModelID, resolveLanguageModelID } from '@/app/ai/models/language-model'
import { cloudCreditRefusal } from '@/app/ai/providers/openpencil/failure'
import { OPENPENCIL_AI_PROVIDER } from '@/app/ai/providers/openpencil/provider'
import { settleMessage } from '@/app/ai/reply/settle'
import { harnessSkills } from '@/app/ai/skills/harness'
import { currentRun } from '@/app/ai/tools'
import { ACPChatTransport, type AgentTurnUsage } from '@/app/ai/transports/acp'
import { HarnessChatTransport } from '@/app/ai/transports/pi'
import { createToolLoopTransport } from '@/app/ai/transports/tool-loop'
import { restAgents } from '@/app/automation/agents'
import { diagnosticErrorDetails } from '@/app/diagnostics'
import {
  recordChatCompleted,
  recordChatFailed,
  recordChatStopped,
  recordModelStepCompleted
} from '@/app/diagnostics/events'
import type { AIDiagnosticContext } from '@/app/diagnostics/events/ai'
import type { getActiveEditorStore } from '@/app/editor/active-store'
import { buildPiMCPServers } from '@/app/integrations/mcp'
import { trackUsage } from '@/app/telemetry'

import { createTraceStore } from './history/idb'
import type { AgentSessionLink } from './history/types'
import { updateMessage } from './metadata'
import { createRunRecorder } from './trace/recorder'

type EditorStore = ReturnType<typeof getActiveEditorStore>

type ChatSessionOptions = {
  isConfigured: ComputedRef<boolean>
  isACPProvider: ComputedRef<boolean>
  isHarnessProvider: ComputedRef<boolean>
  providerID: Ref<AIProviderID>
  credentialsReady: Promise<void>
  getActiveEditorStore: () => EditorStore
}

/** The effort and modes of the profile a chat's agent session starts from. */
export interface AgentChoicesLink {
  profileId: AIModelProfileId
  /** The effort and modes the next prompt runs on; absent ones keep the agent's. */
  wanted: () => AgentChoices
}

export async function createACPTransport(
  providerID: AIProviderID,
  store?: EditorStore,
  onUsage?: (usage: AgentTurnUsage) => void,
  agentSession?: AgentSessionLink,
  onAgentError?: (error: unknown) => void,
  model?: string,
  choices?: AgentChoicesLink
) {
  const agentDef = acpAgentFor(providerID)
  if (!agentDef) throw new Error(`Unknown ACP agent: ${providerID}`)

  // A folder of its own, not the home folder, whose project settings the agent would read.
  // Claude keeps its sessions per folder, so resuming one needs the same folder every time.
  return new ACPChatTransport({
    agentDef,
    cwd: await agentWorkspace(),
    store,
    onUsage,
    resume: agentSession?.resume ?? null,
    onSession:
      agentSession &&
      ((id) => agentSession.record(id === null ? null : { agent: agentDef.id, id })),
    onAgentError,
    model,
    choices: choices?.wanted,
    onChoices: (offered) => {
      if (!choices || !offered) {
        agentSessionChoices.value = null
        return
      }
      const previous = agentSessionChoices.value
      const modelID = model ?? ''
      // The first report of a session: the options the chat left to the agent are its own values.
      const defaults =
        previous?.profileId === choices.profileId && previous.modelID === modelID
          ? previous.defaults
          : agentOwnChoices(offered, choices.wanted())
      agentSessionChoices.value = {
        profileId: choices.profileId,
        modelID,
        choices: offered,
        defaults
      }
    },
    // Approving a plan can move the agent off Plan mode; the chat follows while it runs that profile.
    onAgentChoices: (moved) => {
      if (choices && designModelProfile.value?.id === choices.profileId) chooseAgentOptions(moved)
    }
  })
}

/**
 * A reply that ended unfinished is settled once its last edit landed, so it no longer reads as
 * running and the model learns which of its calls changed the document.
 */
async function settleEndedReply(
  chat: Chat<UIMessage>,
  store: EditorStore,
  messageId: string,
  stopped: boolean
): Promise<void> {
  const run = currentRun(store)
  await run.settled()
  updateMessage(chat, messageId, (message) =>
    settleMessage(message, { stopped, changed: (toolCallId) => run.changedCalls.has(toolCallId) })
  )
}

/**
 * Whether the reply ended with a tool call that never ran: the model was cut off in the middle of
 * its arguments, or the stream stopped without a finish chunk. It never reached the canvas, so
 * the reply is not done, whatever the finish reason says. An agent's own calls are the
 * agent's to run and report: it can end a turn with one still open, which says nothing about
 * this chat's output limit.
 */
function endedWithUnrunCall(event: {
  isAbort: boolean
  isDisconnect: boolean
  isError: boolean
  message: UIMessage
}): boolean {
  if (event.isAbort || event.isDisconnect || event.isError) return false
  return event.message.parts.some(
    (part) =>
      isToolUIPart(part) &&
      part.providerExecuted !== true &&
      (part.state === 'input-streaming' || part.state === 'input-available')
  )
}

/** The agent or provider a chat runs on, as the composer names it. */
function providerName(id: AIProviderID): string {
  return acpAgentFor(id)?.name ?? AI_PROVIDERS.find((provider) => provider.id === id)?.name ?? id
}

export function createChatSessionManager({
  isConfigured,
  isACPProvider,
  isHarnessProvider,
  providerID,
  credentialsReady,
  getActiveEditorStore
}: ChatSessionOptions) {
  /** Failures belong to the conversation that saw them, not to whichever is on screen. */
  const failures = shallowRef(new Map<string, AIChatFailure>())
  /**
   * The conversations whose last reply ended without finishing: aborted, cut off, or stopped at
   * an output limit. The panel offers Continue instead of leaving the transcript mid-turn.
   */
  const interruptedReplies = shallowRef(new Set<string>())
  // Bumped by anything that changes the transport; a chat keeps the revision it was built from.
  let transportRevision = 0
  /**
   * One chat per conversation, so a reply keeps running while another tab or conversation is on
   * screen, and continues where it was when its own comes back.
   */
  const chats = new Map<string, { chat: Chat<UIMessage>; store: EditorStore; revision: number }>()
  let acpTransportInstance: { destroy(): Promise<void> } | null = null
  let harnessTransportInstance: Pick<HarnessChatTransport, 'stop' | 'compact'> | null = null
  let overrideTransport: (() => ChatTransport<UIMessage>) | null = null
  let activeProviderError: unknown = null
  const runRecorder = createRunRecorder(createTraceStore())

  function captureProviderError(error: unknown): void {
    activeProviderError ??= error
  }

  // What an agent answered, for diagnostics only: the chat shows the agent's text, which can
  // quote the conversation, while a raw agent error keeps just its code.
  let activeAgentError: unknown = null
  function captureAgentError(error: unknown): void {
    activeAgentError ??= error
  }

  function handleChatFinish(
    context: AIDiagnosticContext,
    {
      finishReason,
      isAbort,
      isDisconnect,
      isError,
      isTruncated
    }: {
      finishReason?: FinishReason
      isAbort: boolean
      isDisconnect: boolean
      isError: boolean
      isTruncated: boolean
    }
  ): void {
    if (isAbort || finishReason === 'interrupted') recordChatStopped(context)
    else if (isTruncated) {
      // A reply that ended with a call it never ran is not a finished one, and says so in the log.
      recordChatFailed(
        { errorName: 'TruncatedToolCall', message: 'The reply ended before a tool call ran.' },
        context
      )
    } else if (!isDisconnect && !isError) {
      recordChatCompleted({ finishReason: finishReason ?? null }, context)
      trackUsage({ name: 'ai_reply_finished', provider: providerID.value })
    }
  }

  function setFailure(conversationId: string, failure: AIChatFailure): void {
    const next = new Map(failures.value)
    next.set(conversationId, failure)
    failures.value = next
  }

  function clearFailure(conversationId?: string): void {
    activeProviderError = null
    activeAgentError = null
    const next = new Map(failures.value)
    if (conversationId === undefined) next.clear()
    else next.delete(conversationId)
    failures.value = next
  }

  function markInterrupted(conversationId: string, value: boolean): void {
    const next = new Set(interruptedReplies.value)
    if (value) next.add(conversationId)
    else next.delete(conversationId)
    interruptedReplies.value = next
  }

  function markTransportDirty() {
    transportRevision++
  }

  async function destroyAgentTransports(): Promise<void> {
    const acp = acpTransportInstance
    const harness = harnessTransportInstance
    acpTransportInstance = null
    harnessTransportInstance = null
    const results = await Promise.allSettled([acp?.destroy(), harness?.stop()])
    const errors = results
      .filter((result) => result.status === 'rejected')
      .map((result) => result.reason)
    if (errors.length) throw new AggregateError(errors, 'Agent transport teardown failed')
  }

  /** `provider` is the one the chat chose, which a profile change while the agent starts keeps. */
  async function createActiveACPTransport(
    store: EditorStore,
    context: AIDiagnosticContext,
    provider: AIProviderID,
    agentSession?: AgentSessionLink
  ) {
    // Read before anything is awaited, so the model is the profile's the chat chose `provider`
    // from; a profile change while the agent starts moves neither.
    const starting = createAIModelRuntime('design')
    // Awaited below; a teardown that fails first must not leave its rejection unhandled.
    starting.catch(() => undefined)
    await destroyAgentTransports()
    await assertAgentReady('acp')
    const runtime = await starting
    const profileRuns = runtime?.kind === 'acp' && runtime.role.connection.providerID === provider
    const profileModel = profileRuns ? runtime.model : ''
    const profileId = profileRuns ? runtime.role.profile.id : null
    // An agent's turn counts as one step of the model it names, or of the agent itself.
    const transport = await createACPTransport(
      provider,
      store,
      ({ model, ...tokens }) =>
        recordModelStepCompleted({ provider, model: model ?? provider, ...tokens }, context),
      agentSession,
      captureAgentError,
      profileModel,
      // The profile's effort and modes, or the composer's, while the chat still runs that profile
      // on that model; another profile's or model's may not be ones this agent offers.
      profileId === null
        ? undefined
        : {
            profileId,
            wanted: () => {
              const profile = designModelProfile.value
              const same = profile?.id === profileId && profileModelID(profile) === profileModel
              return same ? chatAgentChoices.value : {}
            }
          }
    )
    acpTransportInstance = transport
    return transport
  }

  async function createActiveHarnessTransport(sessionId: string, context: AIDiagnosticContext) {
    await destroyAgentTransports()
    const runtime = await createAIModelRuntime('design')
    if (runtime?.kind !== 'harness') throw new Error('The Design agent is not configured for Pi')
    await assertAgentReady('pi')
    // A saved key is an AI Gateway key; without one, Pi uses the CLI's own sign-in.
    const apiKey = await resolveModelConnectionAPIKey(runtime.role.connection.id)
    const account = apiKey ? null : await readPiAccount()
    const model = runtime.model || account?.defaultModel || ''
    if (!apiKey && !account?.signedIn) throw new AgentSetupError('pi-sign-in')
    if (!model) throw new AgentSetupError('pi-model')
    const transport = new HarnessChatTransport(
      sessionId,
      {
        adapter: 'pi',
        sandbox: 'just-bash',
        model,
        settings: {
          ...(runtime.role.profile.thinkingLevel !== 'default' && {
            thinkingLevel: runtime.role.profile.thinkingLevel
          }),
          permissionMode: runtime.role.profile.harnessPermissionMode ?? 'allow-edits'
        },
        instructions: systemPrompt(),
        mcpServers: await buildPiMCPServers(),
        skills: await harnessSkills()
      },
      harnessAuth(apiKey, account?.agentDir),
      undefined,
      (usage) => recordModelStepCompleted({ provider: providerID.value, model, ...usage }, context)
    )
    harnessTransportInstance = transport
    return transport as ChatTransport<UIMessage>
  }

  async function createTransport(store: EditorStore, diagnosticContext: AIDiagnosticContext) {
    if (overrideTransport) return overrideTransport()

    await destroyAgentTransports()

    const runtime = await createAIModelRuntime('design')
    if (runtime?.kind !== 'direct') {
      throw new Error('The Design model is not configured for direct API access')
    }
    return createToolLoopTransport({
      store,
      providerID: runtime.role.connection.providerID,
      model: runtime.model,
      effectiveModelID: resolveLanguageModelID({
        providerID: runtime.role.connection.providerID,
        modelID: runtime.role.profile.modelID,
        customModelID: runtime.role.profile.customModelID
      }),
      minReasoningEffort: runtime.minReasoningEffort,
      maxOutputTokens: runtime.role.profile.maxOutputTokens,
      thinkingLevel: () => chatThinkingLevel.value,
      onError: captureProviderError,
      diagnosticContext,
      recorder: runRecorder,
      yieldWhen: hasSteeringMessage
    })
  }

  async function ensureChat(
    initialMessages?: UIMessage[],
    sessionId?: string,
    agentSession?: AgentSessionLink
  ): Promise<Chat<UIMessage> | null> {
    await credentialsReady
    if (!isConfigured.value) return null

    const store = getActiveEditorStore()
    // Without a conversation, the caller works with one chat per editor that is rebuilt on changes.
    const key = sessionId ?? 'default'
    const diagnosticSessionId = sessionId ?? crypto.randomUUID()
    const existing = chats.get(key)
    if (existing?.revision === transportRevision && existing.store === store) return existing.chat

    {
      // Read before building: a change while the transport loads leaves this chat out of date.
      const revision = transportRevision
      const messages = initialMessages ?? existing?.chat.messages
      if (existing) {
        // The chat no longer fits this transport or editor; stop it before its reply goes on.
        await existing.chat.stop().catch(() => undefined)
        chats.delete(key)
      }
      const diagnosticContext: AIDiagnosticContext = {
        sessionId: diagnosticSessionId,
        runId: crypto.randomUUID()
      }
      // Failures belong to the provider this chat was created for, even if the profile changes.
      const chatProviderID = providerID.value
      let transport: ChatTransport<UIMessage>
      // An ACP or Pi chat's tool calls show as an agent of that kind (`src/app/automation/agents.ts`);
      // when a reply ends, that chat's agents rest, and an ACP chat's alone.
      let restAgentsOnFinish: (() => void) | null = null
      if (isACPProvider.value) {
        const acp = await createActiveACPTransport(
          store,
          diagnosticContext,
          chatProviderID,
          agentSession
        )
        transport = acp
        restAgentsOnFinish = () => {
          const chatId = acp.agentChat
          if (chatId) restAgents('acp', chatId)
        }
      } else if (isHarnessProvider.value) {
        restAgentsOnFinish = () => restAgents('harness')
        transport = await createActiveHarnessTransport(diagnosticSessionId, diagnosticContext)
      } else {
        transport = await createTransport(store, diagnosticContext)
      }
      const created: Chat<UIMessage> = new Chat<UIMessage>({
        transport: {
          sendMessages: (options) => {
            markInterrupted(key, false)
            clearFailure(key)
            diagnosticContext.runId = crypto.randomUUID()
            return transport.sendMessages(options)
          },
          reconnectToStream: (options) => transport.reconnectToStream(options)
        },
        messages,
        onError: (error) => {
          const reportedError = activeProviderError ?? error
          const diagnosedError = activeAgentError ?? reportedError
          activeProviderError = null
          activeAgentError = null
          const signInOnly = AI_PROVIDERS.some(
            (provider) => provider.id === chatProviderID && provider.signInOnly
          )
          const classified = classifyAIChatError(reportedError, { signInOnly })
          const refusal =
            chatProviderID === OPENPENCIL_AI_PROVIDER ? cloudCreditRefusal(reportedError) : null
          setFailure(
            key,
            refusal
              ? {
                  ...classified,
                  reason: 'cloud-credits-exhausted',
                  resetsAt: refusal.resetsAt ?? undefined
                }
              : classified
          )
          const { errorName, errorCode, message, stack } = diagnosticErrorDetails(diagnosedError)
          recordChatFailed(
            {
              errorName,
              errorCode,
              message,
              stack,
              // Which refusal it was, which the name alone cannot tell: a quota, a window, a key.
              statusCode: classified.statusCode ?? null,
              retryable: classified.retryable ?? null
            },
            diagnosticContext
          )
        },
        onFinish: (event) => {
          const truncated = endedWithUnrunCall(event)
          handleChatFinish(diagnosticContext, { ...event, isTruncated: truncated })
          // The reply is over, however it ended; its agent rests instead of waiting it out.
          restAgentsOnFinish?.()
          const interrupted =
            event.isAbort ||
            event.isDisconnect ||
            event.isError ||
            event.finishReason === 'interrupted' ||
            event.finishReason === 'length' ||
            truncated
          if (interrupted) markInterrupted(key, true)
          // Settle on every end, not only the ones the SDK marks as an error: a stream can end
          // without a finish chunk, leaving a tool call that never ran in the transcript.
          void settleEndedReply(
            created,
            store,
            event.message.id,
            event.isAbort || event.finishReason === 'interrupted'
          )
          // The cut-off the finish reason does not report: the reply reads as finished, and is not.
          // The output-limit message already says the reply did not finish, so a cut-off call needs no detail.
          const finishFailure = truncated
            ? { reason: 'output-limit' as const }
            : classifyAIChatFinish(event.finishReason)
          if (finishFailure && !failures.value.has(key)) setFailure(key, finishFailure)
          if (event.isAbort || event.isDisconnect) {
            // A reply stopped by the person, or cut off with its connection, ends unannounced.
          } else if (event.isError) {
            if (!failures.value.has(key)) {
              setFailure(key, {
                reason: 'request-failed',
                detail: 'The reply ended before it finished.'
              })
            }
            void notifyReplyEnded(store, providerName(chatProviderID), null)
          } else if (truncated) {
            // The work the person asked for is not on the canvas, so this is not a finished reply.
            void notifyReplyEnded(store, providerName(chatProviderID), null)
          } else if (event.finishReason !== 'interrupted') {
            void notifyReplyEnded(store, providerName(chatProviderID), event.message)
          }
        }
      })
      chats.set(key, { chat: created, store, revision })
      return created
    }
  }

  async function resetChat(conversationId: string) {
    chats.delete(conversationId)
    clearFailure(conversationId)
    await destroyAgentTransports()
  }

  /** Stops every conversation's chat, for a runtime that is going away. */
  async function resetAllChats() {
    await Promise.allSettled([...chats.values()].map(({ chat }) => chat.stop()))
    chats.clear()
    clearFailure()
    await destroyAgentTransports()
  }

  function setOverrideTransport(factory: (() => ChatTransport<UIMessage>) | null) {
    overrideTransport = factory
    markTransportDirty()
  }

  /** Asks the chat's agent to compact its own context; false when it has none to compact yet. */
  async function compactAgent(instructions?: string): Promise<boolean> {
    return (await harnessTransportInstance?.compact(instructions)) ?? false
  }

  return {
    ensureChat,
    resetChat,
    resetAllChats,
    markTransportDirty,
    setOverrideTransport,
    compactAgent,
    failureFor: (conversationId: string) => failures.value.get(conversationId) ?? null,
    interrupted: (conversationId: string) => interruptedReplies.value.has(conversationId),
    clearFailure
  }
}

/** How the harness signs in: with the provider's API key, or else with Pi's own folder. */
function harnessAuth(apiKey: string | null | undefined, agentDir: string | undefined): HarnessAuth {
  if (apiKey) return { apiKey }
  return agentDir ? { agentDir } : {}
}
