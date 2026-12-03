<script setup lang="ts">
import { refAutoReset, tryOnScopeDispose, useObjectUrl } from '@vueuse/core'
import { computed, onActivated, onDeactivated, ref, shallowRef, watch } from 'vue'

import { useExport } from '@open-pencil/vue/document/export'
import { useMessages } from '@open-pencil/vue/i18n'
import { useRetainedActivity } from '@open-pencil/vue/lifecycle/retention'

import { useEditorStore } from '@/app/editor/active-store'
import ExportScaleInput from '@/components/properties/ExportScaleInput.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppCollapsible from '@/components/ui/collapsible/AppCollapsible.vue'
import AppLoader from '@/components/ui/feedback/AppLoader.vue'
import PanelItemRow from '@/components/ui/panel/PanelItemRow.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { CHECKERBOARD_BACKGROUND } from '@/theme/paint/checkerboard'

const editorStore = useEditorStore()
const panels = useMessages('panels')
const {
  activeTarget,
  activeName,
  activeSettings,
  targetIds,
  mixed,
  addSetting,
  removeSetting,
  updateScale,
  updateFormat,
  formatSupportsScale,
  formatOptions,
  scales,
  clampExportScale
} = useExport()

const previewBlob = shallowRef<Blob | null>(null)
const previewURL = useObjectUrl(previewBlob)
const showPreview = ref(false)
const exporting = ref(false)
const exportDone = refAutoReset(false, 1300)
const retainedActivity = useRetainedActivity()
let previewVersion = 0

function clearPreview() {
  previewVersion++
  previewBlob.value = null
}

onDeactivated(clearPreview)
tryOnScopeDispose(clearPreview)
onActivated(() => {
  void updatePreview()
})

const PREVIEW_WIDTH = 480

async function doExport() {
  exporting.value = true
  try {
    const requests = []
    // Export exactly the rows shown in the panel (activeSettings) for every target,
    // so a multi-selection exports what the user sees rather than each node's own
    // (possibly hidden / divergent) settings.
    for (const id of targetIds.value) {
      const node = editorStore.graph.getNode(id)
      if (!node) continue
      const target =
        activeTarget.value === 'page'
          ? ({ scope: 'page', pageId: id } as const)
          : ({ scope: 'node', nodeId: id } as const)
      for (const setting of activeSettings.value) {
        requests.push({ target, formatId: setting.format, options: { scale: setting.scale } })
      }
    }
    // A single file downloads directly; multiple files bundle into one zip.
    await editorStore.exportTargets(requests)
    exportDone.value = true
  } finally {
    exporting.value = false
  }
}

async function updatePreview() {
  const version = ++previewVersion
  if (retainedActivity?.value === false || !showPreview.value) {
    previewBlob.value = null
    return
  }

  const ids =
    activeTarget.value === 'selection'
      ? [...editorStore.state.selectedIds]
      : editorStore.graph.getChildren(editorStore.state.currentPageId).map((n) => n.id)

  if (ids.length === 0) {
    previewBlob.value = null
    return
  }

  let maxW = 0
  for (const id of ids) {
    const node = editorStore.getNode(id)
    if (node) maxW = Math.max(maxW, node.width)
  }
  const scale = maxW > 0 ? Math.min(PREVIEW_WIDTH / maxW, 2) : 1
  const data = await editorStore.renderExportImage(ids, scale, 'PNG')
  if (version !== previewVersion) return
  previewBlob.value = data ? new Blob([data], { type: 'image/png' }) : null
}

const previewKey = computed(
  () =>
    `${activeTarget.value}:${editorStore.state.sceneVersion}:${editorStore.state.currentPageId}:${[
      ...editorStore.state.selectedIds
    ]
      .sort()
      .join(',')}`
)

watch(() => showPreview.value, updatePreview, { flush: 'post' })
watch(previewKey, updatePreview, { flush: 'post' })
</script>

<template>
  <PanelSection :label="panels.export" :empty="activeSettings.length === 0">
    <template #actions>
      <IconButton :label="panels.addExport" @click="addSetting">
        <icon-ph-plus class="size-3.5" />
      </IconButton>
    </template>
    <p v-if="mixed" class="text-2xs text-muted">
      {{ panels.mixed }}
    </p>

    <PanelItemRow
      v-for="(setting, index) in activeSettings"
      :key="`${targetIds.join(',')}:${index}`"
      data-property="exportSettings"
      :data-index="index"
    >
      <div v-if="formatSupportsScale(setting.format)" class="w-24 shrink-0">
        <ExportScaleInput
          :model-value="setting.scale"
          :presets="scales"
          :clamp="clampExportScale"
          :label="panels.exportScale"
          data-property="export-scale"
          @update:model-value="updateScale(index, $event)"
        />
      </div>
      <AppSelect
        :model-value="setting.format"
        :options="formatOptions"
        :label="panels.exportFormat"
        :ui="{ trigger: 'w-auto flex-1' }"
        data-property="export-format"
        @update:model-value="updateFormat(index, $event)"
      />
      <template #rail="{ removeClass }">
        <IconButton
          :label="panels.removeExport"
          :class="[removeClass, 'shrink-0']"
          @click="removeSetting(index)"
        >
          <icon-ph-minus class="size-3.5" />
        </IconButton>
      </template>
    </PanelItemRow>

    <div v-if="activeSettings.length > 0" class="mt-1.5 flex justify-center">
      <AppButton
        color="primary"
        variant="solid"
        data-test-id="export-button"
        :data-export-state="exporting ? 'loading' : exportDone ? 'done' : 'idle'"
        class="h-7 overflow-hidden transition-[width,background-color,border-color,transform] duration-300 active:scale-[0.97]"
        :class="
          exporting
            ? 'w-9 rounded-full px-0'
            : exportDone
              ? 'w-9 rounded-full bg-success px-0 text-white hover:bg-success'
              : 'w-full'
        "
        :disabled="exporting"
        @click="doExport"
      >
        <AppLoader v-if="exporting" variant="tide-ring" size="sm" />
        <icon-ph-check-bold v-else-if="exportDone" class="size-3.5 um-status-pop" />
        <span v-else class="truncate">{{ panels.export }} {{ activeName }}</span>
      </AppButton>
    </div>

    <AppCollapsible
      v-if="activeSettings.length > 0"
      v-model:open="showPreview"
      :label="panels.exportPreview"
      data-test-id="export-preview-toggle"
      class="mt-1"
      :ui="{ trigger: 'gap-1 py-1 text-2xs text-muted hover:text-surface', icon: 'size-3' }"
    >
      <div v-if="previewURL" class="mt-1 overflow-hidden rounded border border-border">
        <img :src="previewURL" :class="['block w-full', CHECKERBOARD_BACKGROUND]" />
      </div>
      <div v-else class="mt-1 rounded border border-border px-3 py-2 text-2xs text-muted">
        {{ panels.exportRenderingPreview }}
      </div>
    </AppCollapsible>
  </PanelSection>
</template>
