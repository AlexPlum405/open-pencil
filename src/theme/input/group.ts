import { controlHeight } from '@/theme/control'

export default {
  slots: {
    root: [
      'relative min-w-0 overflow-hidden rounded-2xl border border-border bg-input',
      'transition-[border-color,box-shadow,background-color] duration-150 ease-out',
      'hover:border-muted/60 focus-within:border-panel-focus'
    ],
    attachment: 'm-2.5 mb-0',
    control: 'min-w-0',
    toolbar: 'flex min-w-0 items-center gap-1 px-2.5 pb-2 pt-0.5',
    model: 'min-w-0 flex-1',
    actions: 'ms-auto flex shrink-0 items-center gap-1'
  },
  variants: {
    size: {
      xs: { toolbar: controlHeight.xs },
      sm: { toolbar: controlHeight.sm },
      md: { toolbar: controlHeight.md },
      lg: { toolbar: controlHeight.lg }
    },
    disabled: {
      true: { root: 'opacity-60' }
    }
  },
  defaultVariants: {
    size: 'sm' as const,
    disabled: false
  }
}
