import { invoke } from '@tauri-apps/api/core'
import { compact } from 'es-toolkit/array'
import * as v from 'valibot'
import { ref } from 'vue'

import { isTauri } from '@/app/tauri/env'

import type { OnboardingConnectionPatch } from './connections'
import {
  isOnboardingAccess,
  ONBOARDING_SERVER_PROVIDER,
  type OnboardingAccess,
  type OnboardingAnswers
} from './plan'

export interface DetectedEnvProvider {
  providerId: string
  envVar: string
}

export interface DetectedCLIConfig {
  clientId: string
  label: string
  providerId?: string
  hasApiKey?: boolean
  baseUrl?: string
  model?: string
  warnings?: string[]
}

export interface ImportedCLICredential {
  clientId: string
  providerId: string
  apiKey?: string
  baseUrl?: string
  model?: string
  warnings?: string[]
}

export interface DetectedLocalServer {
  id: 'ollama' | 'lmstudio'
  name: string
  baseURL: string
  models: string[]
}

export interface LocalAIEnvironment {
  envProviders: DetectedEnvProvider[]
  cliConfigs: DetectedCLIConfig[]
  localServers: DetectedLocalServer[]
}

const ollamaTagsSchema = v.object({
  models: v.optional(
    v.array(
      v.object({
        name: v.string()
      })
    )
  )
})

const openAIModelsSchema = v.object({
  data: v.optional(
    v.array(
      v.object({
        id: v.string()
      })
    )
  )
})

const PROBE_TIMEOUT_MS = 1500

async function probeOllama(): Promise<DetectedLocalServer | null> {
  try {
    const response = await fetch('http://127.0.0.1:11434/api/tags', {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
    })
    if (!response.ok) return null
    const parsed = v.safeParse(ollamaTagsSchema, await response.json())
    if (!parsed.success) return null
    const models = compact((parsed.output.models ?? []).map((item) => item.name))
    return {
      id: 'ollama',
      name: 'Ollama',
      baseURL: 'http://localhost:11434/v1',
      models
    }
  } catch {
    return null
  }
}

async function probeLMStudio(): Promise<DetectedLocalServer | null> {
  try {
    const response = await fetch('http://127.0.0.1:1234/v1/models', {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
    })
    if (!response.ok) return null
    const parsed = v.safeParse(openAIModelsSchema, await response.json())
    if (!parsed.success) return null
    const models = compact((parsed.output.data ?? []).map((item) => item.id))
    return {
      id: 'lmstudio',
      name: 'LM Studio',
      baseURL: 'http://localhost:1234/v1',
      models
    }
  } catch {
    return null
  }
}

/**
 * Safely detects locally available AI sources:
 * - On Desktop: whitelisted AI API key env vars (presence metadata only) + local CLI configs.
 * - Everywhere: local Ollama / LM Studio HTTP servers with a short 1.5s timeout.
 */
export async function detectLocalAIEnvironment(): Promise<LocalAIEnvironment> {
  let envProviders: DetectedEnvProvider[] = []
  let cliConfigs: DetectedCLIConfig[] = []

  if (isTauri()) {
    try {
      const result = await invoke<{
        envProviders?: DetectedEnvProvider[]
        cliConfigs?: DetectedCLIConfig[]
      }>('detect_local_ai_sources')
      envProviders = result.envProviders ?? []
      cliConfigs = result.cliConfigs ?? []
    } catch (error) {
      console.warn('Local AI source detection unavailable:', error)
    }
  }

  const [ollama, lmstudio] = await Promise.all([probeOllama(), probeLMStudio()])
  const localServers: DetectedLocalServer[] = []
  if (ollama) localServers.push(ollama)
  if (lmstudio) localServers.push(lmstudio)

  return {
    envProviders,
    cliConfigs,
    localServers
  }
}

/**
 * Reads a single whitelisted AI API key from the Desktop process environment.
 * Must only be called after an explicit user click on "Import".
 */
export async function readLocalAIEnvKey(envVar: string): Promise<string | null> {
  if (!isTauri()) return null
  try {
    const key = await invoke<string | null>('read_local_ai_env_key', { envVar })
    return key?.trim() ? key.trim() : null
  } catch {
    return null
  }
}

/**
 * Reads a parsed local CLI credential (Claude Code, Codex, Gemini CLI, OpenCode)
 * after an explicit user click on "Import".
 */
export async function readLocalCLICredential(
  clientId: string,
  providerId?: string
): Promise<ImportedCLICredential | null> {
  if (!isTauri()) return null
  try {
    return await invoke<ImportedCLICredential | null>('read_local_cli_credential', {
      clientId,
      providerId: providerId ?? null
    })
  } catch {
    return null
  }
}

interface LocalAIDetectionOptions {
  answers: OnboardingAnswers
  updateConnection: (providerID: OnboardingAccess, patch: OnboardingConnectionPatch) => void
}

export function useLocalAIDetection({ answers, updateConnection }: LocalAIDetectionOptions) {
  const localEnv = ref<LocalAIEnvironment>({
    envProviders: [],
    cliConfigs: [],
    localServers: []
  })
  const localEnvScanning = ref(false)
  let scanned = false

  async function refreshLocalEnvironment(): Promise<void> {
    if (localEnvScanning.value) return
    localEnvScanning.value = true
    try {
      localEnv.value = await detectLocalAIEnvironment()
      scanned = true
    } finally {
      localEnvScanning.value = false
    }
  }

  function ensureLocalEnvironmentScanned(): void {
    if (!scanned) void refreshLocalEnvironment()
  }

  async function importDetectedEnvProvider(item: DetectedEnvProvider): Promise<boolean> {
    if (!isOnboardingAccess(item.providerId)) return false
    const key = await readLocalAIEnvKey(item.envVar)
    if (!key) return false
    if (!answers.access.includes(item.providerId)) {
      answers.access = [...answers.access, item.providerId]
    }
    updateConnection(item.providerId, { apiKey: key })
    return true
  }

  function importDetectedLocalServer(server: DetectedLocalServer): void {
    if (!answers.access.includes(ONBOARDING_SERVER_PROVIDER)) {
      answers.access = [...answers.access, ONBOARDING_SERVER_PROVIDER]
    }
    updateConnection(ONBOARDING_SERVER_PROVIDER, {
      customBaseURL: server.baseURL,
      customModelID: server.models[0] ?? ''
    })
  }

  async function importDetectedCLIConfig(item: DetectedCLIConfig): Promise<boolean> {
    const credential = await readLocalCLICredential(item.clientId, item.providerId)
    if (!credential?.apiKey) return false
    const targetProvider = isOnboardingAccess(credential.providerId)
      ? credential.providerId
      : ONBOARDING_SERVER_PROVIDER
    if (!answers.access.includes(targetProvider)) {
      answers.access = [...answers.access, targetProvider]
    }
    const patch: OnboardingConnectionPatch = { apiKey: credential.apiKey }
    if (credential.baseUrl) patch.customBaseURL = credential.baseUrl
    if (credential.model) patch.customModelID = credential.model
    updateConnection(targetProvider, patch)
    return true
  }

  return {
    localEnv,
    localEnvScanning,
    refreshLocalEnvironment,
    ensureLocalEnvironmentScanned,
    importDetectedEnvProvider,
    importDetectedCLIConfig,
    importDetectedLocalServer
  }
}
