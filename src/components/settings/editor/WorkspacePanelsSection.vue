<script setup lang="ts">
import { computed } from 'vue'

import {
  editorPanelPreferences,
  setShowDesignCheckPanel,
  setShowMotionPanel
} from '@/app/settings/editor-panels'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'

const showMotion = computed({
  get: () => editorPanelPreferences.value.showMotionPanel,
  set: (value: boolean) => setShowMotionPanel(value)
})

const showDesignCheck = computed({
  get: () => editorPanelPreferences.value.showDesignCheckPanel,
  set: (value: boolean) => setShowDesignCheckPanel(value)
})
</script>

<template>
  <SettingsSection data-test-id="settings-workspace-panels">
    <template #title>工作区面板</template>
    <template #description>按需开启右侧栏中的高级面板，默认关闭以保持界面清爽。</template>
    <SettingsGroup>
      <SettingsRow
        label="显示「动效」面板"
        description="在右侧栏显示矢量关键帧动效 Tab 与底部时间轴（默认关闭）"
        :modified="showMotion"
        @reset="showMotion = false"
      >
        <AppSwitch
          v-model="showMotion"
          label="显示「动效」面板"
          data-test-id="settings-show-motion-panel"
        />
      </SettingsRow>
      <SettingsRow
        label="显示「检查」面板"
        description="在右侧栏显示静态版面质检（Design Check）Tab（默认关闭）"
        :modified="showDesignCheck"
        @reset="showDesignCheck = false"
      >
        <AppSwitch
          v-model="showDesignCheck"
          label="显示「检查」面板"
          data-test-id="settings-show-design-check-panel"
        />
      </SettingsRow>
    </SettingsGroup>
  </SettingsSection>
</template>
