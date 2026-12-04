<script setup lang="ts">
import { uniq } from 'es-toolkit/array'
import { computed, ref, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { THINKING_LEVELS, type ThinkingLevel } from '@/app/ai/models'
import {
  parseThinkingLevelKeys,
  resolveModelThinkingLevels,
  THINKING_LEVEL_PRESETS
} from '@/app/ai/models/thinking'

const modelValue = defineModel<ThinkingLevel[]>({ default: () => [] })
const emit = defineEmits<{ change: [levels: readonly ThinkingLevel[]] }>()

const ai = useMessages('ai')
const draftKey = ref('')
const inputRef = useTemplateRef<HTMLInputElement>('inputRef')

const activeLevels = computed(() => resolveModelThinkingLevels(modelValue.value))
const isCustomized = computed(
  () =>
    modelValue.value.length > 0 &&
    !(
      modelValue.value.length === THINKING_LEVELS.length &&
      THINKING_LEVELS.every((level, index) => modelValue.value[index] === level)
    )
)

function commitLevels(next: readonly ThinkingLevel[]): void {
  const cleaned = uniq(next.map((item) => item.trim()).filter((item) => item.length > 0))
  if (cleaned.length === 0) return
  const isDefaultAll =
    cleaned.length === THINKING_LEVELS.length &&
    THINKING_LEVELS.every((level, index) => cleaned[index] === level)
  modelValue.value = isDefaultAll ? [] : cleaned
  emit('change', cleaned)
}

function addFromInput(): void {
  const keys = parseThinkingLevelKeys(draftKey.value)
  if (keys.length === 0) return
  commitLevels([...activeLevels.value, ...keys])
  draftKey.value = ''
}

function removeKey(key: ThinkingLevel): void {
  if (activeLevels.value.length <= 1) return
  commitLevels(activeLevels.value.filter((item) => item !== key))
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
    if (draftKey.value.trim()) {
      event.preventDefault()
      addFromInput()
    }
    return
  }
  if (event.key === 'Backspace' && draftKey.value.length === 0 && activeLevels.value.length > 1) {
    event.preventDefault()
    commitLevels(activeLevels.value.slice(0, -1))
  }
}

function onPaste(event: ClipboardEvent): void {
  const text = event.clipboardData?.getData('text') ?? ''
  if (!/[\s,，|;]/.test(text)) return
  const keys = parseThinkingLevelKeys(text)
  if (keys.length <= 1) return
  event.preventDefault()
  commitLevels(keys)
  draftKey.value = ''
}

function applyPreset(levels: readonly ThinkingLevel[]): void {
  commitLevels(levels)
  draftKey.value = ''
}

function resetAll(): void {
  modelValue.value = []
  draftKey.value = ''
  emit('change', THINKING_LEVELS)
}

function isPresetActive(levels: readonly ThinkingLevel[]): boolean {
  return (
    activeLevels.value.length === levels.length &&
    levels.every((level, index) => activeLevels.value[index] === level)
  )
}
</script>

<template>
  <div class="flex flex-col gap-1.5" data-test-id="profile-custom-thinking-levels">
    <div
      class="flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-border bg-panel px-2 py-1.5 transition-colors focus-within:border-accent"
      @click="inputRef?.focus()"
    >
      <span
        v-for="level in activeLevels"
        :key="level"
        class="inline-flex items-center gap-1 rounded border border-border bg-hover px-1.5 py-0.5 font-mono text-2xs text-surface"
      >
        <span>{{ level }}</span>
        <button
          v-if="activeLevels.length > 1"
          type="button"
          class="inline-flex items-center text-muted transition-colors hover:text-surface"
          :aria-label="`Remove ${level}`"
          @click.stop="removeKey(level)"
        >
          <icon-ph-x class="size-2.5" aria-hidden="true" />
        </button>
      </span>
      <input
        ref="inputRef"
        v-model="draftKey"
        type="text"
        class="min-w-28 flex-1 bg-transparent font-mono text-xs text-surface outline-none placeholder:font-sans placeholder:text-muted"
        :aria-label="ai.thinkingLevelsAddPlaceholder"
        :placeholder="ai.thinkingLevelsAddPlaceholder"
        data-test-id="profile-custom-thinking-key-input"
        @keydown="onKeydown"
        @paste="onPaste"
        @blur="addFromInput"
      />
    </div>
    <div class="flex flex-wrap items-center gap-1.5 text-2xs text-muted">
      <button
        v-for="preset in THINKING_LEVEL_PRESETS"
        :key="preset.id"
        type="button"
        class="rounded border px-1.5 py-0.5 transition-colors"
        :class="
          isPresetActive(preset.levels)
            ? 'border-accent/50 bg-accent/10 text-accent'
            : 'border-border bg-transparent text-muted hover:bg-hover hover:text-surface'
        "
        v-test-id="`thinking-preset-${preset.id}`"
        @click="applyPreset(preset.levels)"
      >
        {{ preset.label }}
      </button>
      <button
        v-if="isCustomized"
        type="button"
        class="ms-auto rounded px-1.5 py-0.5 text-muted transition-colors hover:bg-hover hover:text-surface"
        @click="resetAll"
      >
        {{ ai.thinkingLevelsReset }}
      </button>
    </div>
  </div>
</template>
