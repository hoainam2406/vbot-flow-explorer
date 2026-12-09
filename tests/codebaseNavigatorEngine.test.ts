import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildTaskNavigationPlan,
  collectFlowCodeRefsIndex,
  computeCodebaseCoverage,
  exportTaskPlanMarkdown,
  normalizeVietnameseQuery,
  tokenizeSearchText,
} from '../src/core/codebaseNavigatorEngine';
import type { CodebaseRegistryFile } from '../src/data/codebaseSchema';
import type { MergedFlowDataset } from '../src/data/schema';

const realCodebase = JSON.parse(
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
      codeRefs: [
        'VBot/Service/MiniAppService.swift',
        'VBot-Android/app/src/main/java/com/vpmedia/vbot/utils/MiniAppHelper.kt',
      ],
    },
  },
  branches: [
    {
      id: 'call-incoming',
      label: 'Cuộc gọi đến',
      techLabel: 'Incoming Call PushKit / FCM',
      kind: 'module',
      audience: 'all',
      summary: { overview: 'Incoming' },
      techDetail: {
        codeRefs: [
          'VBot/AppDelegate/AppDelegate.swift',
          'VBot-Android/app/src/main/java/com/vpmedia/vbot/ui/call/CallPipHelper.kt',
          'VBot/Controller/UnclassifiedCallHelper.swift',
        ],
        edgeCases: ['Android 14+ cần kiểm tra canUseFullScreenIntent'],
        parityAssessment: {
          code: 'CALL-02',
          verdict: 'logic_diff',
          sameLogic: false,
          sameOutcome: false,
          needsFix: 'consider',
          fixTarget: 'tbd',
          explanation: 'iOS ưu tiên 4 tầng còn Android ưu tiên 3 tầng.',
          recommendation: 'Đồng bộ đọc Push Name trên Android.',
        },
      },
    },
  ],
  branchEdges: [{ id: 'e1', source: 'vbot-app', target: 'call-incoming' }],
  subtreesByParentId: {},
};

describe('codebaseNavigatorEngine', () => {
  it('normalizes Vietnamese diacritics and tokenizes camelCase/snake_case', () => {
    expect(normalizeVietnameseQuery('Đổ chuông cuộc gọi đến')).toBe('do chuong cuoc goi den');
    expect(tokenizeSearchText('prewarmMiniAppTokenIfNeeded / make_call')).toEqual([
      'prewarm',
      'mini',
      'app',
      'token',
      'if',
      'needed',
      'make',
      'call',
    ]);
  });

  it('computes coverage and separates classified vs unclassified Flow codeRefs', () => {
    const refs = collectFlowCodeRefsIndex(sampleDataset);
    expect(refs).toHaveLength(5);

    const cov = computeCodebaseCoverage(realCodebase, sampleDataset);
    expect(cov.managedFileCount).toBe(realCodebase.files.length);
    expect(cov.flowCodeRefTotal).toBe(5);
    expect(cov.flowClassifiedCount).toBe(4);
    expect(cov.flowUnclassifiedCount).toBe(1);
    expect(cov.unclassifiedRefs[0].ref).toBe('VBot/Controller/UnclassifiedCallHelper.swift');
  });

  it('matches playbook with accentless Vietnamese query and returns iOS/Android/SDK targets + parity alerts', () => {
    const plan = buildTaskNavigationPlan(realCodebase, sampleDataset, {
      query: 'sua cuoc goi den do chuong android 14',
      platform: 'all',
    });

    expect(plan.mode).toBe('playbook');
    expect(plan.primaryPlaybook?.id).toBe('pb-modify-incoming-call');
    expect(plan.targets.ios.some((t) => t.fileId === 'ios-app-delegate')).toBe(true);
    expect(plan.targets.android.some((t) => t.fileId === 'and-firebase-service')).toBe(true);
    expect(plan.targets.sdk.some((t) => t.fileId === 'sdk-ios-telephone')).toBe(true);
    expect(plan.steps.length).toBeGreaterThanOrEqual(3);
    expect(plan.parityAlerts.some((p) => p.code === 'CALL-02')).toBe(true);
  });

  it('auto-expands counterpart files and surfaces unclassified Flow codeRefs on synthesized queries', () => {
    const plan = buildTaskNavigationPlan(realCodebase, sampleDataset, {
      query: 'UnclassifiedCallHelper',
      platform: 'all',
    });
    expect(plan.mode).toBe('synthesized');
    expect(
      plan.targets.ios.some(
        (t) =>
          t.path === 'VBot/Controller/UnclassifiedCallHelper.swift' &&
          t.matchReason === 'flow_unclassified',
      ),
    ).toBe(true);

    const counterpartPlan = buildTaskNavigationPlan(realCodebase, sampleDataset, {
      query: 'UserContactDatabaseHelper',
      platform: 'all',
    });
    expect(counterpartPlan.targets.ios.some((t) => t.fileId === 'ios-contact-db')).toBe(true);
    expect(counterpartPlan.targets.android.some((t) => t.fileId === 'and-contact-db')).toBe(true);
  });

  it('exports ready-to-use Markdown Action Plan with local paths when settings provided', () => {
    const plan = buildTaskNavigationPlan(realCodebase, sampleDataset, {
      playbookId: 'pb-add-miniapp-bridge-action',
      platform: 'both',
    });
    const md = exportTaskPlanMarkdown(plan, {
      localIosRepoPath: '/Users/dev/VBot-iOS',
      localAndroidRepoPath: '/Users/dev/VBot-Android',
      preferredIde: 'vscode',
      iosRepoWebUrlOverride: '',
      androidRepoWebUrlOverride: '',
      branchOverride: '',
      vbotWorkBaseUrlOverride: '',
    });
    expect(md).toContain('# Kế hoạch Thực thi — Thêm Action mới cho Cầu nối Mini App');
    expect(md).toContain('/Users/dev/VBot-iOS/VBot/Service/MiniAppService.swift');
    expect(md).toContain('/Users/dev/VBot-Android/app/src/main/java/com/vpmedia/vbot/utils/MiniAppHelper.kt');
    expect(md).toContain('## 3. Quy ước bắt buộc & Cạm bẫy (Guardrails)');
  });
});
