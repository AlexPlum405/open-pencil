import { invoke } from '@tauri-apps/api/core'
import { compact } from 'es-toolkit/array'
import * as v from 'valibot'

import { canRunHostProcesses } from '@/app/tauri/capabilities'

import type { DetectedProjectDesignMd } from './types'

const detectedListSchema = v.array(v.string())

function parentDirectory(filePath: string): string | null {
  const normalized = filePath.replace(/\\/g, '/')
  const lastSlash = normalized.lastIndexOf('/')
  if (lastSlash <= 0) return null
  return normalized.slice(0, lastSlash)
}

function compactDisplayPath(fullPath: string): string {
  const parts = compact(fullPath.replace(/\\/g, '/').split('/'))
  if (parts.length <= 3) return fullPath
  return `…/${parts.slice(-3).join('/')}`
}

/**
 * Discovers nearby `DESIGN.md` files from the open document's folder up to its repository root
 * (desktop only). Does not read file contents until the user explicitly chooses to load it.
 */
export async function detectProjectDesignMd(
  documentFilePath: string | null | undefined
): Promise<DetectedProjectDesignMd | null> {
  if (!documentFilePath || !canRunHostProcesses()) return null
  const dir = parentDirectory(documentFilePath)
  if (!dir) return null
  try {
    const raw = await invoke<unknown>('project_design_md_files', { dir })
    const parsed = v.safeParse(detectedListSchema, raw)
    const first = parsed.success ? parsed.output[0] : undefined
    if (!first) return null
    return { path: first, displayPath: compactDisplayPath(first) }
  } catch {
    return null
  }
}

/** Reads a user-approved `DESIGN.md` path through the bounded Tauri command. */
export async function readProjectDesignMd(path: string): Promise<string> {
  return invoke<string>('read_project_design_md', { path })
}
