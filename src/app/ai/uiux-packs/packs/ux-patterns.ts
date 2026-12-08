import type { UIUXPack } from '../types'

export const UX_PATTERN_PACKS: readonly UIUXPack[] = [
  {
    id: 'vaul',
    name: 'Vaul',
    category: 'ux-pattern',
    repoURL: 'https://github.com/emilkowalski/vaul',
    demoURL: 'https://vaul.emilkowal.ski',
    summary: 'iOS-grade gesture-damped bottom sheet and drawer UX pattern.',
    components: [
      {
        id: 'bottom-sheet-drawer',
        name: 'Vaul Bottom Sheet Drawer',
        category: 'drawer',
        kind: 'ux-pattern',
        summary: 'Rounded top-edge bottom sheet with centered drag handle, subtle backdrop dim, and touch-friendly action area.',
        tags: ['drawer', 'sheet', 'bottom-sheet', 'mobile', 'modal'],
        visualSpec:
          'Full-width bottom sheet frame, top-left/top-right radius 20–24px, centered 36x4px muted drag handle (10px from top), 20px content padding, primary CTA anchored at bottom.',
        motionSpec: 'Spring slide-up entrance with subtle background scale-down (0.97) and dim scrim.',
        prototypeRecipe:
          'Design sheet as a separate top-level frame; wire trigger ON_CLICK -> OPEN_OVERLAY (position=BOTTOM_CENTER, overlayBackdrop=true, closeOnOutsideClick=true) and sheet close/confirm button -> CLOSE_OVERLAY.'
      },
      {
        id: 'side-action-drawer',
        name: 'Vaul Side Inspector Drawer',
        category: 'drawer',
        kind: 'ux-pattern',
        summary: 'Floating right/left slide-over panel for detail inspection, filters, or cart without leaving context.',
        tags: ['drawer', 'side-panel', 'inspector', 'cart', 'filter'],
        visualSpec:
          '360–420px wide full-height panel (optional 8px inset with 16px radius), 1px hairline border, sticky header with close icon, scrollable body, sticky action footer.',
        motionSpec: 'Smooth slide-in from right/left edge (220ms cubic-bezier(0.16, 1, 0.3, 1)) over dimmed backdrop.',
        prototypeRecipe:
          'Design drawer as a separate top-level frame; wire trigger ON_CLICK -> OPEN_OVERLAY (position=RIGHT or LEFT, overlayBackdrop=true) and close icon -> CLOSE_OVERLAY.'
      }
    ]
  },
  {
    id: 'sonner',
    name: 'Sonner',
    category: 'ux-pattern',
    repoURL: 'https://github.com/emilkowalski/sonner',
    demoURL: 'https://sonner.emilkowal.ski',
    summary: 'Stacked, expandable modern toast notifications with inline undo and async status.',
    components: [
      {
        id: 'stacked-toast',
        name: 'Sonner Stacked Toast',
        category: 'feedback',
        kind: 'ux-pattern',
        summary: 'Bottom-right floating notification card with status icon, concise title/description, and optional inline Undo pill.',
        tags: ['toast', 'notification', 'undo', 'feedback', 'alert'],
        visualSpec:
          '340–360px wide, 12px radius, elevated surface with 1px hairline border and soft shadow, 16px status icon, 13px Medium title + 12px muted subtitle, compact right-aligned Undo button.',
        motionSpec: 'Slides up 16px + fades in (200ms); stacked toasts peek 8px behind at 0.94 scale and fan out on hover.',
        prototypeRecipe:
          'Wire action button ON_CLICK -> OPEN_OVERLAY (position=BOTTOM_CENTER, overlayBackdrop=false) for live feedback preview.'
      }
    ]
  },
  {
    id: 'cmdk',
    name: 'CMDK',
    category: 'ux-pattern',
    repoURL: 'https://github.com/pacocoursey/cmdk',
    demoURL: 'https://cmdk.paco.me',
    summary: 'Linear / Raycast-style ⌘K command palette for fast keyboard-driven navigation and actions.',
    components: [
      {
        id: 'command-palette',
        name: '⌘K Command Palette',
        category: 'overlay',
        kind: 'ux-pattern',
        summary: 'Centered floating search & command modal with grouped results, active row highlight, and right-aligned keycap shortcuts.',
        tags: ['cmdk', 'command', 'search', 'palette', 'keyboard', 'spotlight'],
        visualSpec:
          '560–620px wide, 16px radius floating modal, 48px top search input with magnifying glass + Esc keycap, 1px divider, grouped 36px action rows with subtle active fill and keycap badges (⌘K, ↵), compact footer hint bar.',
        motionSpec: 'Scale 0.96 -> 1 + opacity fade (160ms ease-out) over soft dim backdrop.',
        prototypeRecipe:
          'Design palette as a separate top-level frame; wire top search trigger ON_CLICK -> OPEN_OVERLAY (position=CENTER, overlayBackdrop=true) and command rows -> NAVIGATE or CLOSE_OVERLAY.'
      }
    ]
  },
  {
    id: 'base-ui',
    name: 'Base UI',
    category: 'ux-pattern',
    repoURL: 'https://github.com/mui/base-ui',
    demoURL: 'https://base-ui.com',
    summary: 'Next-gen unstyled accessible interaction primitives: dialogs, menus, comboboxes, and keyboard focus standards.',
    components: [
      {
        id: 'accessible-modal-dialog',
        name: 'Base UI Focus-Managed Dialog',
        category: 'dialog',
        kind: 'ux-pattern',
        summary: 'Clean confirmation or form modal with clear hierarchy, Escape/outside-click dismissal, and balanced footer actions.',
        tags: ['dialog', 'modal', 'accessible', 'confirm', 'form'],
        visualSpec:
          '420–480px wide, 16px radius, 1px hairline border, 24px padding, 16px SemiBold title + 13px muted description, right-aligned secondary Cancel + primary Confirm buttons.',
        motionSpec: '180ms scale 0.96 -> 1 + backdrop dim.',
        prototypeRecipe:
          'Design dialog as a separate top-level frame; wire trigger ON_CLICK -> OPEN_OVERLAY (position=CENTER, overlayBackdrop=true, closeOnOutsideClick=true) and Cancel/Close -> CLOSE_OVERLAY.'
      },
      {
        id: 'multi-select-combobox',
        name: 'Base UI Searchable Combobox',
        category: 'input',
        kind: 'ux-pattern',
        summary: 'Filterable dropdown/multi-select with inline selected chips, keyboard highlight row, and check indicators.',
        tags: ['combobox', 'select', 'dropdown', 'autocomplete', 'filter'],
        visualSpec:
          '38px input trigger with inline removable tag pills + chevron, paired with 10px rounded floating menu (4px gap) showing active highlight row + check icon.',
        motionSpec: 'Instant keyboard highlight tracking; 140ms popover scale-in.',
        prototypeRecipe: 'Wire trigger ON_CLICK -> OPEN_OVERLAY (backdrop=false) to preview dropdown state.'
      }
    ]
  }
]
