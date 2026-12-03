<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { Color } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import { initials } from '@/app/presence/initials'

import { personFill } from './color'
import type { PresenceVoice } from './rows'
import { avatar, avatarStack } from './ui'

/** A person's custom photo or initials on their color, with agent count and call state. */
const {
  name,
  color,
  image = null,
  agentCount = 0,
  size = 'sm',
  bordered = true,
  following = false,
  interactive = false,
  voice
} = defineProps<{
  name: string
  color: Color
  image?: string | null
  agentCount?: number
  size?: 'sm' | 'md' | 'lg'
  bordered?: boolean
  following?: boolean
  interactive?: boolean
  voice?: PresenceVoice
}>()

const messages = useMessages('collaboration')
const ui = avatarStack()
const imageFailed = ref(false)
watch(
  () => image,
  () => {
    imageFailed.value = false
  }
)
const showImage = computed(() => Boolean(image) && !imageFailed.value)
const voiceState = computed(() => {
  if (!voice) return 'none'
  return voice.speaking ? 'speaking' : 'listening'
})
</script>

<template>
  <span :class="ui.person()" :data-voice="voiceState === 'none' ? undefined : voiceState">
    <span
      :class="avatar({ size, bordered, following, interactive, voice: voiceState })"
      :style="showImage ? undefined : { background: personFill(color) }"
    >
      <img
        v-if="showImage"
        :src="image ?? undefined"
        alt=""
        draggable="false"
        class="size-full object-cover"
        @error="imageFailed = true"
      />
      <template v-else>{{ initials(name) }}</template>
    </span>
    <span
      v-if="voice?.muted"
      role="img"
      :aria-label="messages.muted"
      :class="ui.muted()"
      data-test-id="presence-muted"
    >
      <icon-lucide-mic-off :class="ui.mutedIcon()" aria-hidden="true" />
    </span>
    <span v-if="agentCount > 0" :class="ui.badge()">
      <icon-ph-sparkle :class="ui.badgeIcon()" aria-hidden="true" />{{ agentCount }}
    </span>
  </span>
</template>
