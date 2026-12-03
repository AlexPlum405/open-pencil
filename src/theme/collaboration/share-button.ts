import { focusStyles } from '@open-pencil/theme'

const LINEAR_SURFACE = [
  'bg-[var(--surface-control-bg)] text-surface shadow-[var(--surface-control-shadow)]',
  'hover:bg-[var(--surface-control-hover-bg)] active:bg-[var(--surface-control-active-bg)] active:shadow-none'
]

export default {
  base: [
    'group inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-md border px-2.5',
    'text-2xs leading-none font-medium tracking-[-0.01em] select-none',
    'transition-[background-color,border-color,color,box-shadow] duration-150',
    'disabled:cursor-not-allowed disabled:opacity-50',
    focusStyles.ring
  ],
  variants: {
    connection: {
      idle: [
        'border-[var(--surface-control-border)] hover:border-[var(--surface-control-hover-border)]',
        ...LINEAR_SURFACE
      ],
      joining:
        'animate-pulse motion-reduce:animate-none border-warning-border bg-warning-bg text-warning',
      // Keep the same quiet tactile surface while live; a subtle border tint and dot show status.
      connected: ['border-success/35 hover:border-success/55', ...LINEAR_SURFACE]
    }
  },
  defaultVariants: { connection: 'idle' }
} as const
