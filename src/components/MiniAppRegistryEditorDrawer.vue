<script setup lang="ts">
import { ref, watch } from 'vue';
import { Check, Save, Trash2, X } from 'lucide-vue-next';
import {
  isSafeDevUrl,
  type MiniAppLifecycleStatus,
  type MiniAppRegistryRecord,
  type MiniAppSignatureStatus,
} from '../data/miniAppRegistrySchema';

const props = defineProps<{
  open: boolean;
  record: MiniAppRegistryRecord | null;
  isNew: boolean;
  saving?: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  save: [record: MiniAppRegistryRecord, persistToDisk: boolean];
  delete: [appId: string, persistToDisk: boolean];
}>();

const draft = ref<MiniAppRegistryRecord>(createBlankRecord());
const customActionsText = ref('');
const devUrlText = ref('');
const namDevNote = ref('');
const sbsiNote = ref('');
const errorMsg = ref('');
const confirmDeleteOpen = ref(false);

function createBlankRecord(): MiniAppRegistryRecord {
  return {
    id: 'vb-ma-new-app',
    nameVi: '',
    nameEn: '',
    category: 'Tiện ích (utility)',
    placement: 'features_hub',
    accessLevel: 'everyone',
    bridgeTier: 'core_sdk',
    lifecycle: 'beta',
    version: '0.1.0',
    repoName: '',
    owner: 'MiniApp Team',
    minWebSdk: '1.3.0',
    minIosSdk: '0.1.0-31a4302',
    minAndroidSdk: '1.5.0',
    signatureStatus: 'pending',
    iosPermissionRule: 'Mọi user trong dự án',
    androidPermissionRule: 'Mọi user trong dự án',
    customActions: [],
    branchNotes: {},
    lastVerifiedAt: new Date().toISOString().slice(0, 10),
  };
}

watch(
  () => [props.open, props.record] as const,
  ([isOpen, rec]) => {
    if (!isOpen) return;
    errorMsg.value = '';
    confirmDeleteOpen.value = false;
    if (rec) {
      draft.value = JSON.parse(JSON.stringify(rec)) as MiniAppRegistryRecord;
      customActionsText.value = (rec.customActions ?? []).join(', ');
      devUrlText.value = rec.devUrl ?? '';
      namDevNote.value = rec.branchNotes?.['Nam-dev'] ?? '';
      sbsiNote.value = rec.branchNotes?.['Nam-dev-SBSI'] ?? '';
    } else {
      draft.value = createBlankRecord();
      customActionsText.value = '';
      devUrlText.value = '';
      namDevNote.value = '';
      sbsiNote.value = '';
    }
  },
  { immediate: true },
);

const submit = (persistToDisk: boolean) => {
  const id = draft.value.id.trim();
  if (!/^vb-ma-[a-z0-9-]+$/.test(id)) {
    errorMsg.value = 'Mini App ID phải đúng định dạng vb-ma-* (chữ thường, số, dấu gạch ngang).';
    return;
  }
  if (!draft.value.nameVi.trim()) {
    errorMsg.value = 'Vui lòng nhập Tên tiếng Việt.';
    return;
  }
  const normalizedDevUrl = devUrlText.value.trim() || undefined;
  if (normalizedDevUrl) {
    const devUrlCheck = isSafeDevUrl(normalizedDevUrl);
    if (!devUrlCheck.ok) {
      errorMsg.value = `devUrl không hợp lệ: ${devUrlCheck.reason}`;
      return;
    }
  }
  const branchNotes: Record<string, string> = {};
  if (namDevNote.value.trim()) branchNotes['Nam-dev'] = namDevNote.value.trim();
  if (sbsiNote.value.trim()) branchNotes['Nam-dev-SBSI'] = sbsiNote.value.trim();

  const cleaned: MiniAppRegistryRecord = {
    ...draft.value,
    id,
    nameVi: draft.value.nameVi.trim(),
    nameEn: draft.value.nameEn.trim() || draft.value.nameVi.trim(),
    category: draft.value.category.trim() || 'Tiện ích (utility)',
    version: draft.value.version.trim() || '0.1.0',
    repoName: draft.value.repoName?.trim() || undefined,
    owner: draft.value.owner?.trim() || undefined,
    devUrl: normalizedDevUrl,
    minWebSdk: draft.value.minWebSdk?.trim() || undefined,
    minIosSdk: draft.value.minIosSdk?.trim() || undefined,
    minAndroidSdk: draft.value.minAndroidSdk?.trim() || undefined,
    simulatorFlowId: draft.value.simulatorFlowId?.trim() || undefined,
    relatedNodeId: draft.value.relatedNodeId?.trim() || undefined,
    parityNote: draft.value.parityNote?.trim() || undefined,
    customActions: customActionsText.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    branchNotes,
    lastVerifiedAt: new Date().toISOString().slice(0, 10),
  };
  errorMsg.value = '';
  emit('save', cleaned, persistToDisk);
};
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]"
    @click.self="emit('update:open', false)"
  >
    <div class="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
      <div class="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
        <div>
          <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">
            {{ isNew ? 'Thêm Mini App vào Registry' : `Chỉnh sửa · ${draft.id}` }}
          </h3>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            Lưu bản nháp trên trình duyệt hoặc ghi thẳng vào data/miniapps.json (chế độ dev).
          </p>
        </div>
        <button
          type="button"
          class="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          @click="emit('update:open', false)"
        >
          <X class="h-4 w-4" />
        </button>
      </div>

      <div class="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 text-xs">
        <p
          v-if="errorMsg"
          class="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
        >
          {{ errorMsg }}
        </p>

        <div class="grid grid-cols-2 gap-3">
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">App ID *</span>
            <input
              v-model="draft.id"
              :disabled="!isNew"
              type="text"
              class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </label>
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Version *</span>
            <input
              v-model="draft.version"
              type="text"
              class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </label>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Tên tiếng Việt *</span>
            <input
              v-model="draft.nameVi"
              type="text"
              class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </label>
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Tên tiếng Anh</span>
            <input
              v-model="draft.nameEn"
              type="text"
              class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </label>
        </div>

        <div class="grid grid-cols-3 gap-3">
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Vòng đời</span>
            <select
              v-model="draft.lifecycle"
              class="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option v-for="lv in (['active', 'beta', 'hidden', 'in_call_only', 'deprecated'] as MiniAppLifecycleStatus[])" :key="lv" :value="lv">
                {{ lv }}
              </option>
            </select>
          </label>
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Chữ ký Bundle</span>
            <select
              v-model="draft.signatureStatus"
              class="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option v-for="sg in (['signed', 'pending', 'unsigned'] as MiniAppSignatureStatus[])" :key="sg" :value="sg">
                {{ sg }}
              </option>
            </select>
          </label>
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Owner</span>
            <input
              v-model="draft.owner"
              type="text"
              class="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </label>
        </div>

        <div class="grid grid-cols-3 gap-3">
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Min Web SDK</span>
            <input v-model="draft.minWebSdk" type="text" class="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
          </label>
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Min iOS SDK</span>
            <input v-model="draft.minIosSdk" type="text" class="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
          </label>
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Min Android SDK</span>
            <input v-model="draft.minAndroidSdk" type="text" class="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
          </label>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Repo local (../vb-ma-*)</span>
            <input v-model="draft.repoName" type="text" placeholder="vb-ma-user-status" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
          </label>
          <label class="space-y-1">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Danh mục</span>
            <input v-model="draft.category" type="text" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
          </label>
        </div>

        <label class="block space-y-1">
          <span class="font-semibold text-slate-700 dark:text-slate-300">Dev URL (tuỳ chọn · http://localhost:* hoặc https://)</span>
          <input
            v-model="devUrlText"
            type="text"
            placeholder="http://localhost:5174"
            class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </label>

        <label class="block space-y-1">
          <span class="font-semibold text-slate-700 dark:text-slate-300">Custom Actions (phân cách bằng dấu phẩy)</span>
          <input v-model="customActionsText" type="text" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        </label>

        <label class="block space-y-1">
          <span class="font-semibold text-slate-700 dark:text-slate-300">Ghi chú nhánh Nam-dev</span>
          <textarea v-model="namDevNote" rows="2" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        </label>

        <label class="block space-y-1">
          <span class="font-semibold text-slate-700 dark:text-slate-300">Ghi chú nhánh Nam-dev-SBSI</span>
          <textarea v-model="sbsiNote" rows="2" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        </label>

        <label class="block space-y-1">
          <span class="font-semibold text-slate-700 dark:text-slate-300">Ghi chú Parity / Thay thế</span>
          <textarea v-model="draft.parityNote" rows="2" class="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
        </label>
      </div>

      <div class="space-y-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
        <div
          v-if="!isNew && confirmDeleteOpen"
          class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
        >
          <span class="font-semibold">Xác nhận xoá <code class="font-mono">{{ draft.id }}</code>?</span>
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              class="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              @click="confirmDeleteOpen = false"
            >
              Huỷ
            </button>
            <button
              type="button"
              class="rounded-md border border-rose-300 bg-white px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-300"
              @click="emit('delete', draft.id, false)"
            >
              Xoá nháp
            </button>
            <button
              type="button"
              :disabled="saving"
              class="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-500 disabled:opacity-50"
              @click="emit('delete', draft.id, true)"
            >
              Xoá &amp; ghi data/miniapps.json
            </button>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button
            v-if="!isNew"
            type="button"
            class="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25 dark:hover:text-rose-100"
            @click="confirmDeleteOpen = !confirmDeleteOpen"
          >
            <Trash2 class="h-3.5 w-3.5" />
            Xoá
          </button>
          <div class="ml-auto flex items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              @click="submit(false)"
            >
              <Check class="h-3.5 w-3.5" />
              Lưu nháp
            </button>
            <button
              type="button"
              :disabled="saving"
              class="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-500 disabled:opacity-50"
              @click="submit(true)"
            >
              <Save class="h-3.5 w-3.5" />
              Ghi data/miniapps.json
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
