<script setup lang="ts">
import { computed, watch } from 'vue'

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
import {
  buildGenerateHTMLPrototypePrompt,
  downloadHTMLPrototype,
  getHTMLPrototype,
  openHTMLPrototypeModal,
  pendingHTMLPickPrompt
} from '@/app/ai/prototype/html-store'
import { setTeamParallelMode, teamParallelMode } from '@/app/ai/team'
import {
  confirmDesignSystemContract,
  useDocumentDesignSystemContract
} from '@/app/ai/uiux-packs/contract'
import {
  setPrototypeOutputMode,
  uiuxPackPreferences,
  type PrototypeOutputMode
} from '@/app/ai/uiux-packs/preferences'
import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
import { toast } from '@/app/shell/ui'
import { activeTab } from '@/app/tabs'

import ChatDesignMemoryPopover from './ChatDesignMemoryPopover.vue'
import ChatDesignSystemPopover from './ChatDesignSystemPopover.vue'
import ChatUIUXPacksPopover from './ChatUIUXPacksPopover.vue'

const emit = defineEmits<{
  confirmDesignSystem: [prompt: string]
  prefillPrompt: [prompt: string]
}>()

watch(pendingHTMLPickPrompt, (prompt) => {
  if (!prompt) return
  emit('prefillPrompt', prompt)
  pendingHTMLPickPrompt.value = null
})

const ai = useMessages('ai')

const documentKey = computed<string | null>(() => {
  const tab = activeTab.value
  if (tab?.kind !== 'document' || tab.store.state.preparation) return null
  return chatDocumentId(tab.store)
})

const outputMode = computed<PrototypeOutputMode>(() => uiuxPackPreferences.value.outputMode)

function switchOutputMode(mode: PrototypeOutputMode): void {
  setPrototypeOutputMode(mode)
}

const designSystemContract = useDocumentDesignSystemContract(() => documentKey.value)
const pendingDesignSystem = computed(() => {
  const contract = designSystemContract.value
  if (!contract || contract.confirmed) return null
  return contract
})

function focusDesignSystemBoard(): void {
  const contract = pendingDesignSystem.value
  const store = getActiveEditorStoreOrNull()
  if (!contract || !store) return
  if (!store.graph.getNode(contract.boardFrameId)) return
  store.select([contract.boardFrameId])
  store.zoomToSelection()
}

function approveDesignSystem(): void {
  const key = documentKey.value
  if (!key) return
  const store = getActiveEditorStoreOrNull()
  confirmDesignSystemContract(key, store ?? undefined)
  const prompt =
    outputMode.value === 'html'
      ? 'Design System 已确认。请严格遵循已锁定的 Design System（包含我可能微调过的 Variables）和 100% 纯净真实界面铁律，调用 `publish_html_prototype` 生成可点击、带物理微交互的单文件 HTML 交互原型。'
      : ai.value.dsBannerConfirmPrompt
  emit('confirmDesignSystem', prompt)
}

const htmlPrototype = computed(() => getHTMLPrototype(documentKey.value))

const hasProductScreens = computed(() => {
  const tab = activeTab.value
  if (tab?.kind !== 'document') return false
  void tab.store.state.sceneVersion
  const page = tab.store.graph.getNode(tab.store.state.currentPageId)
  if (!page) return false
  return page.childIds.some((id) => {
    const child = tab.store.graph.getNode(id)
    return (
      child?.type === 'FRAME' &&
      !child.name.toLowerCase().includes('design system') &&
      child.width >= 280 &&
      child.height >= 280
    )
  })
})

function openHTMLPrototype(): void {
  if (!documentKey.value) return
  openHTMLPrototypeModal(documentKey.value)
}

function exportHTMLPrototype(): void {
  if (!htmlPrototype.value) return
  downloadHTMLPrototype(htmlPrototype.value)
  toast.info('已导出可独立运行的 .html 文件')
}

function requestHTMLPrototype(): void {
  const store = getActiveEditorStoreOrNull()
  if (!store) return
  setPrototypeOutputMode('html')
  emit('confirmDesignSystem', buildGenerateHTMLPrototypePrompt(store))
}

const exploreOptions = computed(() => {
  const tab = activeTab.value
  if (tab?.kind !== 'document') return []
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
    <!-- Design System Checkpoint Banner -->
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
          {{ outputMode === 'html' ? '确认并生成 HTML 原型' : ai.dsBannerConfirm }}
        </button>
      </div>
    </div>

    <!-- Live HTML Interactive Prototype Banner -->
    <div
      v-if="htmlPrototype || (!pendingDesignSystem && hasProductScreens)"
      data-test-id="chat-html-prototype-banner"
      class="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-border/75 bg-panel-secondary/60 px-2.5 py-1"
    >
      <div class="flex min-w-0 items-center gap-1.5">
        <span
          class="size-1.5 shrink-0 rounded-full"
          :class="htmlPrototype ? 'bg-accent' : 'bg-accent/50'"
          aria-hidden="true"
        />
        <span class="truncate text-3xs font-medium text-surface">
          {{
            htmlPrototype
              ? `HTML 交互原型 · v${htmlPrototype.version} ${htmlPrototype.title}`
              : '基于当前画布生成 HTML 交互原型'
          }}
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <template v-if="htmlPrototype">
          <button
            type="button"
            data-test-id="chat-html-proto-play"
            class="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-4xs font-semibold text-canvas transition-opacity hover:opacity-90"
            @click="openHTMLPrototype"
          >
            <icon-lucide-play class="size-2.5" aria-hidden="true" />
            <span>试玩</span>
          </button>
          <button
            type="button"
            data-test-id="chat-html-proto-export"
            class="rounded-md border border-border bg-canvas px-1.5 py-0.5 text-4xs font-medium text-muted transition-colors hover:bg-hover hover:text-surface"
            @click="exportHTMLPrototype"
          >
            导出
          </button>
          <button
            type="button"
            data-test-id="chat-html-proto-regen"
            class="rounded-md border border-border bg-canvas px-1.5 py-0.5 text-4xs font-medium text-muted transition-colors hover:bg-hover hover:text-surface"
            @click="requestHTMLPrototype"
          >
            更新
          </button>
        </template>
        <button
          v-else
          type="button"
          data-test-id="chat-html-proto-generate"
          class="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-4xs font-semibold text-canvas transition-opacity hover:opacity-90"
          @click="requestHTMLPrototype"
        >
          <icon-lucide-sparkles class="size-2.5" aria-hidden="true" />
          <span>生成 HTML 原型</span>
        </button>
      </div>
    </div>

    <!-- Compare & Adopt bar -->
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

    <!-- Dual-Track Mode Switcher + Single-row sleek toolbar -->
    <div class="@container flex h-7 min-w-0 items-center justify-between gap-1">
      <div class="flex min-w-0 items-center gap-0.5">
        <!-- Dual-track segmented control: Figma Static vs HTML Interactive -->
        <div
          class="inline-flex h-6 shrink-0 items-center rounded-md border border-border/70 bg-panel-secondary/70 p-0.5"
          data-test-id="chat-output-mode-switch"
        >
          <button
            type="button"
            data-test-id="chat-mode-figma"
            class="h-5 rounded px-1.5 text-4xs font-medium whitespace-nowrap transition-colors"
            :class="
              outputMode === 'figma'
                ? 'bg-canvas text-surface shadow-2xs'
                : 'text-muted hover:text-surface'
            "
            aria-label="Figma 静态设计稿（普通预览）"
            @click="switchOutputMode('figma')"
          >
            Figma 稿
          </button>
          <button
            type="button"
            data-test-id="chat-mode-html"
            class="h-5 rounded px-1.5 text-4xs font-medium whitespace-nowrap transition-colors"
            :class="
              outputMode === 'html'
                ? 'bg-canvas text-surface shadow-2xs'
                : 'text-muted hover:text-surface'
            "
            aria-label="HTML 交互原型（支持真实点击与动效试玩）"
            @click="switchOutputMode('html')"
          >
            HTML 交互
          </button>
        </div>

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
          <span class="hidden @[22rem]:inline">{{ ai.teamModeTrigger }}</span>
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
            <span class="hidden @[19rem]:inline">{{ ai.exploreTrigger }}</span>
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
