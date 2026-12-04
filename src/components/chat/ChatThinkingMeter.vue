<script setup lang="ts">
import { computed } from 'vue'

import type { ThinkingLevel } from '@/app/ai/models/types'

import { chatThinkingTheme } from './ui'

const { level, index, total } = defineProps<{
  level: ThinkingLevel
  index?: number
  total?: number
}>()
const ui = chatThinkingTheme()

/** Bars per level. The provider default fills every bar in grey: the provider decides. */
const FILLED: Record<string, number> = {
  default: 5,
  off: 0,
  minimal: 1,
  low: 2,
  medium: 3,
  high: 4,
  xhigh: 5,
  max: 5
}
const BAR_HEIGHTS = ['40%', '55%', '70%', '85%', '100%']
const filled = computed(() => {
  if (Object.hasOwn(FILLED, level)) return FILLED[level]
  if (index !== undefined && total !== undefined && total > 1) {
    return Math.max(1, Math.min(5, Math.round((index / (total - 1)) * 5)))
  }
  return 3
})
</script>

<template>
  <span :class="ui.meter()" :data-level="level" aria-hidden="true" data-slot="thinking-meter">
    <span
      v-for="(height, index) in BAR_HEIGHTS"
      :key="height"
      :class="ui.bar()"
      :data-filled="index < filled"
      :style="{ height }"
    />
  </span>
</template>
