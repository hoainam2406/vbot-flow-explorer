// scripts/maUiMetadata.ts
import type {
  MiniAppUiCatalogFile,
  MiniAppUiCategoryId,
  MiniAppUiControlDef,
  MiniAppUiOrigin,
  MiniAppUiPreset,
  MiniAppUiPropDoc,
  MiniAppUiStageLayout,
} from '../src/data/miniAppUiSchema';

export interface CuratedComponentMeta {
  name: string;
  category: MiniAppUiCategoryId;
  origin: MiniAppUiOrigin;
  stageLayout: MiniAppUiStageLayout;
  importStyle?: 'named' | 'namespace';
  description: string;
  controls?: MiniAppUiControlDef[];
  presets?: MiniAppUiPreset[];
  propsTable?: MiniAppUiPropDoc[];
  notes?: string[];
}

export const MA_UI_CATEGORIES: MiniAppUiCatalogFile['categories'] = [
  {
    id: 'core_layout',
    label: 'Core Mini App & State',
    description: 'Header điều hướng iOS, PullToRefresh, LoadMore, Loading/Empty/Error state.',
  },
  {
    id: 'actions_feedback',
    label: 'Hành động & Phản hồi',
    description: 'Button, Chip, Badge, Toggle, Alert, Progress, Spinner, Sonner Toast.',
  },
  {
    id: 'inputs_forms',
    label: 'Form & Nhập liệu',
    description: 'Input, InputOTP, Textarea, Switch, Checkbox, Slider, Field và Form validation.',
  },
  {
    id: 'selection_datetime',
    label: 'Chọn lựa & Ngày giờ',
    description: 'DrawerSelect, Select, Calendar, DatePicker, Time drum iOS và TimePicker.',
  },
  {
    id: 'overlays_sheets',
    label: 'Popup, Drawer & Overlay',
    description: 'Dialog, AlertDialog, Vaul Drawer, Sheet, Popover, DropdownMenu, Tooltip.',
  },
  {
    id: 'data_display',
    label: 'Hiển thị dữ liệu & Danh sách',
    description: 'Avatar, Card, ListGroup, SettingsList, StatGrid, Table, Item, Carousel.',
  },
  {
    id: 'navigation',
    label: 'Điều hướng & Bố cục',
    description: 'Tabs, Breadcrumb, Pagination, Accordion, Collapsible, ScrollArea, Separator.',
  },
];

const CHIP_COLOR_OPTIONS = [
  { label: 'Primary', value: 'primary' },
  { label: 'Success', value: 'success' },
  { label: 'Info', value: 'info' },
  { label: 'Warning', value: 'warning' },
  { label: 'Error', value: 'error' },
  { label: 'Blue', value: 'blue' },
  { label: 'Emerald', value: 'emerald' },
  { label: 'Violet', value: 'violet' },
  { label: 'Orange', value: 'orange' },
  { label: 'Slate', value: 'slate' },
];

export const MA_UI_CURATED_META: Record<string, CuratedComponentMeta> = {
  // ─── Core Mini App (6) ─────────────────────────────────────────────────
  header: {
    name: 'Header',
    category: 'core_layout',
    origin: 'vbot_core',
    stageLayout: 'mobile_page',
    description:
      'Thanh điều hướng iOS cố định trên cùng của Mini App, tự đồng bộ cấu hình qua setHeader(), hỗ trợ safe-area-inset-top, nút Back ($app/navigation) và nút Close (postEvent("close")).',
    controls: [
      { key: 'title', label: 'Tiêu đề (title)', type: 'text', defaultValue: 'Danh bạ Mini App' },
      { key: 'showBack', label: 'Hiện nút Back (showBack)', type: 'boolean', defaultValue: true },
      { key: 'showClose', label: 'Hiện nút Close (showClose)', type: 'boolean', defaultValue: false },
      {
        key: 'closeIcon',
        label: 'Icon nút Close',
        type: 'select',
        defaultValue: 'x',
        options: [
          { label: 'X (Đóng)', value: 'x' },
          { label: 'Back (<)', value: 'back' },
        ],
      },
      { key: 'showRightAction', label: 'Hiện rightActions', type: 'boolean', defaultValue: true },
      { key: 'showBottomContent', label: 'Hiện bottomContent (Search)', type: 'boolean', defaultValue: false },
    ],
    presets: [
      { id: 'root-close', label: 'Màn gốc (Close X)', props: { title: 'Trang chủ', showBack: false, showClose: true, closeIcon: 'x' } },
      { id: 'sub-search', label: 'Trang con + Search bar', props: { title: 'Lịch sử cuộc gọi', showBack: true, showClose: false, showBottomContent: true } },
    ],
    propsTable: [
      { name: 'title', type: 'string', defaultValue: '""', description: 'Tiêu đề căn giữa trong Header (cấu hình qua setHeader).' },
      { name: 'showBack', type: 'boolean', defaultValue: 'false', description: 'Hiển thị nút quay lại trang trước.' },
      { name: 'showClose', type: 'boolean', defaultValue: 'false', description: 'Hiển thị nút đóng Mini App (gọi @vbotma/sdk postEvent("close")).' },
      { name: 'closeIcon', type: '"x" | "back"', defaultValue: '"x"', description: 'Kiểu icon hiển thị khi showClose=true.' },
      { name: 'rightActions', type: 'Snippet', description: 'Khu vực nút thao tác bên phải Header.' },
      { name: 'bottomContent', type: 'Snippet', description: 'Phần mở rộng bên dưới (ô tìm kiếm, chip lọc).' },
    ],
  },
  'pull-to-refresh': {
    name: 'PullToRefresh',
    category: 'core_layout',
    origin: 'vbot_core',
    stageLayout: 'mobile_page',
    description:
      'Vùng cuộn hỗ trợ kéo xuống để làm mới dữ liệu theo chuẩn iOS, gọi callback onRefresh() hoặc invalidateAll() của SvelteKit.',
    controls: [
      { key: 'threshold', label: 'Ngưỡng kéo (threshold px)', type: 'number', defaultValue: 80, min: 40, max: 160, step: 10 },
    ],
    propsTable: [
      { name: 'onRefresh', type: '() => Promise<void>', description: 'Hàm bất đồng bộ thực thi khi kéo vượt ngưỡng.' },
      { name: 'threshold', type: 'number', defaultValue: '80', description: 'Khoảng cách kéo tối thiểu (px).' },
      { name: 'scrollContainer', type: 'HTMLElement', bindable: true, description: 'Tham chiếu container cuộn bên trong.' },
    ],
    notes: ['Trên desktop không có TouchEvent, hãy dùng nút "Giả lập kéo làm mới" trong preview hoặc bật Touch simulation ở DevTools.'],
  },
  'load-more': {
    name: 'LoadMore',
    category: 'core_layout',
    origin: 'vbot_core',
    stageLayout: 'mobile_page',
    description: 'Sentinel tự động tải thêm dữ liệu bằng IntersectionObserver khi người dùng cuộn tới cuối danh sách.',
    controls: [
      { key: 'hasMore', label: 'Còn dữ liệu (hasMore)', type: 'boolean', defaultValue: true },
      { key: 'showNoMore', label: 'Hiện thông báo hết dữ liệu', type: 'boolean', defaultValue: true },
      { key: 'noMoreText', label: 'Chữ hết dữ liệu', type: 'text', defaultValue: 'Không còn dữ liệu' },
    ],
    propsTable: [
      { name: 'onLoadMore', type: '() => Promise<void>', required: true, description: 'Callback tải trang tiếp theo.' },
      { name: 'loading', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Trạng thái đang tải.' },
      { name: 'hasMore', type: 'boolean', defaultValue: 'true', description: 'Còn trang tiếp theo để tải hay không.' },
      { name: 'showNoMore', type: 'boolean', defaultValue: 'true', description: 'Hiển thị thông báo khi đã hết dữ liệu.' },
      { name: 'noMoreText', type: 'string', defaultValue: '"Không còn dữ liệu"', description: 'Nội dung khi hết dữ liệu.' },
    ],
  },
  'center-loading': {
    name: 'CenterLoading',
    category: 'core_layout',
    origin: 'vbot_core',
    stageLayout: 'centered',
    description: 'Spinner căn giữa hỗ trợ cả chế độ standalone và wrapper overlay với thời gian hiển thị tối thiểu (duration) chống nháy.',
    controls: [
      { key: 'message', label: 'Thông điệp (message)', type: 'text', defaultValue: 'Đang tải dữ liệu...' },
      { key: 'loading', label: 'Đang tải (loading)', type: 'boolean', defaultValue: true },
      { key: 'overlay', label: 'Chế độ phủ lên nội dung (overlay)', type: 'boolean', defaultValue: false },
      { key: 'duration', label: 'Hiển thị tối thiểu (ms)', type: 'number', defaultValue: 0, min: 0, max: 2000, step: 200 },
    ],
    propsTable: [
      { name: 'message', type: 'string', defaultValue: '""', description: 'Chú thích hiển thị dưới spinner.' },
      { name: 'loading', type: 'boolean', description: 'Điều khiển bật/tắt mượt với transition fade.' },
      { name: 'overlay', type: 'boolean', defaultValue: 'false', description: 'Bọc children và phủ mờ lên nội dung.' },
      { name: 'duration', type: 'number', defaultValue: '0', description: 'Thời gian giữ spinner tối thiểu (ms) tránh nhấp nháy.' },
    ],
  },
  'empty-state': {
    name: 'EmptyState',
    category: 'core_layout',
    origin: 'vbot_core',
    stageLayout: 'centered',
    description: 'Hiển thị trạng thái trống chuẩn VBot với icon minh hoạ, layout dọc/ngang, 4 kích thước và slot action.',
    controls: [
      { key: 'title', label: 'Tiêu đề', type: 'text', defaultValue: 'Chưa có dữ liệu' },
      { key: 'description', label: 'Mô tả', type: 'textarea', defaultValue: 'Hiện tại chưa có bản ghi nào để hiển thị.' },
      {
        key: 'layout',
        label: 'Bố cục (layout)',
        type: 'select',
        defaultValue: 'vertical',
        options: [
          { label: 'Vertical', value: 'vertical' },
          { label: 'Horizontal', value: 'horizontal' },
        ],
      },
      {
        key: 'size',
        label: 'Kích thước (size)',
        type: 'select',
        defaultValue: 'md',
        options: [
          { label: 'XS', value: 'xs' },
          { label: 'SM', value: 'sm' },
          { label: 'MD', value: 'md' },
          { label: 'LG', value: 'lg' },
        ],
      },
      { key: 'hideIcon', label: 'Ẩn icon', type: 'boolean', defaultValue: false },
      { key: 'showAction', label: 'Hiện nút hành động', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'title', type: 'string', description: 'Tiêu đề trạng thái trống.' },
      { name: 'description', type: 'string', description: 'Mô tả hướng dẫn chi tiết.' },
      { name: 'layout', type: '"vertical" | "horizontal"', defaultValue: '"vertical"', description: 'Hướng sắp xếp icon và nội dung.' },
      { name: 'size', type: '"xs" | "sm" | "md" | "lg"', defaultValue: '"md"', description: 'Tỷ lệ kích thước icon và chữ.' },
      { name: 'mode', type: '"inline" | "fill" | "fullpage"', defaultValue: '"inline"', description: 'Chế độ chiếm không gian container.' },
    ],
  },
  'error-state': {
    name: 'ErrorState',
    category: 'core_layout',
    origin: 'vbot_core',
    stageLayout: 'centered',
    description: 'Hiển thị trạng thái lỗi kèm nút thử lại (onRetry) thống nhất giao diện trên toàn bộ Mini App.',
    controls: [
      { key: 'title', label: 'Tiêu đề lỗi', type: 'text', defaultValue: 'Không thể kết nối' },
      { key: 'description', label: 'Mô tả lỗi', type: 'textarea', defaultValue: 'Đã xảy ra sự cố khi tải dữ liệu từ máy chủ.' },
      { key: 'retryLabel', label: 'Chữ nút thử lại', type: 'text', defaultValue: 'Thử lại' },
      {
        key: 'size',
        label: 'Kích thước',
        type: 'select',
        defaultValue: 'md',
        options: [
          { label: 'XS', value: 'xs' },
          { label: 'SM', value: 'sm' },
          { label: 'MD', value: 'md' },
          { label: 'LG', value: 'lg' },
        ],
      },
      { key: 'hideIcon', label: 'Ẩn icon', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'title', type: 'string', description: 'Tiêu đề thông báo lỗi.' },
      { name: 'description', type: 'string', description: 'Chi tiết nguyên nhân lỗi.' },
      { name: 'retryLabel', type: 'string', description: 'Nhãn nút thử lại.' },
      { name: 'onRetry', type: '() => void', description: 'Callback thực thi khi bấm Thử lại.' },
    ],
  },

  // ─── Actions & Feedback (12) ───────────────────────────────────────────
  button: {
    name: 'Button',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Nút bấm chuẩn của @vbotma/ui với 6 variant, 6 size (cao 44px mặc định chuẩn touch iOS) và hỗ trợ link href.',
    controls: [
      { key: 'label', label: 'Nội dung nút', type: 'text', defaultValue: 'Xác nhận' },
      {
        key: 'variant',
        label: 'Biến thể (variant)',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'Secondary', value: 'secondary' },
          { label: 'Outline', value: 'outline' },
          { label: 'Ghost', value: 'ghost' },
          { label: 'Destructive', value: 'destructive' },
          { label: 'Link', value: 'link' },
        ],
      },
      {
        key: 'size',
        label: 'Kích thước (size)',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'Default (h-11)', value: 'default' },
          { label: 'SM (h-9)', value: 'sm' },
          { label: 'LG (h-12)', value: 'lg' },
          { label: 'Icon', value: 'icon' },
          { label: 'Icon SM', value: 'icon-sm' },
          { label: 'Icon LG', value: 'icon-lg' },
        ],
      },
      { key: 'withIcon', label: 'Kèm Icon', type: 'boolean', defaultValue: false },
      { key: 'disabled', label: 'Vô hiệu hoá (disabled)', type: 'boolean', defaultValue: false },
    ],
    presets: [
      { id: 'primary-icon', label: 'Gọi ngay (Primary + Icon)', props: { label: 'Gọi ngay', variant: 'default', size: 'lg', withIcon: true, disabled: false } },
      { id: 'danger', label: 'Huỷ chiến dịch', props: { label: 'Xoá chiến dịch', variant: 'destructive', size: 'default', withIcon: false, disabled: false } },
    ],
    propsTable: [
      { name: 'variant', type: 'ButtonVariant', defaultValue: '"default"', description: 'Kiểu màu sắc của nút.' },
      { name: 'size', type: 'ButtonSize', defaultValue: '"default"', description: 'Kích thước nút (mặc định h-11 chuẩn chạm mobile).' },
      { name: 'href', type: 'string', description: 'Nếu truyền href sẽ tự render thành thẻ <a>.' },
      { name: 'disabled', type: 'boolean', defaultValue: 'false', description: 'Khoá tương tác nút.' },
    ],
  },
  'button-group': {
    name: 'ButtonGroup',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Nhóm nhiều nút liền kề nhau theo chiều ngang hoặc dọc kèm vạch ngăn ButtonGroup.Separator.',
    controls: [
      {
        key: 'orientation',
        label: 'Hướng (orientation)',
        type: 'select',
        defaultValue: 'horizontal',
        options: [
          { label: 'Ngang', value: 'horizontal' },
          { label: 'Dọc', value: 'vertical' },
        ],
      },
    ],
    propsTable: [
      { name: 'orientation', type: '"horizontal" | "vertical"', defaultValue: '"horizontal"', description: 'Hướng sắp xếp các nút trong nhóm.' },
    ],
  },
  toggle: {
    name: 'Toggle',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Nút bật/tắt 2 trạng thái (pressed) dùng cho thanh công cụ hoặc bộ lọc nhanh.',
    controls: [
      { key: 'label', label: 'Nhãn', type: 'text', defaultValue: 'In đậm' },
      {
        key: 'variant',
        label: 'Variant',
        type: 'select',
        defaultValue: 'outline',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'Outline', value: 'outline' },
        ],
      },
      {
        key: 'size',
        label: 'Size',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'SM', value: 'sm' },
          { label: 'LG', value: 'lg' },
        ],
      },
      { key: 'pressed', label: 'Đang bật (pressed)', type: 'boolean', defaultValue: false },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'pressed', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Trạng thái bật/tắt hiện tại.' },
      { name: 'variant', type: '"default" | "outline"', defaultValue: '"default"', description: 'Kiểu hiển thị nút toggle.' },
      { name: 'size', type: '"default" | "sm" | "lg"', defaultValue: '"default"', description: 'Kích thước nút.' },
    ],
  },
  'toggle-group': {
    name: 'ToggleGroup',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Nhóm các nút Toggle chọn đơn hoặc chọn nhiều giá trị.',
    controls: [
      {
        key: 'variant',
        label: 'Variant',
        type: 'select',
        defaultValue: 'outline',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'Outline', value: 'outline' },
        ],
      },
      {
        key: 'size',
        label: 'Size',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'SM', value: 'sm' },
          { label: 'LG', value: 'lg' },
        ],
      },
    ],
    propsTable: [
      { name: 'type', type: '"single" | "multiple"', required: true, description: 'Chế độ chọn 1 hoặc nhiều mục.' },
      { name: 'value', type: 'string | string[]', bindable: true, description: 'Giá trị đang được chọn.' },
    ],
  },
  badge: {
    name: 'Badge',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Nhãn trạng thái nhỏ gọn hiển thị số lượng hoặc phân loại.',
    controls: [
      { key: 'label', label: 'Nội dung', type: 'text', defaultValue: 'Đang hoạt động' },
      {
        key: 'variant',
        label: 'Variant',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'Secondary', value: 'secondary' },
          { label: 'Destructive', value: 'destructive' },
          { label: 'Outline', value: 'outline' },
        ],
      },
    ],
    propsTable: [
      { name: 'variant', type: '"default" | "secondary" | "destructive" | "outline"', defaultValue: '"default"', description: 'Kiểu hiển thị Badge.' },
    ],
  },
  chip: {
    name: 'Chip',
    category: 'actions_feedback',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    description:
      'Chip trạng thái custom của VBot hỗ trợ 24 màu ngữ nghĩa (CHIP_COLOR_MAP) hoặc mã hex tuỳ ý, tự tính độ tương phản chữ và dùng rgba() tương thích iOS Safari.',
    controls: [
      { key: 'label', label: 'Nhãn Chip', type: 'text', defaultValue: 'Đã kết nối' },
      {
        key: 'variant',
        label: 'Biến thể (variant)',
        type: 'select',
        defaultValue: 'soft',
        options: [
          { label: 'Default (Solid)', value: 'default' },
          { label: 'Soft (Nền nhẹ)', value: 'soft' },
          { label: 'Outline', value: 'outline' },
          { label: 'Secondary', value: 'secondary' },
          { label: 'Destructive', value: 'destructive' },
        ],
      },
      {
        key: 'size',
        label: 'Kích thước',
        type: 'select',
        defaultValue: 'md',
        options: [
          { label: 'SM', value: 'sm' },
          { label: 'MD', value: 'md' },
          { label: 'LG', value: 'lg' },
        ],
      },
      {
        key: 'radius',
        label: 'Bo góc (radius)',
        type: 'select',
        defaultValue: 'full',
        options: [
          { label: 'Full', value: 'full' },
          { label: 'LG', value: 'lg' },
          { label: 'MD', value: 'md' },
          { label: 'SM', value: 'sm' },
          { label: 'None', value: 'none' },
        ],
      },
      {
        key: 'color',
        label: 'Màu sắc (color)',
        type: 'color',
        defaultValue: 'emerald',
        options: CHIP_COLOR_OPTIONS,
      },
    ],
    presets: [
      { id: 'success-soft', label: 'Thành công (Soft)', props: { label: 'Hoàn tất', variant: 'soft', color: 'emerald', size: 'md', radius: 'full' } },
      { id: 'hex-brand', label: 'Màu Hex tuỳ chỉnh', props: { label: 'VIP Gold', variant: 'default', color: '#f59e0b', size: 'lg', radius: 'md' } },
    ],
    propsTable: [
      { name: 'variant', type: '"default" | "secondary" | "destructive" | "outline" | "soft"', defaultValue: '"default"', description: 'Kiểu hiển thị nền & viền.' },
      { name: 'color', type: 'ChipColor | `#${string}`', defaultValue: '"default"', description: 'Tên màu trong CHIP_COLOR_MAP hoặc mã hex.' },
      { name: 'size', type: '"sm" | "md" | "lg"', defaultValue: '"md"', description: 'Kích thước chữ và padding.' },
      { name: 'radius', type: '"none" | "sm" | "md" | "lg" | "full"', defaultValue: '"full"', description: 'Độ bo góc.' },
    ],
  },
  alert: {
    name: 'Alert',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Khối cảnh báo/thông tin nổi bật kèm tiêu đề và nội dung giải thích.',
    controls: [
      { key: 'title', label: 'Tiêu đề', type: 'text', defaultValue: 'Lưu ý đồng bộ' },
      { key: 'description', label: 'Nội dung', type: 'textarea', defaultValue: 'Hệ thống sẽ tự động cập nhật trạng thái cuộc gọi theo thời gian thực.' },
      {
        key: 'variant',
        label: 'Variant',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'Destructive', value: 'destructive' },
        ],
      },
    ],
    propsTable: [
      { name: 'variant', type: '"default" | "destructive"', defaultValue: '"default"', description: 'Kiểu cảnh báo thường hoặc lỗi.' },
    ],
  },
  progress: {
    name: 'Progress',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Thanh tiến trình hiển thị phần trăm hoàn thành công việc.',
    controls: [
      { key: 'value', label: 'Giá trị (%)', type: 'number', defaultValue: 64, min: 0, max: 100, step: 2 },
      { key: 'max', label: 'Giá trị tối đa (max)', type: 'number', defaultValue: 100, min: 10, max: 200, step: 10 },
    ],
    propsTable: [
      { name: 'value', type: 'number', defaultValue: '0', description: 'Giá trị tiến độ hiện tại.' },
      { name: 'max', type: 'number', defaultValue: '100', description: 'Giá trị tối đa.' },
    ],
  },
  spinner: {
    name: 'Spinner',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Biểu tượng xoay tròn báo hiệu thao tác đang xử lý.',
    controls: [
      { key: 'label', label: 'Chú thích bên cạnh', type: 'text', defaultValue: 'Đang xử lý...' },
      {
        key: 'size',
        label: 'Kích thước',
        type: 'select',
        defaultValue: 'md',
        options: [
          { label: 'Nhỏ (size-4)', value: 'sm' },
          { label: 'Vừa (size-6)', value: 'md' },
          { label: 'Lớn (size-8)', value: 'lg' },
        ],
      },
    ],
    propsTable: [
      { name: 'class', type: 'string', description: 'Tailwind class tuỳ chỉnh kích thước và màu.' },
    ],
  },
  skeleton: {
    name: 'Skeleton',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Khung xương nhấp nháy giữ chỗ trong lúc dữ liệu chưa tải xong.',
    controls: [],
    propsTable: [
      { name: 'class', type: 'string', description: 'Kích thước và bo góc cho từng vùng placeholder.' },
    ],
  },
  sonner: {
    name: 'Sonner (Toaster & toast)',
    category: 'actions_feedback',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    description:
      'Toast thông báo dạng viên thuốc iOS nổi ở đỉnh màn hình, tự động theo dõi Dark/Light mode qua mode-watcher và animation trượt lên khi đóng.',
    controls: [
      { key: 'message', label: 'Nội dung Toast', type: 'text', defaultValue: 'Đã lưu cấu hình Mini App' },
      { key: 'errorMessage', label: 'Nội dung Toast lỗi', type: 'text', defaultValue: 'Không thể kết nối máy chủ' },
    ],
    propsTable: [
      { name: 'Toaster', type: 'Component', description: 'Đặt 1 lần ở +layout.svelte của Mini App.' },
      { name: 'toast.success / error / info / warning', type: 'Function', description: 'Gọi ở bất kỳ đâu để bật toast.' },
    ],
  },
  empty: {
    name: 'Empty',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Bộ primitive composable (Empty.Root, Empty.Header, Empty.Media, Empty.Title...) để tự dựng khối trạng thái trống.',
    controls: [
      { key: 'title', label: 'Tiêu đề', type: 'text', defaultValue: 'Không có liên hệ' },
      { key: 'description', label: 'Mô tả', type: 'textarea', defaultValue: 'Thêm mới liên hệ để bắt đầu chiến dịch gọi tự động.' },
    ],
    propsTable: [
      { name: 'Empty.Media variant', type: '"default" | "icon"', defaultValue: '"default"', description: 'Kiểu khung chứa icon/hình ảnh.' },
    ],
  },

  // ─── Forms & Inputs (12) ───────────────────────────────────────────────
  input: {
    name: 'Input',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Ô nhập liệu chuẩn mobile (cao 44px), tự động tích hợp ngữ cảnh lỗi/id từ Form.Field nếu nằm trong Form.',
    controls: [
      { key: 'placeholder', label: 'Placeholder', type: 'text', defaultValue: 'Nhập số điện thoại...' },
      {
        key: 'type',
        label: 'Kiểu input (type)',
        type: 'select',
        defaultValue: 'text',
        options: [
          { label: 'text', value: 'text' },
          { label: 'tel', value: 'tel' },
          { label: 'email', value: 'email' },
          { label: 'password', value: 'password' },
          { label: 'number', value: 'number' },
        ],
      },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'value', type: 'string', bindable: true, description: 'Giá trị nhập liệu.' },
      { name: 'type', type: 'HTMLInputTypeAttribute', defaultValue: '"text"', description: 'Loại dữ liệu nhập.' },
      { name: 'disabled', type: 'boolean', defaultValue: 'false', description: 'Khoá ô nhập.' },
    ],
  },
  'input-group': {
    name: 'InputGroup',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Nhóm ô nhập kèm icon đầu/cuối hoặc nút bấm hành động tích hợp gọn bên trong viền input.',
    controls: [
      { key: 'placeholder', label: 'Placeholder', type: 'text', defaultValue: 'Tìm kiếm liên hệ...' },
    ],
    propsTable: [
      { name: 'InputGroup.Addon align', type: '"inline-start" | "inline-end" | "block-start" | "block-end"', description: 'Vị trí gắn addon.' },
    ],
  },
  'input-otp': {
    name: 'InputOTP',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Ô nhập mã OTP 6 chữ số phân nhóm có dấu gạch nối và callback onComplete.',
    controls: [
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'maxlength', type: 'number', required: true, description: 'Số lượng ô OTP.' },
      { name: 'value', type: 'string', bindable: true, description: 'Chuỗi mã OTP hiện tại.' },
      { name: 'onComplete', type: '(code: string) => void', description: 'Gọi khi nhập đủ tất cả các ô.' },
    ],
  },
  textarea: {
    name: 'Textarea',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Ô nhập văn bản nhiều dòng tự động nhận ngữ cảnh validation của Form.Field.',
    controls: [
      { key: 'placeholder', label: 'Placeholder', type: 'text', defaultValue: 'Nhập ghi chú cuộc gọi...' },
      { key: 'rows', label: 'Số dòng (rows)', type: 'number', defaultValue: 4, min: 2, max: 8, step: 1 },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'value', type: 'string', bindable: true, description: 'Nội dung văn bản.' },
      { name: 'rows', type: 'number', description: 'Chiều cao theo số dòng.' },
    ],
  },
  label: {
    name: 'Label',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Nhãn văn bản gắn kết với điều khiển nhập liệu qua thuộc tính for.',
    controls: [
      { key: 'text', label: 'Nội dung nhãn', type: 'text', defaultValue: 'Ghi âm cuộc gọi tự động' },
    ],
    propsTable: [
      { name: 'for', type: 'string', description: 'ID phần tử form liên kết.' },
    ],
  },
  checkbox: {
    name: 'Checkbox',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Hộp chọn đúng/sai hỗ trợ bind:checked và indeterminate.',
    controls: [
      { key: 'label', label: 'Nhãn bên cạnh', type: 'text', defaultValue: 'Đồng ý điều khoản sử dụng' },
      { key: 'checked', label: 'Đang chọn (checked)', type: 'boolean', defaultValue: false },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'checked', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Trạng thái đã chọn.' },
      { name: 'indeterminate', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Trạng thái chọn một phần.' },
    ],
  },
  switch: {
    name: 'Switch',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Công tắc gạt bật/tắt cài đặt mượt mà theo phong cách iOS.',
    controls: [
      { key: 'label', label: 'Nhãn công tắc', type: 'text', defaultValue: 'Nhận thông báo đẩy' },
      { key: 'switchChecked', label: 'Đang bật (checked)', type: 'boolean', defaultValue: true },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'checked', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Trạng thái bật/tắt.' },
      { name: 'onCheckedChange', type: '(checked: boolean) => void', description: 'Sự kiện khi gạt công tắc.' },
    ],
  },
  'radio-group': {
    name: 'RadioGroup',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Nhóm chọn một lựa chọn duy nhất trong danh sách cố định.',
    controls: [
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'value', type: 'string', bindable: true, description: 'Giá trị mục đang chọn.' },
      { name: 'onValueChange', type: '(value: string) => void', description: 'Callback khi đổi lựa chọn.' },
    ],
  },
  slider: {
    name: 'Slider',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Thanh kéo chọn giá trị số liên tục hoặc theo bước (step).',
    controls: [
      { key: 'step', label: 'Bước nhảy (step)', type: 'number', defaultValue: 5, min: 1, max: 25, step: 1 },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'type', type: '"single" | "multiple"', required: true, description: '1 nút kéo hoặc khoảng 2 đầu.' },
      { name: 'value', type: 'number | number[]', bindable: true, description: 'Giá trị hiện tại.' },
      { name: 'min / max / step', type: 'number', description: 'Giới hạn và bước nhảy.' },
    ],
  },
  'native-select': {
    name: 'NativeSelect',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Thẻ <select> thuần của hệ điều hành được style đồng bộ với Input (h-11, iOS picker native trên điện thoại).',
    controls: [
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'value', type: 'string', bindable: true, description: 'Giá trị option đang chọn.' },
    ],
  },
  field: {
    name: 'Field',
    category: 'inputs_forms',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Khung bố cục chuẩn cho một trường dữ liệu gồm Label, Input, Description và Error.',
    controls: [
      { key: 'label', label: 'Nhãn trường', type: 'text', defaultValue: 'Tên chiến dịch' },
      {
        key: 'orientation',
        label: 'Bố cục (orientation)',
        type: 'select',
        defaultValue: 'vertical',
        options: [
          { label: 'Dọc (vertical)', value: 'vertical' },
          { label: 'Ngang (horizontal)', value: 'horizontal' },
        ],
      },
    ],
    propsTable: [
      { name: 'orientation', type: '"vertical" | "horizontal" | "responsive"', defaultValue: '"vertical"', description: 'Hướng sắp xếp Label và Content.' },
    ],
  },
  form: {
    name: 'Form',
    category: 'inputs_forms',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description:
      'Hệ thống Form validation custom của @vbotma/ui (Form.Root, Form.Field, Form.Label, Form.Button) hỗ trợ rule tuần tự, debounce async validator và 3 chế độ validateMode.',
    controls: [
      {
        key: 'validateMode',
        label: 'Chế độ kiểm tra (validateMode)',
        type: 'select',
        defaultValue: 'blur',
        options: [
          { label: 'Khi rời ô (blur)', value: 'blur' },
          { label: 'Khi gõ (input)', value: 'input' },
          { label: 'Khi bấm lưu (submit)', value: 'submit' },
        ],
      },
      {
        key: 'labelPosition',
        label: 'Vị trí nhãn',
        type: 'select',
        defaultValue: 'top',
        options: [
          { label: 'Trên (top)', value: 'top' },
          { label: 'Trái (left)', value: 'left' },
          { label: 'Phải (right)', value: 'right' },
        ],
      },
      { key: 'disabled', label: 'Khoá toàn bộ Form', type: 'boolean', defaultValue: false },
    ],
    presets: [
      { id: 'instant', label: 'Validate realtime (input)', props: { validateMode: 'input', labelPosition: 'top', disabled: false } },
      { id: 'horizontal', label: 'Nhãn bên trái (left)', props: { validateMode: 'blur', labelPosition: 'left', disabled: false } },
    ],
    propsTable: [
      { name: 'values', type: 'Record<string, any>', bindable: true, description: 'Object lưu giá trị các trường form.' },
      { name: 'rules', type: 'FormRules', description: 'Danh sách rule (required, min, max, pattern, validator, debounce).' },
      { name: 'validateMode', type: '"blur" | "input" | "submit"', defaultValue: '"blur"', description: 'Thời điểm chạy validation.' },
      { name: 'onvalidsubmit', type: '(values) => void', description: 'Gọi khi tất cả rule hợp lệ.' },
    ],
  },

  // ─── Selection & DateTime (7) ──────────────────────────────────────────
  select: {
    name: 'Select',
    category: 'selection_datetime',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Dropdown chọn giá trị chuẩn bits-ui đã bổ sung tuỳ chọn clearable (nút xoá nhanh không bị nổi bọt click).',
    controls: [
      { key: 'placeholder', label: 'Placeholder', type: 'text', defaultValue: 'Chọn phòng ban...' },
      {
        key: 'size',
        label: 'Kích thước',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'SM', value: 'sm' },
        ],
      },
      { key: 'clearable', label: 'Cho phép xoá nhanh (clearable)', type: 'boolean', defaultValue: true },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'type', type: '"single" | "multiple"', required: true, description: 'Chọn đơn hoặc chọn nhiều.' },
      { name: 'value', type: 'string | string[]', bindable: true, description: 'Giá trị đang chọn.' },
      { name: 'clearable', type: 'boolean', defaultValue: 'true', description: 'Hiện nút xoá nhanh ở Trigger.' },
    ],
  },
  'drawer-select': {
    name: 'DrawerSelect',
    category: 'selection_datetime',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description:
      'Bộ chọn tối ưu cho Mobile (mở Vaul Bottom Drawer thay cho dropdown nhỏ), hỗ trợ cả chọn đơn và chọn nhiều với nút Lưu xác nhận + chip hiển thị + clearable.',
    controls: [
      {
        key: 'type',
        label: 'Chế độ chọn (type)',
        type: 'select',
        defaultValue: 'single',
        options: [
          { label: 'Chọn đơn (single)', value: 'single' },
          { label: 'Chọn nhiều (multiple)', value: 'multiple' },
        ],
      },
      { key: 'title', label: 'Tiêu đề Drawer', type: 'text', defaultValue: 'Chọn phòng ban' },
      { key: 'placeholder', label: 'Placeholder', type: 'text', defaultValue: 'Chọn phòng ban...' },
      { key: 'saveLabel', label: 'Chữ nút Lưu', type: 'text', defaultValue: 'Lưu' },
      {
        key: 'size',
        label: 'Kích thước Trigger',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'SM', value: 'sm' },
        ],
      },
      { key: 'clearable', label: 'Cho phép xoá (clearable)', type: 'boolean', defaultValue: true },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    presets: [
      { id: 'single', label: 'Chọn đơn', props: { type: 'single', title: 'Chọn phòng ban', clearable: true } },
      { id: 'multi', label: 'Chọn nhiều (Chips)', props: { type: 'multiple', title: 'Chọn nhiều phòng ban', saveLabel: 'Xác nhận', clearable: true } },
    ],
    propsTable: [
      { name: 'type', type: '"single" | "multiple"', defaultValue: '"single"', description: 'Quyết định kiểu value (string vs string[]).' },
      { name: 'value', type: 'string | string[]', bindable: true, description: 'Giá trị đã commit.' },
      { name: 'title', type: 'string', required: true, description: 'Tiêu đề trên DrawerSelect.Content.' },
      { name: 'clearable', type: 'boolean', defaultValue: 'true', description: 'Hiển thị nút X xoá nhanh trên Trigger.' },
    ],
  },
  calendar: {
    name: 'Calendar',
    category: 'selection_datetime',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Lịch chọn ngày tháng dùng @internationalized/date với tuỳ chọn dropdown tháng/năm.',
    controls: [
      {
        key: 'captionLayout',
        label: 'Kiểu tiêu đề (captionLayout)',
        type: 'select',
        defaultValue: 'dropdown',
        options: [
          { label: 'Dropdown tháng & năm', value: 'dropdown' },
          { label: 'Nhãn tĩnh (label)', value: 'label' },
        ],
      },
      {
        key: 'weekdayFormat',
        label: 'Định dạng thứ',
        type: 'select',
        defaultValue: 'short',
        options: [
          { label: 'Short', value: 'short' },
          { label: 'Narrow', value: 'narrow' },
        ],
      },
      { key: 'disableDaysOutsideMonth', label: 'Khoá ngày ngoài tháng', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'value', type: 'DateValue', bindable: true, description: 'Ngày đang chọn (CalendarDate).' },
      { name: 'captionLayout', type: '"dropdown" | "dropdown-months" | "dropdown-years" | "label"', defaultValue: '"label"', description: 'Cách chọn nhanh tháng/năm.' },
    ],
  },
  'range-calendar': {
    name: 'RangeCalendar',
    category: 'selection_datetime',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Lịch chọn khoảng thời gian Từ ngày – Đến ngày cho bộ lọc báo cáo hoặc lịch sử cuộc gọi.',
    controls: [
      {
        key: 'captionLayout',
        label: 'Kiểu tiêu đề',
        type: 'select',
        defaultValue: 'label',
        options: [
          { label: 'Label', value: 'label' },
          { label: 'Dropdown', value: 'dropdown' },
        ],
      },
      { key: 'disableDaysOutsideMonth', label: 'Khoá ngày ngoài tháng', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'value', type: 'DateRange', bindable: true, description: 'Object { start, end } kiểu DateValue.' },
    ],
  },
  'date-picker': {
    name: 'DatePicker',
    category: 'selection_datetime',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    description:
      'Bộ chọn ngày hoặc ngày + giờ (mode="datetime" tự tách 2 nút Giờ & Ngày với Popover riêng và drum Time iOS).',
    controls: [
      {
        key: 'mode',
        label: 'Chế độ (mode)',
        type: 'select',
        defaultValue: 'date',
        options: [
          { label: 'Chỉ ngày (date)', value: 'date' },
          { label: 'Ngày + Giờ (datetime)', value: 'datetime' },
        ],
      },
      { key: 'placeholder', label: 'Placeholder ngày', type: 'text', defaultValue: 'Chọn ngày' },
      {
        key: 'hourCycle',
        label: 'Định dạng giờ (datetime)',
        type: 'select',
        defaultValue: 24,
        options: [
          { label: '24 giờ', value: 24 },
          { label: '12 giờ (AM/PM)', value: 12 },
        ],
      },
      { key: 'showSeconds', label: 'Hiện giây (datetime)', type: 'boolean', defaultValue: false },
      {
        key: 'buttonVariant',
        label: 'Kiểu nút Trigger',
        type: 'select',
        defaultValue: 'outline',
        options: [
          { label: 'Outline', value: 'outline' },
          { label: 'Secondary', value: 'secondary' },
          { label: 'Ghost', value: 'ghost' },
        ],
      },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    presets: [
      { id: 'date-only', label: 'Chọn Ngày', props: { mode: 'date', placeholder: 'Chọn ngày hẹn', showSeconds: false } },
      { id: 'datetime-full', label: 'Ngày + Giờ (24h)', props: { mode: 'datetime', hourCycle: 24, showSeconds: true } },
    ],
    propsTable: [
      { name: 'value', type: 'CalendarDate | CalendarDateTime', bindable: true, description: 'Giá trị ngày/giờ (khởi tạo bằng new CalendarDate(...) hoặc parseDate). ' },
      { name: 'mode', type: '"date" | "datetime"', defaultValue: '"date"', description: 'Chỉ chọn ngày hay chọn cả ngày + giờ.' },
      { name: 'timeProps', type: '{ hourCycle?: 12 | 24 }', description: 'Tuỳ chỉnh đồng hồ 12h/24h khi mode="datetime".' },
      { name: 'showSeconds', type: 'boolean', defaultValue: 'false', description: 'Hiện cột giây khi mode="datetime".' },
    ],
  },
  time: {
    name: 'Time',
    category: 'selection_datetime',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Bộ chọn giờ dạng bánh xe cuộn (drum picker) mô phỏng chuẩn iOS UIPickerView với snap scroll mượt.',
    controls: [
      {
        key: 'hourCycle',
        label: 'Định dạng giờ (hourCycle)',
        type: 'select',
        defaultValue: 24,
        options: [
          { label: '24 giờ', value: 24 },
          { label: '12 giờ (AM/PM)', value: 12 },
        ],
      },
      { key: 'showSeconds', label: 'Hiện cột giây', type: 'boolean', defaultValue: false },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'value', type: 'Time', bindable: true, description: 'Đối tượng Time từ @internationalized/date.' },
      { name: 'hourCycle', type: '12 | 24', defaultValue: '24', description: 'Chu kỳ 12h hoặc 24h.' },
      { name: 'showSeconds', type: 'boolean', defaultValue: 'false', description: 'Hiển thị thêm cột giây.' },
    ],
  },
  'time-picker': {
    name: 'TimePicker',
    category: 'selection_datetime',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    description: 'Nút bấm Trigger mở Popover chứa Time drum picker iOS, có nút Xác nhận / Huỷ đồng bộ an toàn.',
    controls: [
      { key: 'placeholder', label: 'Placeholder', type: 'text', defaultValue: 'Chọn giờ' },
      {
        key: 'hourCycle',
        label: 'Định dạng giờ',
        type: 'select',
        defaultValue: 24,
        options: [
          { label: '24 giờ', value: 24 },
          { label: '12 giờ (AM/PM)', value: 12 },
        ],
      },
      { key: 'showSeconds', label: 'Hiện giây', type: 'boolean', defaultValue: false },
      {
        key: 'size',
        label: 'Kích thước',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'SM', value: 'sm' },
        ],
      },
      { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    propsTable: [
      { name: 'value', type: 'Time', bindable: true, description: 'Đối tượng Time từ @internationalized/date.' },
      { name: 'hourCycle', type: '12 | 24', defaultValue: '24', description: 'Chu kỳ giờ.' },
      { name: 'showSeconds', type: 'boolean', defaultValue: 'false', description: 'Hiển thị giây.' },
      { name: 'onValueChange', type: '(value: Time) => void', description: 'Callback khi người dùng bấm Xác nhận.' },
    ],
  },

  // ─── Overlays & Sheets (7) ─────────────────────────────────────────────
  dialog: {
    name: 'Dialog',
    category: 'overlays_sheets',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Hộp thoại modal nổi giữa màn hình để xác nhận hoặc chỉnh sửa nhanh.',
    controls: [
      { key: 'triggerLabel', label: 'Chữ nút mở', type: 'text', defaultValue: 'Mở Dialog' },
      { key: 'title', label: 'Tiêu đề', type: 'text', defaultValue: 'Cập nhật cấu hình' },
      { key: 'description', label: 'Mô tả', type: 'textarea', defaultValue: 'Xác nhận lưu thay đổi cho Mini App hiện tại.' },
    ],
    propsTable: [
      { name: 'open', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Điều khiển đóng/mở bằng code.' },
    ],
  },
  'alert-dialog': {
    name: 'AlertDialog',
    category: 'overlays_sheets',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Hộp thoại xác nhận hành động quan trọng (bắt buộc người dùng chọn Huỷ hoặc Xác nhận).',
    controls: [
      { key: 'triggerLabel', label: 'Chữ nút mở', type: 'text', defaultValue: 'Xoá chiến dịch' },
      { key: 'title', label: 'Tiêu đề cảnh báo', type: 'text', defaultValue: 'Xác nhận xoá?' },
      { key: 'description', label: 'Nội dung cảnh báo', type: 'textarea', defaultValue: 'Hành động này không thể hoàn tác sau khi xác nhận.' },
    ],
    propsTable: [
      { name: 'open', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Trạng thái mở của AlertDialog.' },
    ],
  },
  drawer: {
    name: 'Drawer',
    category: 'overlays_sheets',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Bottom sheet trượt từ dưới lên (dựa trên vaul-svelte), hỗ trợ vuốt xuống để đóng trên iOS/Android.',
    controls: [
      { key: 'triggerLabel', label: 'Chữ nút mở', type: 'text', defaultValue: 'Mở Bottom Drawer' },
      { key: 'title', label: 'Tiêu đề Drawer', type: 'text', defaultValue: 'Bộ lọc cuộc gọi' },
      { key: 'description', label: 'Mô tả', type: 'textarea', defaultValue: 'Vuốt xuống hoặc bấm nút bên dưới để đóng sheet.' },
    ],
    propsTable: [
      { name: 'open', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Trạng thái đóng/mở drawer.' },
    ],
  },
  sheet: {
    name: 'Sheet',
    category: 'overlays_sheets',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Bảng trượt từ 1 trong 4 cạnh màn hình (top, right, bottom, left).',
    controls: [
      { key: 'triggerLabel', label: 'Chữ nút mở', type: 'text', defaultValue: 'Mở Sheet' },
      {
        key: 'side',
        label: 'Cạnh trượt (side)',
        type: 'select',
        defaultValue: 'right',
        options: [
          { label: 'Phải (right)', value: 'right' },
          { label: 'Dưới (bottom)', value: 'bottom' },
          { label: 'Trái (left)', value: 'left' },
          { label: 'Trên (top)', value: 'top' },
        ],
      },
      { key: 'title', label: 'Tiêu đề', type: 'text', defaultValue: 'Chi tiết liên hệ' },
      { key: 'description', label: 'Mô tả', type: 'textarea', defaultValue: 'Bảng trượt từ cạnh màn hình (side có thể tuỳ chỉnh).' },
    ],
    propsTable: [
      { name: 'Sheet.Content side', type: '"top" | "right" | "bottom" | "left"', defaultValue: '"right"', description: 'Hướng trượt của Sheet.' },
    ],
  },
  popover: {
    name: 'Popover',
    category: 'overlays_sheets',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Khung nổi neo trực tiếp cạnh nút bấm để hiển thị thông tin hoặc bộ lọc nhỏ.',
    controls: [
      { key: 'triggerLabel', label: 'Chữ nút mở', type: 'text', defaultValue: 'Xem ghi chú' },
      { key: 'title', label: 'Tiêu đề', type: 'text', defaultValue: 'Thông tin nhanh' },
      { key: 'content', label: 'Nội dung', type: 'textarea', defaultValue: 'Popover neo trực tiếp vào nút kích hoạt thông qua bits-ui.' },
    ],
    propsTable: [
      { name: 'open', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Trạng thái đóng/mở Popover.' },
    ],
  },
  'dropdown-menu': {
    name: 'DropdownMenu',
    category: 'overlays_sheets',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Menu ngữ cảnh thả xuống gồm nhóm lệnh, checkbox item, radio item và phím tắt.',
    controls: [
      { key: 'triggerLabel', label: 'Chữ nút mở', type: 'text', defaultValue: 'Thao tác' },
    ],
    propsTable: [
      { name: 'DropdownMenu.Item onclick', type: '() => void', description: 'Xử lý khi chọn mục menu.' },
    ],
  },
  tooltip: {
    name: 'Tooltip',
    category: 'overlays_sheets',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Gợi ý nổi ngắn gọn khi di chuột hoặc focus (yêu cầu bọc Tooltip.Provider ở ngoài).',
    controls: [
      { key: 'triggerLabel', label: 'Chữ nút trigger', type: 'text', defaultValue: 'Di chuột hoặc chạm' },
      { key: 'content', label: 'Nội dung Tooltip', type: 'text', defaultValue: 'Gợi ý chi tiết cho thao tác này' },
    ],
    propsTable: [
      { name: 'Tooltip.Provider', type: 'Component', required: true, description: 'Bắt buộc bọc ở root layout hoặc quanh Tooltip.' },
    ],
  },

  // ─── Data Display (10) ─────────────────────────────────────────────────
  'aspect-ratio': {
    name: 'AspectRatio',
    category: 'data_display',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Giữ cố định tỷ lệ khung hình cho ảnh/video/banner responsive.',
    controls: [
      {
        key: 'ratio',
        label: 'Tỷ lệ (ratio)',
        type: 'select',
        defaultValue: 1.777,
        options: [
          { label: '16:9', value: 1.777 },
          { label: '4:3', value: 1.333 },
          { label: '1:1 (Vuông)', value: 1 },
        ],
      },
    ],
    propsTable: [
      { name: 'ratio', type: 'number', defaultValue: '1', description: 'Tỷ lệ chiều rộng / chiều cao.' },
    ],
  },
  avatar: {
    name: 'Avatar',
    category: 'data_display',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    description:
      'Ảnh đại diện custom của VBot: tự lấy chữ cái đầu theo tên và băm màu nền nhất quán theo tên (hoặc nhận màu tuỳ chỉnh), hỗ trợ 6 size + showName.',
    controls: [
      { key: 'name', label: 'Tên hiển thị (name)', type: 'text', defaultValue: 'Hoài Nam' },
      {
        key: 'size',
        label: 'Kích thước (size)',
        type: 'select',
        defaultValue: 'lg',
        options: [
          { label: 'XS', value: 'xs' },
          { label: 'SM', value: 'sm' },
          { label: 'MD', value: 'md' },
          { label: 'LG', value: 'lg' },
          { label: 'XL', value: 'xl' },
          { label: '2XL', value: '2xl' },
        ],
      },
      { key: 'showName', label: 'Hiện tên bên cạnh (showName)', type: 'boolean', defaultValue: true },
      {
        key: 'color',
        label: 'Ghi đè màu nền (color)',
        type: 'color',
        defaultValue: '',
        options: [
          { label: 'Tự động theo tên', value: '' },
          { label: 'Emerald', value: '#10b981' },
          { label: 'Blue', value: '#3b82f6' },
          { label: 'Violet', value: '#8b5cf6' },
          { label: 'Orange', value: '#f97316' },
        ],
      },
    ],
    propsTable: [
      { name: 'name', type: 'string', description: 'Dùng để tạo chữ cái fallback và băm màu nền tự động.' },
      { name: 'src', type: 'string', description: 'URL ảnh đại diện (fallback về chữ cái nếu ảnh lỗi).' },
      { name: 'size', type: '"xs" | "sm" | "md" | "lg" | "xl" | "2xl" | number', defaultValue: '"md"', description: 'Kích thước T-shirt hoặc px.' },
      { name: 'showName', type: 'boolean', defaultValue: 'false', description: 'Hiển thị tên cạnh avatar.' },
    ],
  },
  card: {
    name: 'Card',
    category: 'data_display',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Thẻ nội dung chuẩn với Header, Title, Description, Content, Footer.',
    controls: [
      { key: 'title', label: 'Tiêu đề Card', type: 'text', defaultValue: 'Chiến dịch gọi tự động' },
      { key: 'description', label: 'Mô tả', type: 'textarea', defaultValue: 'Đang chạy trên 3 đầu số hotline doanh nghiệp.' },
    ],
    propsTable: [
      { name: 'Card.Root / Header / Content / Footer', type: 'Sub-components', description: 'Các phần tử cấu thành thẻ.' },
    ],
  },
  carousel: {
    name: 'Carousel',
    category: 'data_display',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Băng chuyền vuốt ngang dựa trên Embla Carousel kèm nút điều hướng Trước/Sau.',
    controls: [],
    propsTable: [
      { name: 'opts', type: 'EmblaOptionsType', description: 'Tuỳ chọn Embla (loop, align, slidesToScroll...).' },
    ],
  },
  item: {
    name: 'Item',
    category: 'data_display',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Thành phần dòng danh sách linh hoạt gồm Media (icon/ảnh), Content (Title/Description) và Actions.',
    controls: [
      { key: 'title', label: 'Tiêu đề dòng', type: 'text', defaultValue: 'Hotline 1900 1234' },
      { key: 'description', label: 'Mô tả dòng', type: 'text', defaultValue: 'Đang trực tuyến • 4 nhánh' },
    ],
    propsTable: [
      { name: 'Item.Media variant', type: '"default" | "icon" | "image"', description: 'Định dạng phần hiển thị bên trái.' },
    ],
  },
  kbd: {
    name: 'Kbd',
    category: 'data_display',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Hiển thị phím tắt bàn phím gọn gàng.',
    controls: [],
    propsTable: [
      { name: 'Kbd.Group', type: 'Component', description: 'Nhóm nhiều phím tắt tổ hợp.' },
    ],
  },
  'list-group': {
    name: 'ListGroup',
    category: 'data_display',
    origin: 'vbot_custom',
    stageLayout: 'padded_list',
    description:
      'Danh sách nhóm chuẩn iOS Settings (xây trên Card + Item): tự động hiển thị icon màu, giá trị bên phải và mũi tên chevron khi có href hoặc onclick.',
    controls: [
      { key: 'title', label: 'Tiêu đề nhóm', type: 'text', defaultValue: 'Cấu hình chung' },
    ],
    propsTable: [
      { name: 'items', type: 'ListGroupItem[]', required: true, description: 'Mảng { icon, iconBg, label, value, href, onclick }.' },
      { name: 'title', type: 'string', description: 'Tiêu đề nhóm hiển thị phía trên Card.' },
    ],
  },
  'settings-list': {
    name: 'SettingsList',
    category: 'data_display',
    origin: 'vbot_custom',
    stageLayout: 'padded_list',
    description:
      'Danh sách cài đặt chuẩn iOS hỗ trợ icon, mô tả phụ và trailing Snippet (Switch, Badge, nút bấm tương tác).',
    controls: [
      { key: 'title', label: 'Tiêu đề danh sách', type: 'text', defaultValue: 'Tuỳ chọn Mini App' },
      { key: 'showDescription', label: 'Hiện mô tả phụ', type: 'boolean', defaultValue: true },
    ],
    propsTable: [
      { name: 'items', type: 'SettingsListItem[]', required: true, description: 'Mảng { icon, label, description, trailing }.' },
      { name: 'title', type: 'string', description: 'Tiêu đề nhóm cài đặt.' },
    ],
    notes: [
      'Lưu ý ở @vbotma/ui@1.8.3: SettingsList.svelte cố định chiều cao mỗi dòng là h-12 (48px), nên description dài quá 1 dòng sẽ bị tràn/đè lên dòng kế tiếp trên màn hình điện thoại.',
      'Nên giữ description ngắn gọn trong 1 dòng, hoặc truyền class="[&_[data-slot=item]]:h-auto [&_[data-slot=item]]:min-h-12 [&_[data-slot=item]]:py-2" nếu cần mô tả nhiều dòng.',
    ],
  },
  'stat-grid': {
    name: 'StatGrid',
    category: 'data_display',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description:
      'Lưới hiển thị chỉ số thống kê (KPI) đa cột với 3 kiểu viền (bordered, ghost, separated), 3 kích thước và hỗ trợ mũi tên xu hướng tăng/giảm.',
    controls: [
      { key: 'columns', label: 'Số cột (columns)', type: 'number', defaultValue: 3, min: 1, max: 4, step: 1 },
      { key: 'rows', label: 'Số hàng (demo)', type: 'number', defaultValue: 1, min: 1, max: 3, step: 1 },
      {
        key: 'rowLayout',
        label: 'Cột từng hàng (khác số cột)',
        type: 'text',
        defaultValue: '',
        placeholder: 'VD: 4,3 hoặc 2,3,2 (để trống = đều)',
        description:
          'Nhập số cột mỗi hàng cách nhau bằng dấu phẩy (1–4 cột/hàng, tối đa 4 hàng) để ghép bảng khác số cột giữa các hàng như Mini App.',
      },
      {
        key: 'variant',
        label: 'Biến thể (variant)',
        type: 'select',
        defaultValue: 'bordered',
        options: [
          { label: 'Bordered', value: 'bordered' },
          { label: 'Ghost', value: 'ghost' },
          { label: 'Separated', value: 'separated' },
        ],
      },
      {
        key: 'size',
        label: 'Kích thước (size)',
        type: 'select',
        defaultValue: 'default',
        options: [
          { label: 'SM', value: 'sm' },
          { label: 'Default', value: 'default' },
          { label: 'LG', value: 'lg' },
        ],
      },
      { key: 'showTrend', label: 'Hiện xu hướng (trend)', type: 'boolean', defaultValue: true },
    ],
    presets: [
      {
        id: 'four-cols',
        label: '4 cột × 1 hàng',
        props: { columns: 4, rows: 1, rowLayout: '', variant: 'bordered', size: 'sm', showTrend: true },
      },
      {
        id: 'mixed-4-3',
        label: 'Hàng 4 + Hàng 3 (Mini App)',
        props: { columns: 4, rows: 2, rowLayout: '4,3', variant: 'bordered', size: 'sm', showTrend: false },
      },
      {
        id: 'grid-3x2',
        label: 'Lưới 3×2 (Tổng quan)',
        props: { columns: 3, rows: 2, rowLayout: '', variant: 'bordered', size: 'sm', showTrend: false },
      },
      {
        id: 'grid-2x2',
        label: 'Lưới 2×2 (Có trend)',
        props: { columns: 2, rows: 2, rowLayout: '', variant: 'bordered', size: 'default', showTrend: true },
      },
    ],
    propsTable: [
      { name: 'columns', type: 'number', defaultValue: '3', description: 'Số cột lưới CSS grid.' },
      { name: 'variant', type: '"bordered" | "ghost" | "separated"', defaultValue: '"bordered"', description: 'Kiểu khung viền lưới.' },
      { name: 'StatGrid.Item trend', type: '"up" | "down" | "neutral"', description: 'Hiển thị xu hướng kèm màu xanh/đỏ.' },
    ],
    notes: [
      'Mỗi <StatGrid.Root> trong @vbotma/ui dùng cho 1 hàng KPI (chỉ có columns + divide-x, không có prop rows).',
      'Để tạo bảng nhiều hàng có gạch ngang — kể cả khác số cột mỗi hàng (VD: hàng 1 gồm 4 cột, hàng 2 gồm 3 cột) — hãy bọc ngoài bằng <div class="overflow-hidden rounded-xl border divide-y divide-border bg-card"> và đặt từng hàng là 1 <StatGrid.Root columns={...} variant="ghost">. Xem ngay preset "Hàng 4 + Hàng 3 (Mini App)" hoặc nhập "4,3" vào ô Cột từng hàng rồi mở tab Code (Live).',
      'Nếu label dài dễ xuống 2 dòng (như "Cuộc gọi với khách hàng"), có thể truyền thêm class="px-2 text-center" vào <StatGrid.Item>.',
    ],
  },
  table: {
    name: 'Table',
    category: 'data_display',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Bảng dữ liệu chuẩn responsive có Header, Body, Row, Cell, Caption và Footer.',
    controls: [],
    propsTable: [
      { name: 'Table.Header / Body / Row / Head / Cell', type: 'Sub-components', description: 'Thành phần cấu trúc bảng HTML.' },
    ],
  },

  // ─── Navigation & Layout Disclosure (7) ────────────────────────────────
  accordion: {
    name: 'Accordion',
    category: 'navigation',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Danh sách các mục đóng/mở nội dung dạng đàn xếp (single hoặc multiple).',
    controls: [
      {
        key: 'type',
        label: 'Chế độ mở (type)',
        type: 'select',
        defaultValue: 'single',
        options: [
          { label: 'Mở 1 mục (single)', value: 'single' },
          { label: 'Mở nhiều mục (multiple)', value: 'multiple' },
        ],
      },
    ],
    propsTable: [
      { name: 'type', type: '"single" | "multiple"', required: true, description: 'Cho phép mở 1 hoặc nhiều mục cùng lúc.' },
    ],
  },
  breadcrumb: {
    name: 'Breadcrumb',
    category: 'navigation',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Đường dẫn phân cấp trang hiện tại.',
    controls: [
      { key: 'currentLabel', label: 'Trang hiện tại', type: 'text', defaultValue: 'Cài đặt' },
    ],
    propsTable: [
      { name: 'Breadcrumb.Page', type: 'Component', description: 'Mục cuối cùng biểu thị trang hiện tại.' },
    ],
  },
  collapsible: {
    name: 'Collapsible',
    category: 'navigation',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Khối đóng/mở một phần nội dung đơn lẻ.',
    controls: [
      { key: 'title', label: 'Tiêu đề khối', type: 'text', defaultValue: 'Chi tiết phân quyền' },
    ],
    propsTable: [
      { name: 'open', type: 'boolean', defaultValue: 'false', bindable: true, description: 'Trạng thái đang mở.' },
    ],
  },
  pagination: {
    name: 'Pagination',
    category: 'navigation',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Điều hướng phân trang với nút Trước/Sau và dấu ba chấm rút gọn.',
    controls: [
      { key: 'count', label: 'Tổng số bản ghi (count)', type: 'number', defaultValue: 50, min: 10, max: 200, step: 10 },
      { key: 'perPage', label: 'Số dòng/trang (perPage)', type: 'number', defaultValue: 10, min: 5, max: 50, step: 5 },
    ],
    propsTable: [
      { name: 'count', type: 'number', defaultValue: '0', description: 'Tổng số phần tử.' },
      { name: 'perPage', type: 'number', defaultValue: '10', description: 'Số phần tử mỗi trang.' },
      { name: 'page', type: 'number', defaultValue: '1', bindable: true, description: 'Trang hiện tại.' },
    ],
  },
  'scroll-area': {
    name: 'ScrollArea',
    category: 'navigation',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Vùng cuộn custom scrollbar đồng nhất trên mọi trình duyệt.',
    controls: [],
    propsTable: [
      { name: 'orientation', type: '"vertical" | "horizontal" | "both"', defaultValue: '"vertical"', description: 'Hướng thanh cuộn.' },
    ],
  },
  separator: {
    name: 'Separator',
    category: 'navigation',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Đường kẻ phân tách nội dung theo chiều ngang hoặc dọc.',
    controls: [
      {
        key: 'orientation',
        label: 'Hướng',
        type: 'select',
        defaultValue: 'horizontal',
        options: [
          { label: 'Ngang', value: 'horizontal' },
          { label: 'Dọc', value: 'vertical' },
        ],
      },
    ],
    propsTable: [
      { name: 'orientation', type: '"horizontal" | "vertical"', defaultValue: '"horizontal"', description: 'Hướng đường phân cách.' },
    ],
  },
  tabs: {
    name: 'Tabs',
    category: 'navigation',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    importStyle: 'namespace',
    description: 'Chuyển đổi giữa nhiều vùng nội dung cùng cấp thông qua thanh tab.',
    controls: [],
    propsTable: [
      { name: 'value', type: 'string', bindable: true, description: 'Giá trị tab đang kích hoạt.' },
    ],
  },
};
