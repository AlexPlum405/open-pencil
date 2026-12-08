<script setup lang="ts">
import { computed } from 'vue'

import { useSelectionState } from '@open-pencil/vue/editor/selection-state'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import {
  listPageDestinationFrames,
  readClickInteraction,
  setNodeInteractions,
  type PrototypeAction,
  type PrototypeInteraction
} from '@/app/editor/prototype/interactions'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

const store = useEditorStore()
const panels = useMessages('panels')
const { selectedNode: node } = useSelectionState()

const interaction = useSceneComputed<PrototypeInteraction | null>(() => {
  const current = node.value
  return current ? readClickInteraction(store.graph.getNode(current.id)) : null
})

const destinationFrames = useSceneComputed(() => {
  const currentId = node.value?.id
  return listPageDestinationFrames(store.graph, store.state.currentPageId).filter(
    (frame) => frame.id !== currentId
  )
})

const actionOptions = computed(() => [
  { value: 'NAVIGATE' as const, label: panels.value.interactionNavigate },
  { value: 'BACK' as const, label: panels.value.interactionBack },
  { value: 'OPEN_LINK' as const, label: panels.value.interactionOpenLink }
])

const destinationOptions = computed(() => [
  { value: '', label: panels.value.interactionSelectFrame },
  ...destinationFrames.value.map((frame) => ({ value: frame.id, label: frame.name }))
])

function updateInteraction(next: PrototypeInteraction | null): void {
  const current = node.value
  if (!current) return
  setNodeInteractions(store, current.id, next ? [next] : [])
}

function addDefaultInteraction(): void {
  const firstFrame = destinationFrames.value[0]?.id
  updateInteraction({
    trigger: 'ON_CLICK',
    action: firstFrame ? 'NAVIGATE' : 'BACK',
    ...(firstFrame ? { destinationId: firstFrame } : {})
  })
}

function onActionChange(action: string): void {
  const typed = action as PrototypeAction
  if (typed === 'NAVIGATE') {
    const fallback = interaction.value?.destinationId ?? destinationFrames.value[0]?.id ?? ''
    updateInteraction({
      trigger: 'ON_CLICK',
      action: 'NAVIGATE',
      ...(fallback ? { destinationId: fallback } : {})
    })
  } else if (typed === 'OPEN_LINK') {
    updateInteraction({
      trigger: 'ON_CLICK',
      action: 'OPEN_LINK',
      url: interaction.value?.url ?? 'https://'
    })
  } else {
    updateInteraction({ trigger: 'ON_CLICK', action: 'BACK' })
  }
}

function onDestinationChange(destinationId: string): void {
  updateInteraction({
    trigger: 'ON_CLICK',
    action: 'NAVIGATE',
    ...(destinationId ? { destinationId } : {})
  })
}

function onURLInput(event: Event): void {
  const value = (event.target as HTMLInputElement).value
  updateInteraction({
    trigger: 'ON_CLICK',
    action: 'OPEN_LINK',
    url: value
  })
}

function previewPrototype(): void {
  store.presentFrames([])
}
</script>

<template>
  <PanelSection
    v-if="node"
    :label="panels.interaction"
    :empty="!interaction"
    data-test-id="interaction-section"
  >
    <template #actions>
      <IconButton
        v-if="!interaction"
        :label="panels.interactionAdd"
        data-test-id="interaction-add"
        @click="addDefaultInteraction"
      >
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
      <IconButton
        v-else
        :label="panels.interactionRemove"
        data-test-id="interaction-remove"
        @click="updateInteraction(null)"
      >
        <icon-lucide-minus class="size-3.5" />
      </IconButton>
    </template>

    <div v-if="interaction" class="space-y-2">
      <div class="flex items-center justify-between gap-2 text-2xs">
        <span class="shrink-0 text-muted">{{ panels.interactionTriggerClick }}</span>
        <AppSelect
          :model-value="interaction.action"
          :options="actionOptions"
          :label="panels.interactionAction"
          :ui="{ trigger: 'flex-1 min-w-0' }"
          @update:model-value="onActionChange"
        />
      </div>

      <div
        v-if="interaction.action === 'NAVIGATE'"
        class="flex items-center justify-between gap-2 text-2xs"
      >
        <span class="shrink-0 text-muted">{{ panels.interactionDestination }}</span>
        <AppSelect
          :model-value="interaction.destinationId ?? ''"
          :options="destinationOptions"
          :label="panels.interactionDestination"
          :ui="{ trigger: 'flex-1 min-w-0' }"
          @update:model-value="onDestinationChange"
        />
      </div>

      <div v-else-if="interaction.action === 'OPEN_LINK'" class="space-y-1">
        <input
          :value="interaction.url ?? ''"
          type="url"
          :placeholder="panels.interactionUrlPlaceholder"
          class="h-7 w-full rounded-md border border-border bg-input px-2 text-2xs text-surface placeholder:text-muted/70 focus:border-accent focus:outline-none"
          @change="onURLInput"
        />
      </div>

      <AppButton
        size="xs"
        variant="outline"
        color="neutral"
        class="w-full justify-center"
        data-test-id="interaction-preview"
        @click="previewPrototype"
      >
        <template #leading>
          <icon-lucide-play class="size-3" />
        </template>
        {{ panels.interactionPreview }}
      </AppButton>
    </div>
  </PanelSection>
</template>
