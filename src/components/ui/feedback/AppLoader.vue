<script setup lang="ts">
import { computed } from 'vue'

export type AppLoaderVariant = 'dot-field' | 'level-bars' | 'stack-blocks' | 'tide-ring'
export type AppLoaderSize = 'xs' | 'sm' | 'md'

const SIZE_REM: Record<AppLoaderSize, string> = {
  xs: '0.75rem',
  sm: '0.9375rem',
  md: '1.125rem'
}

const DOT_FIELD_DIAGONALS = [0, 1, 2, 1, 2, 3, 2, 3, 4] as const
const LEVEL_BAR_INDICES = [0, 1, 2, 3, 4] as const
const STACK_BLOCK_INDICES = [1, 2, 3] as const

const { variant = 'tide-ring', size = 'sm' } = defineProps<{
  variant?: AppLoaderVariant
  size?: AppLoaderSize
}>()

const sizeStyle = computed(() => ({ '--um-size': SIZE_REM[size] }))
</script>

<template>
  <span :class="['um-loader', `um-loader-${variant}`]" :style="sizeStyle" aria-hidden="true">
    <template v-if="variant === 'dot-field'">
      <span
        v-for="(diag, index) in DOT_FIELD_DIAGONALS"
        :key="index"
        :class="['um-df-cell', `um-df-${diag}`]"
      />
    </template>
    <template v-else-if="variant === 'level-bars'">
      <span v-for="bar in LEVEL_BAR_INDICES" :key="bar" :class="['um-lb-bar', `um-lb-${bar}`]" />
    </template>
    <template v-else-if="variant === 'stack-blocks'">
      <span
        v-for="tile in STACK_BLOCK_INDICES"
        :key="tile"
        :class="['um-sb-tile', `um-sb-${tile}`]"
      />
    </template>
    <template v-else>
      <span class="um-tr-track" />
      <span class="um-tr-arc" />
    </template>
  </span>
</template>
