// src/core/miniAppUiCodegen.ts
import type { MiniAppUiComponentEntry } from '../data/miniAppUiSchema';

function toNamespaceIdent(name: string): string {
  return name.replace(/[^A-Za-z0-9_$]/g, '');
}

function escapeAttr(value: string): string {
  return value.replace(/"/g, '&quot;');
}

function formatPropAttr(key: string, val: unknown, defaultVal?: unknown): string | null {
  if (val === undefined || val === '' || val === defaultVal) return null;
  if (typeof val === 'boolean') {
    return val ? key : `${key}={false}`;
  }
  if (typeof val === 'number') {
    return `${key}={${val}}`;
  }
  if (typeof val === 'string') {
    return `${key}="${escapeAttr(val)}"`;
  }
  return `${key}={${JSON.stringify(val)}}`;
}

function getDefaultMap(entry: MiniAppUiComponentEntry): Record<string, unknown> {
  const map: Record<string, unknown> = {};
  for (const c of entry.controls) {
    map[c.key] = c.defaultValue;
  }
  return map;
}

function resolvePrimarySymbol(entry: MiniAppUiComponentEntry): string {
  const named = entry.exports.find(
    (s) => s !== 'Root' && !s.endsWith('Variants') && /^[A-Z]/.test(s),
  );
  return named ?? toNamespaceIdent(entry.name);
}

export function buildImportStatement(entry: MiniAppUiComponentEntry): string {
  if (entry.id === 'header') {
    return `import { Header, setHeader } from "${entry.importPath}";`;
  }
  if (entry.id === 'sonner') {
    return `import { Toaster, toast } from "${entry.importPath}";`;
  }
  if (entry.importStyle === 'namespace') {
    const ns = toNamespaceIdent(entry.name);
    return `import * as ${ns} from "${entry.importPath}";`;
  }
  const sym = resolvePrimarySymbol(entry);
  return `import { ${sym} } from "${entry.importPath}";`;
}

export function buildLiveUsageSnippet(
  entry: MiniAppUiComponentEntry,
  currentProps: Record<string, unknown>,
): string {
  const defaults = getDefaultMap(entry);
  const props = { ...defaults, ...currentProps };
  const importLine = buildImportStatement(entry);

  switch (entry.id) {
    case 'header': {
      const cfgLines = [
        `    title: ${JSON.stringify(String(props.title ?? 'Tiêu đề'))},`,
        props.showBack ? `    showBack: true,` : null,
        props.showClose ? `    showClose: true,` : null,
        props.showClose && props.closeIcon && props.closeIcon !== 'x'
          ? `    closeIcon: ${JSON.stringify(String(props.closeIcon))},`
          : null,
      ].filter(Boolean);
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '',
        '  setHeader({',
        ...cfgLines,
        '  });',
        '</script>',
        '',
        '<Header />',
      ].join('\n');
    }

    case 'button': {
      const attrs = [
        formatPropAttr('variant', props.variant, 'default'),
        formatPropAttr('size', props.size, 'default'),
        props.disabled ? 'disabled' : null,
      ].filter(Boolean);
      const attrStr = attrs.length ? ` ${attrs.join(' ')}` : '';
      const label = String(props.label ?? 'Xác nhận');
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '</script>',
        '',
        `<Button${attrStr} onclick={() => console.log("clicked")}>`,
        `  ${label}`,
        '</Button>',
      ].join('\n');
    }

    case 'chip': {
      const attrs = [
        formatPropAttr('variant', props.variant, 'default'),
        formatPropAttr('size', props.size, 'md'),
        formatPropAttr('radius', props.radius, 'full'),
        formatPropAttr('color', props.color, 'default'),
      ].filter(Boolean);
      const attrStr = attrs.length ? ` ${attrs.join(' ')}` : '';
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '</script>',
        '',
        `<Chip${attrStr}>${String(props.label ?? 'Chip')}</Chip>`,
      ].join('\n');
    }

    case 'avatar': {
      const attrs = [
        formatPropAttr('name', props.name),
        formatPropAttr('size', props.size, 'md'),
        props.showName ? 'showName' : null,
        formatPropAttr('color', props.color, ''),
      ].filter(Boolean);
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '</script>',
        '',
        `<Avatar ${attrs.join(' ')} />`,
      ].join('\n');
    }

    case 'drawer-select': {
      const isMulti = props.type === 'multiple';
      const triggerAttrs = [
        formatPropAttr('placeholder', props.placeholder, 'Chọn...'),
        formatPropAttr('size', props.size, 'default'),
        props.clearable === false ? 'clearable={false}' : null,
      ].filter(Boolean);
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '',
        isMulti
          ? '  let values = $state<string[]>(["sales"]);'
          : '  let value = $state<string>("sales");',
        '</script>',
        '',
        `<DrawerSelect.Root type="${isMulti ? 'multiple' : 'single'}" bind:value${isMulti ? '={values}' : ''}${props.disabled ? ' disabled' : ''}>`,
        `  <DrawerSelect.Trigger${triggerAttrs.length ? ` ${triggerAttrs.join(' ')}` : ''} />`,
        `  <DrawerSelect.Content title="${escapeAttr(String(props.title ?? 'Chọn mục'))}"${props.saveLabel && props.saveLabel !== 'Lưu' ? ` saveLabel="${escapeAttr(String(props.saveLabel))}"` : ''}>`,
        '    <DrawerSelect.Item value="sales" label="Phòng Kinh doanh" />',
        '    <DrawerSelect.Item value="support" label="Chăm sóc khách hàng" />',
        '  </DrawerSelect.Content>',
        '</DrawerSelect.Root>',
      ].join('\n');
    }

    case 'date-picker': {
      const isDateTime = props.mode === 'datetime';
      const attrs = [
        'bind:value',
        isDateTime ? 'mode="datetime"' : null,
        formatPropAttr('placeholder', props.placeholder, 'Select date'),
        formatPropAttr('buttonVariant', props.buttonVariant, 'outline'),
        isDateTime && props.hourCycle === 12 ? 'timeProps={{ hourCycle: 12 }}' : null,
        isDateTime && props.showSeconds ? 'showSeconds' : null,
        props.disabled ? 'disabled' : null,
      ].filter(Boolean);
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        `  import { ${isDateTime ? 'CalendarDateTime' : 'CalendarDate'} } from "@internationalized/date";`,
        '',
        isDateTime
          ? '  let value = $state(new CalendarDateTime(2026, 12, 15, 9, 30));'
          : '  let value = $state(new CalendarDate(2026, 12, 15));',
        '</script>',
        '',
        `<DatePicker ${attrs.join(' ')} />`,
      ].join('\n');
    }

    case 'time-picker':
    case 'time': {
      const compTag = entry.id === 'time-picker' ? 'TimePicker' : 'Time.Root';
      const attrs = [
        'bind:value',
        props.hourCycle === 12 ? 'hourCycle={12}' : null,
        props.showSeconds ? 'showSeconds' : null,
        props.disabled ? 'disabled' : null,
      ].filter(Boolean);
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '  import { Time as TimeValue } from "@internationalized/date";',
        '',
        '  let value = $state(new TimeValue(9, 30, 0));',
        '</script>',
        '',
        `<${compTag} ${attrs.join(' ')} />`,
      ].join('\n');
    }

    case 'form': {
      const attrs = [
        'bind:values',
        '{rules}',
        formatPropAttr('validateMode', props.validateMode, 'blur'),
        formatPropAttr('labelPosition', props.labelPosition, 'top'),
        props.disabled ? 'disabled' : null,
      ].filter(Boolean);
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '  import { Input } from "@vbotma/ui/components/ui/input/index.js";',
        '',
        '  let values = $state({ fullName: "", phone: "" });',
        '  const rules = {',
        '    fullName: [{ required: true, message: "Vui lòng nhập họ tên" }],',
        '    phone: [{ required: true }, { pattern: /^0\\d{9}$/, message: "SĐT không hợp lệ" }]',
        '  };',
        '</script>',
        '',
        `<Form.Root ${attrs.join(' ')} onvalidsubmit={(data) => console.log(data)}>`,
        '  <Form.Field name="fullName">',
        '    <Form.Label>Họ và tên</Form.Label>',
        '    <Input bind:value={values.fullName} />',
        '  </Form.Field>',
        '  <Form.Button>Lưu thông tin</Form.Button>',
        '</Form.Root>',
      ].join('\n');
    }

    case 'sonner':
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '</script>',
        '',
        '<!-- Đặt 1 lần ở +layout.svelte -->',
        '<Toaster />',
        '',
        '<button onclick={() => toast.success(' +
          JSON.stringify(String(props.message ?? 'Thành công')) +
          ')}>',
        '  Hiện Toast',
        '</button>',
      ].join('\n');

    case 'stat-grid': {
      const STAT_SAMPLE_ITEMS = [
        { value: '1,284', label: 'Cuộc gọi', trend: 'up', trendValue: '+12%' },
        { value: '68.4%', label: 'Bắt máy', trend: 'up', trendValue: '+3.2%' },
        { value: '14', label: 'Bỏ lỡ', trend: 'down', trendValue: '-4%' },
        { value: '02:18', label: 'TB/cuộc', trend: 'neutral', trendValue: '0%' },
        { value: '96%', label: 'SLA', trend: 'up', trendValue: '+1.5%' },
        { value: '42', label: 'Online', trend: 'up', trendValue: '+5' },
        { value: '89', label: 'Ticket mới', trend: 'up', trendValue: '+9%' },
        { value: '94.2%', label: 'CSAT', trend: 'up', trendValue: '+0.8%' },
        { value: '00:19', label: 'Chờ máy', trend: 'down', trendValue: '-11%' },
        { value: '312', label: 'Khách mới', trend: 'up', trendValue: '+18%' },
        { value: '7', label: 'Hàng đợi', trend: 'down', trendValue: '-2' },
        { value: '99.9%', label: 'Uptime', trend: 'neutral', trendValue: '0%' },
        { value: '25', label: 'Gọi vào', trend: 'up', trendValue: '+6%' },
        { value: '18', label: 'Gọi ra', trend: 'neutral', trendValue: '0%' },
        { value: '04', label: '>30s', trend: 'up', trendValue: '+2' },
        { value: '02', label: '>60s', trend: 'down', trendValue: '-1' },
      ];
      const cols = Math.max(1, Math.min(4, Number(props.columns ?? 3)));
      const rows = Math.max(1, Math.min(3, Number(props.rows ?? 1)));
      const rawLayout = String(props.rowLayout ?? '').trim();
      const parsedLayout = rawLayout
        ? rawLayout
            .split(/[,;/\s]+/)
            .map((part) => Number.parseInt(part, 10))
            .filter((n) => Number.isFinite(n) && n >= 1)
            .map((n) => Math.min(4, n))
            .slice(0, 4)
        : [];
      const rowColsList =
        parsedLayout.length > 0 ? parsedLayout : Array.from({ length: rows }, () => cols);
      const hasMixedCols = new Set(rowColsList).size > 1;
      const variant = String(props.variant ?? 'bordered');
      const size = String(props.size ?? 'default');
      const showTrend = Boolean(props.showTrend ?? true);

      const rowEntries: Array<{
        cols: number;
        items: (typeof STAT_SAMPLE_ITEMS)[number][];
      }> = [];
      let offset = 0;
      for (const rowCols of rowColsList) {
        const slice = STAT_SAMPLE_ITEMS.slice(offset, offset + rowCols);
        offset += rowCols;
        if (slice.length > 0) {
          rowEntries.push({ cols: rowCols, items: slice });
        }
      }

      const renderItem = (
        stat: (typeof STAT_SAMPLE_ITEMS)[number],
        indent: string,
      ) =>
        showTrend
          ? `${indent}<StatGrid.Item value="${stat.value}" label="${stat.label}" trend="${stat.trend}" trendValue="${stat.trendValue}" />`
          : `${indent}<StatGrid.Item value="${stat.value}" label="${stat.label}" />`;

      if (
        rowEntries.length > 1 &&
        (variant === 'bordered' || variant === 'ghost' || hasMixedCols)
      ) {
        const wrapperClass =
          variant === 'bordered'
            ? 'overflow-hidden rounded-xl border divide-y divide-border bg-card'
            : variant === 'ghost'
              ? 'divide-y divide-border'
              : 'space-y-2';
        const innerVariant = variant === 'separated' ? 'separated' : 'ghost';
        const rowBlocks = rowEntries.flatMap((entry) => {
          const colAttr = hasMixedCols
            ? `columns={${entry.cols}}`
            : formatPropAttr('columns', entry.cols, 3);
          const rowAttrs = [
            colAttr,
            `variant="${innerVariant}"`,
            formatPropAttr('size', size, 'default'),
          ].filter(Boolean);
          return [
            `  <StatGrid.Root ${rowAttrs.join(' ')}>`,
            ...entry.items.map((stat) => renderItem(stat, '    ')),
            '  </StatGrid.Root>',
          ];
        });
        return [
          '<script lang="ts">',
          `  ${importLine}`,
          '</script>',
          '',
          `<div class="${wrapperClass}">`,
          ...rowBlocks,
          '</div>',
        ].join('\n');
      }

      const singleCols = rowEntries[0]?.cols ?? cols;
      const singleItems = rowEntries.flatMap((entry) => entry.items);
      const attrs = [
        formatPropAttr('columns', singleCols, 3),
        formatPropAttr('variant', variant, 'bordered'),
        formatPropAttr('size', size, 'default'),
      ].filter(Boolean);
      const itemLines = singleItems.map((stat) => renderItem(stat, '  '));
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '</script>',
        '',
        `<StatGrid.Root${attrs.length ? ` ${attrs.join(' ')}` : ''}>`,
        ...itemLines,
        '</StatGrid.Root>',
      ].join('\n');
    }

    case 'pull-to-refresh':
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '  async function handleRefresh() {',
        '    await fetchLatestData();',
        '  }',
        '</script>',
        '',
        `<PullToRefresh onRefresh={handleRefresh}${props.threshold !== 80 ? ` threshold={${Number(props.threshold ?? 80)}}` : ''}>`,
        '  <div class="p-4">Danh sách nội dung...</div>',
        '</PullToRefresh>',
      ].join('\n');

    case 'load-more':
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '  let loading = $state(false);',
        `  let hasMore = $state(${Boolean(props.hasMore ?? true)});`,
        '  async function handleLoadMore() { /* tải thêm */ }',
        '</script>',
        '',
        `<LoadMore onLoadMore={handleLoadMore} bind:loading {hasMore}${props.showNoMore === false ? ' showNoMore={false}' : ''}${props.noMoreText && props.noMoreText !== 'Không còn dữ liệu' ? ` noMoreText="${escapeAttr(String(props.noMoreText))}"` : ''} />`,
      ].join('\n');

    case 'settings-list': {
      const title = String(props.title ?? 'Tuỳ chọn Mini App').trim();
      const showDesc = Boolean(props.showDescription ?? true);
      const titleAttr = title ? ` title="${escapeAttr(title)}"` : '';
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '  import { Switch } from "@vbotma/ui/components/ui/switch/index.js";',
        '',
        '  let pushEnabled = $state(true);',
        '  let recordEnabled = $state(false);',
        '</script>',
        '',
        '{#snippet pushSwitch()}',
        '  <Switch bind:checked={pushEnabled} />',
        '{/snippet}',
        '',
        '{#snippet recordSwitch()}',
        '  <Switch bind:checked={recordEnabled} />',
        '{/snippet}',
        '',
        `<SettingsList${titleAttr}`,
        '  items={[',
        '    {',
        '      icon: "🔔",',
        '      label: "Thông báo đẩy",',
        ...(showDesc ? ['      description: "Cảnh báo cuộc gọi đến",'] : []),
        '      trailing: pushSwitch,',
        '    },',
        '    {',
        '      icon: "🎙️",',
        '      label: "Tự động ghi âm",',
        ...(showDesc ? ['      description: "Lưu file sau cuộc gọi",'] : []),
        '      trailing: recordSwitch,',
        '    },',
        '  ]}',
        '/>',
      ].join('\n');
    }

    case 'list-group': {
      const title = String(props.title ?? 'Cấu hình chung').trim();
      const titleAttr = title ? ` title="${escapeAttr(title)}"` : '';
      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '</script>',
        '',
        `<ListGroup${titleAttr}`,
        '  items={[',
        '    { icon: "📞", iconBg: "#10b981", label: "Đầu số mặc định", value: "1900 1234", onclick: () => console.log("hotline") },',
        '    { icon: "🔔", iconBg: "#3b82f6", label: "Thông báo cuộc gọi nhỡ", value: "Đang bật", onclick: () => console.log("notif") },',
        '    { icon: "ℹ️", iconBg: "#64748b", label: "Phiên bản SDK UI", value: "v1.8.3" },',
        '  ]}',
        '/>',
      ].join('\n');
    }

    default: {
      const tag =
        entry.importStyle === 'namespace'
          ? `${toNamespaceIdent(entry.name)}.Root`
          : resolvePrimarySymbol(entry);
      const attrs = entry.controls
        .filter((c) => !['label', 'title', 'description', 'content', 'triggerLabel', 'text'].includes(c.key))
        .map((c) => formatPropAttr(c.key, props[c.key], c.defaultValue))
        .filter((x): x is string => Boolean(x));
      const attrStr = attrs.length ? ` ${attrs.join(' ')}` : '';
      const innerText =
        typeof props.label === 'string'
          ? props.label
          : typeof props.title === 'string'
            ? props.title
            : typeof props.text === 'string'
              ? props.text
              : null;

      return [
        '<script lang="ts">',
        `  ${importLine}`,
        '</script>',
        '',
        innerText
          ? `<${tag}${attrStr}>\n  ${innerText}\n</${tag}>`
          : `<${tag}${attrStr} />`,
      ].join('\n');
    }
  }
}
