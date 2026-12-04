<script setup lang="ts">
import { uniq } from 'es-toolkit/array'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { THINKING_LEVELS, type ThinkingLevel } from '@/app/ai/models'
import {
  isBuiltInThinkingLevel,
  resolveModelThinkingLevels,
  THINKING_LEVEL_PRESETS,
  thinkingLevelLabel
} from '@/app/ai/models/thinking'

const modelValue = defineModel<ThinkingLevel[]>({ default: () => [] })
const customLabels = defineModel<Record<string, string>>('labels', { default: () => ({}) })
const emit = defineEmits<{ change: [levels: readonly ThinkingLevel[]] }>()

const ai = useMessages('ai')
const draftKey = ref('')
const draftLabel = ref('')

const activeLevels = computed(() => resolveModelThinkingLevels(modelValue.value))
const activeSet = computed(() => new Set(activeLevels.value))

const isCustomized = computed(
  () =>
    modelValue.value.length > 0 &&
    !(
      modelValue.value.length === THINKING_LEVELS.length &&
      THINKING_LEVELS.every((level, index) => modelValue.value[index] === level)
    )
)

const builtInOrder = new Map<string, number>(
  THINKING_LEVELS.map((level, index) => [level, index])
)

function labelFor(key: ThinkingLevel): string {
  return thinkingLevelLabel(key, ai.value, customLabels.value)
}

function commitLevels(next: readonly ThinkingLevel[]): void {
  const cleaned = uniq(next.map((item) => item.trim()).filter((item) => item.length > 0))
  if (cleaned.length === 0) return
  const isDefaultAll =
    cleaned.length === THINKING_LEVELS.length &&
    THINKING_LEVELS.every((level, index) => cleaned[index] === level)
  modelValue.value = isDefaultAll ? [] : cleaned
  emit('change', cleaned)
}

function toggleBuiltIn(level: ThinkingLevel): void {
  if (activeSet.value.has(level)) {
    if (activeLevels.value.length <= 1) return
    commitLevels(activeLevels.value.filter((item) => item !== level))
    return
  }
  // Keep built-in levels ordered low -> high while preserving any custom levels in place.
  const next = [...activeLevels.value, level]
  const builtIns = next
    .filter((item) => isBuiltInThinkingLevel(item))
    .sort((a, b) => (builtInOrder.get(a) ?? 99) - (builtInOrder.get(b) ?? 99))
  const customs = next.filter((item) => !isBuiltInThinkingLevel(item))
  commitLevels([...builtIns, ...customs])
}

function addCustomLevel(): void {
  const key = draftKey.value.trim()
  if (!key) return
  const label = draftLabel.value.trim()
  if (label) {
    customLabels.value = { ...customLabels.value, [key]: label }
  }
  commitLevels([...activeLevels.value, key])
  draftKey.value = ''
  draftLabel.value = ''
}

function removeLevel(key: ThinkingLevel): void {
  if (activeLevels.value.length <= 1) return
  commitLevels(activeLevels.value.filter((item) => item !== key))
}

function moveLevel(index: number, delta: -1 | 1): void {
  const target = index + delta
  if (target < 0 || target >= activeLevels.value.length) return
  const next = [...activeLevels.value]
  const [moved] = next.splice(index, 1)
  next.splice(target, 0, moved)
  commitLevels(next)
}

function applyPreset(levels: readonly ThinkingLevel[]): void {
  commitLevels(levels)
}

function resetAll(): void {
  modelValue.value = []
  customLabels.value = {}
  draftKey.value = ''
  draftLabel.value = ''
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
  <div class="flex flex-col gap-2.5" data-test-id="profile-custom-thinking-levels">
    <!-- Quick presets & reset -->
    <div class="flex flex-wrap items-center gap-1.5 text-2xs">
      <button
        type="button"
        class="rounded border px-2 py-0.5 transition-colors"
        :class="
          !isCustomized
            ? 'border-accent/50 bg-accent/10 font-medium text-accent'
            : 'border-border bg-transparent text-muted hover:bg-hover hover:text-surface'
        "
        data-test-id="thinking-preset-default"
        @click="resetAll"
      >
        {{ ai.thinkingDefault }}
      </button>
      <button
        v-for="preset in THINKING_LEVEL_PRESETS"
        :key="preset.id"
        type="button"
        class="rounded border px-2 py-0.5 transition-colors"
        :class="
          isPresetActive(preset.levels)
            ? 'border-accent/50 bg-accent/10 font-medium text-accent'
            : 'border-border bg-transparent text-muted hover:bg-hover hover:text-surface'
        "
        v-test-id="`thinking-preset-${preset.id}`"
        @click="applyPreset(preset.levels)"
      >
        {{ preset.label }}
      </button>
    </div>

    <!-- Built-in levels (ordered low -> high, showing both Value and Key) -->
    <div class="flex flex-wrap gap-1.5">
      <button
        v-for="level in THINKING_LEVELS"
        :key="level"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-2xs transition-colors"
        :class="
          activeSet.has(level)
            ? 'border-accent/50 bg-accent/10 text-surface'
            : 'border-border bg-panel text-muted hover:bg-hover hover:text-surface'
        "
        v-test-id="`thinking-builtin-${level}`"
        @click="toggleBuiltIn(level)"
      >
        <span class="font-medium">{{ labelFor(level) }}</span>
        <span class="font-mono text-4xs text-muted">{{ level }}</span>
      </button>
    </div>

    <!-- Active ordered list (shows Value + Key with low -> high ordering controls) -->
    <div
      class="flex flex-col divide-y divide-border/60 rounded-md border border-border bg-panel"
      data-test-id="thinking-active-list"
    >
      <div
        v-for="(level, index) in activeLevels"
        :key="level"
        class="flex items-center gap-2 px-2 py-1 text-2xs"
      >
        <span class="w-4 shrink-0 text-center font-mono text-4xs text-muted">{{ index + 1 }}</span>
        <span class="min-w-0 flex-1 truncate font-medium text-surface">{{ labelFor(level) }}</span>
        <span
          class="shrink-0 rounded border border-border/70 bg-canvas px-1.5 py-0.5 font-mono text-4xs text-muted"
        >
          {{ level }}
        </span>
        <div class="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            class="inline-flex size-5 items-center justify-center rounded text-muted transition-colors hover:bg-hover hover:text-surface disabled:opacity-30"
            :disabled="index === 0"
            :aria-label="`Move ${level} up`"
            @click="moveLevel(index, -1)"
          >
            <icon-ph-arrow-up class="size-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="inline-flex size-5 items-center justify-center rounded text-muted transition-colors hover:bg-hover hover:text-surface disabled:opacity-30"
            :disabled="index === activeLevels.length - 1"
            :aria-label="`Move ${level} down`"
            @click="moveLevel(index, 1)"
          >
            <icon-ph-arrow-down class="size-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="inline-flex size-5 items-center justify-center rounded text-muted transition-colors hover:bg-hover hover:text-surface disabled:opacity-30"
            :disabled="activeLevels.length <= 1"
            :aria-label="`Remove ${level}`"
            @click="removeLevel(level)"
          >
            <icon-ph-x class="size-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>

    <!-- Add custom Key + Value -->
    <div class="flex items-center gap-1.5">
      <input
        v-model="draftKey"
        type="text"
        class="h-7 min-w-0 flex-1 rounded-md border border-border bg-panel px-2 font-mono text-xs text-surface outline-none placeholder:font-sans placeholder:text-muted focus:border-accent"
        placeholder="Key (e.g. max)"
        aria-label="Thinking level key"
        data-test-id="profile-custom-thinking-key-input"
        @keydown.enter.prevent="addCustomLevel"
      />
      <input
        v-model="draftLabel"
        type="text"
        class="h-7 min-w-0 flex-1 rounded-md border border-border bg-panel px-2 text-xs text-surface outline-none placeholder:text-muted focus:border-accent"
        placeholder="Value (e.g. 极限)"
        aria-label="Thinking level value"
        data-test-id="profile-custom-thinking-label-input"
        @keydown.enter.prevent="addCustomLevel"
      />
      <button
        type="button"
        class="h-7 shrink-0 rounded-md border border-border bg-panel px-2.5 text-2xs font-medium text-surface transition-colors hover:bg-hover disabled:opacity-40"
        :disabled="!draftKey.trim()"
        data-test-id="profile-custom-thinking-add-btn"
        @click="addCustomLevel"
      >
        {{ ai.thinkingLevelsAddAction }}
      </button>
    </div>
  </div>
</template>
