<script setup lang="ts">
import { computed } from 'vue'

import type { EditorPreparationProgress } from '@/app/editor/preparation/types'
import { preparationPercent } from '@/components/preparation/presentation'
import AppLoader from '@/components/ui/feedback/AppLoader.vue'

const { progress } = defineProps<{
  progress: EditorPreparationProgress | null
}>()

const percent = computed(() => preparationPercent(progress))
</script>

<template>
  <span
    role="progressbar"
    :aria-valuenow="percent ?? undefined"
    :aria-valuemin="percent === null ? undefined : 0"
    :aria-valuemax="percent === null ? undefined : 100"
    aria-label="Preparing document"
    class="relative flex size-3.5 shrink-0 items-center justify-center text-primary"
  >
    <AppLoader variant="tide-ring" size="xs" />
  </span>
</template>
