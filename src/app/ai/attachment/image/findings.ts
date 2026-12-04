import { computed, shallowReactive } from 'vue'

export interface ImageAnalysisRecord {
  model: string
  durationSeconds: number
  findings: string
}

const records = shallowReactive(new Map<string, ImageAnalysisRecord>())

export function imageAnalysisForMessage(messageId: string) {
  return computed(() => records.get(messageId) ?? null)
}

export function setMessageImageAnalysis(messageId: string, record: ImageAnalysisRecord): void {
  records.set(messageId, record)
}

export function deleteMessageImageAnalysis(messageId: string): void {
  records.delete(messageId)
}

export function clearMessageImageAnalysis(): void {
  records.clear()
}
