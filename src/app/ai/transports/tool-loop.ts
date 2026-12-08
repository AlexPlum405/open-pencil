import { useEventListener } from '@vueuse/core'
import {
  APICallError,
  experimental_createSteering as createSteering,
  convertToModelMessages,
  createUIMessageStream,
  stepCountIs,
  toUIMessageStream,
  ToolLoopAgent,
  wrapLanguageModel
} from 'ai'
import type {
  ChatTransport,
  Experimental_Steering as Steering,
  LanguageModel,
  ModelMessage,
  ToolExecutionOptions,
  ToolLoopAgentSettings,
  UIMessage,
  UIMessageChunk
} from 'ai'
import { compact, toMerged } from 'es-toolkit'

import type { AIProviderID, ReasoningEffort } from '@open-pencil/core/constants'
import { errorMessage } from '@open-pencil/std/errors'

import type { ContextLimits } from '@/app/ai/chat/compaction/limits'
import { messagesSinceCompaction } from '@/app/ai/chat/compaction/marker'
import { createStepCompaction } from '@/app/ai/chat/compaction/steps'
import { isRetryableStreamFailure, isUnreachableProviderError } from '@/app/ai/chat/failure'
import { resumableTransport } from '@/app/ai/chat/history/continuation'
import type { ReplyUsage } from '@/app/ai/chat/metadata'
import { maxAgentSteps, requestRetries } from '@/app/ai/chat/preferences'
import { SUBAGENT_PART, type SubagentTranscript } from '@/app/ai/chat/subagents'
import { systemPrompt } from '@/app/ai/chat/system-prompt'
import type { RunRecorder, RunRecording } from '@/app/ai/chat/trace/recorder'
import { createAppLogTools, APP_LOG_TOOL_NAMES } from '@/app/ai/diagnostics/logs-tool'
import { createPrototypeTools, PROTOTYPE_TOOL_NAMES } from '@/app/ai/prototype/tools'
import { chatDocumentId } from '@/app/ai/chat/history/document'
import {
  buildActiveContractPrompt,
  confirmDesignSystemContract,
  getDesignSystemContract
} from '@/app/ai/uiux-packs/contract'
import { wrapRenderWithDesignSystemGate } from '@/app/ai/uiux-packs/gate'
import { buildUIUXPromptGuidance, uiuxPackPreferences } from '@/app/ai/uiux-packs/preferences'
import { createUIUXPackTools, UIUX_PACK_TOOL_NAMES } from '@/app/ai/uiux-packs/tools'
import { promptCachingOptions } from '@/app/ai/models/caching'
import { reasoningCallSettings, type AIProviderOptions } from '@/app/ai/models/reasoning/settings'
import type { ThinkingLevel } from '@/app/ai/models/types'
import { createRunPreview } from '@/app/ai/preview/run'
import { providerTakesWebPImages } from '@/app/ai/providers/tool-images'
import { skillCatalog } from '@/app/ai/skills/catalog'
import { appSkillLibrary, type SkillLibrary } from '@/app/ai/skills/library'
import { createSkillTools, SKILL_TOOL_NAMES } from '@/app/ai/skills/tools'
import { createDesignTeamTools, TEAM_TOOL_NAMES } from '@/app/ai/team'
import {
  createAITools,
  currentRun,
  endRun,
  recordStep,
  startRun,
  type AITools
} from '@/app/ai/tools'
import { enabledAIToolDefinitions } from '@/app/ai/tools/catalog'
import { encodeWebPModelImage } from '@/app/ai/tools/model-image'
import { aiToolOverrides } from '@/app/ai/tools/preferences'
import { repairInvalidToolCall } from '@/app/ai/transports/tool-input-repair'
import { createUIKitParityTools, UIKIT_TOOL_NAMES } from '@/app/ai/uikit/verify-parity'
import { recordModelStepCompleted } from '@/app/diagnostics/events'
import type { AIDiagnosticContext } from '@/app/diagnostics/events/ai'
import { scrubDiagnosticText } from '@/app/diagnostics/scrub'
import type { getActiveEditorStore } from '@/app/editor/active-store'

import maxStepsText from './max-steps.md?raw'

type EditorStore = ReturnType<typeof getActiveEditorStore>

const MAX_OUTPUT_LIMIT_CONTINUES = 4
const OUTPUT_LIMIT_CONTINUE =
  'Your last response hit the output token limit (stop reason: length). Do not apologize, recap, or repeat yourself. A tool call whose arguments were cut off never ran, so nothing it would have changed was changed: reissue that work as several tool calls with short arguments, each well under the output limit.'

const MAX_STEPS_PROMPT = maxStepsText.trim()

/** A model call options type, so the transport can pass a steering object per reply. */
type ToolLoopCallOptions = { experimental_steering: Steering }

/**
 * `streamRetries` is forwarded to `streamText` at runtime, but the agent's settings type leaves it
 * out; the intersection keeps the rest of the settings checked.
 */
type ToolLoopAgentConfig = ToolLoopAgentSettings<ToolLoopCallOptions> & { streamRetries: number }

const UNREACHABLE_RETRY_MS = 60 * 60 * 1000
const UNREACHABLE_RETRY_GAP_MAX_MS = 30_000

function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('The reply was cancelled')
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortReason(signal))
      return
    }
    const stop = () => {
      clearTimeout(timer)
      if (signal) reject(abortReason(signal))
      else reject(new Error('The reply was cancelled'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal?.addEventListener('abort', stop, { once: true })
  })
}

function markStreamFailureRetryable<T>(stream: ReadableStream<T>): ReadableStream<T> {
  const reader = stream.getReader()
  let released = false
  const release = () => {
    if (released) return
    released = true
    reader.releaseLock()
  }
  return new ReadableStream<T>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (done) {
          release()
          controller.close()
        } else {
          controller.enqueue(value)
        }
      } catch (error) {
        release()
        if (
          (APICallError.isInstance(error) && (error.isRetryable || isRetryableStreamFailure(error))) ||
          (error instanceof TypeError && /fetch failed|network/i.test(error.message))
        ) {
          const retryableError =
            APICallError.isInstance(error) && !error.isRetryable
              ? new APICallError({
                  message: error.message,
                  url: error.url,
                  requestBodyValues: error.requestBodyValues,
                  statusCode: error.statusCode,
                  responseHeaders: error.responseHeaders,
                  responseBody: error.responseBody,
                  isRetryable: true,
                  cause: error.cause,
                  data: error.data
                })
              : error
          // AI SDK's `streamRetries` only retries `{ type: 'error' }` stream parts; calling
          // `controller.error()` aborts the stream without triggering a retry.
          controller.enqueue({ type: 'error', error: retryableError } as T)
          controller.close()
          return
        }
        controller.error(error)
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason)
      } finally {
        release()
      }
    }
  })
}

/** A model that keeps trying while the machine has no path to the provider. */
function retryingModel(model: LanguageModel): LanguageModel {
  // A gateway model id is resolved to a model object before it reaches the transport.
  if (typeof model === 'string') return model
  return wrapLanguageModel({
    model,
    middleware: {
      wrapStream: async ({ doStream, params }) => {
        const started = Date.now()
        for (let attempt = 0; ; attempt++) {
          try {
            const result = await doStream()
            return { ...result, stream: markStreamFailureRetryable(result.stream) }
          } catch (error) {
            if (!isUnreachableProviderError(error)) throw error
            const elapsed = Date.now() - started
            if (elapsed >= UNREACHABLE_RETRY_MS) throw error
            const delay = Math.min(UNREACHABLE_RETRY_GAP_MAX_MS, 2_000 * 2 ** attempt)
            await sleep(delay, params.abortSignal)
          }
        }
      }
    }
  })
}

export type ToolLoopTransportOptions = {
  store: EditorStore
  providerID: AIProviderID
  model: LanguageModel
  effectiveModelID: string
  minReasoningEffort?: ReasoningEffort
  maxOutputTokens: number
  /** Read per request, so the composer's level applies to the next message. */
  thinkingLevel: () => ThinkingLevel
  onError?: (error: unknown) => void
  diagnosticContext?: AIDiagnosticContext
  /** Records each run so a saved trace can rebuild its requests. */
  recorder?: RunRecorder
  skills?: SkillLibrary
  /**
   * Whether the person has a message waiting to go in mid-turn. The run then ends once the
   * current step's tool calls finish, and the chat sends that message next.
   */
  yieldWhen?: () => boolean
  /** The model's context limits, for compacting between steps; the Design model's by default. */
  contextLimits?: () => Promise<ContextLimits | null>
}

function callSettings(
  providerID: AIProviderID,
  cacheOptions: AIProviderOptions | undefined,
  thinkingLevel: ThinkingLevel,
  minReasoningEffort: ReasoningEffort | undefined
) {
  const { reasoning, providerOptions } = reasoningCallSettings(
    providerID,
    thinkingLevel,
    minReasoningEffort
  )
  // OpenRouter reads caching and reasoning from the same namespace, so merge them per key.
  const merged =
    cacheOptions || providerOptions
      ? toMerged(cacheOptions ?? {}, providerOptions ?? {})
      : undefined
  return { reasoning, providerOptions: merged }
}

export function createToolLoopTransport({
  store,
  providerID,
  model,
  effectiveModelID,
  minReasoningEffort,
  maxOutputTokens,
  thinkingLevel,
  onError,
  diagnosticContext = {},
  recorder,
  skills = appSkillLibrary,
  yieldWhen = () => false,
  contextLimits
}: ToolLoopTransportOptions) {
  const encodeModelImage = providerTakesWebPImages(providerID) ? encodeWebPModelImage : undefined
  const modelWithRetry = retryingModel(model)
  let emitSubagent: ((transcript: SubagentTranscript) => void) | null = null
  let activeTurnRunId = ''
  const baseAITools = createAITools(store, diagnosticContext, encodeModelImage)
  const gatedRenderTool = wrapRenderWithDesignSystemGate(
    store,
    baseAITools.render,
    () => activeTurnRunId
  )
  const tools: AITools = {
    ...baseAITools,
    render: gatedRenderTool,
    ...createSkillTools(() => offeredSkills),
    ...createDesignTeamTools({
      store,
      model: modelWithRetry,
      effectiveModelID,
      maxOutputTokens,
      encodeModelImage,
      onTranscript: (transcript) => emitSubagent?.(transcript)
    }),
    ...createUIKitParityTools(store),
    ...createAppLogTools(),
    ...createPrototypeTools(store, () => activeTurnRunId),
    ...createUIUXPackTools(store, () => activeTurnRunId)
  }
  // Read again for each message, so skills installed or switched off since apply to the next one.
  // Only skills the model may load: one the user runs by name stays out of the listing and tools.
  const modelSkills = () => skills.enabled().filter((skill) => skill.modelInvocable)
  let offeredSkills = modelSkills()
  // The Design prompt as it was when the chat started, as an agent's session keeps it; a change in
  // Settings applies to the next chat. The skill catalog is read again for each message.
  const designPrompt = systemPrompt(undefined, { includeUIUX: false })
  let instructions = designPrompt
  // The reply in progress; a transport sends one message at a time.
  let run = currentRun(store)
  // While JSX streams, the chat's agent moves through the elements as they appear, here and
  // on the screens of everyone else in the room.
  const preview = createRunPreview(store)
  const renderTool = tools.render
  renderTool.onInputStart = ({ toolCallId, abortSignal }) => preview.start(toolCallId, abortSignal)
  renderTool.onInputDelta = ({ toolCallId, inputTextDelta }) =>
    preview.delta(toolCallId, inputTextDelta)
  renderTool.onInputAvailable = ({ toolCallId }: ToolExecutionOptions<unknown>) =>
    preview.finish(toolCallId)
  const cacheProviderOptions = promptCachingOptions(providerID, effectiveModelID)
  let recording: RunRecording | undefined
  // The last step's tokens: what the reply's final request held, which the next one starts from.
  let lastStep: { inputTokens: number; outputTokens: number } | null = null
  let firstRequestTokens: number | undefined
  // The output-limit continuation count for the reply in progress; reset for each message.
  let lengthContinues = 0
  let steering: Steering | null = null
  const stepCompaction = createStepCompaction(model, contextLimits)
  const agentSettings: ToolLoopAgentConfig = {
    model: retryingModel(model),
    instructions: designPrompt,
    tools,
    maxOutputTokens,
    // A provider error after streaming starts reruns only the current step, preserving the
    // earlier steps and their tool results. Controlled by the user's retry setting.
    streamRetries: requestRetries.value,
    maxRetries: requestRetries.value,
    repairToolCall: repairInvalidToolCall,
    prepareStep: async (step) => {
      const compacted = await stepCompaction.prepareStep(step)
      const limit = currentRun(store).maxSteps
      if (step.stepNumber < limit) return compacted
      // The step after the budget is a text-only handoff, not another turn of tool calls whose
      // writes the run would have to refuse.
      const messages = compacted?.messages ?? step.messages
      return {
        ...compacted,
        toolChoice: 'none',
        messages: [
          ...messages,
          {
            role: 'user',
            content: [{ type: 'text', text: MAX_STEPS_PROMPT }]
          } satisfies ModelMessage
        ]
      }
    },
    // Kept only to fingerprint each step's request for its trace.
    include: { requestMessages: recorder !== undefined },
    prepareCall: (options) => {
      const enabledNames = new Set(
        enabledAIToolDefinitions(aiToolOverrides.value, store.state.documentKind).map(
          (tool) => tool.name
        )
      )
      if (offeredSkills.length > 0) for (const name of SKILL_TOOL_NAMES) enabledNames.add(name)
      if (uiuxPackPreferences.value.outputMode !== 'html') {
        for (const name of TEAM_TOOL_NAMES) enabledNames.add(name)
      }
      for (const name of UIKIT_TOOL_NAMES) enabledNames.add(name)
      for (const name of APP_LOG_TOOL_NAMES) enabledNames.add(name)
      for (const name of PROTOTYPE_TOOL_NAMES) enabledNames.add(name)
      for (const name of UIUX_PACK_TOOL_NAMES) enabledNames.add(name)
      preview.clear()
      // Keep the full catalog for validating history; offer only enabled tools to this request.
      const offered = Object.fromEntries(
        Object.entries(tools).filter(([name]) => enabledNames.has(name))
      )
      recording?.offer(offered)
      return {
        ...options,
        instructions,
        // One more step than the budget, so the last step can be the text-only handoff.
        stopWhen: [stepCountIs(currentRun(store).maxSteps + 1), () => yieldWhen()],
        tools: offered,
        maxOutputTokens,
        maxRetries: requestRetries.value,
        streamRetries: requestRetries.value,
        ...callSettings(providerID, cacheProviderOptions, thinkingLevel(), minReasoningEffort)
      }
    },
    onAbort: () => {
      preview.clear()
      endRun(store, run)
      recording?.end('stopped')
    },
    onError: (event) => {
      handleError(event.error)
    },
    onEnd: (event) => {
      preview.clear()
      endRun(store, run)
      if (event.finishReason === 'length' || event.finishReason === 'interrupted') {
        recording?.fail(
          new Error(
            event.finishReason === 'length'
              ? 'The reply hit the output token limit'
              : 'The reply stream ended before it finished'
          )
        )
      } else {
        recording?.end('completed')
      }
    },
    onStepFinish: (step) => {
      const { usage } = step
      // A step without a count says nothing of what the request held, so the last counted stands.
      if (usage.inputTokens !== undefined) {
        lastStep = { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens ?? 0 }
        firstRequestTokens ??= usage.inputTokens
      }
      preview.clear()
      recordStep(store)
      recording?.step(step)
      if (step.finishReason === 'length') {
        if (lengthContinues < MAX_OUTPUT_LIMIT_CONTINUES) {
          lengthContinues++
          // Queued now, delivered at the step boundary; awaiting would wait for that boundary.
          void steering?.steer(OUTPUT_LIMIT_CONTINUE, {
            id: `output-limit-${step.stepNumber}-${lengthContinues}`
          })
        }
      } else {
        lengthContinues = 0
      }
      recordModelStepCompleted(
        {
          provider: providerID,
          model: effectiveModelID,
          inputTokens: usage.inputTokens ?? null,
          outputTokens: usage.outputTokens ?? null,
          cacheReadTokens: usage.inputTokenDetails.cacheReadTokens ?? null,
          cacheWriteTokens: usage.inputTokenDetails.cacheWriteTokens ?? null
        },
        diagnosticContext
      )
    }
  }
  const agent = new ToolLoopAgent<ToolLoopCallOptions>(agentSettings)

  function handleError(error: unknown): string {
    preview.clear()
    endRun(store, run)
    recording?.fail(error)
    onError?.(error)
    // The text reaches the transcript's tool errors, so it must say what actually happened.
    const detail = scrubDiagnosticText(errorMessage(error)).trim()
    return detail ? detail.slice(0, 600) : 'The provider rejected the request.'
  }

  function transportFor(currentSteering: Steering): ChatTransport<UIMessage> {
    return {
      async sendMessages({ messages, abortSignal }) {
        const result = await agent.stream({
          prompt: await convertToModelMessages(messages, { tools }),
          abortSignal,
          experimental_steering: currentSteering
        } as Parameters<typeof agent.stream>[0] & { experimental_steering: Steering })
        return toUIMessageStream({
          originalMessages: messages,
          stream: result.stream,
          tools,
          onError: handleError,
          // The reply keeps its tokens, which the transcript shows and the context meter reads.
          messageMetadata: ({ part }) => {
            const compacted = stepCompaction.metadataFor(part)
            if (compacted) return compacted
            if (part.type !== 'finish' || !lastStep) return undefined
            const usage: ReplyUsage = {
              contextTokens: lastStep.inputTokens + lastStep.outputTokens,
              firstRequestTokens,
              inputTokens: part.totalUsage.inputTokens ?? 0,
              outputTokens: part.totalUsage.outputTokens ?? 0,
              cacheReadTokens: part.totalUsage.inputTokenDetails.cacheReadTokens ?? null
            }
            return { usage }
          }
        })
      },
      // A reply runs in this window, so there is no stream to reconnect to after a reload.
      async reconnectToStream() {
        return null
      }
    }
  }
  return resumableTransport({
    // A reply runs in this window, so there is no stream to reconnect to after a reload.
    reconnectToStream: async () => null,
    async sendMessages(sent) {
      // A compacted conversation reaches the model as its summary and what followed it.
      const options = { ...sent, messages: messagesSinceCompaction(sent.messages) }
      // The run starts as the message is sent, so a Stop before the model is reached ends it.
      const started = startRun(store, maxAgentSteps.value, effectiveModelID)
      run = started
      activeTurnRunId = diagnosticContext.runId ?? `run-${Date.now()}`
      // Any new user turn after a paused Design System checkpoint unlocks drawing naturally.
      const docKey = chatDocumentId(store)
      const pendingContract = getDesignSystemContract(docKey)
      if (
        pendingContract &&
        !pendingContract.confirmed &&
        pendingContract.createdInRunId !== activeTurnRunId
      ) {
        confirmDesignSystemContract(docKey)
      }
      lastStep = null
      firstRequestTokens = undefined
      lengthContinues = 0
      steering = createSteering()
      await stepCompaction.begin(options.messages, options.abortSignal)
      await skills.refresh()
      offeredSkills = modelSkills()
      const catalog = skillCatalog(offeredSkills)
      const uiuxGuidance = buildUIUXPromptGuidance()
      const contractPrompt = buildActiveContractPrompt(store)
      instructions = compact([designPrompt, uiuxGuidance, contractPrompt, catalog]).join('\n\n')
      const { sessionId, runId } = diagnosticContext
      const startedRecording =
        sessionId && runId
          ? recorder?.start({
              conversationId: sessionId,
              runId,
              model: { provider: providerID, id: effectiveModelID },
              settings: {
                maxOutputTokens,
                maxSteps: started.maxSteps,
                thinking: thinkingLevel(),
                cache: cacheProviderOptions !== undefined
              },
              instructions,
              messages: options.messages
            })
          : undefined
      recording = startedRecording
      // Stopping a reply ends the run without onFinish.
      const stop = () => {
        endRun(store, started)
        startedRecording?.end('stopped')
      }
      const { abortSignal } = options
      if (abortSignal?.aborted) stop()
      else if (abortSignal) useEventListener(abortSignal, 'abort', stop)
      const transport = transportFor(steering)
      // DirectChatTransport handles error chunks, but not a rejected underlying stream.
      return createUIMessageStream<UIMessage>({
        execute: async ({ writer }) => {
          emitSubagent = (transcript) => {
            const chunk: UIMessageChunk = {
              type: SUBAGENT_PART,
              id: transcript.session,
              data: structuredClone(transcript)
            }
            writer.write(chunk)
          }
          try {
            writer.merge(await transport.sendMessages(options))
          } finally {
            emitSubagent = null
          }
        },
        onError: handleError
      })
    }
  })
}
