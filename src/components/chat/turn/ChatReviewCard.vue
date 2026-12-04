<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { ReviewDimension } from '@/app/ai/review/checklist'
import type { DesignReview } from '@/app/ai/review/message'
import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'
import AppButton from '@/components/ui/button/AppButton.vue'

import { chatReviewTheme } from '../ui'
import { CHAT_REVIEW_AUTOFIX } from './context'

/**
 * A design review the Review model wrote, optionally carrying a 12-dimension boolean
 * visual consistency checklist and a bounded (<= 2 rounds) Auto-Fix & Re-check trigger.
 */
const { review, canFix = false } = defineProps<{
  review: DesignReview
  /** Whether the chat is ready to take a message. */
  canFix?: boolean
}>()

const emit = defineEmits<{
  fix: []
  autoFix: [dimensions?: ReviewDimension[]]
}>()

const ai = useMessages('ai')
const ui = chatReviewTheme()
const autofix = inject(CHAT_REVIEW_AUTOFIX, null)

const checklist = computed(() => review.checklist ?? null)
const failedItems = computed(() => checklist.value?.items.filter((item) => !item.passed) ?? [])
const expanded = ref(false)
const selectedDimensions = ref<Set<ReviewDimension>>(new Set())

watch(
  () => failedItems.value.map((item) => item.dimension).join(','),
  () => {
    const defaults = failedItems.value
      .filter((item) => item.severity !== 'minor')
      .map((item) => item.dimension)
    const fallback = failedItems.value.map((item) => item.dimension)
    selectedDimensions.value = new Set(defaults.length > 0 ? defaults : fallback)
  },
  { immediate: true }
)

const autofixPhase = computed(() => autofix?.phase.value ?? 'idle')
const autofixRound = computed(() => autofix?.round.value ?? 0)
const autofixMaxRounds = computed(() => autofix?.maxRounds ?? 2)
const isAutoFixing = computed(() => autofixPhase.value !== 'idle')

function dimensionLabel(dimension: ReviewDimension): string {
  const labels: Record<ReviewDimension, string> = {
    alignment: ai.value.reviewDimAlignment,
    spacing_rhythm: ai.value.reviewDimSpacingRhythm,
    hierarchy: ai.value.reviewDimHierarchy,
    contrast_accessibility: ai.value.reviewDimContrast,
    clipping_overflow: ai.value.reviewDimClipping,
    typography_scale: ai.value.reviewDimTypography,
    color_harmony: ai.value.reviewDimColorHarmony,
    icon_consistency: ai.value.reviewDimIconConsistency,
    touch_targets: ai.value.reviewDimTouchTargets,
    component_consistency: ai.value.reviewDimComponentConsistency,
    content_realism: ai.value.reviewDimContentRealism,
    reference_or_brand_fidelity: ai.value.reviewDimBrandFidelity
  }
  return labels[dimension]
}

function toggleDimension(dimension: ReviewDimension): void {
  const next = new Set(selectedDimensions.value)
  if (next.has(dimension)) next.delete(dimension)
  else next.add(dimension)
  selectedDimensions.value = next
}

function focusNode(nodeId: string): void {
  const store = getActiveEditorStoreOrNull()
  if (!store || !store.graph.getNode(nodeId)) return
  store.select([nodeId])
  store.zoomToSelection()
}

function triggerAutoFix(): void {
  const dims = [...selectedDimensions.value]
  emit('autoFix', dims.length > 0 ? dims : undefined)
}
</script>

<template>
  <section
    :class="ui.root()"
    data-test-id="chat-review"
    :aria-label="review.change ? ai.changeReview : ai.designReview"
  >
    <header :class="[ui.header(), 'justify-between gap-2']">
      <span class="inline-flex items-center gap-1.5">
        <icon-ph-scan :class="ui.icon()" aria-hidden="true" />
        {{ review.change ? ai.changeReview : ai.designReview }}
      </span>
      <span
        v-if="checklist"
        data-test-id="review-checklist-score"
        class="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-1.5 py-0.5 text-4xs font-semibold tabular-nums text-surface"
      >
        <span v-if="checklist.previousPassedCount !== undefined" class="text-muted">
          {{ checklist.previousPassedCount }}/{{ checklist.totalCount }} →
        </span>
        <span>
          {{
            ai.reviewChecklistScore({
              passed: checklist.passedCount,
              total: checklist.totalCount
            })
          }}
        </span>
      </span>
    </header>

    <!-- Compact 12-dimension boolean status strip -->
    <div
      v-if="checklist"
      data-test-id="review-checklist-strip"
      class="flex flex-col gap-1.5 rounded-lg border border-border bg-canvas/70 px-2 py-1.5"
    >
      <button
        type="button"
        data-test-id="review-checklist-toggle"
        :aria-expanded="expanded"
        :aria-label="ai.reviewChecklistToggle"
        class="flex w-full items-center justify-between gap-2 text-start"
        @click="expanded = !expanded"
      >
        <span class="flex flex-wrap items-center gap-1">
          <span
            v-for="item in checklist.items"
            :key="item.dimension"
            v-test-id="`review-dot-${item.dimension}`"
            class="size-2 rounded-full"
            :class="
              item.passed
                ? 'bg-success-fill'
                : item.severity === 'blocker'
                  ? 'bg-error-fill'
                  : 'bg-warning'
            "
          />
        </span>
        <icon-ph-caret-down
          class="size-3 shrink-0 text-muted transition-transform duration-150"
          :class="expanded ? 'rotate-180' : ''"
          aria-hidden="true"
        />
      </button>

      <div v-if="expanded" data-test-id="review-checklist-details" class="flex flex-col gap-1 pt-1">
        <div
          v-for="item in checklist.items"
          :key="item.dimension"
          class="flex items-start gap-1.5 rounded-md border border-border/60 bg-panel/60 px-2 py-1 text-4xs"
        >
          <input
            v-if="!item.passed"
            type="checkbox"
            :checked="selectedDimensions.has(item.dimension)"
            class="mt-0.5 size-3 shrink-0 accent-surface"
            @change="toggleDimension(item.dimension)"
          />
          <icon-ph-check-circle
            v-else
            class="mt-0.5 size-3 shrink-0 text-success"
            aria-hidden="true"
          />
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <div class="flex items-center justify-between gap-1.5">
              <span class="font-medium text-surface">{{ dimensionLabel(item.dimension) }}</span>
              <span
                v-if="!item.passed"
                class="rounded px-1 text-5xs font-semibold uppercase"
                :class="
                  item.severity === 'blocker'
                    ? 'bg-error-bg text-error'
                    : 'bg-warning-bg text-warning'
                "
              >
                {{ item.severity }}
              </span>
            </div>
            <p v-if="item.observation" class="text-muted">{{ item.observation }}</p>
            <p v-if="!item.passed && item.fixAction" class="text-surface/90">
              {{ item.fixAction }}
            </p>
            <div v-if="item.nodeIds.length > 0" class="flex flex-wrap gap-1 pt-0.5">
              <button
                v-for="nodeId in item.nodeIds"
                :key="nodeId"
                type="button"
                class="rounded border border-border bg-canvas px-1 py-0.25 text-5xs text-muted hover:text-surface"
                @click="focusNode(nodeId)"
              >
                #{{ nodeId }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <p v-if="review.focus" :class="ui.focus()">{{ review.focus }}</p>
    <div :class="ui.findings()">
      <ChatMarkdown :content="review.findings" />
    </div>
    <div :class="[ui.actions(), 'flex-wrap gap-1.5']">
      <AppButton size="xs" variant="ghost" :disabled="!canFix || isAutoFixing" @click="emit('fix')">
        <icon-ph-magic-wand class="size-3" aria-hidden="true" />
        {{ ai.reviewFix }}
      </AppButton>

      <AppButton
        v-if="checklist && failedItems.length > 0 && !isAutoFixing"
        size="xs"
        variant="ghost"
        data-test-id="review-autofix-btn"
        :disabled="!canFix"
        @click="triggerAutoFix"
      >
        <icon-ph-arrows-clockwise class="size-3" aria-hidden="true" />
        {{ ai.reviewAutoFix }}
      </AppButton>

      <AppButton
        v-if="isAutoFixing"
        size="xs"
        variant="ghost"
        data-test-id="review-autofix-stop-btn"
        @click="autofix?.stop()"
      >
        <icon-ph-stop-circle class="size-3" aria-hidden="true" />
        {{
          autofixPhase === 'rechecking'
            ? ai.reviewAutoFixRechecking({ round: autofixRound, max: autofixMaxRounds })
            : ai.reviewAutoFixRunning({ round: autofixRound, max: autofixMaxRounds })
        }}
      </AppButton>
    </div>
  </section>
</template>
