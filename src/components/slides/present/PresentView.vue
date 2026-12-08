<script setup lang="ts">
import { useElementSize, useEventListener, useFullscreen } from '@vueuse/core'
import { noop } from 'es-toolkit/function'
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import { slideIslandRoots, type CanvasView, type EditorState } from '@open-pencil/core'
import { placeSlide, type PlayerScene } from '@open-pencil/core/present'
import type { Rect } from '@open-pencil/scene-graph/primitives'
import { SlideIslands } from '@open-pencil/vue/canvas'
import { useCanvas } from '@open-pencil/vue/canvas/surface'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { usePresenterLink } from '@/app/editor/present/link'
import {
  collectHotspotsInFrame,
  framesHaveInteractions,
  hitTestAnyInteractiveNode,
  hitTestInteractiveNode,
  isSafePrototypeURL,
  readClickInteraction,
  reverseTransition,
  type PrototypeHit,
  type PrototypeInteraction,
  type PrototypeOverlayPosition,
  type PrototypeTransition
} from '@/app/editor/prototype/interactions'
import { openExternalLink } from '@/app/shell/ui'

import PrototypeOverlayCanvas from './PrototypeOverlayCanvas.vue'

/** How long hotspot hints flash after clicking an empty area in prototype mode. */
const HOTSPOT_HINT_DURATION_MS = 650
/** Duration of prototype screen transitions in milliseconds. */
const TRANSITION_DURATION_MS = 280

interface ActiveTransition {
  fromId: string
  toId: string
  transition: PrototypeTransition
  startMs: number
  durationMs: number
}

interface ActiveOverlay {
  frameId: string
  position: PrototypeOverlayPosition
  backdrop: boolean
  closeOnOutsideClick: boolean
  fromHover: boolean
  triggerNodeId: string
}

interface HoverNavState {
  originIndex: number
  triggerNodeId: string
  triggerRect: Rect
  transition?: PrototypeTransition
}

interface HistoryEntry {
  index: number
  transition?: PrototypeTransition
}

/**
 * A deck or interactive prototype being presented, filling the screen: its own canvas draws the
 * active frame and transitions. When prototype interactions exist, clicking/hovering interactive
 * layers drives navigation, transitions, and overlays; otherwise keys and clicks step linearly.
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
const hoveredSpotRect = ref<Rect | null>(null)
const showHotspotsAlways = ref(false)
const flashingHotspots = ref(false)
const navigationHistory = ref<HistoryEntry[]>([])
const activeTransition = ref<ActiveTransition | null>(null)
const activeOverlay = ref<ActiveOverlay | null>(null)
const pointerInsideOverlay = ref(false)
const hoverNavState = ref<HoverNavState | null>(null)

let flashTimer: ReturnType<typeof setTimeout> | null = null
let transitionRaf: number | null = null

const hotspots = computed(() => {
  const slideId = currentSlideId.value
  if (!slideId || status.value?.moving || activeTransition.value) return []
  return collectHotspotsInFrame(store.graph, slideId)
})

const showHotspotOverlay = computed(
  () => hotspots.value.length > 0 && (showHotspotsAlways.value || flashingHotspots.value)
)

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t))
  return 1 - (1 - clamped) ** 3
}

function stopTransitionLoop(): void {
  if (transitionRaf !== null) {
    cancelAnimationFrame(transitionRaf)
    transitionRaf = null
  }
}

function startTransition(
  fromId: string | null,
  toId: string | null,
  transition?: PrototypeTransition
): void {
  stopTransitionLoop()
  if (!fromId || !toId || fromId === toId || !transition || transition === 'INSTANT') {
    activeTransition.value = null
    store.requestRepaint()
    return
  }
  activeTransition.value = {
    fromId,
    toId,
    transition,
    startMs: performance.now(),
    durationMs: TRANSITION_DURATION_MS
  }
  const step = (): void => {
    const running = activeTransition.value
    if (!running) {
      transitionRaf = null
      return
    }
    const elapsed = performance.now() - running.startMs
    if (elapsed >= running.durationMs) {
      activeTransition.value = null
      transitionRaf = null
      store.requestRepaint()
      return
    }
    store.requestRepaint()
    transitionRaf = requestAnimationFrame(step)
  }
  store.requestRepaint()
  transitionRaf = requestAnimationFrame(step)
}

function transitionScene(running: ActiveTransition): PlayerScene {
  const progress = easeOutCubic((performance.now() - running.startMs) / running.durationMs)
  const { fromId, toId, transition } = running

  if (transition === 'DISSOLVE') {
    return {
      slides: [
        { id: fromId, frame: { x: 0, y: 0, opacity: 1, dim: 0 } },
        { id: toId, frame: { x: 0, y: 0, opacity: progress, dim: 0 } }
      ],
      layers: new Map(),
      islands: new Set()
    }
  }
  if (transition === 'SLIDE_LEFT') {
    return {
      slides: [
        { id: fromId, frame: { x: -0.25 * progress, y: 0, opacity: 1, dim: 0.25 * progress } },
        { id: toId, frame: { x: 1 - progress, y: 0, opacity: 1, dim: 0 } }
      ],
      layers: new Map(),
      islands: new Set()
    }
  }
  if (transition === 'SLIDE_RIGHT') {
    return {
      slides: [
        { id: fromId, frame: { x: 0.25 * progress, y: 0, opacity: 1, dim: 0.25 * progress } },
        { id: toId, frame: { x: -(1 - progress), y: 0, opacity: 1, dim: 0 } }
      ],
      layers: new Map(),
      islands: new Set()
    }
  }
  if (transition === 'SLIDE_UP') {
    return {
      slides: [
        { id: fromId, frame: { x: 0, y: -0.2 * progress, opacity: 1, dim: 0.25 * progress } },
        { id: toId, frame: { x: 0, y: 1 - progress, opacity: 1, dim: 0 } }
      ],
      layers: new Map(),
      islands: new Set()
    }
  }
  return {
    slides: [
      { id: fromId, frame: { x: 0, y: 0.2 * progress, opacity: 1, dim: 0.25 * progress } },
      { id: toId, frame: { x: 0, y: -(1 - progress), opacity: 1, dim: 0 } }
    ],
    layers: new Map(),
    islands: new Set()
  }
}

function triggerHotspotFlash(): void {
  if (hotspots.value.length === 0) return
  flashingHotspots.value = true
  if (flashTimer !== null) clearTimeout(flashTimer)
  flashTimer = setTimeout(() => {
    flashingHotspots.value = false
    flashTimer = null
  }, HOTSPOT_HINT_DURATION_MS)
}

function navigateToIndex(
  targetIndex: number,
  transition?: PrototypeTransition,
  recordHistory = true
): void {
  const current = status.value
  if (!current || targetIndex < 0 || targetIndex >= current.slideIds.length) return
  if (targetIndex === current.index) return
  const fromId = current.slideIds[current.index] ?? null
  const toId = current.slideIds[targetIndex] ?? null
  activeOverlay.value = null
  hoveredSpotRect.value = null
  if (recordHistory) navigationHistory.value.push({ index: current.index, transition })
  store.presentSlide(targetIndex)
  startTransition(fromId, toId, transition)
}

function navigateBack(): void {
  const prev = navigationHistory.value.pop()
  if (!prev) return
  hoverNavState.value = null
  navigateToIndex(prev.index, reverseTransition(prev.transition), false)
}

function restartPrototype(): void {
  navigationHistory.value = []
  activeOverlay.value = null
  hoverNavState.value = null
  hoveredSpotRect.value = null
  stopTransitionLoop()
  activeTransition.value = null
  store.presentSlide(0)
}

function executeInteraction(
  interaction: PrototypeInteraction,
  triggerNodeId: string,
  fromHover = false
): void {
  if (interaction.action === 'NAVIGATE' && interaction.destinationId && status.value) {
    const targetIndex = status.value.slideIds.indexOf(interaction.destinationId)
    if (targetIndex !== -1 && targetIndex !== status.value.index) {
      navigateToIndex(targetIndex, interaction.transition, !fromHover)
    }
  } else if (interaction.action === 'OPEN_OVERLAY' && interaction.destinationId) {
    if (!store.graph.getNode(interaction.destinationId)) return
    activeOverlay.value = {
      frameId: interaction.destinationId,
      position: interaction.overlayPosition ?? 'CENTER',
      backdrop: interaction.overlayBackdrop !== false,
      closeOnOutsideClick: interaction.closeOnOutsideClick !== false,
      fromHover,
      triggerNodeId
    }
  } else if (interaction.action === 'CLOSE_OVERLAY') {
    activeOverlay.value = null
  } else if (interaction.action === 'BACK') {
    navigateBack()
  } else if (interaction.action === 'OPEN_LINK' && isSafePrototypeURL(interaction.url)) {
    if (interaction.url) void openExternalLink(interaction.url)
  }
}

function onOverlayHitClick(hit: PrototypeHit): void {
  executeInteraction(hit.interaction, hit.nodeId, false)
}

function onOverlayHoverChange(inside: boolean): void {
  pointerInsideOverlay.value = inside
  if (!inside && activeOverlay.value?.fromHover) {
    activeOverlay.value = null
  }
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
  if (!current || current.moving || activeTransition.value || !slideId) return []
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
  scene: () => {
    const running = activeTransition.value
    if (running) return transitionScene(running)
    return { ...store.presentationScene(), islands: islandIds.value }
  }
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
  stopTransitionLoop()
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
    if (event.key === 'Escape' && activeOverlay.value) {
      activeOverlay.value = null
    } else if (
      event.key === 'Backspace' &&
      prototypeMode.value &&
      navigationHistory.value.length > 0
    ) {
      navigateBack()
    } else if (NEXT_KEYS.has(event.key)) {
      activeOverlay.value = null
      store.presentNext()
    } else if (PREVIOUS_KEYS.has(event.key)) {
      activeOverlay.value = null
      store.presentPrevious()
    } else if (event.key === 'Home') {
      restartPrototype()
    } else if (event.key === 'End') {
      activeOverlay.value = null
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
          target.dataset.testId === 'prototype-overlay-frame' ||
          (target.tagName === 'BUTTON' && Boolean(root.value?.contains(target))))
    )
}

function pointerToScene(event: PointerEvent): {
  worldX: number
  worldY: number
  frameX: number
  frameY: number
} | null {
  const slide = currentSlideNode.value
  const container = root.value
  if (!slide || !container) return null
  const rect = container.getBoundingClientRect()
  const place = placement.value
  if (place.scale <= 0) return null
  const frameX = (event.clientX - rect.left - place.x) / place.scale
  const frameY = (event.clientY - rect.top - place.y) / place.scale
  const slidePos = store.graph.getAbsolutePosition(slide.id)
  return {
    worldX: slidePos.x + frameX,
    worldY: slidePos.y + frameY,
    frameX,
    frameY
  }
}

function pointInsideRect(x: number, y: number, rect: Rect): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height
}

function handleHoverTrigger(slideId: string, worldX: number, worldY: number): void {
  const hoverHit = hitTestInteractiveNode(store.graph, slideId, worldX, worldY, 'ON_HOVER')
  if (!hoverHit || !status.value || !currentSlideNode.value) {
    if (activeOverlay.value?.fromHover && !pointerInsideOverlay.value) activeOverlay.value = null
    return
  }
  const { interaction } = hoverHit
  if (interaction.action === 'OPEN_OVERLAY' && interaction.destinationId) {
    if (activeOverlay.value?.triggerNodeId !== hoverHit.nodeId) {
      executeInteraction(interaction, hoverHit.nodeId, true)
    }
    return
  }
  if (interaction.action === 'NAVIGATE' && interaction.destinationId) {
    const targetIndex = status.value.slideIds.indexOf(interaction.destinationId)
    if (targetIndex === -1 || targetIndex === status.value.index) return
    const slidePos = store.graph.getAbsolutePosition(currentSlideNode.value.id)
    hoverNavState.value = {
      originIndex: status.value.index,
      triggerNodeId: hoverHit.nodeId,
      triggerRect: {
        x: hoverHit.rect.x - slidePos.x,
        y: hoverHit.rect.y - slidePos.y,
        width: hoverHit.rect.width,
        height: hoverHit.rect.height
      },
      transition: interaction.transition
    }
    navigateToIndex(targetIndex, interaction.transition, false)
  }
}

function updateHoveredSpot(slideId: string, worldX: number, worldY: number): void {
  const anyHit = hitTestAnyInteractiveNode(store.graph, slideId, worldX, worldY)
  hoveringInteractive.value = Boolean(anyHit)
  if (!anyHit || !currentSlideNode.value) {
    hoveredSpotRect.value = null
    return
  }
  const slidePos = store.graph.getAbsolutePosition(currentSlideNode.value.id)
  hoveredSpotRect.value = {
    x: anyHit.rect.x - slidePos.x,
    y: anyHit.rect.y - slidePos.y,
    width: anyHit.rect.width,
    height: anyHit.rect.height
  }
}

function onPointerMove(event: PointerEvent): void {
  if (!prototypeMode.value || !currentSlideId.value || inControl(event)) {
    hoveringInteractive.value = false
    hoveredSpotRect.value = null
    return
  }
  const coords = pointerToScene(event)
  if (!coords) {
    hoveringInteractive.value = false
    hoveredSpotRect.value = null
    return
  }

  const activeHoverNav = hoverNavState.value
  if (activeHoverNav) {
    if (!pointInsideRect(coords.frameX, coords.frameY, activeHoverNav.triggerRect)) {
      hoverNavState.value = null
      navigateToIndex(activeHoverNav.originIndex, reverseTransition(activeHoverNav.transition), false)
    }
    return
  }

  handleHoverTrigger(currentSlideId.value, coords.worldX, coords.worldY)
  updateHoveredSpot(currentSlideId.value, coords.worldX, coords.worldY)
}

function onPointerDown(event: PointerEvent) {
  if (inControl(event)) return
  if (event.button === 0 && prototypeMode.value && currentSlideId.value) {
    // If clicking while inside a hover-navigate preview, check the origin trigger's click action.
    const activeHoverNav = hoverNavState.value
    if (activeHoverNav) {
      const originTrigger = store.graph.getNode(activeHoverNav.triggerNodeId)
      const clickOnOrigin = readClickInteraction(originTrigger)
      hoverNavState.value = null
      if (clickOnOrigin) {
        executeInteraction(clickOnOrigin, activeHoverNav.triggerNodeId, false)
        return
      }
    }

    const coords = pointerToScene(event)
    const hit = coords
      ? hitTestInteractiveNode(
          store.graph,
          currentSlideId.value,
          coords.worldX,
          coords.worldY,
          'ON_CLICK'
        )
      : null
    if (hit) {
      executeInteraction(hit.interaction, hit.nodeId, false)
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

    <!-- Subtle hover highlight on interactive element -->
    <div
      v-if="hoveredSpotRect && !activeOverlay && !activeTransition"
      class="pointer-events-none fixed z-10 rounded ring-2 ring-accent/70 transition-all duration-100"
      :style="{
        left: `${placement.x + hoveredSpotRect.x * placement.scale}px`,
        top: `${placement.y + hoveredSpotRect.y * placement.scale}px`,
        width: `${hoveredSpotRect.width * placement.scale}px`,
        height: `${hoveredSpotRect.height * placement.scale}px`
      }"
    />

    <!-- Prototype hotspot hint overlay -->
    <div v-if="showHotspotOverlay && !activeOverlay" class="pointer-events-none fixed inset-0 z-10">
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

    <!-- Prototype overlay modal / drawer / hover popover -->
    <PrototypeOverlayCanvas
      v-if="activeOverlay && currentSlideNode"
      :frame-id="activeOverlay.frameId"
      :position="activeOverlay.position"
      :backdrop="activeOverlay.backdrop"
      :close-on-outside-click="activeOverlay.closeOnOutsideClick"
      :placement="placement"
      :main-width="currentSlideNode.width"
      :main-height="currentSlideNode.height"
      @close="activeOverlay = null"
      @hit-click="onOverlayHitClick"
      @hover-change="onOverlayHoverChange"
    />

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
      v-if="islands.length > 0 && !activeOverlay"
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
