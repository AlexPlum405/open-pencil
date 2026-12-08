import { params } from '@nanostores/i18n'

/** What the chat says for each failure it classified, from a refused key to a cut-off call. */
export const aiChatFailureDefaults = {
  chatAuthenticationFailed: 'Your provider API key is invalid or expired. Replace it in Settings.',
  chatSignInExpired: 'Your sign-in has expired. Sign in again in Settings.',
  chatPlanForbidden: 'Your plan can’t use the selected model. Choose another model in Settings.',
  chatForbidden: 'This API key cannot use the selected model. Check its model access.',
  chatInsufficientCredit:
    'The provider account has insufficient credit or quota. Top it up and try again.',
  chatOutputLimit:
    'The model hit its output limit before finishing. Raise Max output tokens or lower reasoning effort.',
  chatModelNotFound: 'The selected model is unavailable. Choose another model in Settings.',
  chatNetworkFailed: 'OpenPencil could not reach the provider. Check your connection and endpoint.',
  chatRateLimited: 'The provider rate limit was reached. Wait a moment and try again.',
  chatRequestFailed: 'The model request failed. Check the provider settings and try again.',
  chatAgentNotInstalled:
    'The coding agent is not installed. Install it in Settings, then try again.',
  requestRetries: 'Retry attempts on failure',
  requestRetriesCustom: 'Custom…',
  requestRetriesHint:
    'Maximum automatic retries when a model request fails or the response stream drops mid-reply (0 disables retries).',
  requestRetriesRange: params('Enter a whole number from {min} to {max}.'),
  uiuxPacksTrigger: 'UI/UX Kits',
  uiuxPacksTitle: 'Local UI/UX Libraries',
  uiuxPacksPreferLocal: 'Prefer local UI/UX libraries',
  uiuxPacksPreferLocalHint:
    'Instruct AI to pick modern visual components, micro-interactions, and UX patterns from enabled local packs first.',
  uiuxPacksDesignSystemFirst: 'Design System on canvas first',
  uiuxPacksDesignSystemFirstHint:
    'Before drawing product screens, establish a Design System & UI/UX Spec board directly on the canvas.',
  uiuxPacksConfirmBeforeDraw: 'Pause for approval after Design System',
  uiuxPacksConfirmBeforeDrawHint:
    'Wait for your confirmation on the Design System board before AI starts drawing product screens.',
  dsBannerPending: params('Design System ready: {title}'),
  dsBannerFocus: 'Inspect board',
  dsBannerPlayMotion: 'Preview motion',
  dsBannerPauseMotion: 'Pause motion',
  dsBannerConfirm: 'Confirm & draw screens',
  dsBannerConfirmPrompt:
    'I have reviewed and approved the Design System board on the canvas. Please proceed to draw all product screens strictly following the locked palette, typography, surface rules, and selected local UI/UX components, and wire interactive overlays/transitions with set_interaction.',
  uiuxPacksCategoryMicro: 'Micro-interactions & Motion',
  uiuxPacksCategoryUI: 'Modern UI & Motion Kits',
  uiuxPacksCategoryUX: 'UX Interaction Paradigms',
  uiuxPacksSelectAll: 'All',
  uiuxPacksClearAll: 'None',
  uiuxPacksOpenDemo: 'Open live demo'
} as const
