<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { chatDocumentId } from '@/app/ai/chat/history/document'
import {
  adoptExploreOption,
  exploreConfig,
  findExploreOptionNodes,
  setExploreCount,
  setExploreEnabled,
  type ExploreOptionCount
} from '@/app/ai/memory'
import { setTeamParallelMode, teamParallelMode } from '@/app/ai/team'
import {
  confirmDesignSystemContract,
  useDocumentDesignSystemContract
} from '@/app/ai/uiux-packs/contract'
import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
import { toast } from '@/app/shell/ui'
import { activeTab } from '@/app/tabs'

import ChatDesignMemoryPopover from './ChatDesignMemoryPopover.vue'
import ChatDesignSystemPopover from './ChatDesignSystemPopover.vue'
import ChatUIUXPacksPopover from './ChatUIUXPacksPopover.vue'

const emit = defineEmits<{
  confirmDesignSystem: [prompt: string]
}>()

const ai = useMessages('ai')

const documentKey = computed<string | null>(() => {
  const tab = activeTab.value
  if (tab?.kind !== 'document' || tab.store.state.preparation) return null
  return chatDocumentId(tab.store)
})

const designSystemContract = useDocumentDesignSystemContract(() => documentKey.value)
const pendingDesignSystem = computed(() => {
  const contract = designSystemContract.value
  if (!contract || contract.confirmed) return null
  return contract
})

const isBoardMotionPlaying = computed(() => {
  const tab = activeTab.value
  const contract = pendingDesignSystem.value
  if (tab?.kind !== 'document' || !contract) return false
  const playhead = tab.store.state.motionPlayhead
  return Boolean(playhead?.playing && playhead.frameId === contract.boardFrameId)
})

function focusDesignSystemBoard(): void {
  const contract = pendingDesignSystem.value
  const store = getActiveEditorStoreOrNull()
  if (!contract || !store) return
  if (!store.graph.getNode(contract.boardFrameId)) return
  store.select([contract.boardFrameId])
  store.zoomToSelection()
}

function toggleDesignSystemMotion(): void {
  const contract = pendingDesignSystem.value
  const store = getActiveEditorStoreOrNull()
  if (!contract || !store) return
  if (!store.graph.getNode(contract.boardFrameId)) return
  if (isBoardMotionPlaying.value) {
    store.clearMotionPlayhead()
  } else {
    store.playMotion(contract.boardFrameId)
  }
}

function approveDesignSystem(): void {
  const key = documentKey.value
  if (!key) return
  confirmDesignSystemContract(key)
  emit('confirmDesignSystem', ai.value.dsBannerConfirmPrompt)
}

const exploreOptions = computed(() => {
  const tab = activeTab.value
  if (tab?.kind !== 'document') return []
  // Depend on sceneVersion so the compare bar updates right as options finish rendering or get adopted.
  void tab.store.state.sceneVersion
  return findExploreOptionNodes(tab.store.graph, tab.store.state.currentPageId)
})

function toggleExplore(): void {
  setExploreEnabled(!exploreConfig.value.enabled)
}

function cycleExploreCount(): void {
  const next: Record<ExploreOptionCount, ExploreOptionCount> = { 2: 3, 3: 4, 4: 2 }
  setExploreCount(next[exploreConfig.value.count])
}

function focusOption(nodeId: string): void {
  const store = getActiveEditorStoreOrNull()
  if (!store) return
  store.select([nodeId])
  store.zoomToSelection()
}

async function adoptOption(nodeId: string, label: string): Promise<void> {
  const store = getActiveEditorStoreOrNull()
  if (!store) return
  const discards = exploreOptions.value.map((item) => item.id).filter((id) => id !== nodeId)
  const ok = await adoptExploreOption(store, nodeId, discards, { pinToMemory: true })
  if (ok) {
    setExploreEnabled(false)
    toast.info(ai.value.exploreAdopted({ label }))
  }
}
</script>

<template>
  <div v-if="documentKey" class="flex shrink-0 flex-col gap-1 px-3 pt-1">
    <!-- Design System Checkpoint Banner: lets user inspect & confirm before drawing screens -->
    <div
      v-if="pendingDesignSystem"
      data-test-id="chat-ds-checkpoint-banner"
      class="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-border/80 bg-panel-secondary/75 px-2.5 py-1.5"
    >
      <div class="flex min-w-0 items-center gap-1.5">
        <icon-ph-sparkle class="size-3.5 shrink-0 text-surface" aria-hidden="true" />
        <span class="truncate text-3xs font-medium text-surface">
          {{ ai.dsBannerPending({ title: pendingDesignSystem.title }) }}
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <button
          type="button"
          data-test-id="chat-ds-motion-btn"
          class="rounded-md border border-border bg-canvas px-2 py-0.5 text-4xs font-medium text-muted transition-colors hover:bg-hover hover:text-surface"
          @click="toggleDesignSystemMotion"
        >
          {{ isBoardMotionPlaying ? ai.dsBannerPauseMotion : ai.dsBannerPlayMotion }}
        </button>
        <button
          type="button"
          data-test-id="chat-ds-focus-btn"
          class="rounded-md border border-border bg-canvas px-2 py-0.5 text-4xs font-medium text-muted transition-colors hover:bg-hover hover:text-surface"
          @click="focusDesignSystemBoard"
        >
          {{ ai.dsBannerFocus }}
        </button>
        <button
          type="button"
          data-test-id="chat-ds-confirm-btn"
          class="rounded-md bg-surface px-2 py-0.5 text-4xs font-semibold text-canvas transition-opacity hover:opacity-90"
          @click="approveDesignSystem"
        >
          {{ ai.dsBannerConfirm }}
        </button>
      </div>
    </div>

    <!-- Compare & Adopt bar appears automatically when >= 2 [Option A/B/...] frames sit on the page -->
    <div
      v-if="exploreOptions.length >= 2"
      data-test-id="chat-explore-compare-bar"
      class="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/70 bg-panel-secondary/50 px-2 py-1"
    >
      <span class="text-4xs font-medium text-muted">{{ ai.exploreCompareLabel }}</span>
      <div
        v-for="option in exploreOptions"
        :key="option.id"
        class="inline-flex items-center overflow-hidden rounded-md border border-border/80 bg-canvas/90"
      >
        <button
          type="button"
          class="px-1.5 py-0.5 text-4xs font-medium text-surface transition-colors hover:bg-hover"
          @click="focusOption(option.id)"
        >
          {{ option.label }}
        </button>
        <button
          type="button"
          v-test-id="`explore-adopt-${option.label.replace(/\s+/g, '-').toLowerCase()}`"
          :aria-label="ai.exploreAdoptAndPin({ label: option.label })"
          class="inline-flex items-center border-s border-border/70 px-1 py-0.5 text-4xs text-muted transition-colors hover:bg-hover hover:text-surface"
          @click="adoptOption(option.id, option.label)"
        >
          <icon-ph-check-bold class="size-2.5" aria-hidden="true" />
        </button>
      </div>
    </div>

    <!-- Single-row sleek toolbar: Style · Kits · Memory | Team · Explore -->
    <div class="@container flex h-7 min-w-0 items-center justify-between gap-1">
      <div class="flex min-w-0 items-center gap-0.5">
        <ChatDesignSystemPopover :document-key="documentKey" />
        <ChatUIUXPacksPopover />
        <ChatDesignMemoryPopover :document-key="documentKey" />
      </div>

      <span class="h-3 w-px shrink-0 bg-border/60" aria-hidden="true" />

      <div class="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          data-test-id="chat-team-toggle"
          :aria-pressed="teamParallelMode"
          :aria-label="ai.teamModeAria"
          class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-3xs font-medium whitespace-nowrap transition-colors duration-150"
          :class="
            teamParallelMode
              ? 'bg-panel-secondary text-surface'
              : 'text-muted hover:bg-hover/70 hover:text-surface'
          "
          @click="setTeamParallelMode(!teamParallelMode)"
        >
          <icon-ph-users-three class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="hidden @[19rem]:inline">{{ ai.teamModeTrigger }}</span>
        </button>

        <div
          class="inline-flex shrink-0 items-center rounded-md transition-colors duration-150"
          :class="exploreConfig.enabled ? 'bg-panel-secondary' : ''"
        >
          <button
            type="button"
            data-test-id="chat-explore-toggle"
            :aria-pressed="exploreConfig.enabled"
            :aria-label="ai.exploreModeAria"
            class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-3xs font-medium whitespace-nowrap transition-colors duration-150"
            :class="
              exploreConfig.enabled
                ? 'text-surface'
                : 'text-muted hover:bg-hover/70 hover:text-surface'
            "
            @click="toggleExplore"
          >
            <icon-ph-squares-four class="size-3.5 shrink-0" aria-hidden="true" />
            <span>{{ ai.exploreTrigger }}</span>
          </button>
          <button
            v-if="exploreConfig.enabled"
            type="button"
            data-test-id="chat-explore-count"
            :aria-label="ai.exploreCountAria({ count: exploreConfig.count })"
            class="inline-flex h-6 shrink-0 items-center rounded-e-md border-s border-border/60 px-1 text-4xs font-semibold text-surface transition-colors hover:bg-hover"
            @click="cycleExploreCount"
          >
            ×{{ exploreConfig.count }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
