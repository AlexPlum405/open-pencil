import attributes from '@comark/vue/plugins/attributes'
import components from '@comark/vue/plugins/components'
import linkify from '@comark/vue/plugins/linkify'
import security from '@comark/vue/plugins/security'
import taskList from '@comark/vue/plugins/task-list'
import { autoCloseMarkdown, createSerializedMarkdownParser, type ComarkPlugin } from 'comark'

import { IS_BROWSER } from '@open-pencil/core/constants'

/** The origin rendered Markdown counts as the app's own. */
export const MARKDOWN_ORIGIN = IS_BROWSER ? window.location.origin : 'http://localhost/'

/**
 * What Markdown from a model or a person may link and embed: links to the web and mail, and
 * images only from the app's own origin, so text cannot make the app fetch from elsewhere.
 */
export function createMarkdownSecurityOptions(origin: string) {
  const appOrigin = new URL('/', origin).href

  return {
    allowedLinkPrefixes: ['*'],
    allowedImagePrefixes: [appOrigin],
    allowedProtocols: ['http', 'https', 'mailto'],
    allowDataImages: false
  }
}

/**
 * Whether an image may load from `src`: one from the app's own origin, never a data URL. The
 * image component checks it again on the rendered value, since Comark resolves a bound
 * `:src="props…"` after the security plugin has run.
 */
export function isAllowedImageSource(src: string, origin: string): boolean {
  const { allowedImagePrefixes } = createMarkdownSecurityOptions(origin)
  try {
    const url = new URL(src, origin)
    return (
      url.protocol !== 'data:' && allowedImagePrefixes.some((prefix) => url.href.startsWith(prefix))
    )
  } catch {
    return false
  }
}

/**
 * Plain Markdown with task lists and inline components such as chat references. Raw HTML stays
 * text: Comark's `html`, frontmatter, and alert defaults are left out.
 */
const plugins: ComarkPlugin[] = [
  components(),
  attributes(),
  taskList(),
  linkify(),
  security(createMarkdownSecurityOptions(MARKDOWN_ORIGIN))
]

/**
 * Comark's own auto-close for these plugins, with a link whose address is still streaming in
 * shown as its text: a partial address could not be opened, and a chat reference resolves only
 * once its address is whole.
 */
function autoClose(markdown: string, streaming?: boolean): string {
  return autoCloseMarkdown(markdown, {
    linkMode: 'text-only',
    syntax: true,
    attributes: true,
    dropTrailingOpeners: streaming === true
  })
}

/** Code highlighting as a renderer uses it: the plugin, and a reset after a grammar fails. */
export interface MarkdownHighlighting {
  plugin: ComarkPlugin
  reset: () => void
}

let highlighting: Promise<MarkdownHighlighting | null> | undefined

/**
 * Shiki loads with the first renderer that highlights code, not with the app. When its chunk
 * fails to load, as offline, that renderer shows plain code and the next one tries again.
 */
function loadHighlighting(): Promise<MarkdownHighlighting | null> {
  highlighting ??= import('./highlight').then(
    (module) => ({ plugin: module.highlightPlugin, reset: module.resetHighlighter }),
    (error: unknown) => {
      highlighting = undefined
      console.warn('[markdown] Code highlighting failed to load', error)
      return null
    }
  )
  return highlighting
}

/** Parses one renderer's Markdown; calls finish in order, so a slow parse never lands last. */
export type MarkdownParser = ReturnType<typeof createSerializedMarkdownParser>

/** Plain and highlighted parsers sharing plugins so streaming code fences skip Shiki until closed. */
export interface StreamingMarkdownParsers {
  plain: MarkdownParser
  highlighted: MarkdownParser
}

/**
 * Creates paired plain + highlighted parsers for a renderer. Streaming mode can use `plain` while
 * a fenced code block is still open, then highlight closed blocks once with `highlighted`.
 */
export async function createStreamingMarkdownParsers(
  highlightCode: boolean,
  load: () => Promise<MarkdownHighlighting | null> = loadHighlighting,
  own: readonly ComarkPlugin[] = []
): Promise<StreamingMarkdownParsers> {
  const used = [...own, ...plugins]
  const plain = createSerializedMarkdownParser({
    registerDefaultPlugins: false,
    autoClose,
    plugins: used
  })
  const highlight = highlightCode ? await load() : null
  if (!highlight) return { plain, highlighted: plain }
  const highlightedRaw = createSerializedMarkdownParser({
    registerDefaultPlugins: false,
    autoClose,
    plugins: [...used, highlight.plugin]
  })
  const highlighted: MarkdownParser = async (markdown, options) => {
    try {
      return await highlightedRaw(markdown, options)
    } catch (error) {
      console.warn('[markdown] Code highlighting failed', error)
      highlight.reset()
      return plain(markdown, options)
    }
  }
  return { plain, highlighted }
}

/**
 * The parser for one renderer. A highlighting parse that fails, as when one of Shiki's grammars
 * cannot load, resets the highlighter, so the next reply with code tries again, and this one
 * renders without highlighting rather than not at all. A renderer's own plugins, such as one
 * that turns comment mentions into their component, run before the security plugin, which then
 * checks what they made like the rest.
 */
export async function createMarkdownParser(
  highlightCode: boolean,
  load: () => Promise<MarkdownHighlighting | null> = loadHighlighting,
  own: readonly ComarkPlugin[] = []
): Promise<MarkdownParser> {
  const { highlighted } = await createStreamingMarkdownParsers(highlightCode, load, own)
  return highlighted
}
