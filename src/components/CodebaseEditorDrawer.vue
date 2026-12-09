<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { AlertCircle, Plus, Save, Trash2, X } from 'lucide-vue-next';
import {
  CODEBASE_CRITICALITY_LABELS,
  CODEBASE_DOMAIN_LABELS,
  CODEBASE_PLATFORM_LABELS,
  PLAYBOOK_CATEGORY_LABELS,
  SYMBOL_KIND_LABELS,
} from '../core/codebaseNavigatorEngine';
import {
  CodebaseFileEntrySchema,
  TaskPlaybookSchema,
  type CodebaseCriticality,
  type CodebaseDomain,
  type CodebaseFileEntry,
  type CodebaseLayer,
  type CodebasePlatform,
  type CodebaseSymbol,
  type CodebaseSymbolKind,
  type PlaybookCategory,
  type PlaybookStep,
  type PlaybookStepPlatform,
  type TaskPlaybook,
} from '../data/codebaseSchema';

const props = defineProps<{
  open: boolean;
  mode: 'file' | 'playbook';
  layers: CodebaseLayer[];
  allFiles: CodebaseFileEntry[];
  initialFile?: CodebaseFileEntry | null;
  initialPlaybook?: TaskPlaybook | null;
  isEditingExisting?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  saveFile: [entry: CodebaseFileEntry, originalId?: string];
  deleteFile: [fileId: string];
  savePlaybook: [playbook: TaskPlaybook, originalId?: string];
  deletePlaybook: [playbookId: string];
}>();

const formError = ref('');

// File form state
const fileId = ref('');
const filePlatform = ref<CodebasePlatform>('ios');
const filePath = ref('');
const fileLayerId = ref('');
const fileDomain = ref<CodebaseDomain>('app_core');
const fileCriticality = ref<CodebaseCriticality>('normal');
const fileResponsibility = ref('');
const fileWhenToEdit = ref('');
const fileSymbols = ref<CodebaseSymbol[]>([]);
const fileCounterpartsText = ref('');
const fileDependsOnText = ref('');
const filePitfallsText = ref('');
const fileNodesText = ref('');
const fileSdksText = ref('');
const fileVerifiedAt = ref('');

// Playbook form state
const pbId = ref('');
const pbTitle = ref('');
const pbCategory = ref<PlaybookCategory>('feature');
const pbSummary = ref('');
const pbIos = ref(true);
const pbAndroid = ref(true);
const pbKeywordsText = ref('');
const pbSteps = ref<
  Array<{
    order: number;
    title: string;
    platform: PlaybookStepPlatform;
    action: string;
    targetFileIdsText: string;
    targetSymbolsText: string;
    patternExample: string;
    verifyHint: string;
  }>
>([]);
const pbGuardrailsText = ref('');
const pbChecklistText = ref('');
const pbNodesText = ref('');
const pbSdksText = ref('');

function splitCsv(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const sortedLayers = computed(() => [...props.layers].sort((a, b) => a.order - b.order));

watch(
  () => [props.open, props.mode, props.initialFile, props.initialPlaybook] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    formError.value = '';

    if (props.mode === 'file') {
      const f = props.initialFile;
      fileId.value = f?.id ?? '';
      filePlatform.value = f?.platform ?? 'ios';
      filePath.value = f?.path ?? '';
      fileLayerId.value = f?.layerId ?? sortedLayers.value[0]?.id ?? 'service_api';
      fileDomain.value = f?.domain ?? 'app_core';
      fileCriticality.value = f?.criticality ?? 'normal';
      fileResponsibility.value = f?.responsibility ?? '';
      fileWhenToEdit.value = f?.whenToEdit ?? '';
      fileSymbols.value = f?.symbols ? f.symbols.map((s) => ({ ...s })) : [];
      fileCounterpartsText.value = (f?.counterpartFileIds ?? []).join(', ');
      fileDependsOnText.value = (f?.dependsOnFileIds ?? []).join(', ');
      filePitfallsText.value = (f?.pitfalls ?? []).join('\n');
      fileNodesText.value = (f?.relatedNodeIds ?? []).join(', ');
      fileSdksText.value = (f?.relatedSdkIds ?? []).join(', ');
      fileVerifiedAt.value = f?.lastVerifiedAt ?? new Date().toISOString().slice(0, 10);
    } else {
      const p = props.initialPlaybook;
      pbId.value = p?.id ?? '';
      pbTitle.value = p?.title ?? '';
      pbCategory.value = p?.category ?? 'feature';
      pbSummary.value = p?.summary ?? '';
      pbIos.value = p ? p.platforms.includes('ios') : true;
      pbAndroid.value = p ? p.platforms.includes('android') : true;
      pbKeywordsText.value = (p?.keywords ?? []).join(', ');
      pbSteps.value =
        p && p.steps.length > 0
          ? p.steps.map((s, idx) => ({
              order: idx + 1,
              title: s.title,
              platform: s.platform,
              action: s.action,
              targetFileIdsText: s.targetFileIds.join(', '),
              targetSymbolsText: s.targetSymbols.join(', '),
              patternExample: s.patternExample ?? '',
              verifyHint: s.verifyHint ?? '',
            }))
          : [
              {
                order: 1,
                title: '',
                platform: 'both',
                action: '',
                targetFileIdsText: '',
                targetSymbolsText: '',
                patternExample: '',
                verifyHint: '',
              },
            ];
      pbGuardrailsText.value = (p?.guardrails ?? []).join('\n');
      pbChecklistText.value = (p?.checklist ?? []).join('\n');
      pbNodesText.value = (p?.relatedNodeIds ?? []).join(', ');
      pbSdksText.value = (p?.relatedSdkIds ?? []).join(', ');
    }
  },
  { immediate: true },
);

const addSymbolRow = () => {
  fileSymbols.value.push({
    name: '',
    kind: 'func',
    role: '',
  });
};

const removeSymbolRow = (idx: number) => {
  fileSymbols.value.splice(idx, 1);
};

const addStepRow = () => {
  pbSteps.value.push({
    order: pbSteps.value.length + 1,
    title: '',
    platform: 'both',
    action: '',
    targetFileIdsText: '',
    targetSymbolsText: '',
    patternExample: '',
    verifyHint: '',
  });
};

const removeStepRow = (idx: number) => {
  if (pbSteps.value.length <= 1) return;
  pbSteps.value.splice(idx, 1);
  pbSteps.value.forEach((s, i) => {
    s.order = i + 1;
  });
};

const submitForm = () => {
  formError.value = '';
  if (props.mode === 'file') {
    const cleanedSymbols = fileSymbols.value
      .filter((s) => s.name.trim() || s.role.trim())
      .map((s) => ({
        name: s.name.trim(),
        kind: s.kind,
        role: s.role.trim() || 'Thành phần chính',
        ...(s.signature?.trim() ? { signature: s.signature.trim() } : {}),
        ...(s.lineHint && Number.isFinite(s.lineHint) && s.lineHint > 0
          ? { lineHint: Math.trunc(s.lineHint) }
          : {}),
      }));

    const candidate = {
      id: fileId.value.trim(),
      platform: filePlatform.value,
      path: filePath.value.trim(),
      layerId: fileLayerId.value.trim(),
      domain: fileDomain.value,
      criticality: fileCriticality.value,
      responsibility: fileResponsibility.value.trim(),
      whenToEdit: fileWhenToEdit.value.trim(),
      symbols: cleanedSymbols,
      counterpartFileIds: splitCsv(fileCounterpartsText.value),
      dependsOnFileIds: splitCsv(fileDependsOnText.value),
      pitfalls: splitLines(filePitfallsText.value),
      relatedNodeIds: splitCsv(fileNodesText.value),
      relatedSdkIds: splitCsv(fileSdksText.value),
      ...(fileVerifiedAt.value.trim() ? { lastVerifiedAt: fileVerifiedAt.value.trim() } : {}),
    };

    const parsed = CodebaseFileEntrySchema.safeParse(candidate);
    if (!parsed.success) {
      formError.value = parsed.error.issues[0]?.message ?? 'Dữ liệu file chưa hợp lệ.';
      return;
    }

    emit(
      'saveFile',
      parsed.data,
      props.isEditingExisting ? props.initialFile?.id : undefined,
    );
    return;
  }

  const platforms: Array<'ios' | 'android'> = [];
  if (pbIos.value) platforms.push('ios');
  if (pbAndroid.value) platforms.push('android');

  const steps: PlaybookStep[] = pbSteps.value.map((s, idx) => ({
    order: idx + 1,
    title: s.title.trim(),
    action: s.action.trim(),
    platform: s.platform,
    targetFileIds: splitCsv(s.targetFileIdsText),
    targetSymbols: splitCsv(s.targetSymbolsText),
    ...(s.patternExample.trim() ? { patternExample: s.patternExample.trim() } : {}),
    ...(s.verifyHint.trim() ? { verifyHint: s.verifyHint.trim() } : {}),
  }));

  const candidate = {
    id: pbId.value.trim(),
    title: pbTitle.value.trim(),
    category: pbCategory.value,
    summary: pbSummary.value.trim(),
    platforms,
    keywords: splitCsv(pbKeywordsText.value),
    steps,
    guardrails: splitLines(pbGuardrailsText.value),
    checklist: splitLines(pbChecklistText.value),
    relatedNodeIds: splitCsv(pbNodesText.value),
    relatedSdkIds: splitCsv(pbSdksText.value),
  };

  const parsed = TaskPlaybookSchema.safeParse(candidate);
  if (!parsed.success) {
    formError.value = parsed.error.issues[0]?.message ?? 'Dữ liệu Playbook chưa hợp lệ.';
    return;
  }

  emit(
    'savePlaybook',
    parsed.data,
    props.isEditingExisting ? props.initialPlaybook?.id : undefined,
  );
};
</script>

<template>
  <div
    v-if="props.open"
    class="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
    @click.self="emit('close')"
  >
    <aside
      aria-label="Biên tập Source Map"
      class="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0d1424]"
    >
      <header class="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
        <div>
          <h3 class="text-sm font-bold text-slate-900 dark:text-white">
            {{
              props.mode === 'file'
                ? props.isEditingExisting
                  ? `Chỉnh sửa File: ${props.initialFile?.path}`
                  : 'Chuẩn hóa File vào Danh mục Mã nguồn'
                : props.isEditingExisting
                  ? `Chỉnh sửa Playbook: ${props.initialPlaybook?.title}`
                  : 'Thêm Task Playbook mới'
            }}
          </h3>
          <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {{
              props.mode === 'file'
                ? 'Định nghĩa tầng kiến trúc, Class/Hàm chính, file đối ứng iOS ↔ Android và cạm bẫy.'
                : 'Đóng gói quy trình từng bước (Ở đâu & Làm gì) cho một loại công việc lặp lại.'
            }}
          </p>
        </div>
        <button
          type="button"
          class="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          @click="emit('close')"
        >
          <X class="h-4 w-4" />
        </button>
      </header>

      <div class="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
        <div
          v-if="formError"
          class="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
        >
          <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
          <span>{{ formError }}</span>
        </div>

        <template v-if="props.mode === 'file'">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">File ID *</span>
              <input
                v-model="fileId"
                type="text"
                placeholder="vd: ios-miniapp-service"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cyan-400"
              />
            </label>
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Nền tảng *</span>
              <select
                v-model="filePlatform"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-cyan-400"
              >
                <option v-for="(label, key) in CODEBASE_PLATFORM_LABELS" :key="key" :value="key">
                  {{ label }}
                </option>
              </select>
            </label>
          </div>

          <label class="block">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Đường dẫn File trong Repo *</span>
            <input
              v-model="filePath"
              type="text"
              placeholder="VBot/Service/MiniAppService.swift"
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cyan-400"
            />
          </label>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Tầng (Layer) *</span>
              <select
                v-model="fileLayerId"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-cyan-400"
              >
                <option v-for="layer in sortedLayers" :key="layer.id" :value="layer.id">
                  {{ layer.order }}. {{ layer.name }}
                </option>
              </select>
            </label>
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Nghiệp vụ (Domain) *</span>
              <select
                v-model="fileDomain"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-cyan-400"
              >
                <option v-for="(label, key) in CODEBASE_DOMAIN_LABELS" :key="key" :value="key">
                  {{ label }}
                </option>
              </select>
            </label>
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Mức độ rủi ro *</span>
              <select
                v-model="fileCriticality"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-cyan-400"
              >
                <option v-for="(label, key) in CODEBASE_CRITICALITY_LABELS" :key="key" :value="key">
                  {{ label }}
                </option>
              </select>
            </label>
          </div>

          <label class="block">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Trách nhiệm chính (File này làm gì?) *</span>
            <textarea
              v-model="fileResponsibility"
              rows="2"
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cyan-400"
            />
          </label>

          <label class="block">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Khi nào cần sửa file này? *</span>
            <textarea
              v-model="fileWhenToEdit"
              rows="2"
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-cyan-400"
            />
          </label>

          <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
            <div class="mb-2 flex items-center justify-between">
              <span class="font-bold text-slate-800 dark:text-slate-200">
                Class / Hàm chính ({{ fileSymbols.length }})
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
                @click="addSymbolRow"
              >
                <Plus class="h-3 w-3" />
                Thêm Symbol
              </button>
            </div>
            <div v-if="fileSymbols.length === 0" class="text-[11px] text-slate-500">
              Chưa khai báo Class/Hàm. Thêm symbol để nhảy thẳng tới đúng dòng bằng Source Peek.
            </div>
            <div v-else class="space-y-2">
              <div
                v-for="(sym, idx) in fileSymbols"
                :key="idx"
                class="grid grid-cols-12 items-start gap-2 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950"
              >
                <select
                  v-model="sym.kind"
                  class="col-span-3 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option
                    v-for="(label, key) in SYMBOL_KIND_LABELS"
                    :key="key"
                    :value="key as CodebaseSymbolKind"
                  >
                    {{ label }}
                  </option>
                </select>
                <input
                  v-model="sym.name"
                  type="text"
                  placeholder="Tên Class/Hàm"
                  class="col-span-4 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  v-model.number="sym.lineHint"
                  type="number"
                  min="1"
                  placeholder="Line"
                  class="col-span-2 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  class="col-span-3 inline-flex items-center justify-end gap-1 rounded px-1.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                  @click="removeSymbolRow(idx)"
                >
                  <Trash2 class="h-3 w-3" />
                  Xóa
                </button>
                <input
                  v-model="sym.role"
                  type="text"
                  placeholder="Vai trò của Class / Hàm này..."
                  class="col-span-12 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                />
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">
                File đối ứng iOS ↔ Android (ID, cách nhau dấu phẩy)
              </span>
              <input
                v-model="fileCounterpartsText"
                type="text"
                list="codebase-file-id-list"
                placeholder="vd: and-miniapp-helper"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">
                File phụ thuộc (ID, cách nhau dấu phẩy)
              </span>
              <input
                v-model="fileDependsOnText"
                type="text"
                list="codebase-file-id-list"
                placeholder="vd: ios-vpm-service"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
          <datalist id="codebase-file-id-list">
            <option v-for="f in props.allFiles" :key="f.id" :value="f.id">{{ f.path }}</option>
          </datalist>

          <label class="block">
            <span class="font-semibold text-slate-700 dark:text-slate-300">
              Cạm bẫy & Quy ước bắt buộc (mỗi dòng 1 ý)
            </span>
            <textarea
              v-model="filePitfallsText"
              rows="3"
              placeholder="vd: Tuyệt đối chạy trên Dispatchers.IO..."
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Flow Node IDs</span>
              <input
                v-model="fileNodesText"
                type="text"
                placeholder="call-incoming, vbot-app"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Related SDK IDs</span>
              <input
                v-model="fileSdksText"
                type="text"
                placeholder="call-ios-host, miniapp-ios"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Ngày kiểm gần nhất</span>
              <input
                v-model="fileVerifiedAt"
                type="text"
                placeholder="YYYY-MM-DD"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
        </template>

        <template v-else>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Playbook ID *</span>
              <input
                v-model="pbId"
                type="text"
                placeholder="vd: pb-add-api-endpoint"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Nhóm tác vụ *</span>
              <select
                v-model="pbCategory"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option v-for="(label, key) in PLAYBOOK_CATEGORY_LABELS" :key="key" :value="key">
                  {{ label }}
                </option>
              </select>
            </label>
          </div>

          <label class="block">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Tiêu đề Playbook *</span>
            <input
              v-model="pbTitle"
              type="text"
              placeholder="Thêm hoặc sửa API Endpoint mới"
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>

          <label class="block">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Tóm tắt *</span>
            <textarea
              v-model="pbSummary"
              rows="2"
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <span class="font-semibold text-slate-700 dark:text-slate-300">Nền tảng áp dụng *</span>
              <div class="mt-1.5 flex items-center gap-4">
                <label class="inline-flex items-center gap-1.5">
                  <input v-model="pbIos" type="checkbox" class="rounded" />
                  <span>iOS</span>
                </label>
                <label class="inline-flex items-center gap-1.5">
                  <input v-model="pbAndroid" type="checkbox" class="rounded" />
                  <span>Android</span>
                </label>
              </div>
            </div>
            <label class="block">
              <span class="font-semibold text-slate-700 dark:text-slate-300">Từ khóa (cách nhau dấu phẩy) *</span>
              <input
                v-model="pbKeywordsText"
                type="text"
                placeholder="api, endpoint, retrofit, vpmappservice"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
            <div class="mb-2 flex items-center justify-between">
              <span class="font-bold text-slate-800 dark:text-slate-200">
                Các bước thực thi ({{ pbSteps.length }})
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
                @click="addStepRow"
              >
                <Plus class="h-3 w-3" />
                Thêm bước
              </button>
            </div>
            <div class="space-y-2.5">
              <div
                v-for="(step, idx) in pbSteps"
                :key="idx"
                class="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950"
              >
                <div class="flex items-center gap-2">
                  <span class="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700 dark:bg-cyan-500/20 dark:text-cyan-300">
                    #{{ idx + 1 }}
                  </span>
                  <input
                    v-model="step.title"
                    type="text"
                    placeholder="Tiêu đề bước"
                    class="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <select
                    v-model="step.platform"
                    class="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <option value="both">Cả 2</option>
                    <option value="ios">iOS</option>
                    <option value="android">Android</option>
                  </select>
                  <button
                    type="button"
                    :disabled="pbSteps.length <= 1"
                    class="rounded p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-30 dark:text-rose-400 dark:hover:bg-rose-500/15"
                    @click="removeStepRow(idx)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  v-model="step.action"
                  rows="2"
                  placeholder="Hướng dẫn làm gì ở bước này..."
                  class="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    v-model="step.targetFileIdsText"
                    type="text"
                    placeholder="Target File IDs (dấu phẩy)"
                    class="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                  <input
                    v-model="step.targetSymbolsText"
                    type="text"
                    placeholder="Target Symbols (dấu phẩy)"
                    class="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                </div>
              </div>
            </div>
          </div>

          <label class="block">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Guardrails (mỗi dòng 1 ý)</span>
            <textarea
              v-model="pbGuardrailsText"
              rows="2"
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>
          <label class="block">
            <span class="font-semibold text-slate-700 dark:text-slate-300">Checklist kiểm thử (mỗi dòng 1 ý)</span>
            <textarea
              v-model="pbChecklistText"
              rows="2"
              class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>
        </template>
      </div>

      <footer class="flex items-center justify-between border-t border-slate-200 px-5 py-3 dark:border-slate-800">
        <div>
          <button
            v-if="props.isEditingExisting"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
            @click="
              props.mode === 'file' && props.initialFile
                ? emit('deleteFile', props.initialFile.id)
                : props.initialPlaybook
                  ? emit('deletePlaybook', props.initialPlaybook.id)
                  : undefined
            "
          >
            <Trash2 class="h-3.5 w-3.5" />
            Xóa mục này
          </button>
        </div>
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            @click="emit('close')"
          >
            Hủy
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 dark:bg-cyan-600 dark:hover:bg-cyan-500"
            @click="submitForm"
          >
            <Save class="h-3.5 w-3.5" />
            Áp dụng vào Nháp
          </button>
        </div>
      </footer>
    </aside>
  </div>
</template>
