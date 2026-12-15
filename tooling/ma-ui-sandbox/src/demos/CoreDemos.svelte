<script lang="ts">
  import {
    CenterLoading,
    EmptyState,
    ErrorState,
    Header,
    LoadMore,
    PullToRefresh,
    setHeader,
  } from '$lib';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Chip } from '$lib/components/ui/chip/index.js';
  import Search from '@lucide/svelte/icons/search';
  import Plus from '@lucide/svelte/icons/plus';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import { emitSandboxEvent, emitStateSync } from '../bridge';

  let {
    componentId,
    props = {},
  }: {
    componentId: string;
    props: Record<string, unknown>;
  } = $props();

  let refreshCount = $state(0);
  let manualRefreshing = $state(false);
  let loadMoreItems = $state<string[]>([
    'Cuộc gọi #101 — Nguyễn Văn A',
    'Cuộc gọi #102 — Trần Thị B',
    'Cuộc gọi #103 — Lê Văn C',
    'Cuộc gọi #104 — Phạm Minh D',
    'Cuộc gọi #105 — Hoàng Thu E',
  ]);
  let isLoadingMore = $state(false);

  $effect(() => {
    if (componentId !== 'header') return;
    setHeader({
      title: String(props.title ?? 'Danh bạ Mini App'),
      showBack: Boolean(props.showBack ?? true),
      showClose: Boolean(props.showClose ?? false),
      closeIcon: props.closeIcon === 'back' ? 'back' : 'x',
      transparent: Boolean(props.transparent ?? false),
      rightActions: props.showRightAction ? headerRightSnippet : undefined,
      bottomContent: props.showBottomContent ? headerBottomSnippet : undefined,
    });
  });

  async function handlePullRefresh() {
    emitSandboxEvent('PullToRefresh', 'onRefresh', { triggered: true });
    await new Promise<void>((resolve) => setTimeout(resolve, 1000));
    refreshCount += 1;
    emitSandboxEvent('PullToRefresh', 'refreshCompleted', { count: refreshCount });
  }

  async function triggerDesktopRefresh() {
    if (manualRefreshing) return;
    manualRefreshing = true;
    await handlePullRefresh();
    manualRefreshing = false;
  }

  async function handleLoadMore() {
    isLoadingMore = true;
    emitSandboxEvent('LoadMore', 'onLoadMore', { currentCount: loadMoreItems.length });
    await new Promise<void>((resolve) => setTimeout(resolve, 900));
    const base = loadMoreItems.length;
    loadMoreItems = [
      ...loadMoreItems,
      `Cuộc gọi #${101 + base} — Khách hàng mới ${base + 1}`,
      `Cuộc gọi #${102 + base} — Khách hàng mới ${base + 2}`,
    ];
    isLoadingMore = false;
    if (loadMoreItems.length >= 9) {
      emitStateSync('load-more', { hasMore: false });
    }
  }
</script>

{#snippet headerRightSnippet()}
  <button
    type="button"
    class="inline-flex size-9 items-center justify-center rounded-md hover:bg-accent"
    onclick={() => emitSandboxEvent('Header', 'rightActionClick', { action: 'add' })}
  >
    <Plus class="size-5" />
  </button>
{/snippet}

{#snippet headerBottomSnippet()}
  <div class="flex items-center gap-2 pt-1">
    <div class="bg-muted flex flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground">
      <Search class="size-3.5" />
      <span>Tìm nhanh...</span>
    </div>
    <Chip size="sm" variant="soft" color="primary">Tất cả</Chip>
  </div>
{/snippet}

{#if componentId === 'header'}
  <div class="bg-muted/20 flex min-h-screen flex-col">
    <Header />
    <div class="space-y-3 p-4">
      <div class="bg-card rounded-xl border p-3.5 text-xs text-muted-foreground">
        Bấm nút Back hoặc Close ở Header phía trên để xem sự kiện <code>$app/navigation</code> hoặc
        <code>postEvent("close")</code> trong tab Event Log.
      </div>
    </div>
  </div>
{:else if componentId === 'pull-to-refresh'}
  <div class="bg-muted/20 flex min-h-screen flex-col">
    <div class="bg-card border-b px-4 py-3 flex items-center justify-between gap-2">
      <div>
        <div class="text-sm font-semibold">PullToRefresh</div>
        <div class="text-xs text-muted-foreground">Đã làm mới: {refreshCount} lần</div>
      </div>
      <Button size="sm" variant="outline" disabled={manualRefreshing} onclick={triggerDesktopRefresh}>
        <RefreshCw class={manualRefreshing ? 'size-3.5 animate-spin' : 'size-3.5'} />
        {manualRefreshing ? 'Đang làm mới...' : 'Giả lập kéo làm mới'}
      </Button>
    </div>
    <div class="flex-1 overflow-hidden">
      <PullToRefresh onRefresh={handlePullRefresh} threshold={Number(props.threshold ?? 80)}>
        <div class="space-y-2.5 p-4">
          <p class="text-xs text-muted-foreground">
            Trên thiết bị cảm ứng (hoặc DevTools mobile), vuốt từ trên xuống để kéo indicator làm mới.
          </p>
          {#each [1, 2, 3, 4, 5] as row (row)}
            <div class="bg-card rounded-xl border p-3 text-sm">
              Bản ghi đồng bộ #{row} (vòng #{refreshCount})
            </div>
          {/each}
        </div>
      </PullToRefresh>
    </div>
  </div>
{:else if componentId === 'load-more'}
  <div class="bg-muted/20 flex h-screen flex-col">
    <div class="bg-card flex items-center justify-between border-b px-4 py-2.5">
      <span class="text-sm font-semibold">Danh sách ({loadMoreItems.length} dòng)</span>
      <Button
        size="sm"
        variant="ghost"
        onclick={() => {
          loadMoreItems = loadMoreItems.slice(0, 5);
          emitStateSync('load-more', { hasMore: true });
          emitSandboxEvent('LoadMore', 'reset', { count: 5 });
        }}
      >
        Reset danh sách
      </Button>
    </div>
    <div class="flex-1 space-y-2 overflow-y-auto p-4">
      {#each loadMoreItems as item (item)}
        <div class="bg-card rounded-xl border p-3.5 text-sm">{item}</div>
      {/each}
      <LoadMore
        onLoadMore={handleLoadMore}
        bind:loading={isLoadingMore}
        hasMore={Boolean(props.hasMore ?? true)}
        showNoMore={Boolean(props.showNoMore ?? true)}
        noMoreText={String(props.noMoreText ?? 'Không còn dữ liệu')}
      />
    </div>
  </div>
{:else if componentId === 'center-loading'}
  {@const useWrapper = Boolean(props.overlay ?? false)}
  <div class="bg-card relative h-64 w-full max-w-sm overflow-hidden rounded-xl border">
    {#if useWrapper}
      <CenterLoading
        message={String(props.message ?? 'Đang tải dữ liệu...')}
        loading={Boolean(props.loading ?? true)}
        duration={Number(props.duration ?? 0)}
        overlay={true}
      >
        <div class="space-y-2 p-4">
          <div class="font-semibold text-sm">Nội dung phía dưới lớp phủ</div>
          <p class="text-xs text-muted-foreground">
            Khi loading = false, lớp phủ mờ dần và để lộ nội dung bên dưới.
          </p>
          <div class="bg-muted h-24 rounded-lg p-3 text-xs">Danh sách cuộc gọi...</div>
        </div>
      </CenterLoading>
    {:else}
      <CenterLoading
        message={String(props.message ?? 'Đang tải dữ liệu...')}
        loading={Boolean(props.loading ?? true)}
        duration={Number(props.duration ?? 0)}
      />
    {/if}
  </div>
{:else if componentId === 'empty-state'}
  <div class="bg-card w-full max-w-md overflow-hidden rounded-xl border p-2">
    <EmptyState
      title={String(props.title ?? 'Chưa có dữ liệu')}
      description={String(props.description ?? 'Hiện tại chưa có bản ghi nào để hiển thị.')}
      layout={props.layout === 'horizontal' ? 'horizontal' : 'vertical'}
      size={(props.size as 'xs' | 'sm' | 'md' | 'lg') ?? 'md'}
      mode={(props.mode as 'inline' | 'fill' | 'fullpage') ?? 'inline'}
      hideIcon={Boolean(props.hideIcon ?? false)}
    >
      {#if props.showAction}
        <Button
          size="sm"
          onclick={() => emitSandboxEvent('EmptyState', 'actionClick', { label: 'Tạo mới' })}
        >
          Tạo mới ngay
        </Button>
      {/if}
    </EmptyState>
  </div>
{:else if componentId === 'error-state'}
  <div class="bg-card w-full max-w-md overflow-hidden rounded-xl border p-2">
    <ErrorState
      title={String(props.title ?? 'Không thể kết nối')}
      description={String(props.description ?? 'Đã xảy ra sự cố khi tải dữ liệu từ máy chủ.')}
      size={(props.size as 'xs' | 'sm' | 'md' | 'lg') ?? 'md'}
      mode={(props.mode as 'inline' | 'fill' | 'fullpage') ?? 'inline'}
      hideIcon={Boolean(props.hideIcon ?? false)}
      retryLabel={String(props.retryLabel ?? 'Thử lại')}
      onRetry={() => emitSandboxEvent('ErrorState', 'onRetry', { retried: true })}
    />
  </div>
{/if}
