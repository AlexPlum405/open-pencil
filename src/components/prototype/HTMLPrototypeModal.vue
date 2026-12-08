<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { computed, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import {
  buildPreviewHTMLWithPicker,
  closeHTMLPrototypeModal,
  downloadHTMLPrototype,
  getHTMLPrototype,
  getHTMLPrototypeHistory,
  htmlPrototypeModalState,
  queueHTMLPickPrompt,
  selectHTMLPrototypeVersion,
  type HTMLPickedElementPayload
} from '@/app/ai/prototype/html-store'
import { toast } from '@/app/shell/ui'
import { IS_TAURI } from '@/constants'

type ViewportPreset = 'desktop' | 'tablet' | 'mobile'

const COPY_FEEDBACK_DURATION_MS = 1800

const viewport = ref<ViewportPreset>('desktop')
const reloadKey = ref(0)
const copied = ref(false)
const pickerActive = ref(false)
const blobURL = ref<string | null>(null)
const iframeRef = useTemplateRef<HTMLIFrameElement>('previewFrame')

const isOpen = computed(() => htmlPrototypeModalState.value.open)
const activeDocId = computed(() => htmlPrototypeModalState.value.docId)

const history = computed(() => {
  if (!isOpen.value) return null
  return getHTMLPrototypeHistory(activeDocId.value)
})

const record = computed(() => {
  if (!isOpen.value) return null
  return getHTMLPrototype(activeDocId.value)
})

function revokeBlob(): void {
  if (blobURL.value) {
    URL.revokeObjectURL(blobURL.value)
    blobURL.value = null
  }
}

watch(
  [record, reloadKey],
  ([current]) => {
    revokeBlob()
    pickerActive.value = false
    if (!current) return
    const previewHTML = buildPreviewHTMLWithPicker(current.html)
    const blob = new Blob([previewHTML], { type: 'text/html;charset=utf-8' })
    blobURL.value = URL.createObjectURL(blob)
  },
  { immediate: true }
)

onUnmounted(() => {
  revokeBlob()
})

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key === 'Escape' && isOpen.value) {
    event.preventDefault()
    if (pickerActive.value) {
      togglePicker(false)
    } else {
      closeHTMLPrototypeModal()
    }
  }
})

function isPickedPayload(value: unknown): value is HTMLPickedElementPayload {
  if (!value || typeof value !== 'object') return false
  if (!('tag' in value) || !('selector' in value)) return false
  return typeof value.tag === 'string' && typeof value.selector === 'string'
}

useEventListener(window, 'message', (event: MessageEvent) => {
  if (!isOpen.value) return
  const data = event.data as { type?: unknown; payload?: unknown } | null
  if (!data || data.type !== 'openpencil:picked' || !isPickedPayload(data.payload)) return
  pickerActive.value = false
  queueHTMLPickPrompt(data.payload)
  closeHTMLPrototypeModal()
  toast.info('已定位元素，请在聊天框补充你的修改要求')
})

const frameContainerClass = computed(() => {
  if (viewport.value === 'mobile') {
    return 'h-full w-[390px] max-w-full rounded-[28px] border border-border/90 bg-white shadow-2xl overflow-hidden'
  }
  if (viewport.value === 'tablet') {
    return 'h-full w-[820px] max-w-full rounded-2xl border border-border/90 bg-white shadow-2xl overflow-hidden'
  }
  return 'h-full w-full rounded-xl border border-border/80 bg-white shadow-xl overflow-hidden'
})

function togglePicker(force?: boolean): void {
  const next = force ?? !pickerActive.value
  pickerActive.value = next
  iframeRef.value?.contentWindow?.postMessage({ type: 'openpencil:picker', enabled: next }, '*')
}

function selectVersion(version: number): void {
  if (!activeDocId.value) return
  selectHTMLPrototypeVersion(activeDocId.value, version)
}

function reloadPrototype(): void {
  reloadKey.value += 1
}

async function copyHTML(): Promise<void> {
  if (!record.value) return
  try {
    await navigator.clipboard.writeText(record.value.html)
    copied.value = true
    toast.info('已复制单文件 HTML 原型代码')
    setTimeout(() => {
      copied.value = false
    }, COPY_FEEDBACK_DURATION_MS)
  } catch {
    toast.error('复制失败，请使用「导出 HTML」按钮')
  }
}

function exportHTML(): void {
  if (!record.value) return
  downloadHTMLPrototype(record.value)
  toast.info('已导出可独立运行的 .html 文件')
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen && record"
      data-test-id="html-prototype-modal"
      class="fixed inset-0 z-50 flex flex-col bg-canvas/95 backdrop-blur-md"
    >
      <!-- Header toolbar -->
      <div
        class="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-panel"
        :class="IS_TAURI ? 'ps-20 pe-4' : 'px-4'"
      >
        <!-- Title, Version History & Library pills -->
        <div class="flex min-w-0 items-center gap-2">
          <span class="size-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
          <span class="truncate text-xs font-semibold text-surface">{{ record.title }}</span>

          <!-- Version History selector -->
          <div
            v-if="history && history.versions.length > 1"
            class="flex shrink-0 items-center gap-0.5 rounded-md border border-border/80 bg-panel-secondary/80 p-0.5"
            data-test-id="html-proto-version-switcher"
          >
            <button
              v-for="item in history.versions"
              :key="item.version"
              type="button"
              class="rounded px-1.5 py-0.5 text-4xs font-medium transition-colors"
              :class="
                item.version === record.version
                  ? 'bg-canvas text-surface shadow-xs'
                  : 'text-muted hover:text-surface'
              "
              @click="selectVersion(item.version)"
            >
              v{{ item.version }}
            </button>
          </div>
          <span
            v-else
            class="shrink-0 rounded-full border border-border/80 bg-panel-secondary px-1.5 py-0.5 text-4xs font-medium text-muted"
          >
            v{{ record.version }}
          </span>

          <div class="hidden items-center gap-1 xl:flex">
            <span
              v-for="lib in record.librariesUsed.slice(0, 3)"
              :key="lib"
              class="rounded-full bg-hover/80 px-2 py-0.5 text-4xs text-muted"
            >
              {{ lib }}
            </span>
          </div>
        </div>

        <!-- Viewport switcher -->
        <div
          class="flex shrink-0 items-center gap-0.5 rounded-lg border border-border/80 bg-panel-secondary/80 p-0.5"
        >
          <button
            type="button"
            data-test-id="html-proto-viewport-desktop"
            class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-4xs font-medium transition-colors"
            :class="
              viewport === 'desktop'
                ? 'bg-canvas text-surface shadow-xs'
                : 'text-muted hover:text-surface'
            "
            @click="viewport = 'desktop'"
          >
            <icon-lucide-monitor class="size-3" />
            <span class="hidden sm:inline">桌面</span>
          </button>
          <button
            type="button"
            data-test-id="html-proto-viewport-tablet"
            class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-4xs font-medium transition-colors"
            :class="
              viewport === 'tablet'
                ? 'bg-canvas text-surface shadow-xs'
                : 'text-muted hover:text-surface'
            "
            @click="viewport = 'tablet'"
          >
            <icon-lucide-tablet class="size-3" />
            <span class="hidden sm:inline">平板</span>
          </button>
          <button
            type="button"
            data-test-id="html-proto-viewport-mobile"
            class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-4xs font-medium transition-colors"
            :class="
              viewport === 'mobile'
                ? 'bg-canvas text-surface shadow-xs'
                : 'text-muted hover:text-surface'
            "
            @click="viewport = 'mobile'"
          >
            <icon-lucide-smartphone class="size-3" />
            <span class="hidden sm:inline">手机</span>
          </button>
        </div>

        <!-- Actions: Pick-to-edit, Reset, Copy, Export, Close -->
        <div class="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-test-id="html-proto-picker"
            class="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-3xs font-medium transition-colors"
            :class="
              pickerActive
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-border/80 bg-canvas text-muted hover:bg-hover hover:text-surface'
            "
            aria-label="点选原型中的任意元素，发给 AI 局部修改"
            @click="togglePicker()"
          >
            <icon-lucide-mouse-pointer-click class="size-3" />
            <span class="hidden md:inline">{{ pickerActive ? '点击元素中…' : '指哪改哪' }}</span>
          </button>
          <button
            type="button"
            data-test-id="html-proto-reload"
            class="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-canvas px-2 text-3xs font-medium text-muted transition-colors hover:bg-hover hover:text-surface"
            aria-label="重置交互状态"
            @click="reloadPrototype"
          >
            <icon-lucide-rotate-ccw class="size-3" />
            <span class="hidden lg:inline">重置</span>
          </button>
          <button
            type="button"
            data-test-id="html-proto-copy"
            class="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-canvas px-2 text-3xs font-medium text-muted transition-colors hover:bg-hover hover:text-surface"
            @click="copyHTML"
          >
            <icon-lucide-check v-if="copied" class="size-3 text-accent" />
            <icon-lucide-copy v-else class="size-3" />
            <span class="hidden lg:inline">{{ copied ? '已复制' : '复制' }}</span>
          </button>
          <button
            type="button"
            data-test-id="html-proto-export"
            class="inline-flex h-7 items-center gap-1 rounded-md bg-surface px-2.5 text-3xs font-semibold text-canvas transition-opacity hover:opacity-90"
            @click="exportHTML"
          >
            <icon-lucide-download class="size-3" />
            <span>导出 HTML</span>
          </button>
          <button
            type="button"
            data-test-id="html-proto-close"
            class="inline-flex size-7 items-center justify-center rounded-md border border-border/80 bg-canvas text-muted transition-colors hover:bg-hover hover:text-surface"
            aria-label="关闭 (Esc)"
            @click="closeHTMLPrototypeModal"
          >
            <icon-lucide-x class="size-3.5" />
          </button>
        </div>
      </div>

      <!-- Sandboxed live HTML stage -->
      <div class="flex min-h-0 flex-1 items-center justify-center p-3 sm:p-4">
        <div :class="frameContainerClass" class="transition-[width] duration-200">
          <iframe
            v-if="blobURL"
            ref="previewFrame"
            :key="blobURL"
            :src="blobURL"
            :aria-label="record.title"
            sandbox="allow-scripts allow-forms allow-modals allow-popups"
            class="h-full w-full border-0 bg-white"
          />
        </div>
      </div>
    </div>
  </Teleport>
</template>
