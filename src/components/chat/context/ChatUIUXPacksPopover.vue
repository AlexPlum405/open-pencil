<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { BUILT_IN_UIUX_PACKS } from '@/app/ai/uiux-packs/catalog'
import {
  enabledUIUXPacks,
  isUIUXPackEnabled,
  setAllUIUXPacks,
  setConfirmDesignSystemFirst,
  setDesignSystemFirst,
  setPreferLocalUIUXLibrary,
  toggleUIUXPack,
  uiuxPackPreferences
} from '@/app/ai/uiux-packs/preferences'
import type { UIUXPackCategory } from '@/app/ai/uiux-packs/types'
import { openExternalLink } from '@/app/shell/ui'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'

const ai = useMessages('ai')
const open = ref(false)

const enabledCount = computed(() => enabledUIUXPacks.value.length)
const isActive = computed(
  () =>
    enabledCount.value > 0 &&
    (uiuxPackPreferences.value.preferLocalLibrary || uiuxPackPreferences.value.designSystemFirst)
)

const preferLocal = computed({
  get: () => uiuxPackPreferences.value.preferLocalLibrary,
  set: (value: boolean) => setPreferLocalUIUXLibrary(value)
})

const designSystemFirst = computed({
  get: () => uiuxPackPreferences.value.designSystemFirst,
  set: (value: boolean) => setDesignSystemFirst(value)
})

const confirmBeforeDraw = computed({
  get: () => uiuxPackPreferences.value.confirmDesignSystemFirst,
  set: (value: boolean) => setConfirmDesignSystemFirst(value)
})

const categories = computed(() => {
  const labels: Record<UIUXPackCategory, string> = {
    'micro-interaction': ai.value.uiuxPacksCategoryMicro,
    'modern-ui': ai.value.uiuxPacksCategoryUI,
    'ux-pattern': ai.value.uiuxPacksCategoryUX
  }
  const order: UIUXPackCategory[] = ['micro-interaction', 'modern-ui', 'ux-pattern']
  return order.map((key) => ({
    key,
    label: labels[key],
    packs: BUILT_IN_UIUX_PACKS.filter((pack) => pack.category === key)
  }))
})

function openDemo(url: string): void {
  void openExternalLink(url)
}
</script>

<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        data-test-id="chat-uiux-packs-trigger"
        :aria-label="ai.uiuxPacksTitle"
        :data-active="isActive || undefined"
        class="relative inline-flex h-6 shrink-0 items-center gap-1 rounded-md border px-1.5 text-3xs font-medium whitespace-nowrap transition-colors duration-150"
        :class="
          isActive
            ? 'border-border/80 bg-panel-secondary text-surface'
            : 'border-transparent bg-transparent text-muted hover:bg-hover hover:text-surface'
        "
      >
        <icon-ph-sparkle class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ ai.uiuxPacksTrigger }}</span>
        <span
          v-if="enabledCount > 0"
          class="rounded bg-canvas/80 px-1 text-4xs font-semibold text-muted"
        >
          {{ enabledCount }}
        </span>
      </button>
    </PopoverTrigger>

    <PopoverPortal>
      <PopoverContent
        side="top"
        align="start"
        :side-offset="6"
        data-test-id="chat-uiux-packs-popover"
        class="z-50 flex max-h-[28rem] w-84 flex-col gap-2.5 overflow-y-auto rounded-xl border border-border bg-panel p-2.5 shadow-lg outline-none"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-2xs font-semibold text-surface">{{ ai.uiuxPacksTitle }}</span>
          <div class="flex items-center gap-1">
            <button
              type="button"
              data-test-id="uiux-packs-select-all"
              class="rounded border border-border bg-canvas px-1.5 py-0.5 text-4xs font-medium text-surface transition-colors hover:bg-hover"
              @click="setAllUIUXPacks(true)"
            >
              {{ ai.uiuxPacksSelectAll }}
            </button>
            <button
              type="button"
              data-test-id="uiux-packs-clear-all"
              class="rounded border border-border bg-canvas px-1.5 py-0.5 text-4xs font-medium text-muted transition-colors hover:bg-hover hover:text-surface"
              @click="setAllUIUXPacks(false)"
            >
              {{ ai.uiuxPacksClearAll }}
            </button>
          </div>
        </div>

        <div class="flex flex-col gap-2 rounded-lg border border-border/80 bg-canvas p-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <p class="text-2xs font-medium text-surface">{{ ai.uiuxPacksPreferLocal }}</p>
              <p class="text-4xs leading-snug text-muted">{{ ai.uiuxPacksPreferLocalHint }}</p>
            </div>
            <AppSwitch
              v-model="preferLocal"
              :label="ai.uiuxPacksPreferLocal"
              data-test-id="uiux-packs-prefer-local"
            />
          </div>
          <div class="flex items-start justify-between gap-2 border-t border-border/60 pt-2">
            <div class="min-w-0 flex-1">
              <p class="text-2xs font-medium text-surface">{{ ai.uiuxPacksDesignSystemFirst }}</p>
              <p class="text-4xs leading-snug text-muted">
                {{ ai.uiuxPacksDesignSystemFirstHint }}
              </p>
            </div>
            <AppSwitch
              v-model="designSystemFirst"
              :label="ai.uiuxPacksDesignSystemFirst"
              data-test-id="uiux-packs-design-system-first"
            />
          </div>
          <div
            v-if="designSystemFirst"
            class="flex items-start justify-between gap-2 border-t border-border/60 pt-2"
          >
            <div class="min-w-0 flex-1">
              <p class="text-2xs font-medium text-surface">{{ ai.uiuxPacksConfirmBeforeDraw }}</p>
              <p class="text-4xs leading-snug text-muted">
                {{ ai.uiuxPacksConfirmBeforeDrawHint }}
              </p>
            </div>
            <AppSwitch
              v-model="confirmBeforeDraw"
              :label="ai.uiuxPacksConfirmBeforeDraw"
              data-test-id="uiux-packs-confirm-before-draw"
            />
          </div>
        </div>

        <div
          v-for="group in categories"
          :key="group.key"
          class="flex flex-col gap-1 border-t border-border/60 pt-2"
        >
          <span class="text-3xs font-medium text-muted">{{ group.label }}</span>
          <div class="flex flex-col gap-1">
            <div
              v-for="pack in group.packs"
              :key="pack.id"
              class="flex items-start gap-1.5 rounded-md border border-border/60 bg-canvas/70 px-2 py-1.5"
            >
              <button
                type="button"
                role="checkbox"
                :aria-checked="isUIUXPackEnabled(pack.id)"
                :aria-label="pack.name"
                class="mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded border transition-colors"
                :class="
                  isUIUXPackEnabled(pack.id)
                    ? 'border-surface/40 bg-surface text-canvas'
                    : 'border-border bg-transparent text-transparent'
                "
                @click="toggleUIUXPack(pack.id)"
              >
                <icon-ph-check-bold class="size-2.5" aria-hidden="true" />
              </button>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5">
                  <span class="truncate text-2xs font-medium text-surface">{{ pack.name }}</span>
                  <span class="rounded bg-panel-secondary px-1 text-4xs text-muted">
                    {{ pack.components.length }}
                  </span>
                </div>
                <p class="line-clamp-2 text-4xs leading-snug text-muted">{{ pack.summary }}</p>
              </div>
              <button
                type="button"
                :aria-label="`${ai.uiuxPacksOpenDemo}: ${pack.name}`"
                class="shrink-0 rounded p-0.5 text-muted hover:bg-hover hover:text-surface"
                @click="openDemo(pack.demoURL)"
              >
                <icon-ph-arrow-square-out class="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
