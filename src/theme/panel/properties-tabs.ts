import { focusStyles } from '@open-pencil/theme'

/**
 * Linear / Orca segmented pill tab bar across the top of the right panel. Every tab pairs an icon
 * with a concise label whenever the panel is wide enough and gracefully collapses labels on ultra-
 * narrow panes while keeping them available to screen readers.
 */
export default {
  slots: {
    bar: '@container/tabs flex h-10 shrink-0 items-center border-b border-border/65 bg-panel px-2.5',
    list: [
      'relative flex h-7.5 min-w-0 flex-1 items-center gap-0.5 overflow-x-clip rounded-lg border',
      'border-(--panel-tab-track-border) bg-(--panel-tab-track-bg) p-0.5'
    ],
    slider: [
      'um-leaf-slider pointer-events-none absolute inset-s-0 top-0.5 bottom-0.5 rounded-md',
      'bg-(--panel-tab-active-bg) shadow-(--panel-tab-active-shadow)'
    ],
    trigger: [
      'relative z-10 flex h-full min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5',
      'rounded-md px-2 text-2xs font-medium text-muted',
      'transition-colors duration-150 ease-out',
      'hover:text-surface data-[state=active]:text-surface',
      'data-[fallback=true]:data-[state=active]:bg-(--panel-tab-active-bg)',
      'data-[fallback=true]:data-[state=active]:shadow-(--panel-tab-active-shadow)',
      focusStyles.ring
    ],
    icon: 'size-3.5 shrink-0 data-[severity=error]:text-error data-[severity=warning]:text-warning',
    label: 'sr-only truncate @[15rem]/tabs:not-sr-only'
  }
} as const
