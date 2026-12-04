import type {
  DesignMdColorToken,
  DesignMdScalarToken,
  DesignMdSection,
  ParsedDesignMd
} from './types'

const MAX_COLORS = 48
const MAX_SCALARS = 32
const MAX_FONTS = 8
const MAX_RULES = 14

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const INLINE_HEX_RE = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})\b/gi
const CSS_VAR_RE = /--([a-z0-9_-]+)\s*:\s*([^;}\n`]+)/gi
const PIXEL_RE = /\b(\d+(?:\.\d+)?)\s*px\b/i
const REM_RE = /\b(\d+(?:\.\d+)?)\s*rem\b/i

/** Normalizes 3/4/6/8-digit hex strings to canonical lowercase `#rrggbb` or `#rrggbbaa`. */
export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim().replace(/^`|`$/g, '')
  if (!HEX_RE.test(trimmed)) return null
  const hex = trimmed.slice(1).toLowerCase()
  if (hex.length === 3) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`
  }
  if (hex.length === 4) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
  }
  return `#${hex}`
}

function cleanCell(raw: string): string {
  return raw.replace(/`+/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
}

function normalizeTokenName(raw: string): string {
  return cleanCell(raw)
    .replace(/^--+/, '')
    .replace(/^(?:color|bg|fg|text)-/, (prefix) => prefix)
    .replace(/[^a-zA-Z0-9/_ -]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractFirstHex(text: string): string | null {
  const cleaned = cleanCell(text)
  const direct = normalizeHexColor(cleaned)
  if (direct) return direct
  const matches = cleaned.match(INLINE_HEX_RE)
  return matches?.[0] ? normalizeHexColor(matches[0]) : null
}

function splitMarkdownTableRow(line: string): string[] | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return null
  const cells = trimmed
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim())
  return cells.length >= 2 ? cells : null
}

function isSeparatorRow(cells: readonly string[]): boolean {
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell.replace(/\s+/g, '')))
}

function classifyScalarKind(name: string, heading: string): DesignMdScalarToken['kind'] {
  const combined = `${name} ${heading}`.toLowerCase()
  if (/radius|rounded|corner|圆角/.test(combined)) return 'radius'
  if (/space|spacing|gap|padding|margin|间距|留白/.test(combined)) return 'spacing'
  if (/font-?size|type|text|heading|字号|字体/.test(combined)) return 'fontSize'
  return 'other'
}

function parseNumericToken(
  raw: string
): { value: number; unit: DesignMdScalarToken['unit'] } | null {
  const cleaned = cleanCell(raw)
  const px = PIXEL_RE.exec(cleaned)
  if (px) {
    const value = Number.parseFloat(px[1])
    if (Number.isFinite(value) && value >= 0 && value <= 2000) return { value, unit: 'px' }
  }
  const rem = REM_RE.exec(cleaned)
  if (rem) {
    const value = Number.parseFloat(rem[1])
    if (Number.isFinite(value) && value >= 0 && value <= 128)
      return { value: value * 16, unit: 'px' }
  }
  return null
}

function parseSections(raw: string): {
  title: string
  summary: string
  sections: DesignMdSection[]
} {
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  let title = 'DESIGN.md'
  const introLines: string[] = []
  const sections: DesignMdSection[] = []
  let current: DesignMdSection | null = null
  let inFence = false

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inFence = !inFence
      if (current) current.content += `${line}\n`
      continue
    }
    if (!inFence) {
      const heading = /^(#{1,4})\s+(.+)$/.exec(line.trim())
      if (heading) {
        const level = heading[1].length
        const text = heading[2].trim()
        if (level === 1 && title === 'DESIGN.md') {
          title = text.replace(/^DESIGN\.md\s*[—–:-]?\s*/i, '').trim() || text
          continue
        }
        current = { level, heading: text, content: '' }
        sections.push(current)
        continue
      }
    }
    if (current) current.content += `${line}\n`
    else if (line.trim() && !line.trim().startsWith('---')) introLines.push(line.trim())
  }

  for (const section of sections) section.content = section.content.trim()
  const summarySource =
    introLines.join(' ').replace(/^>\s*/gm, '').trim() ||
    sections[0]?.content.split('\n').find((line) => line.trim() && !line.startsWith('|')) ||
    ''

  return {
    title,
    summary: summarySource.replace(/\s+/g, ' ').slice(0, 260),
    sections
  }
}

interface TableColumnRoles {
  nameCol: number
  darkCol: number
  lightCol: number
  valueCol: number
  usageCol: number
}

function detectTableColumns(headers: readonly string[]): TableColumnRoles {
  const lower = headers.map((h) => cleanCell(h).toLowerCase())
  const find = (re: RegExp) => lower.findIndex((h) => re.test(h))
  const nameCol = Math.max(0, find(/token|name|role|level|变量|名称|角色|层级/))
  const darkCol = find(/\bdark\b|深色|暗色/)
  const lightCol = find(/\blight\b|浅色|亮色/)
  const valueCol = find(/\bvalue\b|\bhex\b|\bsize\b|\bcolor\b|数值|色值|字号|大小/)
  const usageCol = find(/usage|purpose|notes?|description|用途|说明|场景/)
  return { nameCol, darkCol, lightCol, valueCol, usageCol }
}

function recordDualThemeColor(
  row: readonly string[],
  cols: TableColumnRoles,
  name: string,
  usage: string | undefined,
  colors: Map<string, DesignMdColorToken>
): boolean {
  if (cols.darkCol === -1 && cols.lightCol === -1) return false
  const dark = cols.darkCol !== -1 ? extractFirstHex(row[cols.darkCol] ?? '') : null
  const light = cols.lightCol !== -1 ? extractFirstHex(row[cols.lightCol] ?? '') : null
  if ((!dark && !light) || colors.size >= MAX_COLORS) return false
  const key = name.toLowerCase()
  const existing = colors.get(key)
  colors.set(key, {
    name,
    dark: dark ?? existing?.dark,
    light: light ?? existing?.light,
    usage: usage || existing?.usage
  })
  return true
}

function recordSingleValueRow(
  valCell: string,
  heading: string,
  headingIsDark: boolean,
  name: string,
  usage: string | undefined,
  colors: Map<string, DesignMdColorToken>,
  scalars: Map<string, DesignMdScalarToken>
): void {
  const hex = extractFirstHex(valCell)
  if (hex && colors.size < MAX_COLORS) {
    const key = name.toLowerCase()
    const existing = colors.get(key)
    colors.set(key, {
      name,
      dark: headingIsDark ? hex : existing?.dark,
      light: headingIsDark ? existing?.light : hex,
      usage: usage || existing?.usage
    })
    return
  }
  const numeric = parseNumericToken(valCell)
  if (!numeric || scalars.size >= MAX_SCALARS) return
  const key = name.toLowerCase()
  if (!scalars.has(key)) {
    scalars.set(key, {
      name,
      value: numeric.value,
      unit: numeric.unit,
      kind: classifyScalarKind(name, heading),
      usage
    })
  }
}

function extractTokensFromTable(
  lines: readonly string[],
  heading: string,
  colors: Map<string, DesignMdColorToken>,
  scalars: Map<string, DesignMdScalarToken>
): void {
  if (lines.length < 3) return
  const headers = splitMarkdownTableRow(lines[0])
  const divider = splitMarkdownTableRow(lines[1])
  if (!headers || !divider || !isSeparatorRow(divider)) return
  const cols = detectTableColumns(headers)
  const headingIsDark = /dark|深色|暗黑/i.test(heading)
  const valueIdx = cols.valueCol !== -1 ? cols.valueCol : 1

  for (let i = 2; i < lines.length; i++) {
    const row = splitMarkdownTableRow(lines[i])
    if (!row) continue
    const name = normalizeTokenName(row[cols.nameCol] ?? '')
    if (!name || name.length > 64) continue
    const usage = cols.usageCol !== -1 ? cleanCell(row[cols.usageCol] ?? '') : undefined
    if (recordDualThemeColor(row, cols, name, usage, colors)) continue
    recordSingleValueRow(row[valueIdx] ?? '', heading, headingIsDark, name, usage, colors, scalars)
  }
}

function extractCSSVars(
  raw: string,
  colors: Map<string, DesignMdColorToken>,
  scalars: Map<string, DesignMdScalarToken>
): void {
  for (const match of raw.matchAll(CSS_VAR_RE)) {
    const name = match[1].trim()
    const val = match[2].trim()
    const hex = extractFirstHex(val)
    if (hex && colors.size < MAX_COLORS && !colors.has(name.toLowerCase())) {
      colors.set(name.toLowerCase(), { name, light: hex, dark: hex })
      continue
    }
    const numeric = parseNumericToken(val)
    if (numeric && scalars.size < MAX_SCALARS && !scalars.has(name.toLowerCase())) {
      scalars.set(name.toLowerCase(), {
        name,
        value: numeric.value,
        unit: numeric.unit,
        kind: classifyScalarKind(name, '')
      })
    }
  }
}

function extractFonts(raw: string): string[] {
  const found: string[] = []
  const push = (candidate: string) => {
    const cleaned = candidate.replace(/["'`]/g, '').trim()
    if (!cleaned || cleaned.length > 40) return
    if (
      /^(sans-serif|serif|monospace|system-ui|ui-sans-serif|ui-monospace|inherit|var\()/i.test(
        cleaned
      )
    ) {
      return
    }
    if (
      !found.some((item) => item.toLowerCase() === cleaned.toLowerCase()) &&
      found.length < MAX_FONTS
    ) {
      found.push(cleaned)
    }
  }

  for (const match of raw.matchAll(/font-family\s*:\s*([^;\n`]+)/gi)) {
    for (const part of match[1].split(',')) push(part)
  }
  const wellKnown = [
    'Inter Variable',
    'Inter',
    'Geist Mono',
    'Geist',
    'SF Pro Display',
    'SF Pro Text',
    'SF Pro',
    'IBM Plex Sans',
    'IBM Plex Mono',
    'JetBrains Mono',
    'Plus Jakarta Sans',
    'Instrument Serif',
    'Newsreader',
    'Playfair Display',
    'DM Sans',
    'Space Grotesk',
    'Manrope',
    'Noto Sans SC',
    'PingFang SC'
  ]
  for (const font of wellKnown) {
    if (raw.includes(font)) push(font)
  }
  return found
}

function extractRules(sections: readonly DesignMdSection[]): string[] {
  const rules: string[] = []
  const pushRule = (text: string) => {
    const cleaned = cleanCell(text)
      .replace(/^[-*•]\s*/, '')
      .replace(/^\d+\.\s*/, '')
      .trim()
    if (cleaned.length < 8 || cleaned.length > 180) return
    if (rules.length < MAX_RULES && !rules.includes(cleaned)) rules.push(cleaned)
  }

  for (const section of sections) {
    const isRuleSection =
      /rule|anti-?pattern|don't|never|avoid|guideline|铁律|违反|禁忌|原则|使用说明/i.test(
        section.heading
      )
    const lines = section.content.split('\n')
    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed.startsWith('>')) {
        const quote = trimmed.replace(/^>\s*/, '')
        if (/铁律|核心哲学|rule|never|always|must/i.test(quote)) pushRule(quote)
      }
      if (!isRuleSection) continue
      if (/^[-*]\s+/.test(trimmed)) {
        pushRule(trimmed)
      } else {
        const cells = splitMarkdownTableRow(trimmed)
        if (cells && !isSeparatorRow(cells) && /^\d+$/.test(cleanCell(cells[0]))) {
          const ruleText = cleanCell(cells[1] ?? '')
          const reason = cleanCell(cells[2] ?? '')
          pushRule(reason ? `${ruleText} (${reason})` : ruleText)
        }
      }
    }
  }
  return rules
}

/**
 * Parses a `DESIGN.md` document (single- or dual-theme tables, CSS vars, font cues, rules, and
 * sections) into a structured object ready for both UI preview, Variable sync, and prompt budgeting.
 */
export function parseDesignMd(raw: string): ParsedDesignMd {
  const { title, summary, sections } = parseSections(raw)
  const colors = new Map<string, DesignMdColorToken>()
  const scalars = new Map<string, DesignMdScalarToken>()

  for (const section of sections) {
    const lines = section.content.split('\n')
    let i = 0
    while (i < lines.length) {
      if (lines[i].trim().startsWith('|')) {
        const tableLines: string[] = []
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i])
          i++
        }
        extractTokensFromTable(tableLines, section.heading, colors, scalars)
      } else {
        i++
      }
    }
  }

  extractCSSVars(raw, colors, scalars)

  return {
    title,
    summary,
    colors: [...colors.values()],
    scalars: [...scalars.values()],
    fonts: extractFonts(raw),
    rules: extractRules(sections),
    sections,
    rawLength: raw.length
  }
}

/**
 * Produces a token-budgeted Markdown briefing from a parsed `DESIGN.md` (safe even for 60KB+
 * brand specifications) so the model receives authoritative tokens and guardrails without blowing
 * up the context window.
 */
export function buildDesignMdPromptSummary(
  parsed: ParsedDesignMd,
  raw: string,
  maxChars = 6000
): string {
  if (raw.trim().length <= maxChars) {
    return raw.trim()
  }

  const chunks: string[] = [`# Active DESIGN.md: ${parsed.title}`]
  if (parsed.summary) chunks.push(parsed.summary)

  if (parsed.rules.length > 0) {
    chunks.push(`## Non-Negotiable Rules\n${parsed.rules.map((r) => `- ${r}`).join('\n')}`)
  }

  if (parsed.fonts.length > 0) {
    chunks.push(`## Typography Families\n${parsed.fonts.join(', ')}`)
  }

  if (parsed.colors.length > 0) {
    const rows = parsed.colors.slice(0, 28).map((token) => {
      const dark = token.dark ?? '—'
      const light = token.light ?? '—'
      const usage = token.usage ? ` | ${token.usage.slice(0, 48)}` : ''
      return `| ${token.name} | ${dark} | ${light}${usage} |`
    })
    chunks.push(
      `## Color Tokens\n| Token | Dark | Light | Usage |\n|---|---|---|---|\n${rows.join('\n')}`
    )
  }

  if (parsed.scalars.length > 0) {
    const scalarLine = parsed.scalars
      .slice(0, 20)
      .map((s) => `${s.name}: ${s.value}${s.unit === 'px' ? 'px' : ''}`)
      .join(' · ')
    chunks.push(`## Spacing / Radii / Type Scale\n${scalarLine}`)
  }

  let output = chunks.join('\n\n')
  if (output.length < maxChars - 600) {
    const remaining = maxChars - output.length - 80
    const prioritizedSections = parsed.sections.filter((s) =>
      /theme|aesthetic|visual|typography|layout|component|主题|气质|排版|布局|组件/i.test(s.heading)
    )
    const excerptParts: string[] = []
    let used = 0
    for (const section of prioritizedSections) {
      const snippet = `### ${section.heading}\n${section.content.slice(0, 900)}`
      if (used + snippet.length > remaining) break
      excerptParts.push(snippet)
      used += snippet.length
    }
    if (excerptParts.length > 0) {
      output = `${output}\n\n## Key Specification Excerpts\n${excerptParts.join('\n\n')}`
    }
  }

  return output.slice(0, maxChars)
}
