import { computed, ref, type Ref } from 'vue'

import { providerKind } from '@open-pencil/core/constants'

import { CONTEXT_WINDOW_MAX, CONTEXT_WINDOW_MIN } from '@/app/ai/models/schema'

import type { OnboardingPlan } from './plan'

/**
 * The window setup gives the models it creates. Setup asks for it only when it will create a
 * model the chat sizes: an agent and Pi keep their own context, and a model the person already
 * saved keeps what it has.
 */
export function useOnboardingContextWindow(recommended: Readonly<Ref<OnboardingPlan>>) {
  /** What the field holds, as typed; empty until the person sets one. */
  const text = ref('')
  /** The window it holds, or null while it holds nothing usable. */
  const value = computed(() => {
    const parsed = Number(text.value.trim())
    return Number.isInteger(parsed) && parsed >= CONTEXT_WINDOW_MIN && parsed <= CONTEXT_WINDOW_MAX
      ? parsed
      : null
  })
  const needed = computed(() =>
    [
      recommended.value.design,
      recommended.value.vision,
      recommended.value.review,
      recommended.value.fast
    ].some(
      (model) =>
        model !== null &&
        model !== 'design' &&
        !model.profileId &&
        providerKind(model.providerID) === 'api'
    )
  )
  return { text, value, needed }
}
