import { describe, expect, it } from 'vitest';
import { validateCodebaseRegistry, type CodebaseRegistryFile } from '../src/data/codebaseSchema';

function buildValidRegistry(): CodebaseRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt: '2026-12-09',
    layers: [
      {
        id: 'app_shell',
        name: 'App Shell',
        description: 'Khởi tạo ứng dụng và tab gốc',
        order: 1,
        color: 'indigo',
      },
      {
        id: 'service_api',
        name: 'Service & API',
        description: 'Tầng gọi API và quản lý session',
        order: 2,
        color: 'emerald',
      },
    ],
    files: [
      {
        id: 'ios-app-delegate',
        platform: 'ios',
        path: 'VBot/AppDelegate/AppDelegate.swift',
        layerId: 'app_shell',
        domain: 'app_core',
        criticality: 'core',
        responsibility: 'Khởi tạo PushKit, CallKit và cấu hình app.',
        whenToEdit: 'Khi thay đổi lifecycle khởi động hoặc PushKit.',
        symbols: [
          {
            name: 'AppDelegate',
            kind: 'class',
            role: 'Entry point của ứng dụng iOS',
            lineHint: 12,
          },
        ],
        counterpartFileIds: ['and-main-activity'],
        dependsOnFileIds: [],
        pitfalls: ['Không gọi block UI trong didReceiveIncomingPushWith.'],
        relatedNodeIds: ['vbot-app'],
        relatedSdkIds: ['call-ios-host'],
        lastVerifiedAt: '2026-12-09',
      },
      {
        id: 'and-main-activity',
        platform: 'android',
        path: 'VBot-Android/app/src/main/java/com/vpmedia/vbot/ui/main/MainActivity.kt',
        layerId: 'app_shell',
        domain: 'app_core',
        criticality: 'core',
        responsibility: 'Host Activity chính 4 tab.',
        whenToEdit: 'Khi thay đổi điều hướng tab chính.',
        symbols: [
          {
            name: 'MainActivity',
            kind: 'class',
            role: 'Activity gốc chứa AHBottomNavigation',
          },
        ],
        counterpartFileIds: ['ios-app-delegate'],
        dependsOnFileIds: [],
        pitfalls: ['Giữ sống MiniAppFragment bằng add/show/hide.'],
        relatedNodeIds: ['vbot-app'],
        relatedSdkIds: ['call-android-private'],
      },
    ],
    playbooks: [
      {
        id: 'pb-boot-check',
        title: 'Kiểm tra khởi động App Shell',
        category: 'feature',
        summary: 'Quy trình chỉnh sửa tầng khởi tạo app.',
        platforms: ['ios', 'android'],
        keywords: ['appdelegate', 'mainactivity', 'khởi động'],
        steps: [
          {
            order: 1,
            title: 'Cập nhật lifecycle iOS & Android',
            action: 'Chỉnh sửa AppDelegate và MainActivity tương ứng.',
            platform: 'both',
            targetFileIds: ['ios-app-delegate', 'and-main-activity'],
            targetSymbols: ['AppDelegate', 'MainActivity'],
          },
        ],
        guardrails: ['Luôn kiểm tra luồng push cold-start.'],
        checklist: ['Test cold-start trên cả iOS và Android.'],
        relatedNodeIds: ['vbot-app'],
        relatedSdkIds: ['call-ios-host'],
      },
    ],
  };
}

describe('codebaseSchema', () => {
  it('validates a well-formed codebase registry with known node & sdk IDs', () => {
    const reg = buildValidRegistry();
    const res = validateCodebaseRegistry(
      reg,
      new Set(['vbot-app']),
      new Set(['call-ios-host', 'call-android-private']),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.warnings).toEqual([]);
      expect(res.data.files).toHaveLength(2);
      expect(res.data.playbooks).toHaveLength(1);
    }
  });

  it('rejects duplicate layer ids, file ids, normalized paths, and playbook ids', () => {
    const reg = buildValidRegistry();
    reg.layers.push({ ...reg.layers[0] });
    reg.files.push({
      ...reg.files[0],
      id: 'ios-app-delegate-dup-path',
      path: './VBot/AppDelegate/AppDelegate.swift',
    });
    reg.files.push({ ...reg.files[0] });
    reg.playbooks.push({ ...reg.playbooks[0] });

    const res = validateCodebaseRegistry(reg);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes('Trùng layer.id'))).toBe(true);
      expect(res.errors.some((e) => e.includes('Trùng file.id'))).toBe(true);
      expect(res.errors.some((e) => e.includes('Trùng đường dẫn file'))).toBe(true);
      expect(res.errors.some((e) => e.includes('Trùng playbook.id'))).toBe(true);
    }
  });

  it('rejects broken layerId, counterpartFileIds, dependsOnFileIds, and playbook targetFileIds', () => {
    const reg = buildValidRegistry();
    reg.files[0].layerId = 'unknown_layer';
    reg.files[0].counterpartFileIds = ['missing-counterpart'];
    reg.files[0].dependsOnFileIds = ['missing-dep'];
    reg.playbooks[0].steps[0].targetFileIds = ['missing-step-file'];

    const res = validateCodebaseRegistry(reg);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors).toHaveLength(4);
    }
  });

  it('emits warnings for self-references and missing knownNodeIds / knownSdkIds', () => {
    const reg = buildValidRegistry();
    reg.files[0].counterpartFileIds.push('ios-app-delegate');
    reg.files[0].relatedNodeIds.push('non-existent-node');
    reg.files[0].relatedSdkIds.push('non-existent-sdk');

    const res = validateCodebaseRegistry(
      reg,
      new Set(['vbot-app']),
      new Set(['call-ios-host', 'call-android-private']),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.warnings.some((w) => w.includes('tự tham chiếu chính mình'))).toBe(true);
      expect(res.warnings.some((w) => w.includes('non-existent-node'))).toBe(true);
      expect(res.warnings.some((w) => w.includes('non-existent-sdk'))).toBe(true);
    }
  });
});
