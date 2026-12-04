import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import * as v from 'valibot'

import {
  getMCPTargetStatus,
  installMCPTarget,
  MCP_SERVER_KEY,
  MCP_TARGET_IDS,
  uninstallMCPTarget
} from '../src/commands/mcp/targets'

const mcpConfigFileSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.object({
    customFlag: v.optional(v.boolean()),
    mcpServers: v.optional(v.record(v.string(), v.unknown())),
    mcp: v.optional(v.record(v.string(), v.unknown()))
  })
)

function parseMCPConfig(raw: string) {
  return v.parse(mcpConfigFileSchema, raw)
}

describe('CLI multi-client MCP installer', () => {
  let homeDir = ''

  beforeEach(async () => {
    homeDir = await mkdtemp(join(tmpdir(), 'openpencil-mcp-test-'))
  })

  afterEach(async () => {
    if (homeDir) await rm(homeDir, { recursive: true, force: true })
  })

  test('supports dry-run without creating files', async () => {
    const result = await installMCPTarget('cursor', { homeDir, dryRun: true })
    expect(result.dryRun).toBe(true)
    expect(result.changed).toBe(true)
    expect(result.preview).toContain('@open-pencil/mcp')

    const status = await getMCPTargetStatus('cursor', { homeDir })
    expect(status.configExists).toBe(false)
    expect(status.installed).toBe(false)
  })

  test('idempotently merges JSON config, creates .bak backup, preserves other servers, and uninstalls cleanly', async () => {
    const cursorDir = join(homeDir, '.cursor')
    const configPath = join(cursorDir, 'mcp.json')
    await mkdir(cursorDir, { recursive: true })
    const initial = JSON.stringify(
      {
        mcpServers: {
          github: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] }
        },
        customFlag: true
      },
      null,
      2
    )
    await writeFile(configPath, `${initial}\n`, 'utf8')

    const first = await installMCPTarget('cursor', { homeDir })
    expect(first.changed).toBe(true)
    expect(first.backupPath).toBe(`${configPath}.bak`)

    const backupContent = await readFile(`${configPath}.bak`, 'utf8')
    expect(backupContent).toContain('@modelcontextprotocol/server-github')

    const merged = parseMCPConfig(await readFile(configPath, 'utf8'))
    expect(merged.customFlag).toBe(true)
    expect(merged.mcpServers?.github).toBeDefined()
    expect(merged.mcpServers?.[MCP_SERVER_KEY]).toEqual({
      command: 'npx',
      args: ['-y', '@open-pencil/mcp']
    })

    const second = await installMCPTarget('cursor', { homeDir })
    expect(second.changed).toBe(false)

    const installedStatus = await getMCPTargetStatus('cursor', { homeDir })
    expect(installedStatus.installed).toBe(true)

    const removed = await uninstallMCPTarget('cursor', { homeDir })
    expect(removed.removed).toBe(true)

    const afterRemove = parseMCPConfig(await readFile(configPath, 'utf8'))
    expect(afterRemove.customFlag).toBe(true)
    expect(afterRemove.mcpServers?.github).toBeDefined()
    expect(afterRemove.mcpServers?.[MCP_SERVER_KEY]).toBeUndefined()
  })

  test('installs and uninstalls Codex TOML config without clobbering existing settings', async () => {
    const codexDir = join(homeDir, '.codex')
    const configPath = join(codexDir, 'config.toml')
    await mkdir(codexDir, { recursive: true })
    await writeFile(configPath, 'model = "gpt-5.4"\n\n[mcp_servers.other]\ncommand = "echo"\n', 'utf8')

    const installed = await installMCPTarget('codex', { homeDir })
    expect(installed.changed).toBe(true)
    const content = await readFile(configPath, 'utf8')
    expect(content).toContain('model = "gpt-5.4"')
    expect(content).toContain('[mcp_servers.other]')
    expect(content).toContain('[mcp_servers.open-pencil]')

    const status = await getMCPTargetStatus('codex', { homeDir })
    expect(status.installed).toBe(true)

    const uninstalled = await uninstallMCPTarget('codex', { homeDir })
    expect(uninstalled.removed).toBe(true)
    const afterContent = await readFile(configPath, 'utf8')
    expect(afterContent).toContain('model = "gpt-5.4"')
    expect(afterContent).toContain('[mcp_servers.other]')
    expect(afterContent).not.toContain('[mcp_servers.open-pencil]')
  })

  test('installs OpenCode using its native mcp section format', async () => {
    const result = await installMCPTarget('opencode', { homeDir })
    expect(result.changed).toBe(true)
    const parsed = parseMCPConfig(await readFile(result.configPath, 'utf8'))
    expect(parsed.mcp?.[MCP_SERVER_KEY]).toEqual({
      type: 'local',
      command: ['npx', '-y', '@open-pencil/mcp']
    })
  })

  test('covers all 7 supported targets', () => {
    expect(MCP_TARGET_IDS).toEqual([
      'claude',
      'claude-desktop',
      'codex',
      'cursor',
      'windsurf',
      'antigravity',
      'opencode'
    ])
  })
})
