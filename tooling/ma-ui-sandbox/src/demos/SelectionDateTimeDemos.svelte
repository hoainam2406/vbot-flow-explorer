<script lang="ts">
  import { Calendar } from '$lib/components/ui/calendar/index.js';
  import { DatePicker } from '$lib/components/ui/date-picker/index.js';
  import * as DrawerSelect from '$lib/components/ui/drawer-select/index.js';
  import { RangeCalendar } from '$lib/components/ui/range-calendar/index.js';
  import * as Select from '$lib/components/ui/select/index.js';
  import * as TimeUI from '$lib/components/ui/time/index.js';
  import { TimePicker } from '$lib/components/ui/time-picker/index.js';
  import type { ButtonVariant } from '$lib/components/ui/button/button.svelte';
  import {
    CalendarDate,
    CalendarDateTime,
    Time as TimeValue,
    parseDate,
    parseDateTime,
    parseTime,
    type DateValue,
  } from '@internationalized/date';
  import { emitSandboxEvent, emitStateSync } from '../bridge';

  let {
    componentId,
    props = {},
  }: {
    componentId: string;
    props: Record<string, unknown>;
  } = $props();

  const selectOptions = [
    { value: 'sales', label: 'Phòng Kinh doanh' },
    { value: 'support', label: 'Chăm sóc khách hàng' },
    { value: 'ops', label: 'Vận hành tổng đài' },
    { value: 'tech', label: 'Kỹ thuật hệ thống' },
  ];

  let selectSingleVal = $state<string | undefined>('sales');
  let drawerSingleVal = $state<string>('sales');
  let drawerMultiVal = $state<string[]>(['sales', 'support']);

  let calVal = $state<DateValue | undefined>(new CalendarDate(2026, 12, 15));
  let rangeVal = $state<{ start: DateValue | undefined; end: DateValue | undefined }>({
    start: new CalendarDate(2026, 12, 10),
    end: new CalendarDate(2026, 12, 18),
  });

  let dpValue = $state<CalendarDate | CalendarDateTime | undefined>(
    new CalendarDate(2026, 12, 15),
  );
  let lastMode = $state<string>('date');

  $effect(() => {
    const mode = props.mode === 'datetime' ? 'datetime' : 'date';
    if (mode !== lastMode) {
      lastMode = mode;
      dpValue =
        mode === 'datetime'
          ? new CalendarDateTime(2026, 12, 15, 9, 30)
          : new CalendarDate(2026, 12, 15);
    }
    const raw = props.value;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        dpValue = mode === 'datetime' ? parseDateTime(raw) : parseDate(raw);
      } catch {
        // ignore invalid intermediate ISO string
      }
    }
  });

  let timeDrumVal = $state<TimeValue>(new TimeValue(9, 30, 0));
  let timePickerVal = $state<TimeValue | undefined>(new TimeValue(14, 15, 0));

  $effect(() => {
    const raw = props.timeValue;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = parseTime(raw);
        timeDrumVal = parsed;
        timePickerVal = parsed;
      } catch {
        // ignore invalid time string
      }
    }
  });
</script>

{#if componentId === 'select'}
  <div class="w-full max-w-sm space-y-2">
    <Select.Root
      type="single"
      bind:value={selectSingleVal}
      disabled={Boolean(props.disabled ?? false)}
      onValueChange={(v) => emitSandboxEvent('Select', 'onValueChange', { value: v ?? null })}
    >
      <Select.Trigger
        class="w-full"
        size={props.size === 'sm' ? 'sm' : 'default'}
        clearable={Boolean(props.clearable ?? true)}
      >
        {selectOptions.find((o) => o.value === selectSingleVal)?.label ??
          String(props.placeholder ?? 'Chọn phòng ban...')}
      </Select.Trigger>
      <Select.Content>
        <Select.Group>
          <Select.Label>Đơn vị</Select.Label>
          {#each selectOptions as opt (opt.value)}
            <Select.Item value={opt.value} label={opt.label} />
          {/each}
        </Select.Group>
      </Select.Content>
    </Select.Root>
  </div>
{:else if componentId === 'drawer-select'}
  <div class="w-full max-w-sm space-y-2">
    {#if props.type === 'multiple'}
      <DrawerSelect.Root
        type="multiple"
        bind:value={drawerMultiVal}
        disabled={Boolean(props.disabled ?? false)}
        onValueChange={(v) =>
          emitSandboxEvent('DrawerSelect', 'onValueChange', { type: 'multiple', value: v })}
      >
        <DrawerSelect.Trigger
          placeholder={String(props.placeholder ?? 'Chọn nhiều phòng ban...')}
          size={props.size === 'sm' ? 'sm' : 'default'}
          clearable={Boolean(props.clearable ?? true)}
        />
        <DrawerSelect.Content
          title={String(props.title ?? 'Chọn phòng ban')}
          saveLabel={String(props.saveLabel ?? 'Lưu')}
        >
          {#each selectOptions as opt (opt.value)}
            <DrawerSelect.Item value={opt.value} label={opt.label} />
          {/each}
        </DrawerSelect.Content>
      </DrawerSelect.Root>
    {:else}
      <DrawerSelect.Root
        type="single"
        bind:value={drawerSingleVal}
        disabled={Boolean(props.disabled ?? false)}
        onValueChange={(v) =>
          emitSandboxEvent('DrawerSelect', 'onValueChange', { type: 'single', value: v })}
      >
        <DrawerSelect.Trigger
          placeholder={String(props.placeholder ?? 'Chọn phòng ban...')}
          size={props.size === 'sm' ? 'sm' : 'default'}
          clearable={Boolean(props.clearable ?? true)}
        />
        <DrawerSelect.Content
          title={String(props.title ?? 'Chọn phòng ban')}
          saveLabel={String(props.saveLabel ?? 'Lưu')}
        >
          {#each selectOptions as opt (opt.value)}
            <DrawerSelect.Item value={opt.value} label={opt.label} />
          {/each}
        </DrawerSelect.Content>
      </DrawerSelect.Root>
    {/if}
  </div>
{:else if componentId === 'calendar'}
  <div class="bg-card rounded-xl border p-2">
    <Calendar
      type="single"
      bind:value={calVal}
      captionLayout={(props.captionLayout as 'label' | 'dropdown') ?? 'dropdown'}
      weekdayFormat={(props.weekdayFormat as 'short' | 'narrow') ?? 'short'}
      disableDaysOutsideMonth={Boolean(props.disableDaysOutsideMonth ?? false)}
      onValueChange={(v) => emitSandboxEvent('Calendar', 'onValueChange', { date: v?.toString() ?? null })}
    />
  </div>
{:else if componentId === 'range-calendar'}
  <div class="bg-card rounded-xl border p-2">
    <RangeCalendar
      bind:value={rangeVal}
      captionLayout={(props.captionLayout as 'label' | 'dropdown') ?? 'label'}
      disableDaysOutsideMonth={Boolean(props.disableDaysOutsideMonth ?? false)}
      onValueChange={(v) =>
        emitSandboxEvent('RangeCalendar', 'onValueChange', {
          start: v.start?.toString() ?? null,
          end: v.end?.toString() ?? null,
        })}
    />
  </div>
{:else if componentId === 'date-picker'}
  <div class="w-full max-w-sm space-y-2">
    <DatePicker
      bind:value={dpValue}
      mode={props.mode === 'datetime' ? 'datetime' : 'date'}
      placeholder={String(props.placeholder ?? 'Chọn ngày')}
      timePlaceholder={String(props.timePlaceholder ?? '09:30')}
      buttonVariant={(props.buttonVariant as ButtonVariant) ?? 'outline'}
      captionLayout={(props.captionLayout as 'dropdown' | 'label') ?? 'dropdown'}
      showSeconds={Boolean(props.showSeconds ?? false)}
      disabled={Boolean(props.disabled ?? false)}
      timeProps={{ hourCycle: props.hourCycle === 12 ? 12 : 24 }}
      onValueChange={(next) => {
        const str = next?.toString() ?? '';
        emitSandboxEvent('DatePicker', 'onValueChange', { value: str || null });
        emitStateSync('date-picker', { value: str });
      }}
    />
  </div>
{:else if componentId === 'time'}
  <div class="bg-card flex flex-col items-center gap-3 rounded-xl border p-4">
    <TimeUI.Root
      bind:value={timeDrumVal}
      hourCycle={props.hourCycle === 12 ? 12 : 24}
      showSeconds={Boolean(props.showSeconds ?? false)}
      disabled={Boolean(props.disabled ?? false)}
    />
    <div class="text-xs text-muted-foreground font-mono">
      Đang chọn: {timeDrumVal.toString()}
    </div>
  </div>
{:else if componentId === 'time-picker'}
  <div class="w-full max-w-xs space-y-2">
    <TimePicker
      bind:value={timePickerVal}
      hourCycle={props.hourCycle === 12 ? 12 : 24}
      showSeconds={Boolean(props.showSeconds ?? false)}
      size={props.size === 'sm' ? 'sm' : 'default'}
      placeholder={String(props.placeholder ?? 'Chọn giờ')}
      disabled={Boolean(props.disabled ?? false)}
      onValueChange={(next) => {
        emitSandboxEvent('TimePicker', 'onValueChange', { value: next.toString() });
        emitStateSync('time-picker', { timeValue: next.toString() });
      }}
    />
  </div>
{/if}
