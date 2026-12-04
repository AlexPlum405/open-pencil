import { readonly, ref } from 'vue'

const progressText = ref('')

/** Live status text shown in the chat working indicator while attached images are analyzed. */
export const imageAnalysisProgress = readonly(progressText)

export function setImageAnalysisProgress(message: string): void {
  progressText.value = message
}
