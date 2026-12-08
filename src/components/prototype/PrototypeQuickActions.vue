<script setup lang="ts">
import { computed } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'

import { chatDocumentId } from '@/app/ai/chat/history/document'
import { getHTMLPrototype, openHTMLPrototypeModal } from '@/app/ai/prototype/html-store'
import { useEditorStore } from '@/app/editor/active-store'
import IconButton from '@/components/ui/button/IconButton.vue'

const store = useEditorStore()
const isDeck = computed(() => resolveEditorProfile(store.state).filmstrip)

const docId = computed(() => chatDocumentId(store))
const htmlPrototype = computed(() => getHTMLPrototype(docId.value))

function openHTMLPrototype(): void {
  if (!docId.value) return
  openHTMLPrototypeModal(docId.value)
}
</script>

<template>
  <IconButton
    v-if="!isDeck && htmlPrototype"
    label="试玩 HTML 交互原型"
    data-test-id="toolbar-open-html-prototype"
    class="h-7 w-7 rounded-md border border-accent/40 bg-accent/10 text-accent shadow-(--surface-control-shadow) transition-colors hover:bg-accent/15"
    @click="openHTMLPrototype"
  >
    <icon-lucide-sparkles class="size-3.5" />
  </IconButton>
</template>
