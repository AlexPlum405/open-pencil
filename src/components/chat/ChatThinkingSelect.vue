<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { chatThinkingLevel, chatThinkingLevels } from '@/app/ai/chat/thinking'
import { designModelProfile } from '@/app/ai/models'
import { thinkingLevelLabel, thinkingLevelOptions } from '@/app/ai/models/thinking'
import type { ThinkingLevel } from '@/app/ai/models/types'
import ChatThinkingMeter from '@/components/chat/ChatThinkingMeter.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'

import { chatProfileTheme, chatThinkingTheme } from './ui'

const ai = useMessages('ai')
const ui = chatProfileTheme()
const thinking = chatThinkingTheme()
const open = ref(false)
const customLabels = computed(() => designModelProfile.value?.thinkingLevelLabels)
const options = computed(() =>
  thinkingLevelOptions(ai.value, chatThinkingLevels.value, customLabels.value)
)
const selectedLabel = computed(() =>
  thinkingLevelLabel(chatThinkingLevel.value, ai.value, customLabels.value)
)
const notchGridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${Math.max(1, options.value.length)}, minmax(0, 1fr))`
}))

const activeIndex = computed(() => {
  const index = options.value.findIndex((option) => option.value === chatThinkingLevel.value)
  return index !== -1 ? index : 0
})

const thumbStyle = computed(() => {
  const count = Math.max(1, options.value.length)
  const stepPct = 100 / count
  return {
    left: `calc(${activeIndex.value * stepPct}% + 0.125rem)`,
    width: `calc(${stepPct}% - 0.25rem)`
  }
})

function selectLevel(level: ThinkingLevel): void {
  chatThinkingLevel.value = level
}

function onRangeInput(event: Event): void {
  const target = event.target as HTMLInputElement
  const index = Number.parseInt(target.value, 10)
  const picked = options.value[index]
  if (picked) chatThinkingLevel.value = picked.value
}
</script>

<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        data-test-id="chat-thinking-selector"
        :aria-label="`${ai.thinkingLevel}: ${selectedLabel}`"
        :class="ui.trigger({ class: thinking.trigger() })"
      >
        <ChatThinkingMeter :level="chatThinkingLevel" :index="activeIndex" :total="options.length" />
        <span :class="thinking.label()">{{ selectedLabel }}</span>
        <icon-ph-caret-down :class="ui.triggerChevron()" aria-hidden="true" />
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent side="top" align="end" :side-offset="6" :class="thinking.popover()">
        <div :class="thinking.popoverHeader()">
          <span :class="thinking.popoverTitle()">{{ ai.thinkingLevel }}</span>
          <span :class="thinking.popoverBadge()">
            <ChatThinkingMeter
              :level="chatThinkingLevel"
              :index="activeIndex"
              :total="options.length"
            />
            <span>{{ selectedLabel }}</span>
          </span>
        </div>
        <div :class="thinking.notchWrap()">
          <div :class="thinking.notchTrack()">
            <span :class="thinking.notchThumb()" :style="thumbStyle" aria-hidden="true" />
            <div :class="thinking.notchDots()" :style="notchGridStyle" aria-hidden="true">
              <span
                v-for="(option, index) in options"
                :key="option.value"
                :class="thinking.notchDot()"
                :data-active="index === activeIndex || undefined"
              />
            </div>
            <input
              type="range"
              min="0"
              :max="options.length - 1"
              step="1"
              :value="activeIndex"
              :aria-label="ai.thinkingLevel"
              :aria-valuetext="selectedLabel"
              :class="thinking.notchRange()"
              @input="onRangeInput"
            />
          </div>
          <div
            role="radiogroup"
            :aria-label="ai.thinkingLevel"
            :class="thinking.notchLabels()"
            :style="notchGridStyle"
          >
            <button
              v-for="option in options"
              :key="option.value"
              type="button"
              role="radio"
              :aria-checked="option.value === chatThinkingLevel"
              :data-active="option.value === chatThinkingLevel || undefined"
              :class="thinking.notchLabel()"
              @click="selectLevel(option.value)"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
