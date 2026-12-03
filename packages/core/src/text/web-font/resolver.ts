import { uniq } from 'es-toolkit'
import type { RemoteFontSource, ResolveFontResult } from 'unifont'

import { parseFontStyle } from '@open-pencil/scene-graph/font-style'
import { anySignal, MINUTE_MS, SECOND_MS, withDeadline } from '@open-pencil/std/timing'

import { IS_BROWSER } from '#core/constants'
import type { FamilyFace } from '#core/text/font/faces'
import { sfntFont } from '#core/text/font/woff2'
import {
  charactersOutside,
  familyFacesOf,
  fileHomesOf,
  fontFileHome,
  languageFiles,
  normalizedCoverageText,
  resolvedRemoteFaces,
  STANDARD_WEIGHTS,
  uncoveredUnicodeRanges,
  waitForFontOperation,
  webFontSubsetsForText
} from '#core/text/web-font/faces'
import {
  createGoogleIconsUnifont,
  createProviderUnifont,
  DEFAULT_WEB_FONT_PROVIDER_SETTINGS,
  EMPTY_LOADED_FONT,
  isGoogleIconFamily,
  isWebFontProviderURL,
  WEB_FONT_PROVIDER_IDS,
  WEB_FONT_PROVIDER_LABELS,
  type LoadedProviderFont,
  type ResolvedWebFont,
  type WebFontFetch,
  type WebFontProviderId,
  type WebFontResolveOptions,
  type WebUnifont
} from '#core/text/web-font/providers'

export {
  DEFAULT_WEB_FONT_PROVIDER_SETTINGS,
  normalizedCoverageText,
  WEB_FONT_PROVIDER_IDS,
  WEB_FONT_PROVIDER_LABELS,
  webFontSubsetsForText
}
export type { ResolvedWebFont, WebFontFetch, WebFontProviderId }

interface ProviderFamily {
  faces: FamilyFace[]
  fileHomes: Set<string>
}
const NO_PROVIDER_FAMILY: ProviderFamily = { faces: [], fileHomes: new Set() }
const isArrayBuffer = (value: ArrayBuffer | null): value is ArrayBuffer => value !== null
const PROVIDER_HEAD_TIMEOUT_MS = 3.5 * SECOND_MS
const LAST_PROVIDER_HEAD_TIMEOUT_MS = 8 * SECOND_MS
const PROVIDER_OPERATION_TIMEOUT_MS = 12 * SECOND_MS
const PROVIDER_COOLDOWN_MS = 5 * MINUTE_MS

export class WebFontResolver {
  private enabled = new Set<WebFontProviderId>(
    WEB_FONT_PROVIDER_IDS.filter((provider) => DEFAULT_WEB_FONT_PROVIDER_SETTINGS[provider])
  )
  private providerOrder: WebFontProviderId[] = [...WEB_FONT_PROVIDER_IDS]
  private providerOrderListeners = new Set<(order: WebFontProviderId[]) => void>()
  private unifontPromises = new Map<WebFontProviderId, Promise<WebUnifont | null>>()
  private googleIconsPromise: Promise<WebUnifont | null> | null = null
  private unreachableProviders = new Map<WebFontProviderId, number>()
  private missingFamilies = new Set<string>()
  private familiesCache = new Map<WebFontProviderId, string[]>()
  private familyCache = new Map<string, Promise<ProviderFamily>>()
  private familiesPromises = new Map<WebFontProviderId, Promise<string[]>>()
  private failedFonts = new Set<string>()
  private fontPromises = new Map<string, Promise<LoadedProviderFont>>()
  private remoteFetch: WebFontFetch | null = null
  private fetchProxyQueue: Promise<void> = Promise.resolve()

  setEnabled(settings: Partial<Record<WebFontProviderId, boolean>>): void {
    this.enabled = new Set(WEB_FONT_PROVIDER_IDS.filter((provider) => settings[provider] === true))
    this.unreachableProviders.clear()
    this.missingFamilies.clear()
    this.failedFonts.clear()
    this.familyCache.clear()
  }

  setProviderOrder(order: readonly WebFontProviderId[]): void {
    const valid = order.filter((provider) => WEB_FONT_PROVIDER_IDS.includes(provider))
    this.providerOrder = uniq([...valid, ...WEB_FONT_PROVIDER_IDS])
  }

  onProviderOrderChange(listener: (order: WebFontProviderId[]) => void): () => void {
    this.providerOrderListeners.add(listener)
    return () => this.providerOrderListeners.delete(listener)
  }

  setRemoteFetch(fetcher: WebFontFetch | null): void {
    this.remoteFetch = fetcher
    this.unifontPromises.clear()
    this.googleIconsPromise = null
    this.unreachableProviders.clear()
    this.missingFamilies.clear()
    this.familiesPromises.clear()
    this.familiesCache.clear()
    this.familyCache.clear()
    this.failedFonts.clear()
  }

  resetFailures(family?: string, style?: string): void {
    if (!family) {
      this.unreachableProviders.clear()
      this.missingFamilies.clear()
    } else {
      for (const entry of this.missingFamilies) {
        if (entry.endsWith(`|${family}`)) this.missingFamilies.delete(entry)
      }
    }
    for (const key of this.failedFonts) {
      const [, failedFamily, failedStyle] = key.split('|')
      if (!family || (failedFamily === family && (!style || failedStyle === style))) {
        this.failedFonts.delete(key)
      }
    }
  }

  private isProviderCoolingDown(provider: WebFontProviderId): boolean {
    const failedAt = this.unreachableProviders.get(provider)
    if (failedAt === undefined) return false
    if (Date.now() - failedAt < PROVIDER_COOLDOWN_MS) return true
    this.unreachableProviders.delete(provider)
    return false
  }

  private markProviderUnreachable(provider: WebFontProviderId): void {
    this.unreachableProviders.set(provider, Date.now())
    this.unifontPromises.delete(provider)
    if (provider === 'google') this.googleIconsPromise = null
    if (this.providerOrder.at(-1) !== provider) {
      this.providerOrder = [...this.providerOrder.filter((id) => id !== provider), provider]
      for (const listener of this.providerOrderListeners) listener([...this.providerOrder])
    }
  }

  enabledProviders(): WebFontProviderId[] {
    return this.providerOrder.filter((provider) => this.enabled.has(provider))
  }

  preloadFamilies(): void {
    if (IS_BROWSER && !this.remoteFetch) return
    for (const provider of this.enabledProviders()) void this.listFamilies(provider)
  }

  /**
   * The faces a family has at the first enabled provider that serves it, or none when no
   * provider does. Asking a provider for every weight in both slants returns only the faces it
   * has, without downloading them.
   */
  async familyFaces(family: string): Promise<FamilyFace[]> {
    return (await this.providerFamily(family)).faces
  }

  /**
   * Whether `url` is one of a family's files as an enabled provider serves it: a page that loads a
   * font from Google Fonts loads the same family the editor fetches from there, while a file the
   * page serves itself may be another design under the same name.
   */
  async servesFontFile(family: string, url: string): Promise<boolean> {
    const home = fontFileHome(url)
    return home !== null && (await this.providerFamily(family)).fileHomes.has(home)
  }

  private providerFamily(family: string): Promise<ProviderFamily> {
    let answer = this.familyCache.get(family)
    if (!answer) {
      answer = this.loadProviderFamily(family)
      this.familyCache.set(family, answer)
    }
    return answer
  }

  private async loadProviderFamily(family: string): Promise<ProviderFamily> {
    if (typeof fetch === 'undefined' || (IS_BROWSER && !this.remoteFetch)) return NO_PROVIDER_FAMILY
    for (const provider of this.enabledProviders()) {
      if (this.isProviderCoolingDown(provider)) continue
      try {
        const unifont = await this.unifontForFamily(provider, family)
        if (!unifont) continue
        const result = await this.runProviderCall<ResolveFontResult>(provider, () =>
          unifont.resolveFont(family, {
            weights: STANDARD_WEIGHTS.map(String),
            styles: ['normal', 'italic'],
            formats: ['woff2', 'woff', 'ttf', 'otf']
          })
        )
        const faces = familyFacesOf(result)
        if (faces.length > 0) return { faces, fileHomes: fileHomesOf(result) }
      } catch (error) {
        // The next provider may serve the family.
        this.markProviderUnreachable(provider)
        console.warn(`[fonts] ${provider} could not list the faces of ${family}:`, error)
      }
    }
    return NO_PROVIDER_FAMILY
  }

  async listFamilies(provider: WebFontProviderId): Promise<string[]> {
    const cached = this.familiesCache.get(provider)
    if (cached) return cached

    let promise = this.familiesPromises.get(provider)
    if (!promise) {
      promise = this.loadFamilies(provider)
      this.familiesPromises.set(provider, promise)
    }
    return promise
  }

  async fetchFont(
    families: string[],
    style: string,
    characters = '',
    signal?: AbortSignal
  ): Promise<ResolvedWebFont | null> {
    signal?.throwIfAborted()
    const providers = this.enabledProviders()
    if (providers.length === 0 || (IS_BROWSER && !this.remoteFetch)) return null

    for (const family of families) {
      for (const provider of providers) {
        signal?.throwIfAborted()
        const loaded = await this.fetchFromProvider(family, style, provider, characters, signal)
        if (loaded.buffers.length > 0) return { ...loaded, provider }
      }
    }

    return null
  }

  private headTimeoutFor(provider: WebFontProviderId): number {
    const othersAvailable = this.enabledProviders().some(
      (candidate) => candidate !== provider && !this.isProviderCoolingDown(candidate)
    )
    return othersAvailable ? PROVIDER_HEAD_TIMEOUT_MS : LAST_PROVIDER_HEAD_TIMEOUT_MS
  }

  private async withFetchProxy<T>(
    operation: () => Promise<T>,
    signal?: AbortSignal,
    onNetworkFailure?: () => void,
    headTimeoutMs = PROVIDER_HEAD_TIMEOUT_MS
  ): Promise<T> {
    if (!this.remoteFetch) return operation()

    const previous = this.fetchProxyQueue
    let release: (() => void) | undefined
    this.fetchProxyQueue = new Promise<void>((resolve) => {
      release = () => resolve()
    })
    try {
      await waitForFontOperation(previous, signal)
      signal?.throwIfAborted()
    } catch (error) {
      void previous.finally(() => release?.())
      throw error
    }

    const originalFetch = globalThis.fetch
    const proxyFetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' || input instanceof URL ? input.toString() : input.url
      if (isWebFontProviderURL(url)) {
        if (signal?.aborted) {
          // 400 makes unifont throw NonRetryableError so it stops scheduling background retries.
          return Promise.resolve(new Response(null, { status: 400, statusText: 'Aborted' }))
        }
        const headTimeout = new AbortController()
        const headTimer = setTimeout(() => {
          headTimeout.abort(new DOMException('Web font provider head timed out', 'TimeoutError'))
        }, headTimeoutMs)
        const requestSignal = anySignal([signal ?? init?.signal, headTimeout.signal])
        const response = (
          this.remoteFetch?.(url, { ...init, signal: requestSignal }) ??
          Promise.reject(new TypeError('No font proxy fetcher'))
        ).finally(() => clearTimeout(headTimer))
        if (!onNetworkFailure) return response
        return response.then(
          (res) => {
            if (res.status >= 500) {
              onNetworkFailure()
              return new Response(null, { status: 400, statusText: res.statusText })
            }
            return res
          },
          () => {
            onNetworkFailure()
            return new Response(null, { status: 400, statusText: 'Provider unreachable' })
          }
        )
      }
      return originalFetch(input, init)
    }
    globalThis.fetch = proxyFetch as typeof fetch

    try {
      return await waitForFontOperation(operation(), signal)
    } finally {
      if (globalThis.fetch === proxyFetch) globalThis.fetch = originalFetch
      release?.()
    }
  }

  /**
   * Runs one unifont provider call with a tight deadline and immediate abort on network/5xx errors
   * so unifont's built-in retries do not stall failover when a provider is unreachable.
   */
  private async runProviderCall<T>(
    provider: WebFontProviderId,
    operation: () => Promise<T>,
    signal?: AbortSignal
  ): Promise<T> {
    const failFast = new AbortController()
    const combined = anySignal([signal, failFast.signal])
    return withDeadline(
      PROVIDER_OPERATION_TIMEOUT_MS,
      (bounded) =>
        this.withFetchProxy(
          operation,
          bounded,
          () => failFast.abort(new Error(`Web font provider ${provider} is unreachable`)),
          this.headTimeoutFor(provider)
        ),
      combined
    )
  }

  /**
   * The weights to ask for a style in, and the other axes: a variable family's whole range, so one
   * file draws every weight and axis it has, or the style's own weight. unifont narrows each range
   * to what the provider serves.
   */
  private async requestedAxes(
    provider: WebFontProviderId,
    unifont: WebUnifont,
    family: string,
    weight: number,
    signal?: AbortSignal
  ): Promise<Pick<WebFontResolveOptions, 'weights' | 'variableAxis'> & { hasProperties: boolean }> {
    const properties = await this.runProviderCall(
      provider,
      () => unifont.getFontProperties(family),
      signal
    )
    const axes = properties?.axes ?? []
    const wght = axes.find((axis) => axis.tag === 'wght')
    const range = wght
      ? [wght.min, wght.max]
      : properties?.weights
          ?.map((value) => value.split(' ').map(Number))
          .find((bounds) => bounds.length === 2)
    const [min = weight, max = weight] = range ?? []
    const hasProperties = properties != null
    if (!range || weight < min || weight > max) return { weights: [String(weight)], hasProperties }
    const others = axes.filter((axis) => axis.tag !== 'wght' && axis.tag !== 'ital')
    return {
      weights: [`${min} ${max}`],
      variableAxis: Object.fromEntries(
        others.map((axis) => [axis.tag, [{ min: axis.min, max: axis.max }]])
      ),
      hasProperties
    }
  }

  private async fetchRemote(url: string, init?: RequestInit): Promise<Response> {
    if (this.remoteFetch) return this.remoteFetch(url, init)
    return fetch(url, init)
  }

  private async unifontForFamily(
    provider: WebFontProviderId,
    family: string,
    signal?: AbortSignal
  ): Promise<WebUnifont | null> {
    if (provider === 'google' && isGoogleIconFamily(family)) {
      if (this.isProviderCoolingDown('google')) return null
      this.googleIconsPromise ??= this.runProviderCall('google', createGoogleIconsUnifont).catch(
        () => {
          this.markProviderUnreachable('google')
          return null
        }
      )
      return waitForFontOperation(this.googleIconsPromise, signal)
    }
    return this.unifont(provider, signal)
  }

  private async unifont(
    provider: WebFontProviderId,
    signal?: AbortSignal
  ): Promise<WebUnifont | null> {
    if (this.isProviderCoolingDown(provider)) return null
    let promise = this.unifontPromises.get(provider)
    if (!promise) {
      const created = this.initProviderUnifont(provider)
      this.unifontPromises.set(provider, created)
      promise = created
    }
    return waitForFontOperation(promise, signal)
  }

  private async initProviderUnifont(provider: WebFontProviderId): Promise<WebUnifont | null> {
    try {
      return await this.runProviderCall(provider, () => createProviderUnifont(provider))
    } catch {
      this.markProviderUnreachable(provider)
      return null
    }
  }

  private async loadFamilies(provider: WebFontProviderId): Promise<string[]> {
    if (typeof fetch === 'undefined' || (IS_BROWSER && !this.remoteFetch)) return []

    try {
      const unifont = await this.unifont(provider)
      if (!unifont) return []
      const listedFamilies = await this.runProviderCall(provider, () => unifont.listFonts())
      const families = listedFamilies ? uniq(listedFamilies).sort((a, b) => a.localeCompare(b)) : []
      this.familiesCache.set(provider, families)
      return families
    } catch {
      this.markProviderUnreachable(provider)
      this.familiesCache.set(provider, [])
      return []
    }
  }

  private async fetchFromProvider(
    family: string,
    style: string,
    provider: WebFontProviderId,
    characters: string,
    signal?: AbortSignal
  ): Promise<LoadedProviderFont> {
    if (this.isProviderCoolingDown(provider) || this.missingFamilies.has(`${provider}|${family}`)) {
      return EMPTY_LOADED_FONT
    }
    const coverage = normalizedCoverageText(characters)
    const key = `${provider}|${family}|${style}|${coverage}`
    if (this.failedFonts.has(key)) return EMPTY_LOADED_FONT

    if (signal) {
      const result = await this.loadFromProvider(family, style, provider, coverage, signal)
      if (result.buffers.length === 0 && !signal.aborted && !this.isProviderCoolingDown(provider)) {
        this.failedFonts.add(key)
      }
      return result
    }

    let promise = this.fontPromises.get(key)
    if (!promise) {
      promise = this.loadFromProvider(family, style, provider, coverage, signal)
      this.fontPromises.set(key, promise)
    }

    try {
      const result = await promise
      if (result.buffers.length === 0 && !this.isProviderCoolingDown(provider)) {
        this.failedFonts.add(key)
      }
      return result
    } finally {
      this.fontPromises.delete(key)
    }
  }

  private async resolveProviderFaces(
    unifont: WebUnifont,
    family: string,
    style: string,
    provider: WebFontProviderId,
    characters: string,
    signal?: AbortSignal
  ): Promise<{
    faces: Array<{ source: RemoteFontSource; init?: RequestInit }>
    missingFamily: boolean
    characterSubset: boolean
    uncoveredRanges: string[]
  }> {
    const parsed = parseFontStyle(style)
    const { weights, variableAxis, hasProperties } = await this.requestedAxes(
      provider,
      unifont,
      family,
      parsed.weight,
      signal
    )
    const options: WebFontResolveOptions = {
      weights,
      styles: [parsed.italic ? 'italic' : 'normal'],
      formats: ['woff2', 'ttf', 'otf', 'woff'],
      subsets: webFontSubsetsForText(characters),
      variableAxis
    }
    const resolve = (request: WebFontResolveOptions) =>
      this.runProviderCall<ResolveFontResult>(
        provider,
        () => unifont.resolveFont(family, request),
        signal
      )
    const result = await resolve(options)
    signal?.throwIfAborted()
    if (result.fonts.length === 0) {
      return {
        faces: [],
        missingFamily: !hasProperties,
        characterSubset: false,
        uncoveredRanges: []
      }
    }
    if (provider !== 'google' || !characters) {
      const faces = resolvedRemoteFaces(result, characters)
      const downloaded = new Set(faces.map((face) => face.source.url))
      return {
        faces,
        missingFamily: false,
        characterSubset: false,
        uncoveredRanges: uncoveredUnicodeRanges(result, downloaded)
      }
    }
    // A language file keeps the font's features, which a file Google cuts to some characters
    // drops, so Google cuts one only for the characters no language file holds.
    const files = languageFiles(result)
    const cutCharacters = charactersOutside(files, characters)
    const held = Array.from(characters)
      .filter((character) => !cutCharacters.includes(character))
      .join('')
    const cut = cutCharacters
      ? await resolve({
          ...options,
          options: { google: { experimental: { glyphs: [cutCharacters] } } }
        })
      : null
    signal?.throwIfAborted()
    const heldFaces = held ? resolvedRemoteFaces(files, held) : []
    const cutFaces = cut ? resolvedRemoteFaces(cut, cutCharacters) : []
    const downloaded = new Set(heldFaces.map((face) => face.source.url))
    return {
      faces: [...heldFaces, ...cutFaces],
      missingFamily: false,
      characterSubset: cutFaces.length > 0,
      uncoveredRanges: cutFaces.length > 0 ? [] : uncoveredUnicodeRanges(files, downloaded)
    }
  }

  private async loadFromProvider(
    family: string,
    style: string,
    provider: WebFontProviderId,
    characters: string,
    signal?: AbortSignal
  ): Promise<LoadedProviderFont> {
    try {
      signal?.throwIfAborted()
      const unifont = await this.unifontForFamily(provider, family, signal)
      if (!unifont) return EMPTY_LOADED_FONT
      const resolved = await this.resolveProviderFaces(
        unifont,
        family,
        style,
        provider,
        characters,
        signal
      )
      if (resolved.missingFamily) {
        this.missingFamilies.add(`${provider}|${family}`)
        return EMPTY_LOADED_FONT
      }
      const buffers = await Promise.all(
        resolved.faces.map(async ({ source, init }) => {
          const response = await this.fetchRemote(source.url, { ...init, signal })
          return response.ok ? sfntFont(await response.arrayBuffer()) : null
        })
      )
      return {
        buffers: buffers.filter(isArrayBuffer),
        characterSubset: resolved.characterSubset,
        uncoveredRanges: resolved.uncoveredRanges
      }
    } catch (error) {
      if (signal?.aborted) throw error
      this.markProviderUnreachable(provider)
      return EMPTY_LOADED_FONT
    }
  }
}
