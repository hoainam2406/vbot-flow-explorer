import { describe, expect, it } from 'vitest';
import {
  clearCodebaseDraft,
  createQuickFileEntryFromCodeRef,
  deleteCodebaseFile,
  deleteTaskPlaybook,
  loadCodebaseDraft,
  parseImportedCodebaseRegistryJson,
  saveCodebaseDraft,
  upsertCodebaseFile,
  upsertTaskPlaybook,
} from '../src/core/codebaseDraftStore';
import type { CodebaseRegistryFile } from '../src/data/codebaseSchema';

function buildBaseRegistry(): CodebaseRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt: '2026-12-09',
    layers: [
      {
        id: 'service_api',
        name: 'Service & API',
        description: 'Service layer',
        order: 1,
        color: 'emerald',
      },
      {
        id: 'ui_screen',
        name: 'UI Screen',
        description: 'Screen layer',
        order: 2,
        color: 'sky',
      },
    ],
    files: [
      {
        id: 'ios-svc',
        platform: 'ios',
        path: 'VBot/Service/DemoService.swift',
        layerId: 'service_api',
        domain: 'app_core',
        criticality: 'high',
        responsibility: 'Demo service iOS',
        whenToEdit: 'When updating demo API',
        symbols: [{ name: 'DemoService', kind: 'class', role: 'Main service' }],
        counterpartFileIds: ['and-svc'],
        dependsOnFileIds: [],
        pitfalls: [],
        relatedNodeIds: [],
        relatedSdkIds: [],
      },
      {
        id: 'and-svc',
        platform: 'android',
        path: 'VBot-Android/app/src/main/java/com/vpmedia/vbot/DemoManager.kt',
        layerId: 'service_api',
        domain: 'app_core',
        criticality: 'high',
        responsibility: 'Demo service Android',
        whenToEdit: 'When updating demo API',
        symbols: [],
        counterpartFileIds: ['ios-svc'],
        dependsOnFileIds: ['ios-svc'],
        pitfalls: [],
        relatedNodeIds: [],
        relatedSdkIds: [],
      },
    ],
    playbooks: [
      {
        id: 'pb-demo',
        title: 'Demo Playbook',
        category: 'api_data',
        summary: 'Demo summary',
        platforms: ['ios', 'android'],
        keywords: ['demo'],
        steps: [
          {
            order: 1,
            title: 'Step 1',
            action: 'Edit DemoService',
            platform: 'both',
            targetFileIds: ['ios-svc', 'and-svc'],
            targetSymbols: ['DemoService'],
          },
        ],
        guardrails: [],
        checklist: [],
        relatedNodeIds: [],
        relatedSdkIds: [],
      },
    ],
  };
}

describe('codebaseDraftStore', () => {
  it('saves, loads, and clears draft in storage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    const reg = buildBaseRegistry();
    saveCodebaseDraft(reg, 'Nam-dev', storage);
    const loaded = loadCodebaseDraft('Nam-dev', storage);
    expect(loaded?.files).toHaveLength(2);

    clearCodebaseDraft('Nam-dev', storage);
    expect(loadCodebaseDraft('Nam-dev', storage)).toBeNull();
  });

  it('upserts and renames a file while updating counterpart, dependency, and playbook references', () => {
    const reg = buildBaseRegistry();
    const renamed = upsertCodebaseFile(
      reg,
      { ...reg.files[0], id: 'ios-demo-service' },
      'ios-svc',
    );
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.data.files[1].counterpartFileIds).toEqual(['ios-demo-service']);
      expect(renamed.data.files[1].dependsOnFileIds).toEqual(['ios-demo-service']);
      expect(renamed.data.playbooks[0].steps[0].targetFileIds).toEqual([
        'ios-demo-service',
        'and-svc',
      ]);
    }
  });

  it('deletes a file and prunes references cleanly', () => {
    const reg = buildBaseRegistry();
    const res = deleteCodebaseFile(reg, 'ios-svc');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.files).toHaveLength(1);
      expect(res.data.files[0].counterpartFileIds).toEqual([]);
      expect(res.data.files[0].dependsOnFileIds).toEqual([]);
      expect(res.data.playbooks[0].steps[0].targetFileIds).toEqual(['and-svc']);
    }
  });

  it('upserts and deletes playbooks and parses imported JSON', () => {
    const reg = buildBaseRegistry();
    const upserted = upsertTaskPlaybook(reg, {
      ...reg.playbooks[0],
      id: 'pb-extra',
      title: 'Extra Playbook',
    });
    expect(upserted.ok).toBe(true);
    if (upserted.ok) {
      expect(upserted.data.playbooks).toHaveLength(2);
      const deleted = deleteTaskPlaybook(upserted.data, 'pb-extra');
      expect(deleted.ok).toBe(true);
      if (deleted.ok) {
        expect(deleted.data.playbooks).toHaveLength(1);
      }
    }

    const imported = parseImportedCodebaseRegistryJson(JSON.stringify(reg));
    expect(imported.ok).toBe(true);
  });

  it('creates quick file entry from codeRef with inferred platform, layer, and unique id', () => {
    const entry = createQuickFileEntryFromCodeRef(
      'VBot-Android/app/src/main/java/com/vpmedia/vbot/ui/call/CallPipHelper.kt',
      {
        existingIds: new Set(['and-call-pip-helper']),
        relatedNodeIds: ['call-incoming'],
      },
    );
    expect(entry.id).toBe('and-call-pip-helper-2');
    expect(entry.platform).toBe('android');
    expect(entry.domain).toBe('calling');
    expect(entry.relatedNodeIds).toEqual(['call-incoming']);
  });
});
