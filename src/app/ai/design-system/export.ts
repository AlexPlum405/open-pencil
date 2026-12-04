import type { SceneGraph, VariableValue } from '@open-pencil/scene-graph'
import { colorToSRGBHex } from '@open-pencil/scene-graph/color'
import type { Color } from '@open-pencil/scene-graph/primitives'

import { extractDesignFingerprint } from '@/app/ai/memory/extract'

function isColorObject(value: VariableValue | undefined): value is Color {
  return typeof value === 'object' && 'r' in value && 'g' in value && 'b' in value
}

function formatVariableValue(
  value: VariableValue | undefined,
  colorSpace: SceneGraph['documentColorSpace']
): string {
  if (value === undefined) return '—'
  if (isColorObject(value)) return colorToSRGBHex(value, colorSpace).toLowerCase()
  if (typeof value === 'number') return `${Math.round(value * 100) / 100}px`
  if (typeof value === 'boolean') return String(value)
  if (typeof value === 'string') return value
  return '—'
}

/**
 * Generates a clean, editable `DESIGN.md` snapshot from the live canvas (combining defined
 * Variables collections with measured colors, fonts, radii, and spacing on `pageId`).
 */
export function exportDocumentToDesignMd(
  graph: SceneGraph,
  pageId: string,
  documentName: string
): string {
  const title = documentName.replace(/\.(fig|pen|jam)$/i, '').trim() || 'Untitled Design'
  const fp = extractDesignFingerprint(graph, pageId)
  const collections = graph.getLiveCollections()
  const lines: string[] = [
    `# DESIGN.md — ${title}`,
    '',
    '> Exported from OpenPencil canvas tokens and measured layer styles.',
    ''
  ]

  if (collections.length > 0) {
    lines.push('## Color & Scalar Variables', '')
    for (const collection of collections) {
      const vars = graph.getVariablesForCollection(collection.id)
      if (vars.length === 0) continue
      lines.push(`### ${collection.name}`, '')
      const modeHeaders = collection.modes.map((m) => m.name)
      lines.push(`| Token | ${modeHeaders.join(' | ')} | Type |`)
      lines.push(`|---|${modeHeaders.map(() => '---').join('|')}|---|`)
      for (const variable of vars) {
        const vals = collection.modes.map(
          (mode) =>
            `\`${formatVariableValue(variable.valuesByMode[mode.modeId], graph.documentColorSpace)}\``
        )
        lines.push(`| \`${variable.name}\` | ${vals.join(' | ')} | ${variable.type} |`)
      }
      lines.push('')
    }
  }

  if (fp.colors.length > 0) {
    lines.push('## Measured Canvas Palette', '', '| Token | Value | Usage |', '|---|---|---|')
    fp.colors.forEach((hex, index) => {
      lines.push(`| Palette ${index + 1} | \`${hex}\` | Detected on canvas |`)
    })
    lines.push('')
  }

  if (fp.fonts.length > 0 || fp.fontSizes.length > 0) {
    lines.push('## Typography', '')
    if (fp.fonts.length > 0) lines.push(`- **Font Families**: ${fp.fonts.join(', ')}`)
    if (fp.fontSizes.length > 0) {
      lines.push(`- **Observed Type Scale**: ${fp.fontSizes.map((s) => `${s}px`).join(' / ')}`)
    }
    lines.push('')
  }

  if (fp.radii.length > 0 || fp.spacings.length > 0) {
    lines.push('## Geometry & Spacing', '')
    if (fp.radii.length > 0) {
      lines.push(`- **Corner Radii**: ${fp.radii.map((r) => `${r}px`).join(', ')}`)
    }
    if (fp.spacings.length > 0) {
      lines.push(`- **Spacing Steps**: ${fp.spacings.map((s) => `${s}px`).join(', ')}`)
    }
    lines.push('')
  }

  return lines.join('\n').trim() + '\n'
}

/** Triggers a browser download of a `DESIGN.md` document without touching DOM inside Vue SFCs. */
export function downloadDesignMdFile(content: string, filename = 'DESIGN.md'): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
