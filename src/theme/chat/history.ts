import { focusStyles } from '@open-pencil/theme'

import { motionStyles } from '@/theme/motion/styles'
import { floatingSurface } from '@/theme/overlay'

export default {
  slots: {
    root: 'shrink-0 border-b border-border/50 bg-panel',
    header: 'flex h-9 min-w-0 items-center gap-1 px-2',
    headingTrigger: [
      'group/thread flex h-6.5 min-w-0 max-w-full flex-1 cursor-pointer items-center gap-1.5',
      'rounded-md px-1.5 text-start transition-colors duration-150',
      'hover:bg-hover/75 data-[state=open]:bg-hover/85',
      focusStyles.ring
    ],
    headingIcon: 'size-3 shrink-0 text-muted/80 group-hover/thread:text-surface',
    heading: 'min-w-0 truncate text-2xs font-medium text-surface',
    headingChevron:
      'size-3 shrink-0 text-muted/70 transition-transform duration-150 group-data-[state=open]/thread:rotate-180',
    title: 'min-w-0 flex-1 truncate',
    icon: 'size-3.5 shrink-0',
    content: ['z-50 w-80 max-w-[calc(100vw-1rem)] p-2', floatingSurface, motionStyles.floating],
    input: [
      'w-full rounded-lg border border-border bg-input px-2.5 py-1.5 text-xs',
      'outline-none transition-colors focus:border-panel-focus'
    ],
    scope: 'my-2 flex gap-1 rounded-lg bg-panel-secondary/70 p-0.5',
    scopeButton: [
      'flex-1 rounded-md px-2 py-1 text-2xs font-medium text-muted transition-colors',
      'hover:text-surface data-[active=true]:bg-hover data-[active=true]:text-surface',
      focusStyles.ring
    ],
    list: 'max-h-72 space-y-2 overflow-y-auto',
    group: 'space-y-0.5',
    groupLabel: 'px-2 pt-1 text-3xs font-medium text-muted/80',
    row: [
      'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start transition-colors',
      'hover:bg-hover/80 data-[selected=true]:bg-hover',
      focusStyles.ring
    ],
    detail: 'block truncate text-3xs text-muted',
    label: 'block truncate text-xs text-surface',
    empty: 'px-2 py-6 text-center text-xs text-muted',
    form: 'space-y-2 border-t border-border p-2',
    actions: 'flex justify-end gap-1'
  }
} as const
