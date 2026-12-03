import type { Canvas, Surface } from '@open-pencil/canvaskit'
import type { Effect, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { createDefaultNode } from '@open-pencil/scene-graph/node-defaults'

import { TRANSPARENT } from '#core/constants'

import { applyClippedBlur } from './effects'
import { renderGlassLight, renderGlassRefraction } from './glass/render'
import { navigating } from './renderer/navigation'
import type { RenderLayer } from './renderer/pipeline'
import type { SkiaRenderer } from './renderer/skia'
import { makeTileSurface } from './renderer/tiles/surface-pool'

/**
 * Device scales the warm-up draws at. WebGL builds a program for each kind of step and each blur
 * kernel width the first time it draws one, which stalls that frame; drawing these scales once
 * builds the ones zooming in and out reaches, wide blurs being shrunk to the same kernels.
 */
const WARM_UP_SCALES = [0.25, 0.5, 1, 2, 4] as const
const WARM_UP_SIZE = 128
const BLUR_WARM_UP_SIZE = 96
/**
 * Representative sigmas matching Skia's discrete blur shader buckets:
 * - 2D small-kernel blur: r=1 (kMaxLoopLimit=3, sigma=0.3), r=2 (kMaxLoopLimit=7, sigma=0.6)
 * - 1D linear-sampled separable blur: even loop-limit buckets k=2, 4, 6, 8 (sigmas 1.0..4.5)
 */
const BLUR_BUCKET_SIGMAS = [0.3, 0.6, 1.0, 2.0, 3.2, 4.5] as const
/** Wide sigma exercised on the final image-blur step to warm Skia's downsampled rescale path. */
const BLUR_DOWNSAMPLED_SIGMA = 8

/** Whether any layer on the page has a visible progressive blur or glass effect. */
function pageHasHeavyEffect(graph: SceneGraph, pageId: string): boolean {
  const stack = [...graph.getChildren(pageId)]
  while (stack.length > 0) {
    const node = stack.pop()
    if (!node) continue
    if (
      node.effects.some(
        (effect) => effect.visible && (Boolean(effect.progressive) || effect.type === 'GLASS')
      )
    ) {
      return true
    }
    for (const child of graph.getChildren(node.id)) stack.push(child)
  }
  return false
}

/** Classifies whether the page uses mask-blurred shadows and/or RGBA image-filter blurs. */
function scanBlurShadowEffects(
  graph: SceneGraph,
  pageId: string
): { mask: boolean; image: boolean } {
  let mask = false
  let image = false
  const stack = [...graph.getChildren(pageId)]
  while (stack.length > 0 && (!mask || !image)) {
    const node = stack.pop()
    if (!node) continue
    for (const effect of node.effects) {
      if (!effect.visible) continue
      if (effect.type === 'DROP_SHADOW' || effect.type === 'INNER_SHADOW') mask = true
      if (
        effect.type === 'INNER_SHADOW' ||
        effect.type === 'BACKGROUND_BLUR' ||
        effect.type === 'LAYER_BLUR' ||
        effect.type === 'FOREGROUND_BLUR'
      ) {
        image = true
      }
    }
    for (const child of graph.getChildren(node.id)) stack.push(child)
  }
  return { mask, image }
}

/**
 * A layer for the warm-up to draw. Programs do not depend on size, so it is small: a glass
 * outline's geometry map covers the whole layer at each scale.
 */
function warmUpLayer(type: SceneNode['type'], effects: Effect[], size = 96): SceneNode {
  // One id per kind, so the renderer's caches keep a single entry for each.
  return createDefaultNode(() => `effect-warm-up:${type}`, type, {
    width: size,
    height: size,
    effects
  })
}

function blurEffect(type: Effect['type'], radius: number, progressive: boolean): Effect {
  return {
    type,
    color: { ...TRANSPARENT },
    offset: { x: 0, y: 0 },
    radius,
    spread: 0,
    visible: true,
    ...(progressive
      ? {
          progressive: {
            startRadius: 0,
            startOffset: { x: 0.5, y: 0 },
            endOffset: { x: 0.5, y: 1 }
          }
        }
      : {})
  }
}

/** Draws each effect worth warming once at every warm-up scale. */
function drawWarmUp(r: SkiaRenderer, canvas: Canvas): void {
  const background = warmUpLayer('RECTANGLE', [blurEffect('BACKGROUND_BLUR', 40, true)])
  const layer = blurEffect('LAYER_BLUR', 40, true)
  const glass: Effect = {
    ...blurEffect('GLASS', 4, false),
    glass: { refraction: 0.8, depth: 20, lightAngle: -45, lightIntensity: 0.5, dispersion: 0.5 }
  }
  const glassBox = warmUpLayer('RECTANGLE', [glass], 16)
  const glassStar = warmUpLayer('STAR', [glass], 16)
  for (const scale of WARM_UP_SCALES) {
    canvas.save()
    canvas.scale(scale, scale)
    applyClippedBlur(r, canvas, background, background.effects[0])
    r.effectLayerPaint.setImageFilter(r.getCachedLayerBlur(layer, 96, 96, null))
    canvas.saveLayer(r.effectLayerPaint, r.ck.LTRBRect(0, 0, 96, 96))
    r.effectLayerPaint.setImageFilter(null)
    canvas.drawRect(r.ck.LTRBRect(0, 0, 96, 96), r.auxFill)
    canvas.restore()
    for (const node of [glassBox, glassStar]) {
      renderGlassRefraction(r, canvas, node, glass, null)
      renderGlassLight(r, canvas, node, glass, null)
    }
    canvas.restore()
  }
}

function trianglePath(
  ck: SkiaRenderer['ck'],
  left: number,
  top: number,
  right: number,
  bottom: number
) {
  const builder = new ck.PathBuilder()
  builder.moveTo((left + right) / 2, top)
  builder.lineTo(right, bottom)
  builder.lineTo(left, bottom)
  builder.close()
  return builder.detachAndDelete()
}

/**
 * Draws one A8 mask-blur bucket across wide, tall, and square shapes so Skia compiles the
 * analytical, 9-patch, unclamped, X-clamped, and Y-clamped blur variants for `sigma`.
 */
function drawMaskBlurStep(
  r: SkiaRenderer,
  canvas: Canvas,
  sigma: number,
  includeDropShadowFilter: boolean
): void {
  const ck = r.ck
  const square = ck.LTRBRect(16, 16, 48, 48)
  const wide = ck.LTRBRect(16, 16, 57, 43)
  const tall = ck.LTRBRect(16, 16, 43, 57)
  const widePath = trianglePath(ck, 16, 16, 57, 43)
  const tallPath = trianglePath(ck, 16, 16, 43, 57)
  const maskFilter = ck.MaskFilter.MakeBlur(ck.BlurStyle.Normal, sigma, true) as ReturnType<
    typeof ck.MaskFilter.MakeBlur
  > | null
  r.auxFill.setColorComponents(0, 0, 0, 0.4)
  try {
    if (maskFilter) {
      r.auxFill.setMaskFilter(maskFilter)
      canvas.drawRect(square, r.auxFill)
      canvas.drawOval(square, r.auxFill)
      canvas.drawRRect(ck.RRectXY(wide, 5, 5), r.auxFill)
      canvas.drawRRect(ck.RRectXY(tall, 5, 5), r.auxFill)
      canvas.drawPath(widePath, r.auxFill)
      canvas.drawPath(tallPath, r.auxFill)
      r.auxFill.setMaskFilter(null)
    }
    if (includeDropShadowFilter) {
      const ds = ck.ImageFilter.MakeDropShadowOnly(
        0,
        2,
        sigma,
        sigma,
        ck.Color4f(0, 0, 0, 0.4),
        null
      )
      try {
        r.effectLayerPaint.setImageFilter(ds)
        canvas.saveLayer(r.effectLayerPaint, wide)
        r.effectLayerPaint.setImageFilter(null)
        canvas.drawRect(wide, r.auxFill)
        canvas.restore()
      } finally {
        r.effectLayerPaint.setImageFilter(null)
        ds.delete()
      }
    }
  } finally {
    r.auxFill.setMaskFilter(null)
    r.effectLayerPaint.setImageFilter(null)
    maskFilter?.delete()
    widePath.delete()
    tallPath.delete()
  }
}

function drawBlurredLayer(
  r: SkiaRenderer,
  canvas: Canvas,
  sigma: number,
  tileMode: SkiaRenderer['ck']['TileMode']['Clamp'],
  rects: readonly Float32Array[]
): void {
  const filter = r.ck.ImageFilter.MakeBlur(sigma, sigma, tileMode, null)
  try {
    for (const rect of rects) {
      r.effectLayerPaint.setImageFilter(filter)
      canvas.saveLayer(r.effectLayerPaint, rect)
      r.effectLayerPaint.setImageFilter(null)
      canvas.drawRect(rect, r.auxFill)
      canvas.restore()
    }
  } finally {
    r.effectLayerPaint.setImageFilter(null)
    filter.delete()
  }
}

/** Draws one RGBA image-filter blur bucket across non-power-of-two wide and tall bounds. */
function drawImageBlurStep(
  r: SkiaRenderer,
  canvas: Canvas,
  sigma: number,
  includeDownsampled: boolean
): void {
  const ck = r.ck
  const rects = [ck.LTRBRect(16, 16, 57, 43), ck.LTRBRect(16, 16, 43, 57)]
  r.auxFill.setColorComponents(0.4, 0.4, 0.4, 0.6)
  for (const tileMode of [ck.TileMode.Clamp, ck.TileMode.Decal]) {
    drawBlurredLayer(r, canvas, sigma, tileMode, rects)
    if (includeDownsampled) {
      drawBlurredLayer(r, canvas, BLUR_DOWNSAMPLED_SIGMA, tileMode, [rects[0]])
    }
  }
}

function withWarmUpSurface(
  r: SkiaRenderer,
  size: number,
  draw: (canvas: Canvas) => void
): 'ok' | 'failed' {
  let surface: Surface | null = null
  try {
    surface = makeTileSurface(r, size)
    if (!surface) return 'failed'
    draw(surface.getCanvas())
    surface.flush()
    return 'ok'
  } catch {
    r.effectLayerPaint.setImageFilter(null)
    r.auxFill.setMaskFilter(null)
    return 'failed'
  } finally {
    surface?.dispose()
  }
}

/**
 * Draws a progressive background blur, a progressive layer blur, and glass over a rectangle and
 * a star off screen at several scales, so the first zoom over such layers does not stall
 * while WebGL builds their programs. Once per canvas that draws the scene, after a page that uses
 * them settles.
 */
export function warmUpEffectPrograms(
  r: SkiaRenderer,
  graph: SceneGraph,
  renderLayer: RenderLayer,
  sceneVersion: number,
  editing = false
): void {
  // Only once what is visible is drawn, with the view at rest and no edit under way: building
  // the programs would stall a drag, and the frame after the edit ends tries again.
  if (renderLayer === 'overlays' || editing) return
  if (r.effectProgramsWarm || r.tiledScenePending || r.tiledSceneBackgroundPending) return
  const pageId = r.pageId
  if (!pageId || navigating(r.navigationPhase) || r.effectWarmUpFailedPage === pageId) return
  // A page found without such effects is scanned again only once the document changes.
  if (r.effectWarmUpScan?.pageId === pageId && r.effectWarmUpScan.sceneVersion === sceneVersion) {
    return
  }
  r.effectWarmUpScan = { pageId, sceneVersion }
  if (!pageHasHeavyEffect(graph, pageId)) return
  // Without the surface, or if making it or a draw fails, the page is not tried again, so a
  // failure is not retried every idle frame; another page that needs warming tries again, and
  // the programs are built when the canvas first draws them either way.
  if (withWarmUpSurface(r, WARM_UP_SIZE, (canvas) => drawWarmUp(r, canvas)) === 'ok') {
    r.effectProgramsWarm = true
  } else {
    r.effectWarmUpFailedPage = pageId
  }
}

function blurShadowScanOf(
  r: SkiaRenderer,
  graph: SceneGraph,
  pageId: string,
  sceneVersion: number
) {
  const existing = r.blurWarmUpScan
  if (existing?.pageId === pageId && existing.sceneVersion === sceneVersion) {
    return existing
  }
  const detected = scanBlurShadowEffects(graph, pageId)
  const scan = { pageId, sceneVersion, mask: detected.mask, image: detected.image }
  r.blurWarmUpScan = scan
  return scan
}

function nextBlurWarmUpTrack(
  r: SkiaRenderer,
  scan: { mask: boolean; image: boolean }
): 'mask' | 'image' | null {
  if (scan.mask && r.blurWarmUpState.maskStep < BLUR_BUCKET_SIGMAS.length) return 'mask'
  if (scan.image && r.blurWarmUpState.imageStep < BLUR_BUCKET_SIGMAS.length) return 'image'
  return null
}

function canRunBlurWarmUp(
  r: SkiaRenderer,
  renderLayer: RenderLayer,
  editing: boolean
): string | null {
  if (renderLayer === 'overlays' || editing) return null
  const pageId = r.pageId
  if (
    !pageId ||
    navigating(r.navigationPhase) ||
    r.tiledScenePending ||
    r.tiledSceneBackgroundPending ||
    r.blurWarmUpFailedPage === pageId
  ) {
    r.blurWarmUpPending = false
    return null
  }
  return pageId
}

/**
 * Incrementally warms Skia's A8 mask-blur (shadows) and RGBA image-filter blur shader buckets,
 * one bucket per settled idle frame, pausing immediately whenever navigation or editing begins.
 * Spreads WebGL/Metal shader compilation across idle frames so neither page load nor mid-zoom
 * tiles suffer synchronous multi-hundred-millisecond `surface.flush()` stalls.
 */
export function warmUpBlurShadowPrograms(
  r: SkiaRenderer,
  graph: SceneGraph,
  renderLayer: RenderLayer,
  sceneVersion: number,
  editing = false
): void {
  const pageId = canRunBlurWarmUp(r, renderLayer, editing)
  if (!pageId) return
  const scan = blurShadowScanOf(r, graph, pageId, sceneVersion)
  const track = nextBlurWarmUpTrack(r, scan)
  if (!track) {
    r.blurWarmUpPending = false
    if (scan.mask || scan.image) r.blurProgramsWarm = true
    return
  }
  const result = withWarmUpSurface(r, BLUR_WARM_UP_SIZE, (canvas) => {
    if (track === 'mask') {
      const step = r.blurWarmUpState.maskStep
      drawMaskBlurStep(r, canvas, BLUR_BUCKET_SIGMAS[step], step === 0)
    } else {
      const step = r.blurWarmUpState.imageStep
      drawImageBlurStep(r, canvas, BLUR_BUCKET_SIGMAS[step], step === BLUR_BUCKET_SIGMAS.length - 1)
    }
  })
  if (result === 'failed') {
    r.blurWarmUpFailedPage = pageId
    r.blurWarmUpPending = false
    return
  }
  if (track === 'mask') r.blurWarmUpState.maskStep++
  else r.blurWarmUpState.imageStep++
  r.blurWarmUpPending = nextBlurWarmUpTrack(r, scan) !== null
  if (!r.blurWarmUpPending) r.blurProgramsWarm = true
}
