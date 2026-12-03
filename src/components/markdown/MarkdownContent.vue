<script setup lang="ts">
import type { ComarkPlugin, MarkdownDocument } from 'comark'
import { tv } from 'tailwind-variants'
import { computed, onScopeDispose, provide, shallowRef, watch, type Component } from 'vue'

import { animateWords } from '@/app/shell/markdown/animate'
import {
  createStreamingMarkdownParsers,
  type StreamingMarkdownParsers
} from '@/app/shell/markdown/config'
import {
  createLatestWinsScheduler,
  hasUnclosedCodeFence,
  splitStreamingBlocks
} from '@/app/shell/markdown/stream'
import { animationsEnabled } from '@/app/shell/motion'
import theme, { type MarkdownDensity } from '@/theme/markdown'

import { MARKDOWN_ANIMATING } from './context'
import { AppMarkdownDocument } from './document'

const STREAM_PARSE_INTERVAL_MS = 32
const STREAM_CARET = { class: 'markdown-stream-caret' } as const

interface SettledBlock {
  key: string
  source: string
  doc: MarkdownDocument
}

interface ParseRequest {
  text: string
  isStreaming: boolean
  highlight: boolean
  own: readonly ComarkPlugin[] | undefined
}

const markdownTheme = tv(theme)

const {
  content,
  mode = 'static',
  density = 'compact',
  highlightCode = false,
  components,
  plugins,
  class: className
} = defineProps<{
  content: string
  mode?: 'static' | 'streaming'
  density?: MarkdownDensity
  /** Loads Shiki for fenced code blocks; leave off where code is rare. */
  highlightCode?: boolean
  /** Inline components the content uses, written `:name[text]{attributes}`. */
  components?: Record<string, Component>
  /** Comark plugins of this renderer's own, such as one making mentions their component. */
  plugins?: readonly ComarkPlugin[]
  class?: string
}>()

const ui = markdownTheme()
const streaming = computed(() => mode === 'streaming')
const animating = computed(() => streaming.value && animationsEnabled.value)
provide(MARKDOWN_ANIMATING, animating)

const settledBlocks = shallowRef<readonly SettledBlock[]>([])
const activeParsed = shallowRef<MarkdownDocument | null>(null)

let parsersPromise: Promise<StreamingMarkdownParsers> | undefined
let parserHighlights = highlightCode
let parserPlugins = plugins
let hadStreamed = mode === 'streaming'
let disposed = false
let revision = 0
const settledCache = new Map<number, SettledBlock>()

function ensureParsers(
  highlight: boolean,
  own: readonly ComarkPlugin[] | undefined
): Promise<StreamingMarkdownParsers> {
  if (!parsersPromise || parserHighlights !== highlight || parserPlugins !== own) {
    settledCache.clear()
    settledBlocks.value = []
    parsersPromise = createStreamingMarkdownParsers(highlight, undefined, own)
    parserHighlights = highlight
    parserPlugins = own
  }
  return parsersPromise
}

function isStale(runRevision: number): boolean {
  return disposed || runRevision !== revision
}

async function syncSettledBlocks(
  settled: readonly string[],
  parsers: StreamingMarkdownParsers,
  runRevision: number
): Promise<boolean> {
  for (const key of settledCache.keys()) {
    if (key >= settled.length) settledCache.delete(key)
  }

  let changed = settled.length !== settledBlocks.value.length
  const nextSettled: SettledBlock[] = []

  for (let i = 0; i < settled.length; i++) {
    const source = settled[i] ?? ''
    const cached = settledCache.get(i)
    if (cached && cached.source === source) {
      nextSettled.push(cached)
      continue
    }
    const doc = await parsers.highlighted(source, { streaming: false })
    if (isStale(runRevision)) return false
    const entry: SettledBlock = { key: `b-${i}`, source, doc }
    settledCache.set(i, entry)
    nextSettled.push(entry)
    changed = true
  }

  if (changed) settledBlocks.value = nextSettled
  return true
}

async function runParse(request: ParseRequest): Promise<void> {
  const runRevision = ++revision
  const { text, isStreaming, highlight, own } = request

  const parsers = await ensureParsers(highlight, own)
  if (isStale(runRevision)) return

  if (isStreaming) hadStreamed = true

  if (!isStreaming && (!hadStreamed || settledCache.size === 0)) {
    if (settledBlocks.value.length > 0) settledBlocks.value = []
    const next = await parsers.highlighted(text, { streaming: false })
    if (!isStale(runRevision)) activeParsed.value = next
    return
  }

  const { settled, active } = splitStreamingBlocks(text)
  const ok = await syncSettledBlocks(settled, parsers, runRevision)
  if (!ok) return

  if (!active) {
    activeParsed.value = null
    return
  }

  const parse = isStreaming && hasUnclosedCodeFence(active) ? parsers.plain : parsers.highlighted
  const nextActive = await parse(active, { streaming: isStreaming })
  if (!isStale(runRevision)) activeParsed.value = nextActive
}

const scheduler = createLatestWinsScheduler<ParseRequest>(runParse, STREAM_PARSE_INTERVAL_MS)

onScopeDispose(() => {
  disposed = true
  scheduler.dispose()
})

watch(
  () => [content, streaming.value, highlightCode, plugins] as const,
  ([text, isStreaming, highlight, own]) => {
    const request: ParseRequest = { text, isStreaming, highlight, own }
    if (isStreaming) scheduler.schedule(request)
    else scheduler.flush(request)
  },
  { immediate: true }
)

/**
 * Only the single trailing active block animates word-by-word (with CJK + Latin word segmentation),
 * while completed leading blocks stay frozen and plain — keeping streaming O(1) and flash-free.
 */
const activeDocument = computed(() => {
  const value = activeParsed.value
  if (!value || !animating.value) return value
  return { ...value, nodes: animateWords(value.nodes) }
})
</script>

<template>
  <div data-slot="markdown" :class="ui.root({ class: className })">
    <!-- Comark's renderers are async components and render inside a Suspense. -->
    <Suspense>
      <div
        v-if="settledBlocks.length > 0 || activeDocument"
        :class="ui.markdown()"
        :data-markdown-mode="mode"
        :data-markdown-density="density"
      >
        <AppMarkdownDocument
          v-for="block in settledBlocks"
          :key="block.key"
          v-memo="[block.doc]"
          :value="block.doc"
          :components="components"
          :streaming="false"
          class="markdown-block contents"
        />
        <AppMarkdownDocument
          v-if="activeDocument"
          :value="activeDocument"
          :components="components"
          :streaming="streaming"
          :caret="streaming && animating ? STREAM_CARET : false"
          data-markdown-active="true"
          class="markdown-block contents"
        />
      </div>
    </Suspense>
  </div>
</template>
