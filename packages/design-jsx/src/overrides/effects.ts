import type { ColorProfile, Effect, SceneNode } from '@open-pencil/scene-graph'
import { parseColor } from '@open-pencil/scene-graph/color'
import { TRANSPARENT } from '@open-pencil/scene-graph/constants'
import { parseCSSShadows } from '@open-pencil/scene-graph/css'
import type { ShaderPaint } from '@open-pencil/scene-graph/shaders'

import { isShaderEffectValue } from '../helpers/effects'
import { withLayerShaders } from './shaders'

function isEffect(value: unknown): value is Effect {
  return (
    value !== null &&
    typeof value === 'object' &&
    'type' in value &&
    'radius' in value &&
    'visible' in value
  )
}

function normalizeEffectColor(color: unknown, profile: ColorProfile) {
  if (typeof color === 'string') return parseColor(color, profile)
  if (color && typeof color === 'object' && 'r' in color && 'g' in color && 'b' in color) {
    const rec = color as { r: unknown; g: unknown; b: unknown; a?: unknown }
    return {
      r: Number(rec.r) || 0,
      g: Number(rec.g) || 0,
      b: Number(rec.b) || 0,
      a: typeof rec.a === 'number' ? rec.a : 1
    }
  }
  return { ...TRANSPARENT }
}

function normalizeEffect(
  effect: Partial<Effect> & Pick<Effect, 'type' | 'radius' | 'visible'>,
  profile: ColorProfile
): Effect {
  return {
    ...effect,
    color: normalizeEffectColor(effect.color, profile),
    offset: effect.offset ?? { x: 0, y: 0 },
    spread: effect.spread ?? 0
  }
}

/** `effects` takes structured effects; `shadow` appends its shadows and `blur` a layer blur. */
export function applyEffectOverrides(
  props: Record<string, unknown>,
  o: Partial<SceneNode>,
  profile: ColorProfile
): void {
  if (Array.isArray(props.effects)) {
    const shaders: ShaderPaint[] = []
    const effects = props.effects.filter(isEffect).map((value) => {
      if (!isShaderEffectValue(value)) return normalizeEffect(structuredClone(value), profile)
      // A Shader effect's preset goes into the layer's plugin data, where its frame's entry is.
      const { shaderPreset, ...effect } = value
      if (effect.shader) shaders.push({ image: effect.shader.image, preset: shaderPreset })
      return normalizeEffect(structuredClone(effect), profile)
    })
    if (effects.length > 0) o.effects = effects
    if (shaders.length > 0) o.pluginData = withLayerShaders(o, shaders)
  }

  // A CSS shadow list, as `box-shadow` takes it.
  const shadows = typeof props.shadow === 'string' ? parseCSSShadows(props.shadow, profile) : []
  if (shadows.length > 0) o.effects = [...(o.effects ?? []), ...shadows]

  if (typeof props.blur === 'number') {
    o.effects = [
      ...(o.effects ?? []),
      {
        type: 'LAYER_BLUR',
        radius: props.blur,
        visible: true,
        color: { ...TRANSPARENT },
        offset: { x: 0, y: 0 },
        spread: 0
      }
    ]
  }
}
