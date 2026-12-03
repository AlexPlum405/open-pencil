const panelHeaderTheme = {
  slots: {
    root: 'grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 border-b border-border/60 bg-panel-secondary/35 px-3 py-2 text-surface',
    icon: 'flex min-h-3.5 min-w-3.5 items-center justify-center text-muted',
    title: 'min-w-0 truncate text-xs font-semibold tracking-[-0.005em] text-surface',
    actions:
      'flex min-w-0 items-center justify-end gap-0.5 [&_[data-slot=icon-button]]:size-6 [&_[data-slot=icon-button]]:rounded-md'
  },
  variants: {
    component: {
      true: {
        icon: 'text-component',
        title: 'text-component'
      },
      false: {}
    }
  },
  defaultVariants: {
    component: false
  }
}

export type PanelHeaderTheme = typeof panelHeaderTheme
export default panelHeaderTheme
