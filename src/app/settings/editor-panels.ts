import { useLocalStorage } from '@vueuse/core'

export interface EditorPanelPreferences {
  /** Show the Motion keyframe tab & timeline in the right sidebar (default off). */
  showMotionPanel: boolean
  /** Show the Design Check (Lint) tab in the right sidebar (default off). */
  showDesignCheckPanel: boolean
}

const DEFAULT_EDITOR_PANEL_PREFERENCES: EditorPanelPreferences = {
  showMotionPanel: false,
  showDesignCheckPanel: false
}

export const editorPanelPreferences = useLocalStorage<EditorPanelPreferences>(
  'open-pencil:editor-panels:v1',
  DEFAULT_EDITOR_PANEL_PREFERENCES,
  { mergeDefaults: true }
)

export function setShowMotionPanel(showMotionPanel: boolean): void {
  editorPanelPreferences.value = {
    ...editorPanelPreferences.value,
    showMotionPanel
  }
}

export function setShowDesignCheckPanel(showDesignCheckPanel: boolean): void {
  editorPanelPreferences.value = {
    ...editorPanelPreferences.value,
    showDesignCheckPanel
  }
}
