import { defineCommand } from 'citty'

import { bold, dim, ok, printError } from '#cli/format'

import {
  getMCPTargetStatus,
  installMCPTarget,
  isMCPTargetID,
  MCP_TARGET_IDS,
  uninstallMCPTarget,
  type MCPTargetID
} from './targets'

function resolveTargetIDs(rawTarget: string): MCPTargetID[] {
  const normalized = rawTarget.trim().toLowerCase()
  if (normalized === 'all') return [...MCP_TARGET_IDS]
  if (isMCPTargetID(normalized)) return [normalized]
  printError(
    `Unknown MCP client target "${rawTarget}". Valid targets: ${MCP_TARGET_IDS.join(', ')}, all.`
  )
  return process.exit(1)
}

const install = defineCommand({
  meta: { description: 'Install OpenPencil MCP server into one or all supported AI clients' },
  args: {
    target: {
      type: 'positional',
      description: `Client target (${MCP_TARGET_IDS.join(' | ')} | all)`,
      required: true
    },
    'dry-run': {
      type: 'boolean',
      description: 'Preview merged configuration without writing files',
      default: false
    }
  },
  async run({ args }) {
    const targets = resolveTargetIDs(args.target)
    const dryRun = Boolean(args['dry-run'])

    for (const targetID of targets) {
      const result = await installMCPTarget(targetID, { dryRun })
      if (dryRun) {
        console.log(bold(result.label), dim(`(${result.configPath})`))
        console.log(result.preview.trimEnd())
        console.log('')
      } else if (result.changed) {
        const backupNote = result.backupPath ? dim(` (backup: ${result.backupPath})`) : ''
        console.log(ok(`Installed OpenPencil MCP for ${result.label} → ${result.configPath}${backupNote}`))
      } else {
        console.log(ok(`${result.label} already up to date (${result.configPath})`))
      }
    }
  }
})

const status = defineCommand({
  meta: { description: 'Check OpenPencil MCP installation status across supported AI clients' },
  async run() {
    for (const targetID of MCP_TARGET_IDS) {
      const entry = await getMCPTargetStatus(targetID)
      let state: string
      if (entry.installed) state = ok('installed')
      else if (entry.configExists) state = dim('not installed')
      else state = dim('config missing')
      console.log(
        bold(entry.target.padEnd(15)),
        entry.label.padEnd(15),
        state,
        dim(entry.configPath)
      )
    }
  }
})

const uninstall = defineCommand({
  meta: { description: 'Remove OpenPencil MCP server entry from one or all supported AI clients' },
  args: {
    target: {
      type: 'positional',
      description: `Client target (${MCP_TARGET_IDS.join(' | ')} | all)`,
      required: true
    },
    'dry-run': {
      type: 'boolean',
      description: 'Preview uninstall without writing files',
      default: false
    }
  },
  async run({ args }) {
    const targets = resolveTargetIDs(args.target)
    const dryRun = Boolean(args['dry-run'])

    for (const targetID of targets) {
      const result = await uninstallMCPTarget(targetID, { dryRun })
      if (result.removed) {
        const prefix = dryRun ? '[dry-run] Would remove' : 'Removed'
        const backupNote = result.backupPath ? dim(` (backup: ${result.backupPath})`) : ''
        console.log(ok(`${prefix} OpenPencil MCP from ${result.label} (${result.configPath})${backupNote}`))
      } else {
        console.log(dim(`${result.label}: not installed (${result.configPath})`))
      }
    }
  }
})

export default defineCommand({
  meta: { description: 'Install, inspect, or remove OpenPencil MCP configuration across AI clients' },
  subCommands: {
    install,
    status,
    uninstall
  }
})
