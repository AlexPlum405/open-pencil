<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { isTauri } from '@/app/tauri/env'
import {
  DEFAULT_NETWORK_PROXY,
  isValidProxyURL,
  networkProxySettings,
  testNetworkProxy,
  updateNetworkProxy,
  type NetworkProxyMode
} from '@/app/tauri/proxy'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { settingsSelectUI } from '@/theme/settings/controls'

const settings = useMessages('settings')
const desktop = isTauri()

const mode = computed<NetworkProxyMode>({
  get: () => networkProxySettings.value.mode,
  set: (value) => {
    testFeedback.value = null
    void updateNetworkProxy({ mode: value })
  }
})

const urlDraft = ref(networkProxySettings.value.url)
watch(
  () => networkProxySettings.value.url,
  (value) => {
    if (value !== urlDraft.value) urlDraft.value = value
  }
)

const urlError = ref<string | null>(null)
const testing = ref(false)
const testFeedback = ref<{ ok: boolean; message: string } | null>(null)

const modeOptions = computed(() => [
  { value: 'system' as const, label: settings.value.networkProxySystem },
  { value: 'custom' as const, label: settings.value.networkProxyCustom },
  { value: 'direct' as const, label: settings.value.networkProxyDirect }
])

function commitURL(): boolean {
  const trimmed = urlDraft.value.trim()
  urlDraft.value = trimmed
  if (mode.value === 'custom' && trimmed && !isValidProxyURL(trimmed)) {
    urlError.value = settings.value.networkProxyInvalidURL
    return false
  }
  urlError.value = null
  testFeedback.value = null
  void updateNetworkProxy({ url: trimmed })
  return true
}

function resetMode() {
  urlError.value = null
  testFeedback.value = null
  void updateNetworkProxy({ mode: DEFAULT_NETWORK_PROXY.mode })
}

function resetURL() {
  urlDraft.value = DEFAULT_NETWORK_PROXY.url
  urlError.value = null
  testFeedback.value = null
  void updateNetworkProxy({ url: DEFAULT_NETWORK_PROXY.url })
}

async function runTest() {
  if (mode.value === 'custom') {
    const trimmed = urlDraft.value.trim()
    if (!trimmed || !isValidProxyURL(trimmed)) {
      urlError.value = settings.value.networkProxyInvalidURL
      return
    }
    urlError.value = null
    await updateNetworkProxy({ url: trimmed })
  }
  testing.value = true
  testFeedback.value = null
  try {
    const result = await testNetworkProxy({ mode: mode.value, url: urlDraft.value.trim() })
    testFeedback.value = {
      ok: true,
      message: settings.value.networkProxyTestSuccess({ ms: String(result.latencyMs) })
    }
  } catch (error) {
    testFeedback.value = {
      ok: false,
      message: settings.value.networkProxyTestFailed({ error: errorMessage(error) })
    }
  } finally {
    testing.value = false
  }
}
</script>

<template>
  <SettingsSection v-if="desktop" data-test-id="settings-network-proxy">
    <template #title>{{ settings.networkProxy }}</template>
    <template #description>{{ settings.networkProxyDescription }}</template>
    <SettingsGroup>
      <SettingsRow
        as="label"
        :label="settings.networkProxyMode"
        :description="settings.networkProxyModeDescription"
        :modified="mode !== DEFAULT_NETWORK_PROXY.mode"
        @reset="resetMode"
      >
        <AppSelect
          v-model="mode"
          :label="settings.networkProxyMode"
          :options="modeOptions"
          :ui="settingsSelectUI"
          data-test-id="settings-network-proxy-mode"
        />
      </SettingsRow>
      <SettingsRow
        v-if="mode === 'custom'"
        :label="settings.networkProxyUrl"
        :description="urlError ?? settings.networkProxyUrlHint"
        :modified="urlDraft.trim() !== DEFAULT_NETWORK_PROXY.url"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="resetURL"
      >
        <AppInput
          v-model="urlDraft"
          data-test-id="settings-network-proxy-url"
          class="w-full font-mono sm:w-64"
          :aria-label="settings.networkProxyUrl"
          :aria-invalid="urlError ? 'true' : undefined"
          placeholder="http://127.0.0.1:7897"
          @change="commitURL"
          @enter="commitURL"
        />
      </SettingsRow>
      <SettingsRow
        :label="settings.networkProxyTest"
        :description="testFeedback?.message ?? settings.networkProxyTestDescription"
      >
        <AppButton
          variant="outline"
          size="sm"
          :loading="testing"
          :disabled="testing"
          data-test-id="settings-network-proxy-test"
          @click="runTest"
        >
          {{ settings.networkProxyTestAction }}
        </AppButton>
      </SettingsRow>
    </SettingsGroup>
  </SettingsSection>
</template>
