<script lang="ts">
  import { Alert, AlertDescription, AlertTitle } from '$lib/components/ui/alert/index.js';
  import { Badge, type BadgeVariant } from '$lib/components/ui/badge/index.js';
  import { Button, type ButtonSize, type ButtonVariant } from '$lib/components/ui/button/index.js';
  import * as ButtonGroup from '$lib/components/ui/button-group/index.js';
  import {
    Chip,
    type ChipColor,
    type ChipRadius,
    type ChipSize,
    type ChipVariant,
  } from '$lib/components/ui/chip/index.js';
  import * as Empty from '$lib/components/ui/empty/index.js';
  import { Progress } from '$lib/components/ui/progress/index.js';
  import { Skeleton } from '$lib/components/ui/skeleton/index.js';
  import { toast } from '$lib/components/ui/sonner/index.js';
  import { Spinner } from '$lib/components/ui/spinner/index.js';
  import { Toggle } from '$lib/components/ui/toggle/index.js';
  import * as ToggleGroup from '$lib/components/ui/toggle-group/index.js';
  import AlertCircle from '@lucide/svelte/icons/alert-circle';
  import Bold from '@lucide/svelte/icons/bold';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import Italic from '@lucide/svelte/icons/italic';
  import PhoneCall from '@lucide/svelte/icons/phone-call';
  import Underline from '@lucide/svelte/icons/underline';
  import { emitSandboxEvent, emitStateSync } from '../bridge';

  let {
    componentId,
    props = {},
  }: {
    componentId: string;
    props: Record<string, unknown>;
  } = $props();

  let togglePressed = $state(false);
  $effect(() => {
    if (typeof props.pressed === 'boolean') {
      togglePressed = props.pressed;
    }
  });

  let toggleGroupVal = $state<string>('bold');
</script>

{#if componentId === 'button'}
  <Button
    variant={(props.variant as ButtonVariant) ?? 'default'}
    size={(props.size as ButtonSize) ?? 'default'}
    disabled={Boolean(props.disabled ?? false)}
    onclick={() => emitSandboxEvent('Button', 'click', { label: props.label ?? 'Xác nhận' })}
  >
    {#if props.withIcon}
      <PhoneCall />
    {/if}
    {#if props.size !== 'icon' && props.size !== 'icon-sm' && props.size !== 'icon-lg'}
      {String(props.label ?? 'Xác nhận')}
    {:else if !props.withIcon}
      <PhoneCall />
    {/if}
  </Button>
{:else if componentId === 'button-group'}
  <ButtonGroup.Root orientation={props.orientation === 'vertical' ? 'vertical' : 'horizontal'}>
    <Button
      variant="outline"
      onclick={() => emitSandboxEvent('ButtonGroup', 'click', { action: 'prev' })}
    >
      Trước
    </Button>
    <ButtonGroup.Separator />
    <Button
      variant="outline"
      onclick={() => emitSandboxEvent('ButtonGroup', 'click', { action: 'current' })}
    >
      Hôm nay
    </Button>
    <ButtonGroup.Separator />
    <Button
      variant="outline"
      onclick={() => emitSandboxEvent('ButtonGroup', 'click', { action: 'next' })}
    >
      Sau
    </Button>
  </ButtonGroup.Root>
{:else if componentId === 'toggle'}
  <Toggle
    variant={(props.variant as 'default' | 'outline') ?? 'outline'}
    size={(props.size as 'default' | 'sm' | 'lg') ?? 'default'}
    disabled={Boolean(props.disabled ?? false)}
    bind:pressed={togglePressed}
    onPressedChange={(next) => {
      emitSandboxEvent('Toggle', 'onPressedChange', { pressed: next });
      emitStateSync('toggle', { pressed: next });
    }}
  >
    <Bold class="size-4" />
    <span>{String(props.label ?? 'In đậm')}</span>
  </Toggle>
{:else if componentId === 'toggle-group'}
  <ToggleGroup.Root
    type="single"
    variant={(props.variant as 'default' | 'outline') ?? 'outline'}
    size={(props.size as 'default' | 'sm' | 'lg') ?? 'default'}
    bind:value={toggleGroupVal}
    onValueChange={(next) => emitSandboxEvent('ToggleGroup', 'onValueChange', { value: next })}
  >
    <ToggleGroup.Item value="bold" aria-label="Bold"><Bold class="size-4" /></ToggleGroup.Item>
    <ToggleGroup.Item value="italic" aria-label="Italic"><Italic class="size-4" /></ToggleGroup.Item>
    <ToggleGroup.Item value="underline" aria-label="Underline"><Underline class="size-4" /></ToggleGroup.Item>
  </ToggleGroup.Root>
{:else if componentId === 'badge'}
  <Badge variant={(props.variant as BadgeVariant) ?? 'default'}>
    {String(props.label ?? 'Đang hoạt động')}
  </Badge>
{:else if componentId === 'chip'}
  <Chip
    variant={(props.variant as ChipVariant) ?? 'default'}
    size={(props.size as ChipSize) ?? 'md'}
    radius={(props.radius as ChipRadius) ?? 'full'}
    color={(props.color as ChipColor) ?? 'primary'}
  >
    {String(props.label ?? 'Đã kết nối')}
  </Chip>
{:else if componentId === 'alert'}
  <div class="w-full max-w-md">
    <Alert variant={props.variant === 'destructive' ? 'destructive' : 'default'}>
      <AlertCircle class="size-4" />
      <AlertTitle>{String(props.title ?? 'Lưu ý đồng bộ')}</AlertTitle>
      <AlertDescription>
        {String(props.description ?? 'Hệ thống sẽ tự động cập nhật trạng thái cuộc gọi theo thời gian thực.')}
      </AlertDescription>
    </Alert>
  </div>
{:else if componentId === 'progress'}
  <div class="w-full max-w-sm space-y-2">
    <div class="flex justify-between text-xs text-muted-foreground">
      <span>Tiến độ đồng bộ</span>
      <span>{Number(props.value ?? 64)}%</span>
    </div>
    <Progress value={Number(props.value ?? 64)} max={Number(props.max ?? 100)} />
  </div>
{:else if componentId === 'spinner'}
  <div class="flex items-center gap-3">
    <Spinner class={props.size === 'lg' ? 'size-8' : props.size === 'sm' ? 'size-4' : 'size-6'} />
    <span class="text-sm text-muted-foreground">{String(props.label ?? 'Đang xử lý...')}</span>
  </div>
{:else if componentId === 'skeleton'}
  <div class="flex w-full max-w-sm items-center space-x-3 rounded-xl border p-4">
    <Skeleton class="size-11 shrink-0 rounded-full" />
    <div class="flex-1 space-y-2">
      <Skeleton class="h-4 w-3/4" />
      <Skeleton class="h-3 w-1/2" />
    </div>
  </div>
{:else if componentId === 'sonner'}
  {@const msg = String(props.message ?? 'Đã lưu cấu hình Mini App')}
  <div class="flex flex-wrap justify-center gap-2">
    <Button
      size="sm"
      onclick={() => {
        toast.success(msg);
        emitSandboxEvent('Sonner', 'toast.success', { message: msg });
      }}
    >
      Success
    </Button>
    <Button
      size="sm"
      variant="destructive"
      onclick={() => {
        toast.error(String(props.errorMessage ?? 'Không thể kết nối máy chủ'));
        emitSandboxEvent('Sonner', 'toast.error', { message: props.errorMessage ?? 'Error' });
      }}
    >
      Error
    </Button>
    <Button
      size="sm"
      variant="outline"
      onclick={() => {
        toast.info(msg);
        emitSandboxEvent('Sonner', 'toast.info', { message: msg });
      }}
    >
      Info
    </Button>
    <Button
      size="sm"
      variant="secondary"
      onclick={() => {
        toast.warning(msg);
        emitSandboxEvent('Sonner', 'toast.warning', { message: msg });
      }}
    >
      Warning
    </Button>
  </div>
{:else if componentId === 'empty'}
  <div class="w-full max-w-md rounded-xl border bg-card">
    <Empty.Root>
      <Empty.Header>
        <Empty.Media variant="icon">
          <FolderOpen />
        </Empty.Media>
        <Empty.Title>{String(props.title ?? 'Không có liên hệ')}</Empty.Title>
        <Empty.Description>
          {String(props.description ?? 'Thêm mới liên hệ để bắt đầu chiến dịch gọi tự động.')}
        </Empty.Description>
      </Empty.Header>
      <Empty.Content>
        <Button size="sm" onclick={() => emitSandboxEvent('Empty', 'actionClick', {})}>
          Thêm liên hệ
        </Button>
      </Empty.Content>
    </Empty.Root>
  </div>
{/if}
