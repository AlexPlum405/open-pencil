<script setup lang="ts">
import { uniq } from 'es-toolkit/array'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { AgentChoiceCategory } from '@/app/ai/agents/acp/options'
import {
  THINKING_LEVELS,
  type AIModelCapability,
  type HarnessPermissionMode,
  type ThinkingLevel
} from '@/app/ai/models'
import type { AgentOptionControl } from '@/app/ai/models/settings/profile-editor/selection'
import {
  isBuiltInThinkingLevel,
  resolveModelThinkingLevels,
  thinkingLevelLabel,
  thinkingLevelOptions as buildThinkingLevelOptions
} from '@/app/ai/models/thinking'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import ProviderSettingsField from '@/components/settings/provider/ProviderSettingsField.vue'
import ProviderSettingsInput from '@/components/settings/provider/ProviderSettingsInput.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'

/**
 * What a model can do and how it answers. A model the catalog knows shows its capabilities; one
 * it doesn't takes them from the person.
 */
const {
  detected,
  capabilities,
  outputTokens,
  thinking = false,
  agentOptions = [],
  agentOptionValue = () => '',
  acp = false,
  harness = false
} = defineProps<{
  /** The catalog knows the model, so `capabilities` are its and not editable. */
  detected: boolean
  capabilities: AIModelCapability[]
  outputTokens: number
  /** The provider takes a thinking level. */
  thinking?: boolean
  /** The ACP agent's options for the model, such as its effort and mode; empty when it offers none. */
  agentOptions?: AgentOptionControl[]
  /** The value the profile names for one of the agent's options. */
  agentOptionValue?: (category: AgentChoiceCategory) => string
  /** The model runs through an ACP coding agent, which always has tools and sets its own limits. */
  acp?: boolean
  /**
   * The model runs through the Pi companion, which asks which tools it may use. Its turn is text
   * alone, so it has no image input to declare.
   */
  harness?: boolean
}>()
const tools = defineModel<boolean>('tools', { required: true })
const vision = defineModel<boolean>('vision', { required: true })
const thinkingLevel = defineModel<ThinkingLevel>('thinkingLevel', { required: true })
const thinkingLevels = defineModel<ThinkingLevel[]>('thinkingLevels', { default: () => [] })
const permissionMode = defineModel<HarnessPermissionMode>('permissionMode', { required: true })

const emit = defineEmits<{ agentOption: [category: AgentChoiceCategory, value: string] }>()

const ai = useMessages('ai')
const common = useMessages('common')
const customKeyInput = ref('')
const activeThinkingLevels = computed(() => resolveModelThinkingLevels(thinkingLevels.value))
const customThinkingKeys = computed(() =>
  activeThinkingLevels.value.filter((level) => !isBuiltInThinkingLevel(level))
)
const isCustomThinkingLevels = computed(
  () =>
    thinkingLevels.value.length > 0 &&
    !(
      thinkingLevels.value.length === THINKING_LEVELS.length &&
      THINKING_LEVELS.every((level, index) => thinkingLevels.value[index] === level)
    )
)
const thinkingLevelOptions = computed(() =>
  buildThinkingLevelOptions(ai.value, activeThinkingLevels.value)
)
const permissionOptions = computed(() => [
  { value: 'allow-reads', label: ai.value.harnessPermissionReads },
  { value: 'allow-edits', label: ai.value.harnessPermissionEdits },
  { value: 'allow-all', label: ai.value.harnessPermissionAll }
])
const support = (capability: AIModelCapability) =>
  capabilities.includes(capability) ? common.value.supported : common.value.unsupported

function applyThinkingLevels(next: readonly ThinkingLevel[]): void {
  const cleaned = uniq(next.map((item) => item.trim()).filter((item) => item.length > 0))
  if (cleaned.length === 0) return
  const isDefaultAll =
    cleaned.length === THINKING_LEVELS.length &&
    THINKING_LEVELS.every((level, index) => cleaned[index] === level)
  thinkingLevels.value = isDefaultAll ? [] : cleaned
  if (!cleaned.includes(thinkingLevel.value)) {
    thinkingLevel.value = cleaned[0]
  }
}

function toggleThinkingLevel(level: ThinkingLevel): void {
  const current = [...activeThinkingLevels.value]
  const index = current.indexOf(level)
  if (index !== -1) {
    if (current.length <= 1) return
    current.splice(index, 1)
  } else {
    current.push(level)
  }
  applyThinkingLevels(current)
}

function addCustomThinkingKeys(): void {
  const raw = customKeyInput.value.trim()
  if (!raw) return
  const added = raw
    .split(/[\s,，]+/)
    .map((key) => key.trim())
    .filter((key) => key.length > 0)
  if (added.length === 0) return
  applyThinkingLevels([...activeThinkingLevels.value, ...added])
  customKeyInput.value = ''
}

function resetThinkingLevels(): void {
  thinkingLevels.value = []
}
</script>

<template>
  <SettingsSection>
    <template #title>{{ ai.modelCapabilities }}</template>
    <template v-if="!harness" #description>{{
      acp
        ? ai.agentImageInputHint
        : detected
          ? ai.modelCapabilitiesDetected
          : ai.modelCapabilitiesManual
    }}</template>
    <SettingsGroup>
      <SettingsRow
        v-if="!acp && !harness"
        :as="detected ? 'div' : 'label'"
        :label="ai.modelCapabilityTools"
      >
        <span v-if="detected" class="text-xs text-surface">{{ support('tools') }}</span>
        <AppSwitch v-else v-model="tools" :label="ai.modelCapabilityTools" />
      </SettingsRow>
      <SettingsRow
        v-if="!harness"
        :as="detected ? 'div' : 'label'"
        :label="ai.modelCapabilityVision"
      >
        <span v-if="detected" class="text-xs text-surface">{{ support('vision') }}</span>
        <AppSwitch v-else v-model="vision" :label="ai.modelCapabilityVision" />
      </SettingsRow>
      <SettingsRow v-if="!acp" :label="ai.outputLimit" :description="ai.outputLimitAutomatic">
        <span class="text-xs text-surface tabular-nums"
          >{{ outputTokens.toLocaleString() }} {{ common.tokens }}</span
        >
      </SettingsRow>
    </SettingsGroup>
    <ProviderSettingsField
      v-if="thinking"
      v-slot="{ control }"
      :label="ai.thinkingLevel"
      :hint="ai.thinkingLevelDescription"
    >
      <AppSelect
        v-bind="control"
        v-model="thinkingLevel"
        :label="ai.thinkingLevel"
        :options="thinkingLevelOptions"
      />
    </ProviderSettingsField>
    <ProviderSettingsField
      v-if="thinking"
      :label="ai.thinkingLevelsCustom"
      :hint="ai.thinkingLevelsCustomHint"
    >
      <div class="flex flex-col gap-2" data-test-id="profile-custom-thinking-levels">
        <div class="flex flex-wrap items-center gap-1.5">
          <AppButton
            v-for="level in THINKING_LEVELS"
            :key="level"
            type="button"
            size="xs"
            :variant="activeThinkingLevels.includes(level) ? 'solid' : 'outline'"
            :color="activeThinkingLevels.includes(level) ? 'primary' : undefined"
            :aria-pressed="activeThinkingLevels.includes(level)"
            @click="toggleThinkingLevel(level)"
          >
            {{ thinkingLevelLabel(level, ai) }}
          </AppButton>
          <AppButton
            v-for="customKey in customThinkingKeys"
            :key="customKey"
            type="button"
            size="xs"
            variant="solid"
            color="primary"
            :aria-pressed="true"
            @click="toggleThinkingLevel(customKey)"
          >
            {{ customKey }} ×
          </AppButton>
          <AppButton
            v-if="isCustomThinkingLevels"
            type="button"
            size="xs"
            variant="ghost"
            @click="resetThinkingLevels"
          >
            {{ ai.thinkingLevelsReset }}
          </AppButton>
        </div>
        <div class="flex items-center gap-1.5">
          <ProviderSettingsInput
            v-model="customKeyInput"
            class="flex-1"
            :aria-label="ai.thinkingLevelsAddPlaceholder"
            :placeholder="ai.thinkingLevelsAddPlaceholder"
            data-test-id="profile-custom-thinking-key-input"
            @keydown.enter.prevent="addCustomThinkingKeys"
          />
          <AppButton
            type="button"
            size="xs"
            variant="outline"
            :disabled="!customKeyInput.trim()"
            data-test-id="profile-custom-thinking-key-add"
            @click="addCustomThinkingKeys"
          >
            {{ ai.thinkingLevelsAddAction }}
          </AppButton>
        </div>
      </div>
    </ProviderSettingsField>
    <ProviderSettingsField
      v-for="option in agentOptions"
      :key="option.category"
      v-slot="{ control }"
      :label="option.label"
      :hint="option.category === 'thought_level' ? ai.thinkingLevelDescription : undefined"
    >
      <AppSelect
        v-bind="control"
        :model-value="agentOptionValue(option.category)"
        :label="option.label"
        :options="option.options"
        :data-test-id="`profile-agent-option-${option.category}`"
        @update:model-value="emit('agentOption', option.category, $event)"
      />
    </ProviderSettingsField>
    <ProviderSettingsField v-if="harness" v-slot="{ control }" :label="ai.harnessToolPermissions">
      <AppSelect
        v-bind="control"
        v-model="permissionMode"
        :label="ai.harnessToolPermissions"
        :options="permissionOptions"
      />
    </ProviderSettingsField>
  </SettingsSection>
</template>
