<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, useTemplateRef, watchEffect } from 'vue'

import { worldToScreen, type ViewportTransform } from '@open-pencil/core/geometry'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import {
  collectPrototypeConnections,
  showPrototypeFlows,
  type PrototypeConnection
} from '@/app/editor/prototype/interactions'

const { view } = defineProps<{
  view: ViewportTransform
}>()

const store = useEditorStore()
const canvasRef = useTemplateRef<HTMLCanvasElement>('flowsCanvas')
const { width, height } = useElementSize(canvasRef)

const connections = useSceneComputed<PrototypeConnection[]>(() =>
  collectPrototypeConnections(store.graph, store.state.currentPageId)
)

const selectedIds = computed(() => store.state.selectedIds)

const hasSelectedConnection = computed(() => {
  if (selectedIds.value.size === 0) return false
  return connections.value.some(
    (conn) =>
      selectedIds.value.has(conn.sourceNodeId) ||
      selectedIds.value.has(conn.sourceFrameId) ||
      selectedIds.value.has(conn.destinationFrameId)
  )
})

const visible = computed(
  () => connections.value.length > 0 && (showPrototypeFlows.value || hasSelectedConnection.value)
)

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX)
  const size = 9
  ctx.save()
  ctx.translate(toX, toY)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-size, -size * 0.48)
  ctx.lineTo(-size, size * 0.48)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  color: string
): void {
  ctx.save()
  ctx.font = '600 10px system-ui, -apple-system, sans-serif'
  const textWidth = ctx.measureText(label).width
  const padX = 7
  const w = textWidth + padX * 2
  const h = 18
  const r = h / 2
  ctx.beginPath()
  ctx.roundRect(x - w / 2, y - h / 2, w, h, r)
  ctx.fillStyle = color
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x, y + 0.5)
  ctx.restore()
}

function computeAnchors(conn: PrototypeConnection): {
  startWorld: Vector
  endWorld: Vector
  horizontal: boolean
} {
  const s = conn.sourceRect
  const t = conn.targetRect
  const sCenterX = s.x + s.width / 2
  const sCenterY = s.y + s.height / 2
  const dx = t.x + t.width / 2 - sCenterX
  const dy = t.y + t.height / 2 - sCenterY

  if (Math.abs(dx) >= Math.abs(dy)) {
    const endY = Math.min(Math.max(sCenterY, t.y + 24), t.y + t.height - 24)
    return {
      startWorld: dx >= 0 ? { x: s.x + s.width, y: sCenterY } : { x: s.x, y: sCenterY },
      endWorld: dx >= 0 ? { x: t.x, y: endY } : { x: t.x + t.width, y: endY },
      horizontal: true
    }
  }
  const endX = Math.min(Math.max(sCenterX, t.x + 24), t.x + t.width - 24)
  return {
    startWorld: dy >= 0 ? { x: sCenterX, y: s.y + s.height } : { x: sCenterX, y: s.y },
    endWorld: dy >= 0 ? { x: endX, y: t.y } : { x: endX, y: t.y + t.height },
    horizontal: false
  }
}

function drawConnection(
  ctx: CanvasRenderingContext2D,
  conn: PrototypeConnection,
  viewport: ViewportTransform
): void {
  const { startWorld, endWorld, horizontal } = computeAnchors(conn)

  const p0 = worldToScreen(viewport, startWorld)
  const p3 = worldToScreen(viewport, endWorld)
  const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y)
  const curve = Math.max(36, Math.min(160, dist * 0.42))

  let c1x = p0.x
  let c1y = p0.y
  let c2x = p3.x
  let c2y = p3.y

  if (horizontal) {
    const dir = p3.x >= p0.x ? 1 : -1
    c1x = p0.x + dir * curve
    c2x = p3.x - dir * curve
  } else {
    const dir = p3.y >= p0.y ? 1 : -1
    c1y = p0.y + dir * curve
    c2y = p3.y - dir * curve
  }

  const active =
    selectedIds.value.size === 0 ||
    selectedIds.value.has(conn.sourceNodeId) ||
    selectedIds.value.has(conn.sourceFrameId) ||
    selectedIds.value.has(conn.destinationFrameId)

  const color = conn.action === 'OPEN_OVERLAY' ? '#8b5cf6' : '#3b82f6'

  ctx.save()
  ctx.globalAlpha = active ? 0.95 : 0.3
  ctx.strokeStyle = color
  ctx.lineWidth = active ? 2 : 1.5
  ctx.lineCap = 'round'
  if (conn.trigger === 'ON_HOVER') ctx.setLineDash([5, 3.5])

  ctx.beginPath()
  ctx.moveTo(p0.x, p0.y)
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p3.x, p3.y)
  ctx.stroke()

  ctx.setLineDash([])
  drawArrowhead(ctx, c2x, c2y, p3.x, p3.y, color)

  ctx.beginPath()
  ctx.arc(p0.x, p0.y, active ? 4 : 3, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.stroke()

  const tags: string[] = []
  if (conn.trigger === 'ON_HOVER') tags.push('Hover')
  if (conn.action === 'OPEN_OVERLAY') tags.push('Overlay')
  if (active && tags.length > 0) {
    const midX = 0.125 * p0.x + 0.375 * c1x + 0.375 * c2x + 0.125 * p3.x
    const midY = 0.125 * p0.y + 0.375 * c1y + 0.375 * c2y + 0.125 * p3.y
    drawBadge(ctx, midX, midY, tags.join(' · '), color)
  }
  ctx.restore()
}

watchEffect(() => {
  const canvas = canvasRef.value
  const w = Math.floor(width.value)
  const h = Math.floor(height.value)
  if (!canvas || w <= 0 || h <= 0) return

  const dpr = window.devicePixelRatio || 1
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  if (!visible.value) return

  for (const conn of connections.value) {
    drawConnection(ctx, conn, view)
  }
})
</script>

<template>
  <canvas
    ref="flowsCanvas"
    data-test-id="prototype-flows-layer"
    aria-hidden="true"
    class="pointer-events-none absolute inset-0 z-10 size-full"
  />
</template>
