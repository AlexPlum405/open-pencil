import { focusStyles } from '@open-pencil/theme'

import { motionStyles } from '@/theme/motion/styles'
import { floatingSurface } from '@/theme/overlay'

/** The toolbar's avatar stack controls: your menu, collaborators to follow, and everyone. */
export default {
  slots: {
    trigger: [
      'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full',
      focusStyles.ring
    ],
    avatarWrap: 'relative inline-flex shrink-0 items-center justify-center',
    /** Zero-occlusion inline pill placed beside your avatar whenever agents are active. */
    agentPill:
      'inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-(--panel-pill-border) bg-(--panel-pill-bg) px-1.5 text-4xs leading-none font-medium text-surface shadow-xs tabular-nums transition-[background-color,border-color,transform] duration-150 hover:bg-hover active:scale-[0.95]',
    agentIcon: 'size-2.5 shrink-0 text-muted',
    chevron: 'size-2',
    /** On your avatar while you are in a room. */
    live: 'absolute -top-0.5 -inset-e-0.5 size-2 rounded-full border border-panel bg-success-fill',
    overflow: [
      'relative flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-panel bg-hover text-4xs font-semibold text-surface',
      focusStyles.ring
    ],
    card: ['z-50 w-60 p-2', floatingSurface, motionStyles.floating],
    avatarSection: 'mb-2 border-b border-border/70 pb-2.5',
    leave: 'mt-2 w-full'
  }
} as const
