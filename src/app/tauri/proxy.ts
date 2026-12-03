import { invoke } from '@tauri-apps/api/core'
import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'

import { fontManager } from '@open-pencil/core/text'

import { isTauri } from '@/app/tauri/env'

export const NETWORK_PROXY_MODES = ['system', 'custom', 'direct'] as const
export type NetworkProxyMode = (typeof NETWORK_PROXY_MODES)[number]

export interface NetworkProxySettings {
  mode: NetworkProxyMode
  url: string
}

export interface NetworkProxyTestResult {
  status: number
  latencyMs: number
}

export const DEFAULT_NETWORK_PROXY: Readonly<NetworkProxySettings> = {
  mode: 'system',
  url: ''
}

const STORAGE_KEY = 'op-network-proxy'
const ALLOWED_PROXY_PROTOCOLS = new Set(['http:', 'https:', 'socks5:', 'socks5h:'])

const networkProxySchema = v.object({
  mode: v.fallback(v.picklist(NETWORK_PROXY_MODES), DEFAULT_NETWORK_PROXY.mode),
  url: v.fallback(v.string(), DEFAULT_NETWORK_PROXY.url)
})

export function parseNetworkProxySettings(value: unknown): NetworkProxySettings {
  const parsed = v.safeParse(networkProxySchema, value)
  return parsed.success ? parsed.output : { ...DEFAULT_NETWORK_PROXY }
}

export const networkProxySettings = useLocalStorage<NetworkProxySettings>(
  STORAGE_KEY,
  { ...DEFAULT_NETWORK_PROXY },
  { mergeDefaults: (storageValue) => parseNetworkProxySettings(storageValue) }
)

export function isValidProxyURL(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed || !URL.canParse(trimmed)) return false
  const parsed = new URL(trimmed)
  return ALLOWED_PROXY_PROTOCOLS.has(parsed.protocol) && parsed.hostname.length > 0
}

function toBackendConfig(settings: NetworkProxySettings): {
  mode: NetworkProxyMode
  url: string | null
} {
  return {
    mode: settings.mode,
    url: settings.mode === 'custom' ? settings.url.trim() || null : null
  }
}

/** Pushes the saved proxy setting into the desktop Rust HTTP pool and clears stale font cooldowns. */
export async function syncNetworkProxy(
  settings: NetworkProxySettings = networkProxySettings.value
): Promise<boolean> {
  if (settings.mode === 'custom' && !isValidProxyURL(settings.url)) return false
  if (!isTauri()) return true
  try {
    await invoke('set_network_proxy', { config: toBackendConfig(settings) })
    fontManager.resetWebFontFailures()
    return true
  } catch (error) {
    console.warn('[network] Failed to apply proxy configuration:', error)
    return false
  }
}

export async function updateNetworkProxy(changes: Partial<NetworkProxySettings>): Promise<boolean> {
  const next: NetworkProxySettings = {
    ...networkProxySettings.value,
    ...changes
  }
  networkProxySettings.value = next
  return syncNetworkProxy(next)
}

export async function testNetworkProxy(
  settings: NetworkProxySettings = networkProxySettings.value
): Promise<NetworkProxyTestResult> {
  if (settings.mode === 'custom' && !isValidProxyURL(settings.url)) {
    throw new Error('Invalid proxy URL')
  }
  const result = await invoke<{ status: number; latency_ms: number }>('test_network_proxy', {
    config: toBackendConfig(settings)
  })
  return { status: result.status, latencyMs: result.latency_ms }
}
