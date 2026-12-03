import { motionStyles } from '../motion/styles'

/** Editorial full-width assistant reply stream (OpenCode / ZCode style) with sleek hover utilities. */
export default {
  slots: {
    /** Full-width bubble-less document stream with generous rhythm and bottom room for utilities. */
    bubble: 'group/response relative w-full text-xs leading-5.5 text-surface',
    // Compact single-line token pill aligned to the trailing edge of the action row.
    usage:
      'ms-auto inline-flex min-w-0 max-w-full items-center rounded-md border border-(--panel-pill-border) bg-(--panel-pill-bg) px-1.5 py-0.5 font-mono text-4xs text-muted/90 tabular-nums',
    // With usage shown on hover, the usage sits cleanly along the bottom-end edge on hover/focus.
    corner: [
      'chat-reveal-on-touch absolute inset-e-0 bottom-0 flex h-6 max-w-full',
      'items-center text-2xs whitespace-nowrap text-muted opacity-0 [--fade:1.75rem]',
      'group-focus-within/response:opacity-100 group-hover/response:opacity-100',
      '@max-[16rem]/reply:[--fade:0.75rem]',
      motionStyles.reveal
    ],
    parts: 'flex h-6 min-w-0 flex-1 flex-wrap justify-end overflow-hidden',
    part: 'flex h-6 items-center px-1',
    // Inline copy button in the reply's bottom action bar, never overlapping response text.
    copy: [
      'chat-reveal-on-touch text-muted/80 opacity-65 transition-opacity duration-150',
      'hover:text-surface hover:opacity-100 group-focus-within/reply:opacity-100',
      'group-hover/reply:opacity-100 motion-reduce:transition-none'
    ]
  },
  variants: {
    lead: {
      true: {
        part: [
          'bg-[linear-gradient(to_right,transparent,var(--color-panel)_var(--fade))] ps-(--fade)',
          'rtl:bg-[linear-gradient(to_left,transparent,var(--color-panel)_var(--fade))]'
        ]
      },
      false: { part: 'bg-panel' }
    }
  }
} as const
