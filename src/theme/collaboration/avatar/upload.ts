import { focusStyles } from '@open-pencil/theme'

/** Custom avatar preview and upload/remove actions in the self popover and general settings. */
export default {
  slots: {
    root: 'flex items-center gap-2.5',
    preview: [
      'group relative flex shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full',
      'ring-1 ring-border/80 transition-shadow hover:ring-muted/60',
      focusStyles.ring
    ],
    previewDragging: 'ring-2 ring-accent',
    overlay: [
      'pointer-events-none absolute inset-0 flex items-center justify-center rounded-full',
      'bg-black/45 text-white opacity-0 transition-opacity duration-150',
      'group-hover:opacity-100 group-focus-visible:opacity-100'
    ],
    overlayIcon: 'size-3.5',
    body: 'flex min-w-0 flex-1 flex-col gap-1',
    actions: 'flex flex-wrap items-center gap-1.5',
    uploadButton: [
      'group inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-md border px-2',
      'border-[var(--surface-control-border)] bg-[var(--surface-control-bg)] text-surface shadow-[var(--surface-control-shadow)]',
      'text-3xs leading-none font-medium select-none',
      'transition-[background-color,border-color,color,box-shadow] duration-150',
      'hover:border-[var(--surface-control-hover-border)] hover:bg-[var(--surface-control-hover-bg)]',
      'active:bg-[var(--surface-control-active-bg)] active:shadow-none',
      'disabled:cursor-not-allowed disabled:opacity-50',
      focusStyles.ring
    ],
    uploadIcon: 'size-3 shrink-0 text-muted transition-colors group-hover:text-surface',
    removeButton: [
      'inline-flex h-6.5 cursor-pointer items-center rounded-md border border-transparent px-2',
      'text-3xs leading-none font-medium text-muted select-none',
      'transition-colors duration-150 hover:bg-hover hover:text-error',
      'disabled:cursor-not-allowed disabled:opacity-50',
      focusStyles.ring
    ]
  }
} as const
