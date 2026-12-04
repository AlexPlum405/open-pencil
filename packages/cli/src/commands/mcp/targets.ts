import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

import * as v from 'valibot'

export const MCP_SERVER_KEY = 'open-pencil'

export const MCP_TARGET_IDS = [
  'claude',
  'claude-desktop',
  'codex',
  'cursor',
  'windsurf',
  'antigravity',
  'opencode'
] as const

export type MCPTargetID = (typeof MCP_TARGET_IDS)[number]

export interface MCPTargetSpec {
  id: MCPTargetID
  label: string
  format: 'json-mcp-servers' | 'json-opencode' | 'toml-codex'
  resolvePath: (homeDir: string, platform: NodeJS.Platform) => string
}

export interface MCPOperationOptions {
  homeDir?: string
  platform?: NodeJS.Platform
  dryRun?: boolean
}

export interface MCPInstallResult {
  target: MCPTargetID
  label: string
  configPath: string
  backupPath: string | null
  changed: boolean
  dryRun: boolean
  preview: string
}

export interface MCPUninstallResult {
  target: MCPTargetID
  label: string
  configPath: string
  backupPath: string | null
  removed: boolean
  dryRun: boolean
}

export interface MCPStatusEntry {
  target: MCPTargetID
  label: string
  configPath: string
  configExists: boolean
  installed: boolean
}

const jsonObjectSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.record(v.string(), v.unknown())
)

const STANDARD_MCP_ENTRY = {
  command: 'npx',
  args: ['-y', '@open-pencil/mcp']
}

const OPENCODE_MCP_ENTRY = {
  type: 'local',
  command: ['npx', '-y', '@open-pencil/mcp']
}

const CODEX_TOML_HEADER = `[mcp_servers.${MCP_SERVER_KEY}]`
const CODEX_TOML_BLOCK = [
  CODEX_TOML_HEADER,
  'command = "npx"',
  'args = ["-y", "@open-pencil/mcp"]'
].join('\n')

export const MCP_TARGETS: Record<MCPTargetID, MCPTargetSpec> = {
  claude: {
    id: 'claude',
    label: 'Claude Code',
    format: 'json-mcp-servers',
    resolvePath: (home) => join(home, '.claude.json')
  },
  'claude-desktop': {
    id: 'claude-desktop',
    label: 'Claude Desktop',
    format: 'json-mcp-servers',
    resolvePath: (home, platform) => {
      if (platform === 'darwin') {
        return join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
      }
      if (platform === 'win32') {
        return join(home, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json')
      }
      return join(home, '.config', 'Claude', 'claude_desktop_config.json')
    }
  },
  codex: {
    id: 'codex',
    label: 'Codex CLI',
    format: 'toml-codex',
    resolvePath: (home) => join(home, '.codex', 'config.toml')
  },
  cursor: {
    id: 'cursor',
    label: 'Cursor',
    format: 'json-mcp-servers',
    resolvePath: (home) => join(home, '.cursor', 'mcp.json')
  },
  windsurf: {
    id: 'windsurf',
    label: 'Windsurf',
    format: 'json-mcp-servers',
    resolvePath: (home) => join(home, '.codeium', 'windsurf', 'mcp_config.json')
  },
  antigravity: {
    id: 'antigravity',
    label: 'Antigravity',
    format: 'json-mcp-servers',
    resolvePath: (home) => join(home, '.gemini', 'antigravity', 'mcp_config.json')
  },
  opencode: {
    id: 'opencode',
    label: 'OpenCode',
    format: 'json-opencode',
    resolvePath: (home) => join(home, '.config', 'opencode', 'opencode.json')
  }
}

export function isMCPTargetID(value: string): value is MCPTargetID {
  return (MCP_TARGET_IDS as readonly string[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readOptionalFile(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, 'utf8')
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
}

function parseJSONObject(raw: string | null, configPath: string): Record<string, unknown> {
  if (!raw?.trim()) return {}
  const parsed = v.safeParse(jsonObjectSchema, raw)
  if (!parsed.success) {
    throw new Error(`Invalid JSON object in ${configPath}`)
  }
  return parsed.output
}

function mergeJSONInstall(
  spec: MCPTargetSpec,
  raw: string | null,
  configPath: string
): { content: string; changed: boolean } {
  const root = parseJSONObject(raw, configPath)
  const sectionKey = spec.format === 'json-opencode' ? 'mcp' : 'mcpServers'
  const entry = spec.format === 'json-opencode' ? OPENCODE_MCP_ENTRY : STANDARD_MCP_ENTRY

  const existingSection = isRecord(root[sectionKey]) ? { ...root[sectionKey] } : {}
  const previousEntry = JSON.stringify(existingSection[MCP_SERVER_KEY] ?? null)
  const nextEntry = JSON.stringify(entry)
  const changed = previousEntry !== nextEntry || raw === null

  existingSection[MCP_SERVER_KEY] = entry
  const nextRoot: Record<string, unknown> = {
    ...root,
    [sectionKey]: existingSection
  }

  return {
    content: `${JSON.stringify(nextRoot, null, 2)}\n`,
    changed
  }
}

function removeJSONInstall(
  spec: MCPTargetSpec,
  raw: string | null,
  configPath: string
): { content: string; removed: boolean } {
  if (raw === null) return { content: '', removed: false }
  const root = parseJSONObject(raw, configPath)
  const sectionKey = spec.format === 'json-opencode' ? 'mcp' : 'mcpServers'
  if (!isRecord(root[sectionKey]) || !(MCP_SERVER_KEY in root[sectionKey])) {
    return { content: raw, removed: false }
  }

  const nextSection: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(root[sectionKey])) {
    if (key !== MCP_SERVER_KEY) nextSection[key] = value
  }
  const nextRoot: Record<string, unknown> = {
    ...root,
    [sectionKey]: nextSection
  }
  return {
    content: `${JSON.stringify(nextRoot, null, 2)}\n`,
    removed: true
  }
}

function stripCodexBlock(raw: string): { content: string; removed: boolean } {
  const lines = raw.split(/\r?\n/)
  const output: string[] = []
  let skipping = false
  let removed = false

  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed === CODEX_TOML_HEADER || trimmed === `[mcp_servers."${MCP_SERVER_KEY}"]`) {
      skipping = true
      removed = true
      continue
    }
    if (skipping && trimmed.startsWith('[')) {
      skipping = false
    }
    if (!skipping) {
      output.push(line)
    }
  }

  return {
    content: `${output.join('\n').trimEnd()}\n`,
    removed
  }
}

function mergeCodexInstall(raw: string | null): { content: string; changed: boolean } {
  if (!raw?.trim()) {
    return { content: `${CODEX_TOML_BLOCK}\n`, changed: true }
  }
  const stripped = stripCodexBlock(raw)
  const base = stripped.content.trimEnd()
  const nextContent = base ? `${base}\n\n${CODEX_TOML_BLOCK}\n` : `${CODEX_TOML_BLOCK}\n`
  return {
    content: nextContent,
    changed: raw.trimEnd() !== nextContent.trimEnd()
  }
}

export async function installMCPTarget(
  targetID: MCPTargetID,
  options: MCPOperationOptions = {}
): Promise<MCPInstallResult> {
  const spec = MCP_TARGETS[targetID]
  const home = options.homeDir ?? homedir()
  const platform = options.platform ?? process.platform
  const dryRun = options.dryRun ?? false
  const configPath = spec.resolvePath(home, platform)

  const existing = await readOptionalFile(configPath)
  const merged =
    spec.format === 'toml-codex'
      ? mergeCodexInstall(existing)
      : mergeJSONInstall(spec, existing, configPath)

  let backupPath: string | null = null
  if (!dryRun && merged.changed) {
    await mkdir(dirname(configPath), { recursive: true })
    if (existing !== null) {
      backupPath = `${configPath}.bak`
      await copyFile(configPath, backupPath)
    }
    await writeFile(configPath, merged.content, 'utf8')
  }

  return {
    target: targetID,
    label: spec.label,
    configPath,
    backupPath,
    changed: merged.changed,
    dryRun,
    preview: merged.content
  }
}

export async function uninstallMCPTarget(
  targetID: MCPTargetID,
  options: MCPOperationOptions = {}
): Promise<MCPUninstallResult> {
  const spec = MCP_TARGETS[targetID]
  const home = options.homeDir ?? homedir()
  const platform = options.platform ?? process.platform
  const dryRun = options.dryRun ?? false
  const configPath = spec.resolvePath(home, platform)

  const existing = await readOptionalFile(configPath)
  let updated: { content: string; removed: boolean }
  if (spec.format === 'toml-codex') {
    updated = existing === null ? { content: '', removed: false } : stripCodexBlock(existing)
  } else {
    updated = removeJSONInstall(spec, existing, configPath)
  }

  let backupPath: string | null = null
  if (!dryRun && updated.removed && existing !== null) {
    backupPath = `${configPath}.bak`
    await copyFile(configPath, backupPath)
    await writeFile(configPath, updated.content, 'utf8')
  }

  return {
    target: targetID,
    label: spec.label,
    configPath,
    backupPath,
    removed: updated.removed,
    dryRun
  }
}

export async function getMCPTargetStatus(
  targetID: MCPTargetID,
  options: MCPOperationOptions = {}
): Promise<MCPStatusEntry> {
  const spec = MCP_TARGETS[targetID]
  const home = options.homeDir ?? homedir()
  const platform = options.platform ?? process.platform
  const configPath = spec.resolvePath(home, platform)
  const existing = await readOptionalFile(configPath)

  if (existing === null) {
    return {
      target: targetID,
      label: spec.label,
      configPath,
      configExists: false,
      installed: false
    }
  }

  let installed: boolean
  if (spec.format === 'toml-codex') {
    installed =
      existing.includes(CODEX_TOML_HEADER) ||
      existing.includes(`[mcp_servers."${MCP_SERVER_KEY}"]`)
  } else {
    try {
      const root = parseJSONObject(existing, configPath)
      const sectionKey = spec.format === 'json-opencode' ? 'mcp' : 'mcpServers'
      installed = isRecord(root[sectionKey]) && MCP_SERVER_KEY in root[sectionKey]
    } catch {
      installed = false
    }
  }

  return {
    target: targetID,
    label: spec.label,
    configPath,
    configExists: true,
    installed
  }
}
