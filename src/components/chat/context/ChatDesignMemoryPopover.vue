<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'

import { useSelectionState } from '@open-pencil/vue/editor/selection-state'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  addDesignDecision,
  buildDesignExemplar,
  distillDesignMemoryProposal,
  pinDesignExemplar,
  pruneMissingExemplars,
  removeDesignDecision,
  resolveMemoryProposal,
  toggleDesignDecision,
  unpinDesignExemplar,
  useDocumentDesignMemory
} from '@/app/ai/memory'
import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
import { toast } from '@/app/shell/ui'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'

const { documentKey } = defineProps<{
  documentKey: string | null
}>()

const ai = useMessages('ai')
const { selectedIds } = useSelectionState()
const open = ref(false)
const decisionDraft = ref('')
const distilling = ref(false)

const memory = useDocumentDesignMemory(() => documentKey)
const exemplars = computed(() => memory.value?.exemplars ?? [])
const decisions = computed(() => memory.value?.decisions ?? [])
const pendingProposals = computed(() =>
  (memory.value?.proposals ?? []).filter((item) => item.status === 'pending')
)
const activeDecisionCount = computed(() => decisions.value.filter((item) => item.enabled).length)
const totalActive = computed(() => exemplars.value.length + activeDecisionCount.value)
const canPinSelection = computed(() => selectedIds.value.size > 0 && Boolean(documentKey))

async function pinSelectedLayer(): Promise<void> {
  const store = getActiveEditorStoreOrNull()
  if (!store || !documentKey) return
  const nodeId = [...selectedIds.value][0]
  if (!nodeId) return
  const exemplar = await buildDesignExemplar(store, nodeId)
  if (!exemplar) return
  pinDesignExemplar(documentKey, exemplar)
  toast.info(ai.value.designMemoryPinned({ name: exemplar.name }))
}

function focusExemplar(nodeId: string, pageId: string): void {
  const store = getActiveEditorStoreOrNull()
  if (!store || !documentKey) return
  if (!store.graph.getNode(nodeId)) {
    pruneMissingExemplars(documentKey, store.graph)
    return
  }
  if (store.state.currentPageId !== pageId) store.switchPage(pageId)
  store.select([nodeId])
  store.zoomToSelection()
}

function unpin(nodeId: string): void {
  if (!documentKey) return
  unpinDesignExemplar(documentKey, nodeId)
}

function submitDecision(): void {
  if (!documentKey || !decisionDraft.value.trim()) return
  addDesignDecision(documentKey, { summary: decisionDraft.value, category: 'tone' })
  decisionDraft.value = ''
}

function onToggleDecision(id: string): void {
  if (!documentKey) return
  toggleDesignDecision(documentKey, id)
}

function onRemoveDecision(id: string): void {
  if (!documentKey) return
  removeDesignDecision(documentKey, id)
}

function onResolveProposal(id: string, accept: boolean): void {
  if (!documentKey) return
  resolveMemoryProposal(documentKey, id, accept)
}

async function runDistill(): Promise<void> {
  if (!memory.value || distilling.value) return
  distilling.value = true
  try {
    const proposal = await distillDesignMemoryProposal(memory.value)
    if (!proposal) toast.info(ai.value.designMemoryDistillEmpty)
  } catch {
    toast.error(ai.value.designMemoryDistillFailed)
  } finally {
    distilling.value = false
  }
}
</script>

<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        data-test-id="chat-design-memory-trigger"
        :aria-label="ai.designMemoryAria"
        :data-active="totalActive > 0 || undefined"
        class="relative inline-flex h-6 shrink-0 items-center gap-1 rounded-md border px-1.5 text-3xs font-medium whitespace-nowrap transition-colors duration-150"
        :class="
          totalActive > 0
            ? 'border-surface/30 bg-panel-secondary text-surface'
            : 'border-transparent bg-transparent text-muted hover:border-border hover:bg-hover hover:text-surface'
        "
      >
        <icon-ph-brain class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ ai.designMemoryTrigger }}</span>
        <span
          v-if="totalActive > 0"
          class="rounded bg-canvas px-1 text-4xs font-semibold text-surface"
        >
          {{ totalActive }}
        </span>
        <span
          v-if="pendingProposals.length > 0"
          class="size-1.5 rounded-full bg-accent"
          aria-hidden="true"
        />
      </button>
    </PopoverTrigger>

    <PopoverPortal>
      <PopoverContent
        side="top"
        align="start"
        :side-offset="6"
        data-test-id="chat-design-memory-popover"
        class="z-50 flex max-h-96 w-76 flex-col gap-2.5 overflow-y-auto rounded-xl border border-border bg-panel p-2.5 shadow-lg outline-none"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-2xs font-semibold text-surface">{{ ai.designMemoryTitle }}</span>
          <button
            v-if="exemplars.length > 0 || decisions.length > 0"
            type="button"
            data-test-id="design-memory-distill-btn"
            :disabled="distilling || pendingProposals.length > 0"
            class="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-1.5 py-0.5 text-3xs font-medium text-surface transition-colors hover:bg-hover disabled:opacity-45"
            @click="runDistill"
          >
            <icon-ph-sparkle class="size-3" aria-hidden="true" />
            <span>{{ distilling ? ai.designMemoryDistilling : ai.designMemoryDistill }}</span>
          </button>
        </div>

        <!-- Pending distiller proposals (human-in-the-loop) -->
        <div
          v-for="proposal in pendingProposals"
          :key="proposal.id"
          class="flex flex-col gap-1.5 rounded-lg border border-surface/30 bg-canvas p-2"
        >
          <div
            class="flex items-center gap-1 text-4xs font-semibold uppercase tracking-wide text-muted"
          >
            <icon-ph-sparkle class="size-3 text-surface" aria-hidden="true" />
            <span>{{ ai.designMemoryProposalBadge }}</span>
          </div>
          <p class="text-2xs font-medium text-surface">{{ proposal.rule }}</p>
          <p class="text-4xs text-muted">{{ proposal.rationale }}</p>
          <div class="flex justify-end gap-1.5 pt-0.5">
            <button
              type="button"
              class="rounded px-2 py-0.5 text-3xs text-muted hover:bg-hover hover:text-surface"
              @click="onResolveProposal(proposal.id, false)"
            >
              {{ ai.designMemoryDismiss }}
            </button>
            <button
              type="button"
              class="rounded border border-surface/30 bg-panel-secondary px-2 py-0.5 text-3xs font-medium text-surface hover:bg-hover"
              @click="onResolveProposal(proposal.id, true)"
            >
              {{ ai.designMemoryAccept }}
            </button>
          </div>
        </div>

        <!-- Pinned Exemplars -->
        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-3xs font-medium text-muted">{{ ai.designMemoryExemplars }}</span>
            <button
              type="button"
              data-test-id="design-memory-pin-selection"
              :disabled="!canPinSelection"
              class="inline-flex items-center gap-1 rounded-md border border-border bg-canvas px-1.5 py-0.5 text-3xs font-medium text-surface transition-colors hover:bg-hover disabled:opacity-40"
              @click="pinSelectedLayer"
            >
              <icon-ph-push-pin class="size-3" aria-hidden="true" />
              <span>{{ ai.designMemoryPinSelection }}</span>
            </button>
          </div>

          <p v-if="exemplars.length === 0" class="text-3xs leading-snug text-muted">
            {{ ai.designMemoryNoExemplars }}
          </p>

          <div v-else class="flex flex-col gap-1.5">
            <div
              v-for="item in exemplars"
              :key="item.nodeId"
              class="flex items-center gap-2 rounded-lg border border-border/80 bg-canvas p-1.5"
            >
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-2 text-start"
                @click="focusExemplar(item.nodeId, item.pageId)"
              >
                <img
                  v-if="item.thumbnailDataURL"
                  :src="item.thumbnailDataURL"
                  :alt="item.name"
                  class="size-9 shrink-0 rounded border border-border object-cover"
                />
                <span
                  v-else
                  class="flex size-9 shrink-0 items-center justify-center rounded border border-border bg-panel-secondary text-muted"
                  aria-hidden="true"
                >
                  <icon-ph-frame-corners class="size-4" />
                </span>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-2xs font-medium text-surface">{{ item.name }}</p>
                  <div class="mt-0.5 flex items-center gap-1">
                    <span class="text-4xs text-muted">{{ item.width }}×{{ item.height }}</span>
                    <span
                      v-for="(hex, idx) in item.fingerprint.colors.slice(0, 4)"
                      :key="idx"
                      class="size-2 rounded-full border border-border/60"
                      :style="{ backgroundColor: hex }"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </button>
              <button
                type="button"
                :aria-label="ai.designMemoryUnpin"
                class="shrink-0 rounded p-1 text-muted hover:bg-hover hover:text-surface"
                @click="unpin(item.nodeId)"
              >
                <icon-ph-x class="size-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <!-- Standing Decisions -->
        <div class="flex flex-col gap-1.5 border-t border-border/60 pt-2">
          <span class="text-3xs font-medium text-muted">{{ ai.designMemoryDecisions }}</span>
          <form class="flex items-center gap-1" @submit.prevent="submitDecision">
            <input
              v-model="decisionDraft"
              type="text"
              data-test-id="design-memory-decision-input"
              :placeholder="ai.designMemoryDecisionPlaceholder"
              :aria-label="ai.designMemoryDecisionPlaceholder"
              class="h-7 min-w-0 flex-1 rounded-md border border-border bg-canvas px-2 text-2xs text-surface placeholder:text-muted focus:border-surface/40 focus:outline-none"
            />
            <button
              type="submit"
              :disabled="!decisionDraft.trim()"
              :aria-label="ai.designMemoryAddDecision"
              class="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-canvas text-surface hover:bg-hover disabled:opacity-40"
            >
              <icon-ph-plus class="size-3.5" aria-hidden="true" />
            </button>
          </form>

          <div v-if="decisions.length > 0" class="flex flex-col gap-1">
            <div
              v-for="item in decisions"
              :key="item.id"
              class="flex items-start gap-1.5 rounded-md border border-border/60 bg-canvas/70 px-2 py-1"
            >
              <button
                type="button"
                role="checkbox"
                :aria-checked="item.enabled"
                :aria-label="item.summary"
                class="mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded border transition-colors"
                :class="
                  item.enabled
                    ? 'border-surface/40 bg-surface text-canvas'
                    : 'border-border bg-transparent text-transparent'
                "
                @click="onToggleDecision(item.id)"
              >
                <icon-ph-check-bold class="size-2.5" aria-hidden="true" />
              </button>
              <span
                class="min-w-0 flex-1 text-3xs leading-snug"
                :class="item.enabled ? 'text-surface' : 'text-muted line-through'"
              >
                {{ item.summary }}
              </span>
              <button
                type="button"
                :aria-label="ai.designMemoryRemoveDecision"
                class="shrink-0 rounded p-0.5 text-muted hover:bg-hover hover:text-surface"
                @click="onRemoveDecision(item.id)"
              >
                <icon-ph-x class="size-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
