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
    'The coding agent is not installed. Install it in Settings, then try again.'
}
