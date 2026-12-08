<script setup lang="ts">
import { useElementSize, useEventListener, useFullscreen } from '@vueuse/core'
import { noop } from 'es-toolkit/function'
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import { slideIslandRoots, type CanvasView, type EditorState } from '@open-pencil/core'
import { placeSlide } from '@open-pencil/core/present'
import { SlideIslands } from '@open-pencil/vue/canvas'
import { useCanvas } from '@open-pencil/vue/canvas/surface'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { usePresenterLink } from '@/app/editor/present/link'
import {
  collectHotspotsInFrame,
  framesHaveInteractions,
  hitTestInteractiveNode,
  isSafePrototypeURL
} from '@/app/editor/prototype/interactions'
import { openExternalLink } from '@/app/shell/ui'

/** How long hotspot hints flash after clicking an empty area in prototype mode. */
const HOTSPOT_HINT_DURATION_MS = 650

/**
 * A deck or interactive prototype being presented, filling the screen: its own canvas draws the
 * active frame and transitions. When prototype interactions exist, clicking interactive layers
 * navigates between frames; otherwise keys and clicks step linearly through slides.
 */
const store = useEditorStore()
const messages = useMessages('slides')
const panels = useMessages('panels')
const root = useTemplateRef<HTMLElement>('root')
const canvasRef = useTemplateRef<HTMLCanvasElement>('canvas')

const status = computed(() => store.state.presentation)
const { width, height } = useElementSize(root)

const currentSlideId = computed(() => {
  const current = status.value
  return current?.slideIds[current.index] ?? null
})

const currentSlideNode = computed(() =>
  currentSlideId.value ? store.graph.getNode(currentSlideId.value) : undefined
)

const prototypeMode = computed(() => {
  const slideIds = status.value?.slideIds ?? []
  return framesHaveInteractions(store.graph, slideIds)
})

const hoveringInteractive = ref(false)
const showHotspotsAlways = ref(false)
const flashingHotspots = ref(false)
const navigationHistory = ref<number[]>([])
let flashTimer: ReturnType<typeof setTimeout> | null = null

const hotspots = computed(() => {
  const slideId = currentSlideId.value
  if (!slideId || status.value?.moving) return []
  return collectHotspotsInFrame(store.graph, slideId)
})

const showHotspotOverlay = computed(
  () => hotspots.value.length > 0 && (showHotspotsAlways.value || flashingHotspots.value)
)

function triggerHotspotFlash(): void {
  if (hotspots.value.length === 0) return
  flashingHotspots.value = true
  if (flashTimer !== null) clearTimeout(flashTimer)
  flashTimer = setTimeout(() => {
    flashingHotspots.value = false
    flashTimer = null
  }, HOTSPOT_HINT_DURATION_MS)
}

function navigateBack(): void {
  const prev = navigationHistory.value.pop()
  if (prev !== undefined) store.presentSlide(prev)
}

function restartPrototype(): void {
  navigationHistory.value = []
  store.presentSlide(0)
}

/**
 * Layers the build keeps off the slide for now, those it has not brought on and those it took
 * off: islands draw them transparent, as the canvas leaves them out, and stay live around them.
 */
const faded = computed(() => {
  void status.value?.played
  void status.value?.index
  return new Set(
    [...store.presentationScene().layers].flatMap(([id, frame]) =>
      frame.opacity === 0 ? [id] : []
    )
  )
})
/**
 * The slide on show's layers that hold controls, run as live islands while nothing moves, unless
 * the build keeps the whole layer off the slide. While a step or a transition moves, the canvas
 * draws them, so they move with the rest.
 */
const islands = computed(() => {
  const current = status.value
  const slideId = current?.slideIds[current.index]
  if (!current || current.moving || !slideId) return []
  const off = faded.value
  return slideIslandRoots(store.graph, slideId).flatMap((id) => {
    const node = store.graph.getNode(id)
    return node && !off.has(id) ? [{ id, x: node.x, y: node.y }] : []
  })
})
const islandIds = computed(() => new Set(islands.value.map((island) => island.id)))
const placement = computed(() => {
  const slide = currentSlideNode.value
  return slide
    ? placeSlide(slide.width, slide.height, width.value, height.value)
    : { x: 0, y: 0, scale: 1 }
})

const view: CanvasView = {
  id: 'present',
  scene: () => ({ ...store.presentationScene(), islands: islandIds.value })
}
/** The editor's state with this canvas's view; its pan and zoom go unused. */
const getRenderState = (): EditorState => ({ ...store.state, canvasView: view })

usePresenterLink(store)

// The canvas sizes only itself: the editor's own viewport stays as it was.
useCanvas(canvasRef, store, { showRulers: false, getRenderState, onViewportResize: noop })

const counter = computed(() =>
  status.value
    ? messages.value.presentedSlide({
        number: String(status.value.index + 1),
        total: String(status.value.slideIds.length)
      })
    : ''
)

const { isFullscreen, enter, exit } = useFullscreen(root)
let wasFullscreen = false
onMounted(() => {
  // A browser may refuse full screen; the deck then fills the window.
  enter().catch(noop)
  root.value?.focus()
})
watch(isFullscreen, (full) => {
  if (full) wasFullscreen = true
  else if (wasFullscreen) store.stopPresenting()
})
onUnmounted(() => {
  if (flashTimer !== null) clearTimeout(flashTimer)
  if (isFullscreen.value) exit().catch(noop)
})

const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'])
const PREVIOUS_KEYS = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'])

// The window's keys, before anything else hears them: the menu that started the deck hands focus
// back to its button, and the editor behind the deck takes no keys while it shows.
useEventListener(
  window,
  'keydown',
  (event: KeyboardEvent) => {
    if (inControl(event)) return
    if (event.key === 'Backspace' && prototypeMode.value && navigationHistory.value.length > 0) {
      navigateBack()
    } else if (NEXT_KEYS.has(event.key)) {
      store.presentNext()
    } else if (PREVIOUS_KEYS.has(event.key)) {
      store.presentPrevious()
    } else if (event.key === 'Home') {
      restartPrototype()
    } else if (event.key === 'End') {
      store.presentSlide((status.value?.slideIds.length ?? 1) - 1)
    } else if (event.key === 'Escape') {
      store.stopPresenting()
    } else {
      return
    }
    event.preventDefault()
    event.stopPropagation()
  },
  { capture: true }
)

/**
 * Whether an event belongs to a live control on the slide or to a button of the presentation,
 * which take their own keys. Focus left on the editor's buttons behind the deck does not count.
 */
function inControl(event: Event): boolean {
  return event
    .composedPath()
    .some(
      (target) =>
        target instanceof HTMLElement &&
        (target.dataset.testId === 'slide-islands' ||
          target.dataset.testId === 'prototype-toolbar' ||
          (target.tagName === 'BUTTON' && Boolean(root.value?.contains(target))))
    )
}

function pointerToScene(event: PointerEvent): { worldX: number; worldY: number } | null {
  const slide = currentSlideNode.value
  const container = root.value
  if (!slide || !container) return null
  const rect = container.getBoundingClientRect()
  const place = placement.value
  if (place.scale <= 0) return null
  const localX = event.clientX - rect.left
  const localY = event.clientY - rect.top
  const slidePos = store.graph.getAbsolutePosition(slide.id)
  return {
    worldX: slidePos.x + (localX - place.x) / place.scale,
    worldY: slidePos.y + (localY - place.y) / place.scale
  }
}

function onPointerMove(event: PointerEvent): void {
  if (!prototypeMode.value || !currentSlideId.value || inControl(event)) {
    hoveringInteractive.value = false
    return
  }
  const coords = pointerToScene(event)
  if (!coords) {
    hoveringInteractive.value = false
    return
  }
  hoveringInteractive.value = Boolean(
    hitTestInteractiveNode(store.graph, currentSlideId.value, coords.worldX, coords.worldY)
  )
}

function onPointerDown(event: PointerEvent) {
  if (inControl(event)) return
  if (event.button === 0 && prototypeMode.value && currentSlideId.value) {
    const coords = pointerToScene(event)
    const hit = coords
      ? hitTestInteractiveNode(store.graph, currentSlideId.value, coords.worldX, coords.worldY)
      : null
    if (hit) {
      const { interaction } = hit
      if (interaction.action === 'NAVIGATE' && interaction.destinationId && status.value) {
        const targetIndex = status.value.slideIds.indexOf(interaction.destinationId)
        if (targetIndex !== -1 && targetIndex !== status.value.index) {
          navigationHistory.value.push(status.value.index)
          store.presentSlide(targetIndex)
        }
      } else if (interaction.action === 'BACK') {
        navigateBack()
      } else if (interaction.action === 'OPEN_LINK' && isSafePrototypeURL(interaction.url)) {
        if (interaction.url) void openExternalLink(interaction.url)
      }
      return
    }
    triggerHotspotFlash()
    return
  }
  if (event.button === 0) store.presentNext()
  else if (event.button === 2) store.presentPrevious()
}
</script>

<template>
  <div
    ref="root"
    tabindex="-1"
    dir="ltr"
    role="application"
    :aria-label="counter"
    data-test-id="slides-presentation"
    class="fixed inset-0 z-50 bg-black outline-none"
    :class="hoveringInteractive ? 'cursor-pointer' : ''"
    @pointermove="onPointerMove"
    @pointerdown="onPointerDown"
    @contextmenu.prevent
  >
    <canvas ref="canvas" class="block size-full" />

    <!-- Prototype hotspot hint overlay -->
    <div v-if="showHotspotOverlay" class="pointer-events-none fixed inset-0 z-10">
      <div
        v-for="spot in hotspots"
        :key="spot.nodeId"
        class="absolute rounded border-2 border-accent bg-accent/20 transition-opacity duration-200"
        :style="{
          left: `${placement.x + spot.x * placement.scale}px`,
          top: `${placement.y + spot.y * placement.scale}px`,
          width: `${spot.width * placement.scale}px`,
          height: `${spot.height * placement.scale}px`
        }"
      />
    </div>

    <!-- Minimal floating prototype toolbar -->
    <div
      v-if="prototypeMode"
      data-test-id="prototype-toolbar"
      class="fixed top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-3 py-1.5 text-xs text-white/90 backdrop-blur-md transition-opacity hover:opacity-100"
      :class="showHotspotsAlways ? 'opacity-95' : 'opacity-70'"
    >
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 hover:bg-white/15 disabled:cursor-default disabled:opacity-35"
        :disabled="navigationHistory.length === 0"
        @click="navigateBack"
      >
        <icon-lucide-arrow-left data-direction="reading" class="size-3.5" />
      </button>
      <span class="max-w-44 truncate px-1 font-medium">
        {{ currentSlideNode?.name || counter }}
      </span>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 hover:bg-white/15"
        :aria-label="panels.interactionRestart"
        @click="restartPrototype"
      >
        <icon-lucide-rotate-ccw class="size-3.5" />
      </button>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 hover:bg-white/15"
        :class="showHotspotsAlways ? 'bg-accent/30 text-accent' : ''"
        @click="showHotspotsAlways = !showHotspotsAlways"
      >
        <icon-lucide-mouse-pointer-click class="size-3.5" />
        <span>{{ panels.interactionHotspots }}</span>
      </button>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center rounded-full p-1 hover:bg-white/15"
        :aria-label="messages.exitPresentation"
        @click="store.stopPresenting()"
      >
        <icon-lucide-x class="size-3.5" />
      </button>
    </div>

    <SlideIslands
      v-if="islands.length > 0"
      :islands="islands"
      :faded="faded"
      :placement="placement"
      :revision="0"
    />
    <button
      type="button"
      :aria-label="messages.exitPresentation"
      class="sr-only"
      @click="store.stopPresenting()"
    />
  </div>
</template>
