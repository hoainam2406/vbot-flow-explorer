// tests/prImpactEngine.test.ts
import { describe, expect, it } from 'vitest';
import { buildImpactIndex } from '../src/core/impactAnalyzer';
import {
  analyzePrImpact,
  evaluateCodeDrift,
  exportPrRegressionMarkdown,
  exportScopedQaChecklistMarkdown,
  parseChangedFileList,
} from '../src/core/prImpactEngine';
import type { HostApiRegistryFile } from '../src/data/hostApiSchema';
import type { MergedFlowDataset } from '../src/data/schema';

const MOCK_DATASET: MergedFlowDataset = {
  app: { name: 'VBot', tagline: 'Test' },
  rootNode: {
    id: 'vbot-app',
    label: 'VBot App',
    kind: 'module',
    audience: 'all',
    summary: { overview: 'Root' },
  },
  branches: [
    {
      id: 'mod-calling',
      label: 'Gọi thoại',
      kind: 'module',
      audience: 'all',
      summary: { overview: 'Call' },
    },
  ],
  branchEdges: [{ id: 'e-root', source: 'vbot-app', target: 'mod-calling' }],
  subtreesByParentId: {
    'mod-calling': {
      title: 'Gọi thoại',
      layoutHint: 'flow',
      entryNodeIds: ['call-start'],
      nodes: [
        {
          id: 'call-start',
          label: 'Bắt đầu gọi',
          kind: 'action',
          audience: 'all',
          summary: { overview: 'Dial' },
          meta: { lastVerifiedAt: '2026-11-10' },
          techDetail: {
            codeRefs: ['VBot/Service/VPMAppService.swift'],
            byPlatform: {
              android: {
                codeRefs: [
                  'VBot-Android/app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt',
                ],
              },
            },
          },
        },
        {
          id: 'call-end',
          label: 'Kết thúc gọi',
          kind: 'process',
          audience: 'tech',
          summary: { overview: 'Hangup' },
          meta: { lastVerifiedAt: '2026-11-20' },
          techDetail: {
            codeRefs: ['VBot/Service/CallEndService.swift'],
          },
        },
      ],
      edges: [{ id: 'e-c1-c2', source: 'call-start', target: 'call-end' }],
      scenarios: [
        {
          id: 'sc-call',
          name: 'Luồng gọi đi chuẩn',
          nodeIds: ['call-start', 'call-end'],
          edgeIds: ['e-c1-c2'],
        },
      ],
    },
  },
};

describe('prImpactEngine', () => {
  it('parses git diff, porcelain status, and plain paths cleanly', () => {
    const raw = [
      ' M VBot/Service/VPMAppService.swift',
      'R  old/File.kt -> app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt',
      'a/VBot/Service/VPMAppService.swift',
      'UnmappedNewFile.swift',
    ].join('\n');

    expect(parseChangedFileList(raw)).toEqual([
      'VBot/Service/VPMAppService.swift',
      'app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt',
      'UnmappedNewFile.swift',
    ]);
  });

  it('maps changed PR files to affected nodes, scenarios, and unmatched files', () => {
    const index = buildImpactIndex(MOCK_DATASET, [], [], {});
    const changed = parseChangedFileList(
      'app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt\nREADME_NEW.md',
    );
    const report = analyzePrImpact(index, changed, MOCK_DATASET);

    expect(report.matchedFiles).toEqual([
      'app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt',
    ]);
    expect(report.unmatchedFiles).toEqual(['README_NEW.md']);
    expect(report.affectedNodes.map((n) => n.node.id)).toEqual(['call-start']);
    expect(report.affectedScenarios.map((s) => s.scenario.id)).toEqual(['sc-call']);
    expect(report.affectedScenarios[0].estimatedQaCaseCount).toBe(2);

    const md = exportPrRegressionMarkdown(report);
    expect(md).toContain('Luồng gọi đi chuẩn');
    expect(md).toContain('README_NEW.md');
  });

  it('evaluates code drift statuses (missing_file, stale, fresh)', () => {
    const report = evaluateCodeDrift(MOCK_DATASET, {
      'VBot/Service/VPMAppService.swift': { exists: true, lastCommitDate: '2026-11-22' },
      'VBot/Service/CallEndService.swift': { exists: false, lastCommitDate: '2026-11-18' },
    });

    expect(report.totalCheckedNodes).toBe(2);
    expect(report.missingFileCount).toBe(1);
    expect(report.staleCount).toBe(1);
    expect(report.items[0].nodeId).toBe('call-end');
    expect(report.items[0].status).toBe('missing_file');
    expect(report.items[1].nodeId).toBe('call-start');
    expect(report.items[1].status).toBe('stale');
  });

  it('matches changed files to Host API declarations and callers and exports scoped QA checklist Markdown', () => {
    const hostApiRegistry: HostApiRegistryFile = {
      schemaVersion: '1.0',
      branchId: 'Nam-dev',
      scanMeta: {
        mode: 'git_ref',
        scannedAt: '2026-12-29T05:00:00.000Z',
      },
      entries: [
        {
          id: 'GET /api/Old/Unused',
          method: 'GET',
          path: '/api/Old/Unused',
          domain: 'other',
          flowNodeIds: [],
          ios: {
            detectedStatus: 'unused',
            declarations: [
              {
                file: 'VBot/Service/API/Endpoints/APIService+Config.swift',
                line: 10,
                symbol: 'getOld',
                serviceName: 'APIService+Config',
                isCommented: false,
              },
            ],
            callerCount: 0,
            callers: [],
            commentedCallerCount: 0,
          },
        },
        {
          id: 'POST /api/Call/Start',
          method: 'POST',
          path: '/api/Call/Start',
          domain: 'system',
          flowNodeIds: ['call-start'],
          android: {
            detectedStatus: 'active',
            declarations: [
              {
                file: 'app/src/main/java/com/vpmedia/vbot/domain/api/CallApiService.kt',
                line: 20,
                symbol: 'startCall',
                serviceName: 'CallApiService',
                isCommented: false,
              },
            ],
            callerCount: 1,
            callers: [
              {
                file: 'app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt',
                line: 45,
                snippet: 'api.startCall()',
              },
            ],
            commentedCallerCount: 0,
          },
        },
      ],
    };

    const index = buildImpactIndex(MOCK_DATASET, [], [], {});
    const changed = parseChangedFileList(
      [
        'VBot/Service/API/Endpoints/APIService+Config.swift',
        'app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt',
        'docs/unrelated.md',
      ].join('\n'),
    );

    const report = analyzePrImpact(index, changed, MOCK_DATASET, { hostApiRegistry });
    expect(report.affectedHostApis.map((a) => a.entry.id)).toEqual([
      'POST /api/Call/Start',
      'GET /api/Old/Unused',
    ]);
    expect(report.affectedHostApis[0].matchKinds).toEqual(['caller']);
    expect(report.affectedHostApis[1].matchKinds).toEqual(['declaration']);
    expect(report.unmatchedFiles).toEqual(['docs/unrelated.md']);

    const qaMd = exportScopedQaChecklistMarkdown(report, MOCK_DATASET, { branchLabel: 'Nam-dev' });
    expect(qaMd).toContain('# Scoped QA Regression Checklist');
    expect(qaMd).toContain('Nam-dev');
    expect(qaMd).toContain('Luồng gọi đi chuẩn');
    expect(qaMd).toContain('POST /api/Call/Start');
    expect(qaMd).toContain('- [ ]');

    const prMd = exportPrRegressionMarkdown(report);
    expect(prMd).toContain('Host API bị ảnh hưởng');
    expect(prMd).toContain('POST /api/Call/Start');

    // Backward compat without hostApiRegistry
    const plain = analyzePrImpact(index, changed, MOCK_DATASET);
    expect(plain.affectedHostApis).toEqual([]);
  });
});
