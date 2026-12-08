<script setup lang="ts">
import { computed } from 'vue'

import { useSelectionState } from '@open-pencil/vue/editor/selection-state'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import {
  listPageDestinationFrames,
  readNodeInteractions,
  setNodeInteractions,
  showPrototypeFlows,
  type PrototypeAction,
  type PrototypeInteraction,
  type PrototypeOverlayPosition,
  type PrototypeTransition,
  type PrototypeTrigger
} from '@/app/editor/prototype/interactions'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

const store = useEditorStore()
const panels = useMessages('panels')
const { selectedNode: node } = useSelectionState()

const interactions = useSceneComputed<PrototypeInteraction[]>(() => {
  const current = node.value
  return current ? readNodeInteractions(store.graph.getNode(current.id)) : []
})

const destinationFrames = useSceneComputed(() => {
  const currentId = node.value?.id
  return listPageDestinationFrames(store.graph, store.state.currentPageId).filter(
    (frame) => frame.id !== currentId
  )
})

const triggerOptions = computed(() => [
  { value: 'ON_CLICK' as const, label: panels.value.interactionTriggerClick },
  { value: 'ON_HOVER' as const, label: panels.value.interactionTriggerHover }
])

const actionOptions = computed(() => [
  { value: 'NAVIGATE' as const, label: panels.value.interactionNavigate },
  { value: 'OPEN_OVERLAY' as const, label: panels.value.interactionOpenOverlay },
  { value: 'CLOSE_OVERLAY' as const, label: panels.value.interactionCloseOverlay },
  { value: 'BACK' as const, label: panels.value.interactionBack },
  { value: 'OPEN_LINK' as const, label: panels.value.interactionOpenLink }
])

const transitionOptions = computed(() => [
  { value: 'INSTANT' as const, label: panels.value.interactionTransitionInstant },
  { value: 'DISSOLVE' as const, label: panels.value.interactionTransitionDissolve },
  { value: 'SLIDE_LEFT' as const, label: panels.value.interactionTransitionSlideLeft },
  { value: 'SLIDE_RIGHT' as const, label: panels.value.interactionTransitionSlideRight },
  { value: 'SLIDE_UP' as const, label: panels.value.interactionTransitionSlideUp },
  { value: 'SLIDE_DOWN' as const, label: panels.value.interactionTransitionSlideDown }
])

const overlayPositionOptions = computed(() => [
  { value: 'CENTER' as const, label: panels.value.interactionOverlayCenter },
  { value: 'TOP_CENTER' as const, label: panels.value.interactionOverlayTop },
  { value: 'BOTTOM_CENTER' as const, label: panels.value.interactionOverlayBottom },
  { value: 'LEFT' as const, label: panels.value.interactionOverlayLeft },
  { value: 'RIGHT' as const, label: panels.value.interactionOverlayRight }
])

const destinationOptions = computed(() => [
  { value: '', label: panels.value.interactionSelectFrame },
  ...destinationFrames.value.map((frame) => ({ value: frame.id, label: frame.name }))
])

const canAddMore = computed(() => interactions.value.length < 2)

function saveInteractions(next: PrototypeInteraction[]): void {
  const current = node.value
  if (!current) return
  setNodeInteractions(store, current.id, next)
}

function addInteraction(): void {
  const existing = interactions.value
  const hasClick = existing.some((item) => item.trigger === 'ON_CLICK')
  const trigger: PrototypeTrigger = hasClick ? 'ON_HOVER' : 'ON_CLICK'
  const firstFrame = destinationFrames.value[0]?.id
  let nextItem: PrototypeInteraction
  if (trigger === 'ON_HOVER' && firstFrame) {
    nextItem = {
      trigger,
      action: 'OPEN_OVERLAY',
      destinationId: firstFrame,
      overlayPosition: 'CENTER',
      overlayBackdrop: false,
      closeOnOutsideClick: true
    }
  } else if (firstFrame) {
    nextItem = {
      trigger,
      action: 'NAVIGATE',
      destinationId: firstFrame,
      transition: 'DISSOLVE'
    }
  } else {
    nextItem = { trigger, action: 'BACK' }
  }
  saveInteractions([...existing, nextItem])
}

function removeAt(index: number): void {
  saveInteractions(interactions.value.filter((_, i) => i !== index))
}

function updateAt(index: number, patch: Partial<PrototypeInteraction>): void {
  const next = interactions.value.map((item, i) => (i === index ? { ...item, ...patch } : item))
  saveInteractions(next)
}

function onTriggerChange(index: number, trigger: string): void {
  const typed = trigger as PrototypeTrigger
  const duplicate = interactions.value.some((item, i) => i !== index && item.trigger === typed)
  if (duplicate) return
  updateAt(index, { trigger: typed })
}

function onActionChange(index: number, action: string): void {
  const typed = action as PrototypeAction
  const current = interactions.value[index]
  if (!current) return
  const fallbackFrame = current.destinationId ?? destinationFrames.value[0]?.id ?? ''
  if (typed === 'NAVIGATE') {
    updateAt(index, {
      action: 'NAVIGATE',
      destinationId: fallbackFrame || undefined,
      transition: current.transition ?? 'DISSOLVE',
      url: undefined,
      overlayPosition: undefined,
      overlayBackdrop: undefined,
      closeOnOutsideClick: undefined
    })
  } else if (typed === 'OPEN_OVERLAY') {
    updateAt(index, {
      action: 'OPEN_OVERLAY',
      destinationId: fallbackFrame || undefined,
      overlayPosition: current.overlayPosition ?? 'CENTER',
      overlayBackdrop: current.overlayBackdrop ?? current.trigger === 'ON_CLICK',
      closeOnOutsideClick: current.closeOnOutsideClick ?? true,
      url: undefined,
      transition: undefined
    })
  } else if (typed === 'OPEN_LINK') {
    updateAt(index, {
      action: 'OPEN_LINK',
      url: current.url ?? 'https://',
      destinationId: undefined,
      transition: undefined,
      overlayPosition: undefined,
      overlayBackdrop: undefined,
      closeOnOutsideClick: undefined
    })
  } else {
    updateAt(index, {
      action: typed,
      destinationId: undefined,
      url: undefined,
      transition: undefined,
      overlayPosition: undefined,
      overlayBackdrop: undefined,
      closeOnOutsideClick: undefined
    })
  }
}

function onDestinationChange(index: number, destinationId: string): void {
  updateAt(index, { destinationId: destinationId || undefined })
}

function onTransitionChange(index: number, transition: string): void {
  updateAt(index, { transition: transition as PrototypeTransition })
}

function onOverlayPositionChange(index: number, position: string): void {
  updateAt(index, { overlayPosition: position as PrototypeOverlayPosition })
}

function onCheckboxChange(
  index: number,
  field: 'overlayBackdrop' | 'closeOnOutsideClick',
  event: Event
): void {
  const checked = (event.target as HTMLInputElement).checked
  updateAt(index, { [field]: checked })
}

function onURLInput(index: number, event: Event): void {
  const value = (event.target as HTMLInputElement).value
  updateAt(index, { url: value })
}

function previewPrototype(): void {
  store.presentFrames([])
}
</script>

<template>
  <PanelSection
    v-if="node"
    :label="panels.interaction"
    :empty="interactions.length === 0"
    data-test-id="interaction-section"
  >
    <template #actions>
      <IconButton
        v-if="canAddMore"
        :label="panels.interactionAdd"
        data-test-id="interaction-add"
        @click="addInteraction"
      >
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
    </template>

    <div v-if="interactions.length > 0" class="space-y-2">
      <div
        v-for="(item, index) in interactions"
        :key="`${item.trigger}-${index}`"
        class="space-y-1.5 rounded-md border border-border/70 bg-hover/25 p-2"
      >
        <div class="flex items-center gap-1.5 text-2xs">
          <AppSelect
            :model-value="item.trigger"
            :options="triggerOptions"
            :label="panels.interactionTrigger"
            :ui="{ trigger: 'flex-1 min-w-0' }"
            @update:model-value="(val) => onTriggerChange(index, val)"
          />
          <IconButton
            :label="panels.interactionRemove"
            :data-test-id="`interaction-remove-${index}`"
            @click="removeAt(index)"
          >
            <icon-lucide-x class="size-3" />
          </IconButton>
        </div>

        <div class="flex items-center justify-between gap-2 text-2xs">
          <span class="shrink-0 text-muted">{{ panels.interactionAction }}</span>
          <AppSelect
            :model-value="item.action"
            :options="actionOptions"
            :label="panels.interactionAction"
            :ui="{ trigger: 'flex-1 min-w-0' }"
            @update:model-value="(val) => onActionChange(index, val)"
          />
        </div>

        <div
          v-if="item.action === 'NAVIGATE' || item.action === 'OPEN_OVERLAY'"
          class="flex items-center justify-between gap-2 text-2xs"
        >
          <span class="shrink-0 text-muted">{{ panels.interactionDestination }}</span>
          <AppSelect
            :model-value="item.destinationId ?? ''"
            :options="destinationOptions"
            :label="panels.interactionDestination"
            :ui="{ trigger: 'flex-1 min-w-0' }"
            @update:model-value="(val) => onDestinationChange(index, val)"
          />
        </div>

        <div
          v-if="item.action === 'NAVIGATE'"
          class="flex items-center justify-between gap-2 text-2xs"
        >
          <span class="shrink-0 text-muted">{{ panels.interactionTransition }}</span>
          <AppSelect
            :model-value="item.transition ?? 'INSTANT'"
            :options="transitionOptions"
            :label="panels.interactionTransition"
            :ui="{ trigger: 'flex-1 min-w-0' }"
            @update:model-value="(val) => onTransitionChange(index, val)"
          />
        </div>

        <template v-if="item.action === 'OPEN_OVERLAY'">
          <div class="flex items-center justify-between gap-2 text-2xs">
            <span class="shrink-0 text-muted">{{ panels.interactionOverlayPosition }}</span>
            <AppSelect
              :model-value="item.overlayPosition ?? 'CENTER'"
              :options="overlayPositionOptions"
              :label="panels.interactionOverlayPosition"
              :ui="{ trigger: 'flex-1 min-w-0' }"
              @update:model-value="(val) => onOverlayPositionChange(index, val)"
            />
          </div>
          <div class="flex items-center gap-3 pt-0.5 text-2xs text-muted">
            <label class="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                :checked="item.overlayBackdrop !== false"
                class="accent-accent"
                @change="(e) => onCheckboxChange(index, 'overlayBackdrop', e)"
              />
              <span>{{ panels.interactionOverlayBackdrop }}</span>
            </label>
            <label class="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                :checked="item.closeOnOutsideClick !== false"
                class="accent-accent"
                @change="(e) => onCheckboxChange(index, 'closeOnOutsideClick', e)"
              />
              <span>{{ panels.interactionOverlayCloseOutside }}</span>
            </label>
          </div>
        </template>

        <div v-if="item.action === 'OPEN_LINK'" class="space-y-1">
          <input
            :value="item.url ?? ''"
            type="url"
            :placeholder="panels.interactionUrlPlaceholder"
            class="h-7 w-full rounded-md border border-border bg-input px-2 text-2xs text-surface placeholder:text-muted/70 focus:border-accent focus:outline-none"
            @change="(e) => onURLInput(index, e)"
          />
        </div>
      </div>

      <div class="flex items-center gap-1.5">
        <AppButton
          size="xs"
          :variant="showPrototypeFlows ? 'soft' : 'outline'"
          :color="showPrototypeFlows ? 'primary' : 'neutral'"
          class="shrink-0"
          data-test-id="interaction-toggle-flows"
          @click="showPrototypeFlows = !showPrototypeFlows"
        >
          <template #leading>
            <icon-lucide-git-branch class="size-3" />
          </template>
          {{ panels.interactionFlowLines }}
        </AppButton>
        <AppButton
          size="xs"
          variant="outline"
          color="neutral"
          class="flex-1 justify-center"
          data-test-id="interaction-preview"
          @click="previewPrototype"
        >
          <template #leading>
            <icon-lucide-play class="size-3" />
          </template>
          {{ panels.interactionPreview }}
        </AppButton>
      </div>
    </div>
  </PanelSection>
</template>
