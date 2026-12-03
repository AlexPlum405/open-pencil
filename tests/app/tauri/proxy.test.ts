import { describe, expect, test } from 'bun:test'

import {
  DEFAULT_NETWORK_PROXY,
  isValidProxyURL,
  parseNetworkProxySettings
} from '@/app/tauri/proxy'

describe('network proxy settings', () => {
  test('validates supported HTTP and SOCKS5 proxy URLs', () => {
    expect(isValidProxyURL('http://127.0.0.1:7897')).toBe(true)
    expect(isValidProxyURL('https://proxy.example.com:8443')).toBe(true)
    expect(isValidProxyURL('socks5://127.0.0.1:1080')).toBe(true)
    expect(isValidProxyURL('socks5h://127.0.0.1:7897')).toBe(true)
    expect(isValidProxyURL('  http://127.0.0.1:7897  ')).toBe(true)

    expect(isValidProxyURL('')).toBe(false)
    expect(isValidProxyURL('127.0.0.1:7897')).toBe(false)
    expect(isValidProxyURL('ftp://127.0.0.1:21')).toBe(false)
    expect(isValidProxyURL('http://')).toBe(false)
  })

  test('falls back safely when stored proxy preferences are invalid', () => {
    expect(parseNetworkProxySettings(null)).toEqual({ ...DEFAULT_NETWORK_PROXY })
    expect(parseNetworkProxySettings({ mode: 'bogus', url: 123 })).toEqual({
      ...DEFAULT_NETWORK_PROXY
    })
    expect(parseNetworkProxySettings({ mode: 'custom', url: 'http://127.0.0.1:7897' })).toEqual({
      mode: 'custom',
      url: 'http://127.0.0.1:7897'
    })
  })
})
