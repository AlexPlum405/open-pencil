<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { computed, ref, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import {
  activateStoredDesignMd,
  clearDocumentDesignMd,
  detectProjectDesignMd,
  downloadDesignMdFile,
  exportDocumentToDesignMd,
  findStyleGuidePreset,
  matchStyleGuides,
  readProjectDesignMd,
  selectStyleGuidePreset,
  setDocumentDesignMd,
  syncDesignSystemToVariables,
  useDocumentDesignSystem,
  type DetectedProjectDesignMd,
  type StyleGuidePreset
} from '@/app/ai/design-system'
import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
import { openExternalLink, toast } from '@/app/shell/ui'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'

const { documentKey } = defineProps<{
  documentKey: string | null
}>()

const ai = useMessages('ai')
const open = ref(false)
const activeTab = ref<'guides' | 'design-md'>('guides')
const searchQuery = ref('')
const pasteDraft = ref('')
const showPasteBox = ref(false)
const detectedProjectMd = ref<DetectedProjectDesignMd | null>(null)
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')

const state = useDocumentDesignSystem(() => documentKey)
const activePreset = computed(() =>
  state.value?.mode === 'preset' ? findStyleGuidePreset(state.value.presetId) : null
)
const activeDesignMd = computed(() =>
  state.value?.mode === 'design-md' ? state.value.designMd : null
)
const filteredGuides = computed(() => matchStyleGuides(searchQuery.value))

const triggerLabel = computed(() => {
  if (activeDesignMd.value) return activeDesignMd.value.parsed.title || activeDesignMd.value.name
  if (activePreset.value) return activePreset.value.name
  return ai.value.designSystemTrigger
})

const isActive = computed(() => Boolean(activePreset.value || activeDesignMd.value))

const activeSwatches = computed<readonly string[]>(() => {
  if (activePreset.value) return activePreset.value.swatches
  if (activeDesignMd.value) {
    return activeDesignMd.value.parsed.colors
      .map((c) => c.dark ?? c.light)
      .filter((hex): hex is string => Boolean(hex))
      .slice(0, 4)
  }
  return []
})

async function refreshProjectDesignMd(): Promise<void> {
  const store = getActiveEditorStoreOrNull()
  detectedProjectMd.value = await detectProjectDesignMd(store?.getDocumentFilePath())
}

watch(
  [() => documentKey, open],
  ([, isOpen]) => {
    if (isOpen) void refreshProjectDesignMd()
  },
  { immediate: true }
)

function pickPreset(presetId: string): void {
  if (!documentKey) return
  if (state.value?.mode === 'preset' && state.value.presetId === presetId) {
    selectStyleGuidePreset(documentKey, null)
    return
  }
  selectStyleGuidePreset(documentKey, presetId)
}

/** Applies a guide's tokens to the document's Variables, which its layers then bind. */
function applyGuide(guide: StyleGuidePreset): void {
  if (!documentKey) return
  const next = selectStyleGuidePreset(documentKey, guide.id)
  const store = getActiveEditorStoreOrNull()
  if (store) syncDesignSystemToVariables(store, next)
}

/** Opens the guide where it is published, in the browser. */
function previewGuide(guide: StyleGuidePreset): void {
  if (guide.sourceUrl) void openExternalLink(guide.sourceUrl)
}

function clearSelection(): void {
  if (!documentKey) return
  selectStyleGuidePreset(documentKey, null)
}

function triggerFileUpload(): void {
  fileInput.value?.click()
}

async function onFileSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !documentKey) return
  const raw = await file.text()
  if (!raw.trim()) return
  setDocumentDesignMd(documentKey, {
    name: file.name,
    raw,
    sourceKind: 'uploaded'
  })
  activeTab.value = 'design-md'
  toast.info(ai.value.designMdLoaded({ name: file.name }))
}

function applyPastedDesignMd(): void {
  if (!documentKey || !pasteDraft.value.trim()) return
  setDocumentDesignMd(documentKey, {
    name: 'DESIGN.md',
    raw: pasteDraft.value,
    sourceKind: 'pasted'
  })
  pasteDraft.value = ''
  showPasteBox.value = false
  toast.info(ai.value.designMdLoaded({ name: 'DESIGN.md' }))
}

async function loadDetectedProjectDesignMd(): Promise<void> {
  const detected = detectedProjectMd.value
  if (!detected || !documentKey) return
  try {
    const raw = await readProjectDesignMd(detected.path)
    setDocumentDesignMd(documentKey, {
      name: 'DESIGN.md',
      raw,
      sourceKind: 'project',
      sourcePath: detected.path
    })
    activeTab.value = 'design-md'
    toast.info(ai.value.designMdLoaded({ name: detected.displayPath }))
  } catch {
    toast.error(ai.value.designMdReadFailed)
  }
}

function removeDesignMd(): void {
  if (!documentKey) return
  clearDocumentDesignMd(documentKey)
}

function enableStoredDesignMd(): void {
  if (!documentKey) return
  activateStoredDesignMd(documentKey)
}

function syncVariables(): void {
  const store = getActiveEditorStoreOrNull()
  if (!store || !state.value) return
  const result = syncDesignSystemToVariables(store, state.value)
  if (!result) {
    toast.error(ai.value.designSystemSyncEmpty)
    return
  }
  toast.info(
    ai.value.designSystemSynced({
      count: result.created + result.updated,
      collection: result.collectionName
    })
  )
}

function exportCanvasToDesignMd(): void {
  const store = getActiveEditorStoreOrNull()
  if (!store || !documentKey) return
  const md = exportDocumentToDesignMd(
    store.graph,
    store.state.currentPageId,
    store.state.documentName
  )
  setDocumentDesignMd(documentKey, {
    name: 'DESIGN.md',
    raw: md,
    sourceKind: 'exported'
  })
  activeTab.value = 'design-md'
  downloadDesignMdFile(md, 'DESIGN.md')
  toast.info(ai.value.designMdExported)
}
</script>

<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        data-test-id="chat-design-system-trigger"
        :aria-label="ai.designSystemAria"
        :data-active="isActive || undefined"
        class="inline-flex h-6 max-w-36 shrink-0 items-center gap-1 rounded-md border px-1.5 text-3xs font-medium whitespace-nowrap transition-colors duration-150"
        :class="
          isActive
            ? 'border-border/80 bg-panel-secondary text-surface'
            : 'border-transparent bg-transparent text-muted hover:bg-hover hover:text-surface'
        "
      >
        <span
          v-if="activeSwatches.length > 0"
          class="flex shrink-0 items-center -space-x-1"
          aria-hidden="true"
        >
          <span
            v-for="(hex, idx) in activeSwatches.slice(0, 3)"
            :key="idx"
            class="size-2.5 rounded-full border border-panel"
            :style="{ backgroundColor: hex }"
          />
        </span>
        <icon-ph-palette v-else class="size-3.5 shrink-0" aria-hidden="true" />
        <span class="min-w-0 truncate">{{ triggerLabel }}</span>
      </button>
    </PopoverTrigger>

    <PopoverPortal>
      <PopoverContent
        side="top"
        align="start"
        :side-offset="6"
        data-test-id="chat-design-system-popover"
        class="z-50 w-76 rounded-xl border border-border bg-panel p-2.5 shadow-lg outline-none"
      >
        <div class="mb-2 flex items-center justify-between gap-2">
          <div class="inline-flex rounded-lg border border-border/80 bg-canvas p-0.5 text-3xs">
            <button
              type="button"
              data-test-id="design-system-tab-guides"
              class="rounded-md px-2 py-0.5 font-medium transition-colors"
              :class="
                activeTab === 'guides'
                  ? 'bg-panel-secondary text-surface shadow-2xs'
                  : 'text-muted hover:text-surface'
              "
              @click="activeTab = 'guides'"
            >
              {{ ai.styleGuidesTab }}
            </button>
            <button
              type="button"
              data-test-id="design-system-tab-md"
              class="rounded-md px-2 py-0.5 font-medium transition-colors"
              :class="
                activeTab === 'design-md'
                  ? 'bg-panel-secondary text-surface shadow-2xs'
                  : 'text-muted hover:text-surface'
              "
              @click="activeTab = 'design-md'"
            >
              DESIGN.md
            </button>
          </div>
          <button
            v-if="isActive"
            type="button"
            class="text-3xs text-muted transition-colors hover:text-surface"
            @click="clearSelection"
          >
            {{ ai.designSystemClear }}
          </button>
        </div>

        <!-- Style Guides Tab -->
        <div v-if="activeTab === 'guides'" class="flex flex-col gap-2">
          <div class="relative flex items-center">
            <icon-ph-magnifying-glass
              class="pointer-events-none absolute inset-s-2 size-3.5 text-muted"
              aria-hidden="true"
            />
            <input
              v-model="searchQuery"
              type="text"
              :placeholder="ai.styleGuidesSearchPlaceholder"
              :aria-label="ai.styleGuidesSearchPlaceholder"
              class="h-7 w-full rounded-md border border-border bg-canvas ps-7 pe-2 text-2xs text-surface placeholder:text-muted focus:border-surface/40 focus:outline-none"
            />
          </div>

          <div class="grid max-h-60 grid-cols-2 gap-1.5 overflow-y-auto pe-0.5">
            <div
              v-for="guide in filteredGuides"
              :key="guide.id"
              v-test-id="`style-guide-${guide.id}`"
              class="flex flex-col gap-1 rounded-lg border p-2 text-start transition-colors"
              :class="
                state?.mode === 'preset' && state.presetId === guide.id
                  ? 'border-surface/35 bg-panel-secondary'
                  : 'border-border/70 bg-canvas/60 hover:border-border hover:bg-hover/60'
              "
            >
              <div class="flex items-center justify-between gap-1">
                <div class="flex items-center gap-1" aria-hidden="true">
                  <span
                    v-for="(swatch, idx) in guide.swatches"
                    :key="idx"
                    class="size-2.5 rounded-full border border-border/60"
                    :style="{ backgroundColor: swatch }"
                  />
                </div>
                <icon-ph-check-bold
                  v-if="state?.mode === 'preset' && state.presetId === guide.id"
                  class="size-3 shrink-0 text-surface"
                  aria-hidden="true"
                />
              </div>
              <span class="truncate text-2xs font-medium text-surface">{{ guide.name }}</span>
              <span class="line-clamp-2 text-4xs leading-snug text-muted">{{ guide.tagline }}</span>
              <div class="mt-0.5 flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  class="rounded border border-border/70 whitespace-nowrap px-1.5 py-0.5 text-4xs font-medium text-surface transition-colors hover:bg-hover"
                  @click="pickPreset(guide.id)"
                >
                  {{ ai.styleGuideReference }}
                </button>
                <button
                  type="button"
                  class="rounded border border-border/70 whitespace-nowrap px-1.5 py-0.5 text-4xs font-medium text-surface transition-colors hover:bg-hover"
                  @click="applyGuide(guide)"
                >
                  {{ ai.styleGuideApply }}
                </button>
                <button
                  v-if="guide.sourceUrl"
                  type="button"
                  class="rounded border border-border/70 whitespace-nowrap px-1.5 py-0.5 text-4xs font-medium text-muted transition-colors hover:bg-hover"
                  @click="previewGuide(guide)"
                >
                  {{ ai.styleGuidePreview }}
                </button>
              </div>
            </div>
          </div>

          <button
            v-if="activePreset"
            type="button"
            data-test-id="design-system-sync-vars"
            class="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-canvas text-2xs font-medium text-surface transition-colors hover:bg-hover"
            @click="syncVariables"
          >
            <icon-ph-sliders-horizontal class="size-3.5" aria-hidden="true" />
            <span>{{ ai.designSystemSyncVars }}</span>
          </button>
        </div>

        <!-- DESIGN.md Tab -->
        <div v-else class="flex flex-col gap-2">
          <input
            ref="fileInput"
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            class="hidden"
            @change="onFileSelected"
          />

          <div
            v-if="detectedProjectMd && state?.designMd?.sourcePath !== detectedProjectMd.path"
            class="flex items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-2 py-1.5"
          >
            <div class="min-w-0 flex-1">
              <p class="truncate text-2xs font-medium text-surface">
                {{ ai.designMdProjectFound }}
              </p>
              <p class="truncate text-4xs text-muted">{{ detectedProjectMd.displayPath }}</p>
            </div>
            <button
              type="button"
              class="shrink-0 rounded-md border border-surface/30 bg-panel-secondary px-2 py-0.5 text-3xs font-medium text-surface hover:bg-hover"
              @click="loadDetectedProjectDesignMd"
            >
              {{ ai.designMdUseProject }}
            </button>
          </div>

          <div
            v-if="state?.designMd"
            class="flex flex-col gap-1.5 rounded-lg border border-border bg-canvas p-2"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex min-w-0 items-center gap-1.5">
                <icon-ph-file-text class="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                <span class="truncate text-2xs font-medium text-surface">
                  {{ state.designMd.parsed.title || state.designMd.name }}
                </span>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <button
                  v-if="state.mode !== 'design-md'"
                  type="button"
                  class="rounded px-1.5 py-0.5 text-3xs font-medium text-surface hover:bg-hover"
                  @click="enableStoredDesignMd"
                >
                  {{ ai.designMdActivate }}
                </button>
                <button
                  type="button"
                  :aria-label="ai.designMdRemove"
                  class="rounded p-0.5 text-muted hover:bg-hover hover:text-surface"
                  @click="removeDesignMd"
                >
                  <icon-ph-trash class="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              v-if="state.designMd.parsed.colors.length > 0"
              class="flex flex-wrap items-center gap-1"
              aria-hidden="true"
            >
              <span
                v-for="(token, idx) in state.designMd.parsed.colors.slice(0, 10)"
                :key="idx"
                class="size-3.5 rounded border border-border/70"
                :style="{ backgroundColor: token.dark ?? token.light }"
              />
            </div>

            <p class="text-4xs text-muted">
              {{
                ai.designMdStats({
                  colors: state.designMd.parsed.colors.length,
                  scalars: state.designMd.parsed.scalars.length,
                  rules: state.designMd.parsed.rules.length
                })
              }}
            </p>

            <button
              type="button"
              data-test-id="design-md-sync-vars"
              class="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-panel-secondary text-2xs font-medium text-surface transition-colors hover:bg-hover"
              @click="syncVariables"
            >
              <icon-ph-sliders-horizontal class="size-3.5" aria-hidden="true" />
              <span>{{ ai.designSystemSyncVars }}</span>
            </button>
          </div>

          <p v-else class="text-3xs leading-relaxed text-muted">
            {{ ai.designMdEmptyHint }}
          </p>

          <div class="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-test-id="design-md-upload-btn"
              class="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-border bg-canvas px-2 text-3xs font-medium text-surface transition-colors hover:bg-hover"
              @click="triggerFileUpload"
            >
              <icon-ph-upload-simple class="size-3.5" aria-hidden="true" />
              <span class="truncate">{{ ai.designMdImportFile }}</span>
            </button>
            <button
              type="button"
              data-test-id="design-md-export-btn"
              class="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-border bg-canvas px-2 text-3xs font-medium text-surface transition-colors hover:bg-hover"
              @click="exportCanvasToDesignMd"
            >
              <icon-ph-download-simple class="size-3.5" aria-hidden="true" />
              <span class="truncate">{{ ai.designMdExportCanvas }}</span>
            </button>
          </div>

          <button
            type="button"
            class="text-start text-3xs text-muted underline-offset-2 hover:text-surface hover:underline"
            @click="showPasteBox = !showPasteBox"
          >
            {{ ai.designMdPasteToggle }}
          </button>

          <div v-if="showPasteBox" class="flex flex-col gap-1.5">
            <textarea
              v-model="pasteDraft"
              rows="4"
              :placeholder="ai.designMdPastePlaceholder"
              :aria-label="ai.designMdPastePlaceholder"
              class="w-full resize-none rounded-md border border-border bg-canvas p-2 text-3xs text-surface placeholder:text-muted focus:border-surface/40 focus:outline-none"
            />
            <button
              type="button"
              :disabled="!pasteDraft.trim()"
              class="inline-flex h-7 items-center justify-center rounded-md border border-surface/30 bg-panel-secondary text-3xs font-medium text-surface transition-colors hover:bg-hover disabled:opacity-40"
              @click="applyPastedDesignMd"
            >
              {{ ai.designMdApplyPaste }}
            </button>
          </div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
