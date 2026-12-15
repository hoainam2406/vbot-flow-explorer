<script lang="ts">
  import * as Accordion from '$lib/components/ui/accordion/index.js';
  import { AspectRatio } from '$lib/components/ui/aspect-ratio/index.js';
  import { Avatar, type AvatarSize } from '$lib/components/ui/avatar/index.js';
  import * as Breadcrumb from '$lib/components/ui/breadcrumb/index.js';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import * as Card from '$lib/components/ui/card/index.js';
  import * as Carousel from '$lib/components/ui/carousel/index.js';
  import * as Collapsible from '$lib/components/ui/collapsible/index.js';
  import * as Item from '$lib/components/ui/item/index.js';
  import * as Kbd from '$lib/components/ui/kbd/index.js';
  import { ListGroup } from '$lib/components/ui/list-group/index.js';
  import * as Pagination from '$lib/components/ui/pagination/index.js';
  import { ScrollArea } from '$lib/components/ui/scroll-area/index.js';
  import { Separator } from '$lib/components/ui/separator/index.js';
  import { SettingsList } from '$lib/components/ui/settings-list/index.js';
  import * as StatGrid from '$lib/components/ui/stat-grid/index.js';
  import { Switch } from '$lib/components/ui/switch/index.js';
  import * as Table from '$lib/components/ui/table/index.js';
  import * as Tabs from '$lib/components/ui/tabs/index.js';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import PhoneCall from '@lucide/svelte/icons/phone-call';
  import { emitSandboxEvent } from '../bridge';

  let {
    componentId,
    props = {},
  }: {
    componentId: string;
    props: Record<string, unknown>;
  } = $props();

  let collapsibleOpen = $state(true);
  let activePage = $state(2);
  let activeTab = $state('overview');
  let pushEnabled = $state(true);
  let recordEnabled = $state(false);

  const STAT_ITEMS: Array<{
    value: string;
    label: string;
    trend: 'up' | 'down' | 'neutral';
    trendValue: string;
  }> = [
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

  function resolveStatGridRowCols(
    rawLayout: unknown,
    defaultCols: number,
    defaultRows: number,
  ): number[] {
    const text = String(rawLayout ?? '').trim();
    if (text) {
      const parsed = text
        .split(/[,;/\s]+/)
        .map((part) => Number.parseInt(part, 10))
        .filter((n) => Number.isFinite(n) && n >= 1)
        .map((n) => Math.min(4, n))
        .slice(0, 4);
      if (parsed.length > 0) return parsed;
    }
    return Array.from({ length: defaultRows }, () => defaultCols);
  }
</script>

{#snippet pushSwitch()}
  <Switch
    bind:checked={pushEnabled}
    onCheckedChange={(v) => emitSandboxEvent('SettingsList', 'togglePush', { checked: v })}
  />
{/snippet}

{#snippet recordSwitch()}
  <Switch
    bind:checked={recordEnabled}
    onCheckedChange={(v) => emitSandboxEvent('SettingsList', 'toggleRecord', { checked: v })}
  />
{/snippet}

{#if componentId === 'accordion'}
  <div class="w-full max-w-md">
    <Accordion.Root
      type={props.type === 'multiple' ? 'multiple' : 'single'}
      onValueChange={(v) => emitSandboxEvent('Accordion', 'onValueChange', { value: v ?? null })}
    >
      <Accordion.Item value="q1">
        <Accordion.Trigger>Làm sao tích hợp Mini App vào VBot?</Accordion.Trigger>
        <Accordion.Content>
          Sử dụng @vbotma/sdk để giao tiếp bridge và @vbotma/ui cho giao diện chuẩn iOS.
        </Accordion.Content>
      </Accordion.Item>
      <Accordion.Item value="q2">
        <Accordion.Trigger>Có hỗ trợ Dark Mode tự động không?</Accordion.Trigger>
        <Accordion.Content>
          Có, qua hệ thống CSS tokens OKLCH và mode-watcher.
        </Accordion.Content>
      </Accordion.Item>
    </Accordion.Root>
  </div>
{:else if componentId === 'aspect-ratio'}
  <div class="w-full max-w-xs">
    <AspectRatio ratio={Number(props.ratio ?? 16 / 9)} class="bg-muted rounded-xl border flex items-center justify-center">
      <div class="text-xs font-medium text-muted-foreground">
        Tỷ lệ khung hình {Number(props.ratio ?? 1.77).toFixed(2)}
      </div>
    </AspectRatio>
  </div>
{:else if componentId === 'avatar'}
  <Avatar
    name={String(props.name ?? 'Hoài Nam')}
    size={(props.size as AvatarSize) ?? 'lg'}
    color={props.color ? String(props.color) : undefined}
    showName={Boolean(props.showName ?? true)}
  />
{:else if componentId === 'breadcrumb'}
  <Breadcrumb.Root>
    <Breadcrumb.List>
      <Breadcrumb.Item>
        <Breadcrumb.Link href="#home" onclick={(e) => { e.preventDefault(); emitSandboxEvent('Breadcrumb', 'navigate', { step: 'home' }); }}>
          Trang chủ
        </Breadcrumb.Link>
      </Breadcrumb.Item>
      <Breadcrumb.Separator />
      <Breadcrumb.Item>
        <Breadcrumb.Link href="#miniapps" onclick={(e) => { e.preventDefault(); emitSandboxEvent('Breadcrumb', 'navigate', { step: 'miniapps' }); }}>
          Mini Apps
        </Breadcrumb.Link>
      </Breadcrumb.Item>
      <Breadcrumb.Separator />
      <Breadcrumb.Item>
        <Breadcrumb.Page>{String(props.currentLabel ?? 'Cài đặt')}</Breadcrumb.Page>
      </Breadcrumb.Item>
    </Breadcrumb.List>
  </Breadcrumb.Root>
{:else if componentId === 'card'}
  <Card.Root class="w-full max-w-sm">
    <Card.Header>
      <Card.Title>{String(props.title ?? 'Chiến dịch gọi tự động')}</Card.Title>
      <Card.Description>
        {String(props.description ?? 'Đang chạy trên 3 đầu số hotline doanh nghiệp.')}
      </Card.Description>
    </Card.Header>
    <Card.Content class="text-sm text-muted-foreground">
      Tỷ lệ bắt máy đạt 68.4% trong 24 giờ qua.
    </Card.Content>
    <Card.Footer class="justify-end gap-2">
      <Button
        size="sm"
        variant="outline"
        onclick={() => emitSandboxEvent('Card', 'click', { action: 'detail' })}
      >
        Chi tiết
      </Button>
      <Button
        size="sm"
        onclick={() => emitSandboxEvent('Card', 'click', { action: 'activate' })}
      >
        Kích hoạt
      </Button>
    </Card.Footer>
  </Card.Root>
{:else if componentId === 'carousel'}
  <div class="w-full max-w-xs px-8">
    <Carousel.Root>
      <Carousel.Content>
        {#each [1, 2, 3] as slide (slide)}
          <Carousel.Item>
            <Card.Root>
              <Card.Content class="flex aspect-video items-center justify-center p-6">
                <span class="text-xl font-bold">Slide #{slide}</span>
              </Card.Content>
            </Card.Root>
          </Carousel.Item>
        {/each}
      </Carousel.Content>
      <Carousel.Previous />
      <Carousel.Next />
    </Carousel.Root>
  </div>
{:else if componentId === 'collapsible'}
  <Collapsible.Root
    bind:open={collapsibleOpen}
    class="w-full max-w-sm space-y-2 rounded-xl border p-3"
    onOpenChange={(open) => emitSandboxEvent('Collapsible', 'onOpenChange', { open })}
  >
    <div class="flex items-center justify-between">
      <span class="text-sm font-semibold">{String(props.title ?? 'Chi tiết phân quyền')}</span>
      <Collapsible.Trigger class={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}>
        <ChevronDown class="size-4" />
      </Collapsible.Trigger>
    </div>
    <Collapsible.Content class="space-y-1.5 text-xs text-muted-foreground">
      <div class="rounded-md border px-3 py-2">read_contacts: Cho phép</div>
      <div class="rounded-md border px-3 py-2">make_call: Cho phép</div>
    </Collapsible.Content>
  </Collapsible.Root>
{:else if componentId === 'item'}
  <div class="w-full max-w-sm rounded-xl border bg-card">
    <Item.Root>
      <Item.Media variant="icon">
        <PhoneCall class="size-4" />
      </Item.Media>
      <Item.Content>
        <Item.Title>{String(props.title ?? 'Hotline 1900 1234')}</Item.Title>
        <Item.Description>{String(props.description ?? 'Đang trực tuyến • 4 nhánh')}</Item.Description>
      </Item.Content>
      <Item.Actions>
        <Button
          size="sm"
          variant="outline"
          onclick={() => emitSandboxEvent('Item', 'actionClick', { target: 'hotline' })}
        >
          Chọn
        </Button>
      </Item.Actions>
    </Item.Root>
  </div>
{:else if componentId === 'kbd'}
  <Kbd.Group>
    <Kbd.Root>⌘</Kbd.Root>
    <Kbd.Root>K</Kbd.Root>
  </Kbd.Group>
{:else if componentId === 'list-group'}
  <div class="w-full max-w-sm">
    <ListGroup
      title={String(props.title ?? 'Cấu hình chung')}
      items={[
        {
          icon: '📞',
          iconBg: '#10b981',
          label: 'Đầu số mặc định',
          value: '1900 1234',
          onclick: () => emitSandboxEvent('ListGroup', 'itemClick', { id: 'hotline' }),
        },
        {
          icon: '🔔',
          iconBg: '#3b82f6',
          label: 'Thông báo cuộc gọi nhỡ',
          value: 'Đang bật',
          onclick: () => emitSandboxEvent('ListGroup', 'itemClick', { id: 'notif' }),
        },
        {
          icon: 'ℹ️',
          iconBg: '#64748b',
          label: 'Phiên bản SDK UI',
          value: 'v1.8.3',
        },
      ]}
    />
  </div>
{:else if componentId === 'pagination'}
  <Pagination.Root
    count={Number(props.count ?? 50)}
    perPage={Number(props.perPage ?? 10)}
    bind:page={activePage}
    onPageChange={(p) => emitSandboxEvent('Pagination', 'onPageChange', { page: p })}
  >
    {#snippet children({ pages, currentPage })}
      <Pagination.Content>
        <Pagination.Item><Pagination.Previous /></Pagination.Item>
        {#each pages as page (page.key)}
          {#if page.type === 'ellipsis'}
            <Pagination.Item><Pagination.Ellipsis /></Pagination.Item>
          {:else}
            <Pagination.Item>
              <Pagination.Link {page} isActive={currentPage === page.value}>
                {page.value}
              </Pagination.Link>
            </Pagination.Item>
          {/if}
        {/each}
        <Pagination.Item><Pagination.Next /></Pagination.Item>
      </Pagination.Content>
    {/snippet}
  </Pagination.Root>
{:else if componentId === 'scroll-area'}
  <ScrollArea class="h-48 w-full max-w-xs rounded-xl border p-3">
    <div class="space-y-2">
      {#each Array.from({ length: 14 }, (_, i) => i + 1) as idx (idx)}
        <div class="rounded-lg border bg-card px-3 py-2 text-xs">
          Nhật ký cuộc gọi #{idx}
        </div>
      {/each}
    </div>
  </ScrollArea>
{:else if componentId === 'separator'}
  <div class="w-full max-w-xs space-y-3 text-sm">
    <div>Khối thông tin trên</div>
    <Separator orientation={props.orientation === 'vertical' ? 'vertical' : 'horizontal'} />
    <div class="text-muted-foreground">Khối thông tin dưới</div>
  </div>
{:else if componentId === 'settings-list'}
  {@const showDescription = Boolean(props.showDescription ?? true)}
  <div class="w-full max-w-sm">
    <SettingsList
      title={String(props.title ?? 'Tuỳ chọn Mini App')}
      items={[
        {
          icon: '🔔',
          label: 'Thông báo đẩy',
          description: showDescription ? 'Cảnh báo cuộc gọi đến' : undefined,
          trailing: pushSwitch,
        },
        {
          icon: '🎙️',
          label: 'Tự động ghi âm',
          description: showDescription ? 'Lưu file sau cuộc gọi' : undefined,
          trailing: recordSwitch,
        },
      ]}
    />
  </div>
{:else if componentId === 'stat-grid'}
  {@const cols = Math.max(1, Math.min(4, Number(props.columns ?? 3)))}
  {@const rows = Math.max(1, Math.min(3, Number(props.rows ?? 1)))}
  {@const variant = (props.variant as 'bordered' | 'ghost' | 'separated') ?? 'bordered'}
  {@const size = (props.size as 'sm' | 'default' | 'lg') ?? 'default'}
  {@const showTrend = Boolean(props.showTrend ?? true)}
  {@const rowColsList = resolveStatGridRowCols(props.rowLayout, cols, rows)}
  {@const hasMixedCols = new Set(rowColsList).size > 1}
  {@const rowEntries = (() => {
    const entries: Array<{ cols: number; items: typeof STAT_ITEMS }> = [];
    let offset = 0;
    for (const rowCols of rowColsList) {
      const slice = STAT_ITEMS.slice(offset, offset + rowCols);
      offset += rowCols;
      if (slice.length > 0) {
        entries.push({ cols: rowCols, items: slice });
      }
    }
    return entries;
  })()}
  {@const totalCount = rowEntries.reduce((sum, entry) => sum + entry.items.length, 0)}
  <div class="w-full max-w-md">
    {#if rowEntries.length > 1 && (variant === 'bordered' || variant === 'ghost' || hasMixedCols)}
      {@const wrapperClass =
        variant === 'bordered'
          ? 'overflow-hidden rounded-xl border divide-y divide-border bg-card'
          : variant === 'ghost'
            ? 'divide-y divide-border'
            : 'space-y-2'}
      {@const innerVariant = variant === 'separated' ? 'separated' : 'ghost'}
      <div class={wrapperClass}>
        {#each rowEntries as entry, rowIdx (rowIdx)}
          <StatGrid.Root columns={entry.cols} variant={innerVariant} {size}>
            {#each entry.items as stat (stat.label)}
              <StatGrid.Item
                class="px-1.5 text-center"
                value={stat.value}
                label={stat.label}
                trend={showTrend ? stat.trend : undefined}
                trendValue={showTrend ? stat.trendValue : undefined}
              />
            {/each}
          </StatGrid.Root>
        {/each}
      </div>
    {:else}
      <StatGrid.Root columns={rowEntries[0]?.cols ?? cols} {variant} {size}>
        {#each STAT_ITEMS.slice(0, totalCount) as stat (stat.label)}
          <StatGrid.Item
            class="px-1.5 text-center"
            value={stat.value}
            label={stat.label}
            trend={showTrend ? stat.trend : undefined}
            trendValue={showTrend ? stat.trendValue : undefined}
          />
        {/each}
      </StatGrid.Root>
    {/if}
  </div>
{:else if componentId === 'table'}
  <div class="w-full max-w-md rounded-xl border bg-card">
    <Table.Root>
      <Table.Header>
        <Table.Row>
          <Table.Head>Đầu số</Table.Head>
          <Table.Head>Trạng thái</Table.Head>
          <Table.Head class="text-right">Cuộc gọi</Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        <Table.Row>
          <Table.Cell class="font-medium">1900 1234</Table.Cell>
          <Table.Cell>Hoạt động</Table.Cell>
          <Table.Cell class="text-right">342</Table.Cell>
        </Table.Row>
        <Table.Row>
          <Table.Cell class="font-medium">024 7300 8899</Table.Cell>
          <Table.Cell>Hoạt động</Table.Cell>
          <Table.Cell class="text-right">198</Table.Cell>
        </Table.Row>
      </Table.Body>
    </Table.Root>
  </div>
{:else if componentId === 'tabs'}
  <Tabs.Root
    bind:value={activeTab}
    class="w-full max-w-sm"
    onValueChange={(v) => emitSandboxEvent('Tabs', 'onValueChange', { tab: v })}
  >
    <Tabs.List class="grid w-full grid-cols-2">
      <Tabs.Trigger value="overview">Tổng quan</Tabs.Trigger>
      <Tabs.Trigger value="history">Lịch sử</Tabs.Trigger>
    </Tabs.List>
    <Tabs.Content value="overview" class="rounded-xl border bg-card p-3 text-xs">
      Thống kê nhanh hoạt động Mini App hôm nay.
    </Tabs.Content>
    <Tabs.Content value="history" class="rounded-xl border bg-card p-3 text-xs">
      Danh sách 10 phiên đồng bộ gần nhất.
    </Tabs.Content>
  </Tabs.Root>
{/if}
