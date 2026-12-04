import type { InjectionKey, Ref } from 'vue'

import type { AutoFixPhase } from '@/app/ai/review/autofix'

export interface ChatReviewAutoFixContext {
  phase: Ref<AutoFixPhase>
  round: Ref<number>
  maxRounds: number
  stop: () => void
}

export const CHAT_REVIEW_AUTOFIX: InjectionKey<ChatReviewAutoFixContext> =
  Symbol('chat-review-autofix')
