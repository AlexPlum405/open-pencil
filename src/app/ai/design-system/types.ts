export type DesignSystemMode = 'none' | 'preset' | 'design-md'

export interface StyleGuidePreset {
  id: string
  name: string
  tagline: string
  theme: 'light' | 'dark'
  tags: readonly string[]
  /** 4 representative swatch hex values for UI preview: [bg, surface, accent, text]. */
  swatches: readonly [string, string, string, string]
  fonts: {
    heading: string
    body: string
    mono?: string
  }
  tokens: {
    colors: Readonly<Record<string, { light: string; dark: string }>>
    radii: Readonly<Record<string, number>>
    spacing: Readonly<Record<string, number>>
  }
  /** Authoritative Markdown guidance injected into the model context when selected. */
  guidance: string
}

export interface DesignMdColorToken {
  name: string
  light?: string
  dark?: string
  usage?: string
}

export interface DesignMdScalarToken {
  name: string
  value: number
  unit: 'px' | 'rem' | 'em' | 'unitless'
  kind: 'radius' | 'spacing' | 'fontSize' | 'other'
  usage?: string
}

export interface DesignMdSection {
  level: number
  heading: string
  content: string
}

export interface ParsedDesignMd {
  title: string
  summary: string
  colors: DesignMdColorToken[]
  scalars: DesignMdScalarToken[]
  fonts: string[]
  rules: string[]
  sections: DesignMdSection[]
  rawLength: number
}

export type DesignMdSourceKind = 'uploaded' | 'pasted' | 'project' | 'exported'

export interface StoredDesignMd {
  name: string
  sourceKind: DesignMdSourceKind
  sourcePath?: string
  raw: string
  parsed: ParsedDesignMd
  loadedAt: number
}

export interface DocumentDesignSystemState {
  version: 1
  documentKey: string
  mode: DesignSystemMode
  presetId: string | null
  designMd: StoredDesignMd | null
  updatedAt: number
}

export interface DetectedProjectDesignMd {
  path: string
  displayPath: string
}
