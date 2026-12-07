<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { AgentChoiceCategory } from '@/app/ai/agents/acp/options'
import {
  CONTEXT_WINDOW_MAX,
  CONTEXT_WINDOW_MIN,
  DEFAULT_MAX_OUTPUT_TOKENS,
  MAX_OUTPUT_TOKENS_MAX,
  MAX_OUTPUT_TOKENS_MIN,
  type AIModelCapability,
  type HarnessPermissionMode,
  type ThinkingLevel
} from '@/app/ai/models'
import type { AgentOptionControl } from '@/app/ai/models/settings/profile-editor/selection'
import {
  resolveModelThinkingLevels,
  thinkingLevelOptions as buildThinkingLevelOptions
} from '@/app/ai/models/thinking'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import ProviderSettingsField from '@/components/settings/provider/ProviderSettingsField.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'

import ThinkingLevelsInput from './ThinkingLevelsInput.vue'

/**
 * What a model can do and how it answers. A model the catalog knows shows its capabilities; one
 * it doesn't takes them from the person.
 */
const {
  detected,
  capabilities,
  outputTokens,
  contextWindow,
  thinking = false,
  agentOptions = [],
  agentOptionValue = () => '',
  acp = false,
  harness = false
} = defineProps<{
  /** The catalog knows the model, so `capabilities` are its and not editable. */
  detected: boolean
  capabilities: AIModelCapability[]
  /** The output limit the profile saves. */
  outputTokens: number
  /** The context window the profile saves, or none until the person sets it. */
  contextWindow?: number
  /** Why the window is not saved yet, which the form reports once the field is left empty. */
  contextWindowError?: string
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
const thinkingLevelLabels = defineModel<Record<string, string>>('thinkingLevelLabels', {
  default: () => ({})
})
const permissionMode = defineModel<HarnessPermissionMode>('permissionMode', { required: true })

const emit = defineEmits<{
  agentOption: [category: AgentChoiceCategory, value: string]
  outputTokens: [value: number]
  contextWindow: [value: number | undefined]
  contextWindowBlur: []
}>()

const ai = useMessages('ai')
const common = useMessages('common')

/**
 * The output limit as its field shows it: the default is left empty, with the default as its
 * placeholder.
 */
function outputTokensText(tokens: number): string {
  return tokens === DEFAULT_MAX_OUTPUT_TOKENS ? '' : String(tokens)
}

const contextWindowErrorID = useId()

/** What each field shows while it is typed; a value outside its range goes back to the saved one. */
const outputTokensDraft = ref(outputTokensText(outputTokens))
const contextWindowDraft = ref(contextWindow === undefined ? '' : String(contextWindow))
watch(
  () => outputTokens,
  (next) => {
    outputTokensDraft.value = outputTokensText(next)
  }
)
watch(
  () => contextWindow,
  (next) => {
    contextWindowDraft.value = next === undefined ? '' : String(next)
  }
)

function commitOutputTokens(): void {
  const typed = outputTokensDraft.value.trim()
  // An empty field is the default, which the profile saves like any other limit and shows empty.
  const parsed = typed === '' ? DEFAULT_MAX_OUTPUT_TOKENS : Number(typed)
  const valid =
    Number.isInteger(parsed) && parsed >= MAX_OUTPUT_TOKENS_MIN && parsed <= MAX_OUTPUT_TOKENS_MAX
  if (!valid || parsed === outputTokens) {
    outputTokensDraft.value = outputTokensText(outputTokens)
    return
  }
  emit('outputTokens', parsed)
}

function commitContextWindow(): void {
  const typed = contextWindowDraft.value.trim()
  if (typed === '') {
    if (contextWindow !== undefined) emit('contextWindow', undefined)
    return
  }
  const parsed = Number(typed)
  const valid =
    Number.isInteger(parsed) && parsed >= CONTEXT_WINDOW_MIN && parsed <= CONTEXT_WINDOW_MAX
  if (!valid || parsed === contextWindow) {
    contextWindowDraft.value = contextWindow === undefined ? '' : String(contextWindow)
    return
  }
  emit('contextWindow', parsed)
}
const activeThinkingLevels = computed(() => resolveModelThinkingLevels(thinkingLevels.value))
const thinkingLevelOptions = computed(() =>
  buildThinkingLevelOptions(ai.value, activeThinkingLevels.value, thinkingLevelLabels.value)
)
const permissionOptions = computed(() => [
  { value: 'allow-reads', label: ai.value.harnessPermissionReads },
  { value: 'allow-edits', label: ai.value.harnessPermissionEdits },
  { value: 'allow-all', label: ai.value.harnessPermissionAll }
])
const support = (capability: AIModelCapability) =>
  capabilities.includes(capability) ? common.value.supported : common.value.unsupported

function onThinkingLevelsChange(levels: readonly ThinkingLevel[]): void {
  if (levels.length > 0 && !levels.includes(thinkingLevel.value)) {
    thinkingLevel.value = levels[0]
  }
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
        <AppInput
          v-model="outputTokensDraft"
          type="number"
          size="xs"
          :min="MAX_OUTPUT_TOKENS_MIN"
          :max="MAX_OUTPUT_TOKENS_MAX"
          :step="1024"
          :placeholder="String(DEFAULT_MAX_OUTPUT_TOKENS)"
          :aria-label="ai.maxOutputTokens"
          class="w-28"
          @change="commitOutputTokens"
          @enter="commitOutputTokens"
        />
      </SettingsRow>
      <SettingsRow
        v-if="!acp && !harness"
        :label="ai.contextWindow"
        :description="contextWindowError ? undefined : ai.contextWindowHint"
      >
        <template v-if="contextWindowError" #description>
          <span :id="contextWindowErrorID" class="text-xs text-error" role="alert">
            {{ contextWindowError }}
          </span>
        </template>
        <AppInput
          v-model="contextWindowDraft"
          type="number"
          size="xs"
          :min="CONTEXT_WINDOW_MIN"
          :max="CONTEXT_WINDOW_MAX"
          :step="1024"
          :aria-label="ai.contextWindow"
          :aria-invalid="Boolean(contextWindowError)"
          :aria-describedby="contextWindowError ? contextWindowErrorID : undefined"
          :state="contextWindowError ? 'invalid' : 'idle'"
          class="w-28"
          @change="commitContextWindow"
          @enter="commitContextWindow"
          @blur="emit('contextWindowBlur')"
        />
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
      <ThinkingLevelsInput
        v-model="thinkingLevels"
        v-model:labels="thinkingLevelLabels"
        @change="onThinkingLevelsChange"
      />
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
