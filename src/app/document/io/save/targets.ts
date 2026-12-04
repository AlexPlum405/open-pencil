import { save } from '@tauri-apps/plugin-dialog'

import { DOCUMENT_EXTENSIONS } from '@open-pencil/core/io'
import type { DocumentKind } from '@open-pencil/scene-graph'
import { isAbortError } from '@open-pencil/std/errors'

import { pickBrowserSaveFile } from '@/app/document/io/capability'
import { documentFileName } from '@/app/document/io/names'

/** What the save dialog calls a document's file type. */
const FILE_TYPE_NAMES: Readonly<Record<DocumentKind, string>> = {
  design: 'Figma file',
  board: 'FigJam board',
  slides: 'Figma Slides deck'
}

function suggestedFileName(kind: DocumentKind, documentName?: string): string {
  const trimmed = documentName?.trim()
  return documentFileName(trimmed || 'Untitled', kind)
}

export async function chooseTauriFigSavePath(kind: DocumentKind, documentName?: string) {
  return save({
    defaultPath: suggestedFileName(kind, documentName),
    filters: [{ name: FILE_TYPE_NAMES[kind], extensions: [DOCUMENT_EXTENSIONS[kind]] }]
  })
}

export async function chooseBrowserFigSaveHandle(kind: DocumentKind, documentName?: string) {
  try {
    return await pickBrowserSaveFile({
      suggestedName: suggestedFileName(kind, documentName),
      types: [
        {
          description: FILE_TYPE_NAMES[kind],
          accept: { 'application/octet-stream': [`.${DOCUMENT_EXTENSIONS[kind]}`] }
        }
      ]
    })
  } catch (error) {
    if (isAbortError(error)) return null
    throw error
  }
}
