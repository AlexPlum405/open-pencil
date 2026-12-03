import { focusStyles } from '@open-pencil/theme'

import { toolChevron } from './chevron'

export default {
  slots: {
    root: 'rounded-lg border border-border/60 bg-panel-secondary/50 transition-colors',
    trigger: [
      'flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5',
      'text-start text-2xs text-muted transition-colors hover:bg-hover/70 hover:text-surface',
      focusStyles.ring
    ],
    icon: 'size-3.5 shrink-0 text-muted',
    names: 'min-w-0 flex-1 truncate',
    chevron: toolChevron,
    failed: 'bg-error/15 text-error',
    items: 'ms-2.5 space-y-1 border-s border-(--chat-timeline-rail) ps-2.5 pe-1.5 pb-1.5 pt-0.5'
  }
} as const
