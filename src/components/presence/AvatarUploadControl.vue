<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import type { Color } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import { pickAvatarImageFile, processAvatarImage } from '@/app/presence/avatar-upload'
import { toast } from '@/app/shell/ui'
import avatarUploadTheme from '@/theme/collaboration/avatar/upload'

import PersonAvatar from './PersonAvatar.vue'

const avatarUpload = tv(avatarUploadTheme)

/**
 * Uploads, replaces, or clears the local user's custom avatar photo. Supports both click-to-browse
 * and drag-and-drop onto the circular preview.
 */
const {
  name,
  color,
  avatar = null,
  size = 'lg'
} = defineProps<{
  name: string
  color: Color
  avatar?: string | null
  size?: 'md' | 'lg'
}>()

const emit = defineEmits<{
  'update:avatar': [avatar: string | null]
}>()

const messages = useMessages('collaboration')
const ui = avatarUpload()
const busy = ref(false)
const dragging = ref(false)
const uploadLabel = computed(() =>
  avatar ? messages.value.changeAvatar : messages.value.uploadAvatar
)

async function applyFile(file: File) {
  if (busy.value) return
  busy.value = true
  try {
    const dataURL = await processAvatarImage(file)
    emit('update:avatar', dataURL)
  } catch {
    toast.error(messages.value.avatarUploadFailed)
  } finally {
    busy.value = false
  }
}

async function chooseAvatar() {
  if (busy.value) return
  const file = await pickAvatarImageFile()
  if (file) await applyFile(file)
}

function onDrop(event: DragEvent) {
  dragging.value = false
  const file = event.dataTransfer?.files[0]
  if (file) void applyFile(file)
}

function removeAvatar() {
  emit('update:avatar', null)
}
</script>

<template>
  <div :class="ui.root()">
    <button
      type="button"
      data-test-id="avatar-preview-upload"
      :aria-label="uploadLabel"
      :disabled="busy"
      :class="[ui.preview(), dragging && ui.previewDragging()]"
      @click="void chooseAvatar()"
      @dragenter.prevent="dragging = true"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <PersonAvatar :name="name" :color="color" :image="avatar" :size="size" :bordered="false" />
      <span :class="ui.overlay()">
        <icon-lucide-camera :class="ui.overlayIcon()" aria-hidden="true" />
      </span>
    </button>
    <div :class="ui.body()">
      <div :class="ui.actions()">
        <button
          type="button"
          data-test-id="avatar-upload-button"
          :disabled="busy"
          :class="ui.uploadButton()"
          @click="void chooseAvatar()"
        >
          <icon-lucide-upload :class="ui.uploadIcon()" aria-hidden="true" />
          {{ uploadLabel }}
        </button>
        <button
          v-if="avatar"
          type="button"
          data-test-id="avatar-remove-button"
          :disabled="busy"
          :class="ui.removeButton()"
          @click="removeAvatar"
        >
          {{ messages.removeAvatar }}
        </button>
      </div>
    </div>
  </div>
</template>
