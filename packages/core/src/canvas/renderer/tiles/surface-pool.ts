import type { ImageInfo, Surface } from '@open-pencil/canvaskit'
import type { ColorProfile } from '@open-pencil/scene-graph'

import { documentImageInfo } from '#core/canvas/renderer/colors'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'

import { TILE_DEVICE_SIZE } from './geometry'

/** Oversized backdrop-margin surfaces round up to this step so nearby margins reuse one FBO. */
const OVERSIZED_BUCKET_PX = 128
/** Bounded count of oversized backdrop-margin surfaces kept pooled to avoid unbounded GPU RAM. */
const MAX_OVERSIZED_SURFACES = 2

/**
 * An offscreen surface on the renderer's own backend, or null when it cannot make one, such as a
 * half-float surface on a WebGL context without float color buffers. CanvasKit returns null for
 * that since open-pencil/skia@1b658c75d3 and threw before, so a throw counts as null too.
 */
export function makeOffscreenSurface(renderer: SkiaRenderer, info: ImageInfo): Surface | null {
  try {
    return renderer.surface.makeSurface(info)
  } catch {
    return null
  }
}

/**
 * A square surface `size` device pixels across, like the ones tiles render on, in the document's
 * color space, so the document's colors blend there as on the screen.
 */
export function makeTileSurface(renderer: SkiaRenderer, size: number): Surface | null {
  return makeOffscreenSurface(
    renderer,
    documentImageInfo(renderer.ck, renderer.documentColorSpace, size, size)
  )
}

function pooledTileSize(size: number): number {
  if (size <= TILE_DEVICE_SIZE) return TILE_DEVICE_SIZE
  return Math.ceil(size / OVERSIZED_BUCKET_PX) * OVERSIZED_BUCKET_PX
}

export class TileSurfacePool {
  private readonly available: Surface[] = []
  private readonly oversized: Array<{ size: number; surface: Surface }> = []
  private space: ColorProfile = 'srgb'

  acquire(renderer: SkiaRenderer, minSize = TILE_DEVICE_SIZE): Surface | null {
    // Surfaces of another document color space would convert what tiles draw into it.
    if (renderer.documentColorSpace !== this.space) {
      this.clear()
      this.space = renderer.documentColorSpace
    }
    const targetSize = pooledTileSize(minSize)
    if (targetSize === TILE_DEVICE_SIZE) {
      return this.available.pop() ?? makeTileSurface(renderer, TILE_DEVICE_SIZE)
    }
    // Reuse the smallest pooled oversized surface that fits `minSize` to avoid FBO churn.
    let bestIndex = -1
    let bestSize = Number.POSITIVE_INFINITY
    for (let index = 0; index < this.oversized.length; index++) {
      const entry = this.oversized[index]
      if (entry.size >= minSize && entry.size < bestSize) {
        bestIndex = index
        bestSize = entry.size
      }
    }
    if (bestIndex >= 0) {
      const [reused] = this.oversized.splice(bestIndex, 1)
      return reused.surface
    }
    return makeTileSurface(renderer, targetSize)
  }

  release(surface: Surface): void {
    const size = surface.width()
    if (size === TILE_DEVICE_SIZE) {
      this.available.push(surface)
      return
    }
    this.oversized.push({ size, surface })
    while (this.oversized.length > MAX_OVERSIZED_SURFACES) {
      this.oversized.shift()?.surface.dispose()
    }
  }

  clear(): void {
    for (const surface of this.available) surface.dispose()
    this.available.length = 0
    for (const entry of this.oversized) entry.surface.dispose()
    this.oversized.length = 0
  }

  size(): number {
    return this.available.length + this.oversized.length
  }
}
