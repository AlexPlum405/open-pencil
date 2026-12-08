<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  changePreviewSize,
  chatAnimationStyle,
  chatProcessCollapse,
  compactAutomatically,
  maxAgentSteps,
  reasoningDisplay,
  requestRetries,
  tokenUsageDisplay
} from '@/app/ai/chat/preferences'
import {
  REQUEST_RETRY_LIMIT_MAX,
  REQUEST_RETRY_LIMIT_MIN,
  resolveRequestRetryLimit
} from '@/app/ai/reply/retry-limit'
import { AGENT_STEP_LIMIT_MIN, AGENT_STEP_LIMIT_MAX } from '@/app/ai/reply/schema'
import { resolveAgentStepLimit } from '@/app/ai/reply/step-limit'
import {
  setConfirmDesignSystemFirst,
  setDesignSystemFirst,
  setPreferLocalUIUXLibrary,
  uiuxPackPreferences
} from '@/app/ai/uiux-packs/preferences'
import { openToolAccessSettings } from '@/app/automation/tool-access/settings/use'
import { DEFAULT_APP_PREFERENCES } from '@/app/settings/preferences/store'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import PresetNumberField from '@/components/ui/input/PresetNumberField.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'
import { settingsSelectUI } from '@/theme/settings/controls'

const ai = useMessages('ai')
const automation = useMessages('automation')
const settings = useMessages('settings')
const stepPresets = [25, 50, 100, 200]
const retryPresets = [0, 2, 3, 5, 8]
const defaults = DEFAULT_APP_PREFERENCES.chat
const defaultSteps = resolveAgentStepLimit(defaults.maxAgentSteps)
const defaultRetries = resolveRequestRetryLimit(defaults.requestRetries)
const limitMessage = computed(() =>
  ai.value.maxAgentStepsRange({ min: AGENT_STEP_LIMIT_MIN, max: AGENT_STEP_LIMIT_MAX })
)
const retryRangeMessage = computed(() =>
  ai.value.requestRetriesRange({ min: REQUEST_RETRY_LIMIT_MIN, max: REQUEST_RETRY_LIMIT_MAX })
)
const options = computed(() => [
  { value: 'collapsed' as const, label: ai.value.reasoningCollapsed },
  { value: 'while-thinking' as const, label: ai.value.reasoningWhileThinking },
  { value: 'expanded' as const, label: ai.value.reasoningExpanded }
])
const usageOptions = computed(() => [
  { value: 'hover' as const, label: ai.value.tokenUsageHover },
  { value: 'always' as const, label: ai.value.tokenUsageAlways },
  { value: 'hidden' as const, label: ai.value.tokenUsageHidden }
])
const previewOptions = computed(() => [
  { value: 'off' as const, label: ai.value.changePreviewOff },
  { value: 'small' as const, label: ai.value.changePreviewSmall },
  { value: 'medium' as const, label: ai.value.changePreviewMedium },
  { value: 'large' as const, label: ai.value.changePreviewLarge }
])
const animationStyleOptions = computed(() => [
  { value: 'restrained' as const, label: settings.value.chatAnimationRestrained },
  { value: 'expressive' as const, label: settings.value.chatAnimationExpressive }
])
const processCollapseOptions = computed(() => [
  { value: 'compact' as const, label: ai.value.processCollapseCompact },
  { value: 'balanced' as const, label: ai.value.processCollapseBalanced },
  { value: 'verbose' as const, label: ai.value.processCollapseVerbose }
])
const preferLocalUIUXLibrary = computed({
  get: () => uiuxPackPreferences.value.preferLocalLibrary,
  set: (value: boolean) => setPreferLocalUIUXLibrary(value)
})
const designSystemFirstOnCanvas = computed({
  get: () => uiuxPackPreferences.value.designSystemFirst,
  set: (value: boolean) => setDesignSystemFirst(value)
})
const confirmDesignSystemBeforeDraw = computed({
  get: () => uiuxPackPreferences.value.confirmDesignSystemFirst,
  set: (value: boolean) => setConfirmDesignSystemFirst(value)
})
</script>

<template>
  <SettingsSection>
    <template #title>{{ ai.chatSettings }}</template>
    <SettingsGroup>
      <SettingsRow
        :label="settings.chatAnimationStyle"
        :description="settings.chatAnimationStyleHint"
        :modified="chatAnimationStyle !== defaults.animationStyle"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="chatAnimationStyle = defaults.animationStyle"
      >
        <AppSelect
          v-model="chatAnimationStyle"
          :label="settings.chatAnimationStyle"
          :options="animationStyleOptions"
          :ui="settingsSelectUI"
          data-test-id="settings-chat-animation-style"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.processCollapse"
        :description="ai.processCollapseHint"
        :modified="chatProcessCollapse !== defaults.processCollapse"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="chatProcessCollapse = defaults.processCollapse"
      >
        <AppSelect
          v-model="chatProcessCollapse"
          :label="ai.processCollapse"
          :options="processCollapseOptions"
          :ui="settingsSelectUI"
          data-test-id="settings-chat-process-collapse"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.reasoningDisplay"
        :modified="reasoningDisplay !== defaults.reasoningDisplay"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="reasoningDisplay = defaults.reasoningDisplay"
      >
        <AppSelect
          v-model="reasoningDisplay"
          :label="ai.reasoningDisplay"
          :options="options"
          :ui="settingsSelectUI"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.changePreview"
        :description="ai.changePreviewHint"
        :modified="changePreviewSize !== defaults.changePreviewSize"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="changePreviewSize = defaults.changePreviewSize"
      >
        <AppSelect
          v-model="changePreviewSize"
          :label="ai.changePreview"
          :options="previewOptions"
          :ui="settingsSelectUI"
        />
      </SettingsRow>
      <SettingsRow :label="ai.compactAutomatically" :description="ai.compactAutomaticallyHint">
        <AppSwitch v-model="compactAutomatically" :label="ai.compactAutomatically" />
      </SettingsRow>
      <SettingsRow
        :label="ai.uiuxPacksPreferLocal"
        :description="ai.uiuxPacksPreferLocalHint"
        :modified="!preferLocalUIUXLibrary"
        @reset="preferLocalUIUXLibrary = true"
      >
        <AppSwitch
          v-model="preferLocalUIUXLibrary"
          :label="ai.uiuxPacksPreferLocal"
          data-test-id="settings-uiux-prefer-local"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.uiuxPacksDesignSystemFirst"
        :description="ai.uiuxPacksDesignSystemFirstHint"
        :modified="!designSystemFirstOnCanvas"
        @reset="designSystemFirstOnCanvas = true"
      >
        <AppSwitch
          v-model="designSystemFirstOnCanvas"
          :label="ai.uiuxPacksDesignSystemFirst"
          data-test-id="settings-uiux-design-system-first"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.uiuxPacksConfirmBeforeDraw"
        :description="ai.uiuxPacksConfirmBeforeDrawHint"
        :modified="!confirmDesignSystemBeforeDraw"
        @reset="confirmDesignSystemBeforeDraw = true"
      >
        <AppSwitch
          v-model="confirmDesignSystemBeforeDraw"
          :label="ai.uiuxPacksConfirmBeforeDraw"
          data-test-id="settings-uiux-confirm-before-draw"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.tokenUsage"
        :description="ai.tokenUsageHint"
        class="max-sm:flex-col max-sm:items-stretch"
      >
        <AppSelect
          v-model="tokenUsageDisplay"
          :label="ai.tokenUsage"
          :options="usageOptions"
          :ui="settingsSelectUI"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.maxAgentSteps"
        :description="ai.maxAgentStepsHint"
        :modified="maxAgentSteps !== defaultSteps"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="maxAgentSteps = defaultSteps"
      >
        <PresetNumberField
          v-model:number="maxAgentSteps"
          :presets="stepPresets"
          :min="AGENT_STEP_LIMIT_MIN"
          :max="AGENT_STEP_LIMIT_MAX"
          :label="ai.maxAgentSteps"
          :custom-label="ai.maxAgentStepsCustom"
          :range-message="limitMessage"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.requestRetries"
        :description="ai.requestRetriesHint"
        :modified="requestRetries !== defaultRetries"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="requestRetries = defaultRetries"
      >
        <PresetNumberField
          v-model:number="requestRetries"
          :presets="retryPresets"
          :min="REQUEST_RETRY_LIMIT_MIN"
          :max="REQUEST_RETRY_LIMIT_MAX"
          :label="ai.requestRetries"
          :custom-label="ai.requestRetriesCustom"
          :range-message="retryRangeMessage"
          data-test-id="settings-chat-request-retries"
        />
      </SettingsRow>
    </SettingsGroup>
    <SettingsGroup>
      <SettingsRow :label="settings.toolAccess" :description="automation.aiToolAccessDescription">
        <AppButton
          size="xs"
          variant="outline"
          data-test-id="settings-ai-tool-access"
          @click="openToolAccessSettings('ai')"
          >{{ settings.edit }}</AppButton
        >
      </SettingsRow>
    </SettingsGroup>
  </SettingsSection>
</template>
