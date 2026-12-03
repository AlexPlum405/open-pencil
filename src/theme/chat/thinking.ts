import { focusStyles } from '@open-pencil/theme'

import { motionStyles } from '@/theme/motion/styles'
import { floatingSurface } from '@/theme/overlay'

/**
 * Quiet monochromatic stepping bars (Linear / T3Code aesthetic) paired with a tactile
 * ui-moments Notch Slider popover for snapping smoothly across thinking levels.
 */
export default {
  slots: {
    meter:
      'inline-flex h-2.5 shrink-0 items-end gap-[0.09375rem] text-muted/75 data-[level=high]:text-surface data-[level=low]:text-muted data-[level=medium]:text-surface/75 data-[level=minimal]:text-muted/80 data-[level=xhigh]:text-primary',
    bar: 'w-0.5 rounded-full bg-current data-[filled=false]:bg-muted/25',
    trigger: 'flex shrink-0 items-center',
    /** Show the active effort label whenever the model bar has room. */
    label: 'hidden truncate @[11rem]:inline',
    option: 'ms-auto ps-3',
    popover: ['z-50 w-64 space-y-2.5 p-2.5', floatingSurface, motionStyles.floating],
    popoverHeader: 'flex items-center justify-between gap-2 px-0.5',
    popoverTitle: 'text-3xs font-medium text-muted',
    popoverBadge: 'inline-flex items-center gap-1.5 text-2xs font-medium text-surface',
    notchWrap: 'relative space-y-1.5',
    notchTrack:
      'relative flex h-7 items-center rounded-full border border-(--panel-tab-track-border) bg-(--panel-tab-track-bg)',
    notchThumb:
      'um-notch-thumb pointer-events-none bg-(--panel-tab-active-bg) shadow-(--panel-tab-active-shadow)',
    notchDots: 'pointer-events-none relative z-10 grid w-full grid-cols-7 items-center',
    notchDot:
      'mx-auto size-1 rounded-full bg-muted/45 transition-transform duration-150 data-[active=true]:scale-125 data-[active=true]:bg-surface',
    notchRange: 'absolute inset-0 z-20 h-7 w-full cursor-pointer opacity-0',
    notchLabels: 'grid grid-cols-7 gap-0.5',
    notchLabel: [
      'cursor-pointer truncate rounded px-0.5 py-0.5 text-center text-4xs text-muted transition-[color,transform] duration-150 hover:text-surface',
      'data-[active=true]:-translate-y-0.5 data-[active=true]:font-semibold data-[active=true]:text-surface',
      focusStyles.ring
    ]
  }
} as const
