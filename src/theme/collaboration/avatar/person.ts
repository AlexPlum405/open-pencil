/** A person's initials or uploaded photo, in the avatar stack, presence lists, and mobile HUD. */
export default {
  base: 'flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-panel-field text-3xs font-semibold text-white',
  variants: {
    size: { sm: 'size-6', md: 'size-7', lg: 'size-10 text-sm' },
    bordered: { true: 'border border-panel ring-1 ring-border/70', false: '' },
    following: { true: 'ring-2 ring-white/40', false: '' },
    /** A collaborator's avatar, which follows them when clicked. */
    interactive: { true: 'cursor-pointer transition-all hover:brightness-95', false: '' },
    /** In the voice call, and lit while speaking. */
    voice: {
      none: '',
      listening: 'ring-2 ring-success/45',
      speaking: 'ring-2 ring-success'
    }
  },
  compoundVariants: [{ following: true, bordered: true, class: 'border-white' } as const],
  defaultVariants: {
    size: 'sm',
    bordered: false,
    following: false,
    interactive: false,
    voice: 'none'
  } as const
}
