<script setup lang="ts">
import { computed } from 'vue'

import type { BuiltinIOFormatId } from '@open-pencil/core/io'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { settingsDialogOpen } from '@/app/settings/dialog'
import { openFileDialog } from '@/app/shell/menu/files'
import { createSaveMenuActions } from '@/app/shell/menu/save-actions'
import { appMenuShortcutLabel } from '@/app/shell/menu/shortcut'
import { showsDocument } from '@/app/tabs'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'

const menu = useMessages('menu')
const settings = useMessages('settings')
const store = useEditorStore()
const saveActions = createSaveMenuActions()

const hasDocument = computed(() => showsDocument())
const hasSelection = computed(() => hasDocument.value && store.state.selectedIds.size > 0)

function closeAndRun(action?: () => void): void {
  if (!action) return
  settingsDialogOpen.value = false
  action()
}

function runOpenFile(): void {
  settingsDialogOpen.value = false
  void openFileDialog()
}

function runExportSelection(format: BuiltinIOFormatId): void {
  if (!hasSelection.value) return
  settingsDialogOpen.value = false
  void store.exportSelection(1, format)
}
</script>

<template>
  <SettingsSection data-test-id="settings-quick-file-menu">
    <template #title>{{ settings.quickFileActions }}</template>
    <template #description>
      {{ hasDocument ? settings.quickFileActionsDescription : settings.quickFileActionsNoDocument }}
    </template>
    <SettingsGroup>
      <SettingsRow :label="menu.file" class="flex-wrap gap-y-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <AppButton
            size="sm"
            color="primary"
            variant="solid"
            :disabled="!hasDocument"
            data-test-id="settings-file-save"
            @click="closeAndRun(saveActions.save)"
          >
            {{ menu.save }}
            <span v-if="appMenuShortcutLabel('save')" class="ms-1 text-2xs opacity-75">
              {{ appMenuShortcutLabel('save') }}
            </span>
          </AppButton>
          <AppButton
            size="sm"
            variant="soft"
            :disabled="!hasDocument"
            data-test-id="settings-file-save-as"
            @click="closeAndRun(saveActions['save-as'])"
          >
            {{ menu.saveAs }}
            <span v-if="appMenuShortcutLabel('save-as')" class="ms-1 text-2xs opacity-70">
              {{ appMenuShortcutLabel('save-as') }}
            </span>
          </AppButton>
          <AppButton
            size="sm"
            variant="soft"
            :disabled="!hasDocument"
            data-test-id="settings-file-save-to"
            @click="closeAndRun(saveActions['save-to'])"
          >
            {{ menu.saveTo }}
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            data-test-id="settings-file-open"
            @click="runOpenFile"
          >
            {{ menu.open }}
          </AppButton>
        </div>
      </SettingsRow>
      <SettingsRow :label="menu.exportSelection" class="flex-wrap gap-y-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <AppButton
            size="sm"
            variant="outline"
            :disabled="!hasSelection"
            data-test-id="settings-file-export-png"
            @click="runExportSelection('png')"
          >
            PNG
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            :disabled="!hasSelection"
            data-test-id="settings-file-export-svg"
            @click="runExportSelection('svg')"
          >
            SVG
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            :disabled="!hasSelection"
            data-test-id="settings-file-export-fig"
            @click="runExportSelection('fig')"
          >
            FIG
          </AppButton>
        </div>
      </SettingsRow>
    </SettingsGroup>
  </SettingsSection>
</template>
