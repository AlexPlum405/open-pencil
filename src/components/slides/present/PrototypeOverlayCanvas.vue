<script setup lang="ts">
import { noop } from 'es-toolkit/function'
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'

import type { CanvasView, EditorState } from '@open-pencil/core'
import { useCanvas } from '@open-pencil/vue/canvas/surface'

import { useEditorStore } from '@/app/editor/active-store'
import {
  hitTestAnyInteractiveNode,
  hitTestInteractiveNode,
  type PrototypeHit,
  type PrototypeOverlayPosition
} from '@/app/editor/prototype/interactions'

const { frameId, position, backdrop, closeOnOutsideClick, placement, mainWidth, mainHeight } =
  defineProps<{
    frameId: string
    position: PrototypeOverlayPosition
    backdrop: boolean
    closeOnOutsideClick: boolean
    placement: { x: number; y: number; scale: number }
    mainWidth: number
    mainHeight: number
  }>()

const emit = defineEmits<{
  close: []
  hitClick: [hit: PrototypeHit]
  hoverChange: [inside: boolean]
}>()

const store = useEditorStore()
const canvasRef = useTemplateRef<HTMLCanvasElement>('overlayCanvas')
const boxRef = useTemplateRef<HTMLElement>('overlayBox')
const hoveringInteractive = ref(false)
const entered = ref(false)

onMounted(() => {
  requestAnimationFrame(() => {
    entered.value = true
  })
})

const overlayNode = computed(() => store.graph.getNode(frameId))

const frameBox = computed(() => {
  const node = overlayNode.value
  const scale = placement.scale
  const mainW = mainWidth * scale
  const mainH = mainHeight * scale
  if (!node || scale <= 0) {
    return { left: placement.x, top: placement.y, width: 0, height: 0, scale: 1 }
  }
  const width = Math.min(node.width * scale, mainW)
  const height = Math.min(node.height * scale, mainH)
  const actualScale = Math.min(width / node.width, height / node.height)
  const renderedW = node.width * actualScale
  const renderedH = node.height * actualScale

  let left = placement.x + (mainW - renderedW) / 2
  let top = placement.y + (mainH - renderedH) / 2

  if (position === 'TOP_CENTER') {
    top = placement.y
  } else if (position === 'BOTTOM_CENTER') {
    top = placement.y + mainH - renderedH
  } else if (position === 'LEFT') {
    left = placement.x
  } else if (position === 'RIGHT') {
    left = placement.x + mainW - renderedW
  }

  return { left, top, width: renderedW, height: renderedH, scale: actualScale }
})

const entranceClass = computed(() => {
  if (entered.value) return 'opacity-100 translate-x-0 translate-y-0 scale-100'
  switch (position) {
    case 'BOTTOM_CENTER':
      return 'opacity-0 translate-y-6'
    case 'TOP_CENTER':
      return 'opacity-0 -translate-y-6'
    case 'LEFT':
      return 'opacity-0 -translate-x-6'
    case 'RIGHT':
      return 'opacity-0 translate-x-6'
    default:
      return 'opacity-0 scale-95'
  }
})

const view: CanvasView = {
  id: 'present',
  scene: () => ({
    slides: [{ id: frameId, frame: { x: 0, y: 0, opacity: 1, dim: 0 } }],
    layers: new Map(),
    background: 'transparent'
  })
}

const getRenderState = (): EditorState => ({ ...store.state, canvasView: view })

useCanvas(canvasRef, store, { showRulers: false, getRenderState, onViewportResize: noop })

watch(
  () => frameId,
  () => store.requestRepaint()
)

function pointerToOverlayWorld(event: PointerEvent): { worldX: number; worldY: number } | null {
  const node = overlayNode.value
  const el = boxRef.value
  if (!node || !el || frameBox.value.scale <= 0) return null
  const rect = el.getBoundingClientRect()
  const pos = store.graph.getAbsolutePosition(node.id)
  return {
    worldX: pos.x + (event.clientX - rect.left) / frameBox.value.scale,
    worldY: pos.y + (event.clientY - rect.top) / frameBox.value.scale
  }
}

function onBackdropClick(): void {
  if (closeOnOutsideClick) emit('close')
}

function onOverlayPointerMove(event: PointerEvent): void {
  const coords = pointerToOverlayWorld(event)
  if (!coords) {
    hoveringInteractive.value = false
    return
  }
  hoveringInteractive.value = Boolean(
    hitTestAnyInteractiveNode(store.graph, frameId, coords.worldX, coords.worldY)
  )
}

function onOverlayPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  event.stopPropagation()
  const coords = pointerToOverlayWorld(event)
  if (!coords) return
  const hit = hitTestInteractiveNode(store.graph, frameId, coords.worldX, coords.worldY, 'ON_CLICK')
  if (hit) emit('hitClick', hit)
}
</script>

<template>
  <div
    data-test-id="prototype-overlay-backdrop"
    class="fixed inset-0 z-15 transition-opacity duration-150"
    :class="
      backdrop
        ? entered
          ? 'bg-black/45 backdrop-blur-xs opacity-100'
          : 'bg-black/45 backdrop-blur-xs opacity-0'
        : 'pointer-events-none'
    "
    @pointerdown.self="onBackdropClick"
  >
    <div
      ref="overlayBox"
      data-test-id="prototype-overlay-frame"
      class="pointer-events-auto absolute overflow-hidden drop-shadow-2xl transition-all duration-200 ease-out"
      :class="[entranceClass, hoveringInteractive ? 'cursor-pointer' : '']"
      :style="{
        left: `${frameBox.left}px`,
        top: `${frameBox.top}px`,
        width: `${frameBox.width}px`,
        height: `${frameBox.height}px`
      }"
      @pointerenter="emit('hoverChange', true)"
      @pointerleave="
        hoveringInteractive = false;
        emit('hoverChange', false)
      "
      @pointermove="onOverlayPointerMove"
      @pointerdown="onOverlayPointerDown"
    >
      <canvas ref="overlayCanvas" class="block size-full" />
    </div>
  </div>
</template>
