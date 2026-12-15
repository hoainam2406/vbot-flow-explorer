<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox/index.js';
  import * as Field from '$lib/components/ui/field/index.js';
  import * as Form from '$lib/components/ui/form/index.js';
  import type { FormRules, ValidateMode } from '$lib/components/ui/form/form-core.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import * as InputGroup from '$lib/components/ui/input-group/index.js';
  import * as InputOTP from '$lib/components/ui/input-otp/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import * as NativeSelect from '$lib/components/ui/native-select/index.js';
  import * as RadioGroup from '$lib/components/ui/radio-group/index.js';
  import { Slider } from '$lib/components/ui/slider/index.js';
  import { Switch } from '$lib/components/ui/switch/index.js';
  import { Textarea } from '$lib/components/ui/textarea/index.js';
  import Search from '@lucide/svelte/icons/search';
  import { emitSandboxEvent, emitStateSync } from '../bridge';

  let {
    componentId,
    props = {},
  }: {
    componentId: string;
    props: Record<string, unknown>;
  } = $props();

  let inputVal = $state('');
  let textareaVal = $state('');
  let otpVal = $state('');
  let checked = $state(false);
  let switchOn = $state(true);
  let radioVal = $state('outbound');
  let sliderVal = $state(40);
  let nativeSelectVal = $state('vbot');

  $effect(() => {
    if (typeof props.checked === 'boolean') checked = props.checked;
  });
  $effect(() => {
    if (typeof props.switchChecked === 'boolean') switchOn = props.switchChecked;
  });

  let formValues = $state<Record<string, string>>({
    fullName: '',
    phone: '',
  });

  const formRules: FormRules = {
    fullName: [
      { required: true, message: 'Vui lòng nhập họ tên' },
      { min: 2, message: 'Họ tên tối thiểu 2 ký tự' },
    ],
    phone: [
      { required: true, message: 'Vui lòng nhập số điện thoại' },
      { pattern: /^0\d{9}$/, message: 'Số điện thoại gồm 10 chữ số bắt đầu bằng 0' },
    ],
  };
</script>

{#if componentId === 'input'}
  <div class="w-full max-w-sm space-y-2">
    <Input
      type={String(props.type ?? 'text')}
      placeholder={String(props.placeholder ?? 'Nhập số điện thoại...')}
      disabled={Boolean(props.disabled ?? false)}
      bind:value={inputVal}
      oninput={() => emitSandboxEvent('Input', 'input', { value: inputVal })}
    />
  </div>
{:else if componentId === 'input-group'}
  <div class="w-full max-w-sm">
    <InputGroup.Root>
      <InputGroup.Addon>
        <Search class="size-4" />
      </InputGroup.Addon>
      <InputGroup.Input placeholder={String(props.placeholder ?? 'Tìm kiếm liên hệ...')} />
      <InputGroup.Addon align="inline-end">
        <InputGroup.Button
          size="xs"
          onclick={() => emitSandboxEvent('InputGroup', 'searchClick', {})}
        >
          Tìm
        </InputGroup.Button>
      </InputGroup.Addon>
    </InputGroup.Root>
  </div>
{:else if componentId === 'input-otp'}
  <div class="flex flex-col items-center gap-3">
    <InputOTP.Root
      maxlength={6}
      disabled={Boolean(props.disabled ?? false)}
      bind:value={otpVal}
      onComplete={(code) => emitSandboxEvent('InputOTP', 'onComplete', { code })}
    >
      {#snippet children({ cells })}
        <InputOTP.Group>
          {#each cells.slice(0, 3) as cell (cell)}
            <InputOTP.Slot {cell} />
          {/each}
        </InputOTP.Group>
        <InputOTP.Separator />
        <InputOTP.Group>
          {#each cells.slice(3, 6) as cell (cell)}
            <InputOTP.Slot {cell} />
          {/each}
        </InputOTP.Group>
      {/snippet}
    </InputOTP.Root>
    <div class="text-xs text-muted-foreground">Giá trị OTP: {otpVal || '------'}</div>
  </div>
{:else if componentId === 'textarea'}
  <div class="w-full max-w-sm">
    <Textarea
      placeholder={String(props.placeholder ?? 'Nhập ghi chú cuộc gọi...')}
      disabled={Boolean(props.disabled ?? false)}
      rows={Number(props.rows ?? 4)}
      bind:value={textareaVal}
      oninput={() => emitSandboxEvent('Textarea', 'input', { length: textareaVal.length })}
    />
  </div>
{:else if componentId === 'label'}
  <div class="flex items-center gap-2">
    <Checkbox id="demo-label-cb" />
    <Label for="demo-label-cb">{String(props.text ?? 'Ghi âm cuộc gọi tự động')}</Label>
  </div>
{:else if componentId === 'checkbox'}
  <div class="flex items-center gap-2.5">
    <Checkbox
      id="demo-cb"
      bind:checked
      disabled={Boolean(props.disabled ?? false)}
      onCheckedChange={(v) => {
        emitSandboxEvent('Checkbox', 'onCheckedChange', { checked: v });
        emitStateSync('checkbox', { checked: Boolean(v) });
      }}
    />
    <Label for="demo-cb">{String(props.label ?? 'Đồng ý điều khoản sử dụng')}</Label>
  </div>
{:else if componentId === 'switch'}
  <div class="flex items-center gap-3">
    <Switch
      id="demo-switch"
      bind:checked={switchOn}
      disabled={Boolean(props.disabled ?? false)}
      onCheckedChange={(v) => {
        emitSandboxEvent('Switch', 'onCheckedChange', { checked: v });
        emitStateSync('switch', { switchChecked: Boolean(v) });
      }}
    />
    <Label for="demo-switch">{String(props.label ?? 'Nhận thông báo đẩy')}</Label>
  </div>
{:else if componentId === 'radio-group'}
  <RadioGroup.Root
    bind:value={radioVal}
    disabled={Boolean(props.disabled ?? false)}
    onValueChange={(v) => emitSandboxEvent('RadioGroup', 'onValueChange', { value: v })}
  >
    <div class="flex items-center gap-2">
      <RadioGroup.Item value="outbound" id="rg-1" />
      <Label for="rg-1">Gọi ra (Outbound)</Label>
    </div>
    <div class="flex items-center gap-2">
      <RadioGroup.Item value="inbound" id="rg-2" />
      <Label for="rg-2">Gọi vào (Inbound)</Label>
    </div>
  </RadioGroup.Root>
{:else if componentId === 'slider'}
  <div class="w-full max-w-sm space-y-3">
    <div class="flex justify-between text-xs text-muted-foreground">
      <span>Âm lượng tai nghe</span>
      <span>{sliderVal}%</span>
    </div>
    <Slider
      type="single"
      bind:value={sliderVal}
      min={0}
      max={100}
      step={Number(props.step ?? 5)}
      disabled={Boolean(props.disabled ?? false)}
      onValueChange={(v) => emitSandboxEvent('Slider', 'onValueChange', { value: v })}
    />
  </div>
{:else if componentId === 'native-select'}
  <NativeSelect.Root
    bind:value={nativeSelectVal}
    disabled={Boolean(props.disabled ?? false)}
    onchange={() => emitSandboxEvent('NativeSelect', 'change', { value: nativeSelectVal })}
  >
    <NativeSelect.Option value="vbot">Đầu số VBot 1900</NativeSelect.Option>
    <NativeSelect.Option value="sip">SIP Trunk nội bộ</NativeSelect.Option>
    <NativeSelect.Option value="mobile">SIM Doanh nghiệp</NativeSelect.Option>
  </NativeSelect.Root>
{:else if componentId === 'field'}
  <div class="w-full max-w-sm">
    <Field.Field orientation={props.orientation === 'horizontal' ? 'horizontal' : 'vertical'}>
      <Field.Label>{String(props.label ?? 'Tên chiến dịch')}</Field.Label>
      <Field.Content>
        <Input placeholder="VD: Chăm sóc khách hàng Q4" />
        <Field.Description>Tên hiển thị trên báo cáo tổng đài.</Field.Description>
      </Field.Content>
    </Field.Field>
  </div>
{:else if componentId === 'form'}
  <div class="bg-card w-full max-w-sm rounded-xl border p-4">
    <Form.Root
      bind:values={formValues}
      rules={formRules}
      validateMode={(props.validateMode as ValidateMode) ?? 'blur'}
      labelPosition={(props.labelPosition as 'top' | 'left' | 'right') ?? 'top'}
      disabled={Boolean(props.disabled ?? false)}
      onvalidsubmit={(vals) => {
        emitSandboxEvent('Form', 'onvalidsubmit', vals);
      }}
    >
      <div class="space-y-4">
        <Form.Field name="fullName">
          <Form.Label>Họ và tên</Form.Label>
          <Input placeholder="Nguyễn Văn A" bind:value={formValues.fullName} />
        </Form.Field>
        <Form.Field name="phone">
          <Form.Label>Số điện thoại</Form.Label>
          <Input placeholder="0901234567" bind:value={formValues.phone} />
        </Form.Field>
        <Form.Button class="w-full">Lưu thông tin</Form.Button>
      </div>
    </Form.Root>
  </div>
{/if}
