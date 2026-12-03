import {
  createUnifont,
  providers,
  type GoogleFamilyOptions,
  type RemoteFontSource,
  type ResolveFontOptions,
  type Unifont
} from 'unifont'

export const WEB_FONT_PROVIDER_IDS = ['google', 'fontsource', 'bunny', 'fontshare'] as const
export type WebFontProviderId = (typeof WEB_FONT_PROVIDER_IDS)[number]

export const WEB_FONT_PROVIDER_LABELS: Record<WebFontProviderId, string> = {
  google: 'Google Fonts',
  fontsource: 'Fontsource',
  bunny: 'Bunny Fonts',
  fontshare: 'Fontshare'
}

export const DEFAULT_WEB_FONT_PROVIDER_SETTINGS: Record<WebFontProviderId, boolean> = {
  google: true,
  fontsource: true,
  bunny: false,
  fontshare: false
}

export type WebFontFetch = (url: string, init?: RequestInit) => Promise<Response>

export interface ResolvedWebFont {
  buffers: ArrayBuffer[]
  provider: WebFontProviderId
  /** True when the provider returned a character-cut subset (e.g. Google `text=`). */
  characterSubset: boolean
  /** Unicode ranges of provider subsets not downloaded yet, for on-demand expansion. */
  uncoveredRanges: string[]
}

export interface LoadedProviderFont {
  buffers: ArrayBuffer[]
  characterSubset: boolean
  uncoveredRanges: string[]
}

export const EMPTY_LOADED_FONT: LoadedProviderFont = {
  buffers: [],
  characterSubset: false,
  uncoveredRanges: []
}

export type WebFontProvider =
  | ReturnType<typeof providers.google>
  | ReturnType<typeof providers.googleicons>
  | ReturnType<typeof providers.fontsource>
  | ReturnType<typeof providers.bunny>
  | ReturnType<typeof providers.fontshare>
/** One or more providers behind a provider setting. */
export type WebFontProviders = [WebFontProvider, ...WebFontProvider[]]
export type WebUnifont = Unifont<WebFontProviders>
export type WebFontResolveOptions = Pick<
  ResolveFontOptions<{ google?: GoogleFamilyOptions }>,
  'weights' | 'styles' | 'formats' | 'subsets' | 'variableAxis' | 'options'
>

/**
 * The unifont providers behind each provider setting. Google's icon catalogue (`googleicons`) is
 * initialized lazily only when a Material Symbols/Icons family is actually requested so ordinary
 * document opens never wait on or retry the icon metadata endpoint.
 */
export const providerFactories = {
  google: (): WebFontProviders => [providers.google()],
  fontsource: (): WebFontProviders => [providers.fontsource()],
  bunny: (): WebFontProviders => [providers.bunny()],
  fontshare: (): WebFontProviders => [providers.fontshare()]
} satisfies Record<WebFontProviderId, () => WebFontProviders>

export function isGoogleIconFamily(family: string): boolean {
  return /^Material (?:Symbols|Icons)/i.test(family.trim())
}

export async function createProviderUnifont(provider: WebFontProviderId): Promise<WebUnifont> {
  // In a page unifont sends provider requests to its hosted proxy; ours go through the host's
  // fetch, which reaches the providers itself.
  return createUnifont(providerFactories[provider](), { throwOnError: false, apiBase: false })
}

export async function createGoogleIconsUnifont(): Promise<WebUnifont> {
  const icons: WebFontProviders = [providers.googleicons()]
  return createUnifont(icons, { throwOnError: false, apiBase: false })
}

/**
 * Hosts the font providers' metadata and stylesheet requests go to. Only these are proxied while
 * a provider resolves; the app's other requests in that window keep their own fetch.
 */
const WEB_FONT_PROVIDER_HOSTS = new Set([
  'api.fontshare.com',
  'api.fontsource.org',
  'cdn.jsdelivr.net',
  'fonts.bunny.net',
  'fonts.google.com',
  'fonts.googleapis.com'
])

export function isWebFontProviderURL(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return url.protocol === 'https:' && WEB_FONT_PROVIDER_HOSTS.has(url.hostname)
}

export function isRemoteFontSource(
  source: RemoteFontSource | { name: string }
): source is RemoteFontSource {
  return 'url' in source
}
