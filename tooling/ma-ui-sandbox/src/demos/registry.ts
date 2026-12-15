export type DemoGroupKey =
  | 'core'
  | 'actions'
  | 'forms'
  | 'selection'
  | 'overlays'
  | 'layout';

export const DEMO_COMPONENT_GROUPS: Record<string, DemoGroupKey> = {
  // 1. Core (6)
  header: 'core',
  'pull-to-refresh': 'core',
  'load-more': 'core',
  'center-loading': 'core',
  'empty-state': 'core',
  'error-state': 'core',

  // 2. Actions & Feedback (12)
  button: 'actions',
  'button-group': 'actions',
  toggle: 'actions',
  'toggle-group': 'actions',
  badge: 'actions',
  chip: 'actions',
  alert: 'actions',
  progress: 'actions',
  spinner: 'actions',
  skeleton: 'actions',
  sonner: 'actions',
  empty: 'actions',

  // 3. Forms & Inputs (12)
  input: 'forms',
  'input-group': 'forms',
  'input-otp': 'forms',
  textarea: 'forms',
  label: 'forms',
  checkbox: 'forms',
  switch: 'forms',
  'radio-group': 'forms',
  slider: 'forms',
  'native-select': 'forms',
  field: 'forms',
  form: 'forms',

  // 4. Selection & DateTime (7)
  select: 'selection',
  'drawer-select': 'selection',
  calendar: 'selection',
  'range-calendar': 'selection',
  'date-picker': 'selection',
  time: 'selection',
  'time-picker': 'selection',

  // 5. Overlays & Sheets (7)
  dialog: 'overlays',
  'alert-dialog': 'overlays',
  drawer: 'overlays',
  sheet: 'overlays',
  popover: 'overlays',
  'dropdown-menu': 'overlays',
  tooltip: 'overlays',

  // 6. Layout, Display & Navigation (17)
  accordion: 'layout',
  'aspect-ratio': 'layout',
  avatar: 'layout',
  breadcrumb: 'layout',
  card: 'layout',
  carousel: 'layout',
  collapsible: 'layout',
  item: 'layout',
  kbd: 'layout',
  'list-group': 'layout',
  pagination: 'layout',
  'scroll-area': 'layout',
  separator: 'layout',
  'settings-list': 'layout',
  'stat-grid': 'layout',
  table: 'layout',
  tabs: 'layout',
};

export const SUPPORTED_DEMO_IDS = Object.keys(DEMO_COMPONENT_GROUPS).sort();
