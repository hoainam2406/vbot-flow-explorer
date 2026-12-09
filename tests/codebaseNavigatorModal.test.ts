// @vitest-environment jsdom
import fs from 'node:fs';
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import CodebaseNavigatorModal from '../src/components/CodebaseNavigatorModal.vue';
import type { CodebaseRegistryFile } from '../src/data/codebaseSchema';
import type { MergedFlowDataset } from '../src/data/schema';

const realRegistry = JSON.parse(
  fs.readFileSync('data/codebase.json', 'utf8'),
) as CodebaseRegistryFile;

const sampleDataset: MergedFlowDataset = {
  app: { name: 'VBot', tagline: 'Test', version: '2.0', techBranch: 'Nam-dev' },
  rootNode: {
    id: 'vbot-app',
    label: 'VBot App',
    kind: 'module',
    audience: 'all',
    summary: { overview: 'Root', tech: 'Root tech' },
    techDetail: {
      codeRefs: ['VBot/Service/MiniAppService.swift'],
    },
  },
  branches: [
    {
      id: 'call-incoming',
      label: 'Cuộc gọi đến',
      techLabel: 'Incoming Call',
      kind: 'module',
      audience: 'all',
      summary: { overview: 'Incoming' },
      techDetail: {
        codeRefs: ['VBot/AppDelegate/AppDelegate.swift', 'VBot/Controller/ExtraUnclassified.swift'],
      },
    },
  ],
  branchEdges: [{ id: 'e1', source: 'vbot-app', target: 'call-incoming' }],
  subtreesByParentId: {},
};

function mountNavigator() {
  return mount(CodebaseNavigatorModal, {
    props: {
      open: true,
      registry: realRegistry,
      dataset: sampleDataset,
      activeBranchId: 'Nam-dev',
      hasDraft: false,
      canUndo: false,
      localDevWritable: false,
    },
  });
}

describe('CodebaseNavigatorModal', () => {
  it('renders Task Navigator tab by default and shows ordered steps, iOS/Android targets, and guardrails when clicking a playbook', async () => {
    const wrapper = mountNavigator();
    await flushPromises();

    expect(wrapper.text()).toContain('Tôi muốn làm gì?');
    expect(wrapper.text()).toContain('Danh mục Mã nguồn & Đồng bộ');

    const playbookBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Thêm Action mới cho Cầu nối Mini App'));
    expect(playbookBtn).toBeDefined();
    await playbookBtn!.trigger('click');

    const text = wrapper.text();
    expect(text).toContain('Làm gì — Thứ tự các bước thực thi');
    expect(text).toContain('VBot/Service/MiniAppService.swift');
    expect(text).toContain('VBot-Android/app/src/main/java/com/vpmedia/vbot/utils/MiniAppHelper.kt');
    expect(text).toContain('Quy ước & Cạm bẫy (Guardrails)');
  });

  it('filters by Vietnamese query and emits openSourcePeek when clicking a symbol pill', async () => {
    const wrapper = mountNavigator();
    await flushPromises();

    const input = wrapper.get('input[aria-label="Mô tả công việc muốn làm"]');
    await input.setValue('MiniAppTokenPrewarmScriptMessage');
    await flushPromises();

    const symBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('MiniAppTokenPrewarmScriptMessage'));
    expect(symBtn).toBeDefined();
    await symBtn!.trigger('click');

    const emitted = wrapper.emitted('openSourcePeek');
    expect(emitted).toHaveLength(1);
    expect(emitted![0][0]).toMatchObject({
      iosRef: 'VBot/Service/MiniAppService.swift',
      symbolQuery: 'MiniAppTokenPrewarmScriptMessage',
    });
  });

  it('switches to Danh mục Mã nguồn & Đồng bộ tab and shows coverage KPIs and files', async () => {
    const wrapper = mountNavigator();
    await flushPromises();

    const registryTabBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Danh mục Mã nguồn & Đồng bộ'));
    expect(registryTabBtn).toBeDefined();
    await registryTabBtn!.trigger('click');

    const text = wrapper.text();
    expect(text).toContain('File đã chuẩn hóa');
    expect(text).toContain('Độ phủ Flow codeRefs');
    expect(text).toContain('VBot/AppDelegate/AppDelegate.swift');
  });
});
