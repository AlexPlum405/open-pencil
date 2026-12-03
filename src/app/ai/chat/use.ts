import { useEventListener } from '@vueuse/core'
import { computed } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'

import { resumingAgent } from '@/app/ai/agents/acp/session'
import { createConversationHistory } from '@/app/ai/chat/history/controller'
import { conversationTitle } from '@/app/ai/chat/history/title'
import { propertiesTab } from '@/app/ai/chat/panel'
import { createChatSessionManager } from '@/app/ai/chat/session'
import {
  apiKeyStatus,
  browserCredentialsRemembered,
  credentialsReady,
  customAPIType,
  customBaseURL,
  customModelID,
  isACPProvider,
  isHarnessProvider,
  isConfigured,
  maxOutputTokens,
  modelID,
  providerDef,
  providerID,
  registerAIChatEffects,
  resolveAPIKey,
  setAPIKey
} from '@/app/ai/chat/storage'
import { designModelProfile } from '@/app/ai/models'
import { exposeChatTransportOverride } from '@/app/browser-bridge'
import { getActiveEditorStore } from '@/app/editor/active-store'
import {
  pexelsKeyStatus,
  unsplashKeyStatus,
  setPexelsKey,
  setUnsplashKey,
  setRememberCredentials
} from '@/app/settings/credentials/media'
import { onBeforeReload } from '@/app/shell/reload'
import { onTabBeforeClose, onTabDocumentReplaced } from '@/app/tabs'

const chatSession = createChatSessionManager({
  isConfigured,
  isACPProvider,
  isHarnessProvider,
  providerID,
  credentialsReady,
  getActiveEditorStore
})

const history = createConversationHistory({
  profileId: () => designModelProfile.value?.id ?? null,
  getEditor: getActiveEditorStore,
  ensureChat: chatSession.ensureChat,
  resetChat: chatSession.resetChat,
  resetAllChats: chatSession.resetAllChats,
  interrupted: chatSession.interrupted,
  backend: () => {
    if (isACPProvider.value) return 'acp'
    return isHarnessProvider.value ? 'harness' : 'direct'
  },
  resumingAgent: () => resumingAgent(providerID.value),
  title: conversationTitle
})

registerAIChatEffects(chatSession.markTransportDirty)

onTabDocumentReplaced((store) => {
  history.forgetEditor(store)
})
onTabBeforeClose((store) => history.closeEditor(store))

// Stop the reply and save the conversation before the page goes. An announced reload waits for
// it; `pagehide` cannot, so other reloads save what they can.
onBeforeReload(({ asks }) =>
  // When leaving asks first, the conversation is saved before the question and the chat keeps
  // running for a user who stays; leaving stops the reply from `pagehide`.
  asks ? history.flush() : history.dispose()
)
if (IS_BROWSER) {
  useEventListener(window, 'pagehide', (event) => {
    // A page kept for back navigation comes back with its chat.
    if (!event.persisted) void history.dispose()
  })
}

if (IS_BROWSER) {
  exposeChatTransportOverride((factory) => {
    chatSession.setOverrideTransport(factory)
  })
}

/** Whether the conversation on screen ended without finishing its reply. */
const replyInterrupted = computed(() => {
  const id = history.current.value?.id
  return id ? chatSession.interrupted(id) : false
})

/** The failure of the conversation on screen, not of one still running in another tab. */
const chatFailure = computed(() => {
  const id = history.current.value?.id
  return id ? chatSession.failureFor(id) : null
})

function clearChatFailure(): void {
  chatSession.clearFailure(history.current.value?.id)
}

export function useAIChat() {
  return {
    providerID,
    providerDef,
    apiKeyStatus,
    browserCredentialsRemembered,
    setAPIKey,
    resolveAPIKey,
    modelID,
    customBaseURL,
    customModelID,
    customAPIType,
    maxOutputTokens,
    pexelsKeyStatus,
    setPexelsKey,
    setRememberCredentials,
    unsplashKeyStatus,
    setUnsplashKey,
    activeTab: propertiesTab,
    isConfigured,
    history,
    ensureChat: history.ensureChat,
    resetChat: history.newChat,
    compactAgent: chatSession.compactAgent,
    chatFailure,
    replyInterrupted,
    clearChatFailure
  }
}
