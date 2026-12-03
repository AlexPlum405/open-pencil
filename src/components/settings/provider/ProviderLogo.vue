<script setup lang="ts">
import type { Component } from 'vue'
import { computed } from 'vue'
import IconAnthropic from '~icons/ai/anthropic'
import IconAntigravity from '~icons/ai/antigravity'
import IconClaude from '~icons/ai/claude'
import IconClaudeCode from '~icons/ai/claudecode'
import IconCodex from '~icons/ai/codex'
import IconCursor from '~icons/ai/cursor'
import IconDeepSeek from '~icons/ai/deepseek'
import IconGemini from '~icons/ai/gemini'
import IconGeminiCLI from '~icons/ai/geminicli'
import IconGrok from '~icons/ai/grok'
import IconKimi from '~icons/ai/kimi'
import IconLMStudio from '~icons/ai/lmstudio'
import IconMeta from '~icons/ai/meta'
import IconMiniMax from '~icons/ai/minimax'
import IconMistral from '~icons/ai/mistral'
import IconOllama from '~icons/ai/ollama'
import IconOpenAI from '~icons/ai/openai'
import IconOpenRouter from '~icons/ai/openrouter'
import IconQwen from '~icons/ai/qwen'
import IconZai from '~icons/ai/zai'
import IconZhipu from '~icons/ai/zhipu'
import IconCpu from '~icons/ph/cpu'

/** A provider, agent, or server preset such as `ollama`, optionally paired with a model ID. */
const { provider, model = '' } = defineProps<{
  provider: string
  /** Used to infer a model-family logo for custom OpenAI/Anthropic-compatible endpoints. */
  model?: string
}>()

const LOGOS: Record<string, Component> = {
  anthropic: IconAnthropic,
  openai: IconOpenAI,
  chatgpt: IconOpenAI,
  google: IconGemini,
  openrouter: IconOpenRouter,
  deepseek: IconDeepSeek,
  zai: IconZai,
  minimax: IconMiniMax,
  ollama: IconOllama,
  lmstudio: IconLMStudio,
  'acp:claude-code': IconClaudeCode,
  'acp:codex': IconCodex,
  'acp:cursor': IconCursor,
  'acp:antigravity': IconAntigravity,
  'acp:gemini-cli': IconGeminiCLI,
  'acp:grok-build': IconGrok,
  'harness:pi': IconCpu
}

const MODEL_FAMILY_LOGOS: ReadonlyArray<readonly [RegExp, Component]> = [
  [/claude|anthropic/i, IconClaude],
  [/\b(?:gpt|o1|o3|o4|chatgpt)\b|openai/i, IconOpenAI],
  [/gemini/i, IconGemini],
  [/deepseek/i, IconDeepSeek],
  [/qwen|qwq/i, IconQwen],
  [/kimi|moonshot/i, IconKimi],
  [/glm|zhipu/i, IconZhipu],
  [/minimax/i, IconMiniMax],
  [/grok/i, IconGrok],
  [/mistral|mixtral|codestral/i, IconMistral],
  [/llama/i, IconMeta]
]

function inferModelLogo(name: string): Component | null {
  if (!name) return null
  for (const [pattern, icon] of MODEL_FAMILY_LOGOS) {
    if (pattern.test(name)) return icon
  }
  return null
}

const logo = computed(() => LOGOS[provider] ?? inferModelLogo(model) ?? IconCpu)
</script>

<template>
  <component :is="logo" class="size-4 shrink-0" aria-hidden="true" data-slot="provider-logo" />
</template>
