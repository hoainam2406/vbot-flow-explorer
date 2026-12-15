<script lang="ts">
  import * as AlertDialog from '$lib/components/ui/alert-dialog/index.js';
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
  import * as Dialog from '$lib/components/ui/dialog/index.js';
  import * as Drawer from '$lib/components/ui/drawer/index.js';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
  import * as Popover from '$lib/components/ui/popover/index.js';
  import * as Sheet from '$lib/components/ui/sheet/index.js';
  import * as Tooltip from '$lib/components/ui/tooltip/index.js';
  import MoreHorizontal from '@lucide/svelte/icons/more-horizontal';
  import { emitSandboxEvent } from '../bridge';

  let {
    componentId,
    props = {},
  }: {
    componentId: string;
    props: Record<string, unknown>;
  } = $props();

  let dialogOpen = $state(false);
  let alertOpen = $state(false);
  let drawerOpen = $state(false);
  let sheetOpen = $state(false);
  let popoverOpen = $state(false);
  let menuOpen = $state(false);
  let tooltipOpen = $state(false);
</script>

{#if componentId === 'dialog'}
  <Dialog.Root
    bind:open={dialogOpen}
    onOpenChange={(open) => emitSandboxEvent('Dialog', 'onOpenChange', { open })}
  >
    <Dialog.Trigger class={buttonVariants({ variant: 'outline' })}>
      {String(props.triggerLabel ?? 'Mở Dialog')}
    </Dialog.Trigger>
    <Dialog.Content>
      <Dialog.Header>
        <Dialog.Title>{String(props.title ?? 'Cập nhật cấu hình')}</Dialog.Title>
        <Dialog.Description>
          {String(props.description ?? 'Xác nhận lưu thay đổi cho Mini App hiện tại.')}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Footer>
        <Button
          variant="outline"
          onclick={() => {
            dialogOpen = false;
            emitSandboxEvent('Dialog', 'cancel', {});
          }}
        >
          Đóng
        </Button>
        <Button
          onclick={() => {
            dialogOpen = false;
            emitSandboxEvent('Dialog', 'confirm', {});
          }}
        >
          Lưu lại
        </Button>
      </Dialog.Footer>
    </Dialog.Content>
  </Dialog.Root>
{:else if componentId === 'alert-dialog'}
  <AlertDialog.Root
    bind:open={alertOpen}
    onOpenChange={(open) => emitSandboxEvent('AlertDialog', 'onOpenChange', { open })}
  >
    <AlertDialog.Trigger class={buttonVariants({ variant: 'destructive' })}>
      {String(props.triggerLabel ?? 'Xoá chiến dịch')}
    </AlertDialog.Trigger>
    <AlertDialog.Content>
      <AlertDialog.Header>
        <AlertDialog.Title>{String(props.title ?? 'Xác nhận xoá?')}</AlertDialog.Title>
        <AlertDialog.Description>
          {String(props.description ?? 'Hành động này không thể hoàn tác sau khi xác nhận.')}
        </AlertDialog.Description>
      </AlertDialog.Header>
      <AlertDialog.Footer>
        <AlertDialog.Cancel onclick={() => emitSandboxEvent('AlertDialog', 'cancel', {})}>
          Huỷ
        </AlertDialog.Cancel>
        <AlertDialog.Action
          onclick={() => {
            alertOpen = false;
            emitSandboxEvent('AlertDialog', 'action', {});
          }}
        >
          Xoá ngay
        </AlertDialog.Action>
      </AlertDialog.Footer>
    </AlertDialog.Content>
  </AlertDialog.Root>
{:else if componentId === 'drawer'}
  <Drawer.Root
    bind:open={drawerOpen}
    onOpenChange={(open) => emitSandboxEvent('Drawer', 'onOpenChange', { open })}
  >
    <Drawer.Trigger class={buttonVariants({ variant: 'outline' })}>
      {String(props.triggerLabel ?? 'Mở Bottom Drawer')}
    </Drawer.Trigger>
    <Drawer.Content>
      <Drawer.Header>
        <Drawer.Title>{String(props.title ?? 'Bộ lọc cuộc gọi')}</Drawer.Title>
        <Drawer.Description>
          {String(props.description ?? 'Vuốt xuống hoặc bấm nút bên dưới để đóng sheet.')}
        </Drawer.Description>
      </Drawer.Header>
      <div class="px-4 py-2 text-sm text-muted-foreground">
        Nội dung tuỳ biến bên trong Vaul bottom drawer.
      </div>
      <Drawer.Footer>
        <Button
          onclick={() => {
            drawerOpen = false;
            emitSandboxEvent('Drawer', 'apply', {});
          }}
        >
          Áp dụng
        </Button>
        <Drawer.Close
          class={buttonVariants({ variant: 'outline', className: 'w-full' })}
          onclick={() => emitSandboxEvent('Drawer', 'close', {})}
        >
          Đóng
        </Drawer.Close>
      </Drawer.Footer>
    </Drawer.Content>
  </Drawer.Root>
{:else if componentId === 'sheet'}
  <Sheet.Root
    bind:open={sheetOpen}
    onOpenChange={(open) => emitSandboxEvent('Sheet', 'onOpenChange', { open, side: props.side ?? 'right' })}
  >
    <Sheet.Trigger class={buttonVariants({ variant: 'outline' })}>
      {String(props.triggerLabel ?? 'Mở Sheet')}
    </Sheet.Trigger>
    <Sheet.Content side={(props.side as 'top' | 'right' | 'bottom' | 'left') ?? 'right'}>
      <Sheet.Header>
        <Sheet.Title>{String(props.title ?? 'Chi tiết liên hệ')}</Sheet.Title>
        <Sheet.Description>
          {String(props.description ?? 'Bảng trượt từ cạnh màn hình (side có thể tuỳ chỉnh).')}
        </Sheet.Description>
      </Sheet.Header>
      <div class="p-4 text-sm text-muted-foreground">
        Vị trí hiện tại: <code>{String(props.side ?? 'right')}</code>
      </div>
      <Sheet.Footer>
        <Button
          onclick={() => {
            sheetOpen = false;
            emitSandboxEvent('Sheet', 'done', { side: props.side ?? 'right' });
          }}
        >
          Xong
        </Button>
      </Sheet.Footer>
    </Sheet.Content>
  </Sheet.Root>
{:else if componentId === 'popover'}
  <Popover.Root
    bind:open={popoverOpen}
    onOpenChange={(open) => emitSandboxEvent('Popover', 'onOpenChange', { open })}
  >
    <Popover.Trigger class={buttonVariants({ variant: 'outline' })}>
      {String(props.triggerLabel ?? 'Xem ghi chú')}
    </Popover.Trigger>
    <Popover.Content class="w-72">
      <div class="space-y-1.5">
        <div class="text-sm font-semibold">{String(props.title ?? 'Thông tin nhanh')}</div>
        <p class="text-xs text-muted-foreground">
          {String(props.content ?? 'Popover neo trực tiếp vào nút kích hoạt thông qua bits-ui.')}
        </p>
      </div>
    </Popover.Content>
  </Popover.Root>
{:else if componentId === 'dropdown-menu'}
  <DropdownMenu.DropdownMenu
    bind:open={menuOpen}
    onOpenChange={(open) => emitSandboxEvent('DropdownMenu', 'onOpenChange', { open })}
  >
    <DropdownMenu.Trigger class={buttonVariants({ variant: 'outline', size: 'sm' })}>
      <MoreHorizontal class="size-4" />
      <span>{String(props.triggerLabel ?? 'Thao tác')}</span>
    </DropdownMenu.Trigger>
    <DropdownMenu.Content>
      <DropdownMenu.Label>Tác vụ nhanh</DropdownMenu.Label>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onclick={() => emitSandboxEvent('DropdownMenu', 'select', { item: 'call' })}>
        Gọi lại ngay
      </DropdownMenu.Item>
      <DropdownMenu.Item onclick={() => emitSandboxEvent('DropdownMenu', 'select', { item: 'forward' })}>
        Chuyển tiếp liên hệ
      </DropdownMenu.Item>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onclick={() => emitSandboxEvent('DropdownMenu', 'select', { item: 'delete' })}>
        Xoá khỏi danh sách
      </DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.DropdownMenu>
{:else if componentId === 'tooltip'}
  <Tooltip.Root
    bind:open={tooltipOpen}
    onOpenChange={(open) => emitSandboxEvent('Tooltip', 'onOpenChange', { open })}
  >
    <Tooltip.Trigger class={buttonVariants({ variant: 'outline' })}>
      {String(props.triggerLabel ?? 'Di chuột hoặc chạm')}
    </Tooltip.Trigger>
    <Tooltip.Content>
      {String(props.content ?? 'Gợi ý chi tiết cho thao tác này')}
    </Tooltip.Content>
  </Tooltip.Root>
{/if}
