import { describe, expect, it, vi } from 'vitest';
import {
  parseOmniQuery,
  searchOmniWorkspace,
  type OmniSearchInput,
} from '../src/core/omniSearchEngine';
import type { SearchHit } from '../src/composables/useSearch';
import type { CodebaseRegistryFile } from '../src/data/codebaseSchema';
import type { MiniAppRegistryRecord } from '../src/data/miniAppRegistrySchema';
import type { MiniAppUiComponentEntry } from '../src/data/miniAppUiSchema';
import type { SdkRegistryFile } from '../src/data/sdkSchema';

function makeFlowHit(id: string, label: string): SearchHit {
  return {
    node: {
      id,
      label,
      audience: 'all',
      kind: 'action',
      platforms: ['ios', 'android'],
      summary: { overview: `Overview for ${label}` },
    },
    groupTitle: 'Test Group',
  };
}

const sampleMiniApps: MiniAppRegistryRecord[] = [
  {
    id: 'vb-ma-autodial',
    nameVi: 'AutoDial',
    nameEn: 'AutoDial Campaign',
    category: 'calling',
    placement: 'features_hub',
    accessLevel: 'member_perm',
    bridgeTier: 'core_sdk',
    lifecycle: 'active',
    version: '1.2.0',
    signatureStatus: 'signed',
    iosPermissionRule: 'perm_autodial',
    androidPermissionRule: 'perm_autodial',
    customActions: [],
    branchNotes: {},
  },
  {
    id: 'vb-ma-autodial-report',
    nameVi: 'AutoDial Report',
    nameEn: 'AutoDial Report Tool',
    category: 'analytics',
    placement: 'features_hub',
    accessLevel: 'member_perm',
    bridgeTier: 'core_sdk',
    lifecycle: 'active',
    version: '1.0.0',
    signatureStatus: 'signed',
    iosPermissionRule: 'perm_report',
    androidPermissionRule: 'perm_report',
    customActions: [],
    branchNotes: {},
  },
  {
    id: 'vb-ma-crm',
    nameVi: 'CRM Mini',
    nameEn: 'CRM Connector',
    category: 'crm',
    placement: 'inline_tab',
    accessLevel: 'everyone',
    bridgeTier: 'core_sdk',
    lifecycle: 'beta',
    version: '0.9.0',
    signatureStatus: 'unsigned',
    iosPermissionRule: 'none',
    androidPermissionRule: 'none',
    customActions: [],
    branchNotes: {},
  },
  ...Array.from({ length: 6 }, (_, i) => ({
    id: `vb-ma-extra-${i + 1}`,
    nameVi: `Auto Extra ${i + 1}`,
    nameEn: `Auto Extra ${i + 1}`,
    category: 'utility',
    placement: 'features_hub' as const,
    accessLevel: 'everyone' as const,
    bridgeTier: 'core_sdk' as const,
    lifecycle: 'active' as const,
    version: '1.0.0',
    signatureStatus: 'signed' as const,
    iosPermissionRule: 'none',
    androidPermissionRule: 'none',
    customActions: [],
    branchNotes: {},
  })),
];

const sampleUiComponents: MiniAppUiComponentEntry[] = [
  {
    id: 'button',
    name: 'Button',
    category: 'actions_feedback',
    origin: 'vbot_core',
    stageLayout: 'centered',
    description: 'Primary action button component',
    importPath: '@vbotma/ui-kit',
    importStyle: 'named',
    exports: ['VbButton'],
    sourceFiles: ['src/components/Button.vue'],
    dependencies: [],
    controls: [],
    presets: [],
    propsTable: [],
  },
  {
    id: 'button-group',
    name: 'ButtonGroup',
    category: 'actions_feedback',
    origin: 'vbot_custom',
    stageLayout: 'centered',
    description: 'Grouped buttons toolbar',
    importPath: '@vbotma/ui-kit',
    importStyle: 'named',
    exports: ['VbButtonGroup'],
    sourceFiles: ['src/components/ButtonGroup.vue'],
    dependencies: [],
    controls: [],
    presets: [],
    propsTable: [],
  },
  {
    id: 'icon-button-legacy',
    name: 'Action Icon',
    category: 'actions_feedback',
    origin: 'shadcn_primitive',
    stageLayout: 'centered',
    description: 'Contains button substring in description',
    importPath: '@vbotma/ui-kit',
    importStyle: 'named',
    exports: ['ActionIcon'],
    sourceFiles: ['src/components/ActionIcon.vue'],
    dependencies: [],
    controls: [],
    presets: [],
    propsTable: [],
  },
];

const sampleSdkRegistry: SdkRegistryFile = {
  schemaVersion: '1.0',
  updatedAt: '2026-12-25',
  sdks: [
    {
      id: 'vbot-phone-ios',
      group: 'call',
      visibility: 'private',
      platform: 'ios',
      role: 'voip_core',
      name: 'VBotPhone iOS',
      packageName: 'VBotPhoneSDK',
      distribution: 'xcframework',
      lifecycleStatus: 'active',
      currentVersion: '2.4.0',
      minSupportedVersion: '2.0.0',
      minOsVersion: 'iOS 13.0',
      owner: 'Core VoIP',
      summary: 'Native phone call engine for iOS devices',
      coreDependencies: [],
      relatedNodeIds: [],
      releases: [
        {
          version: '2.4.0',
          releaseDate: '2026-12-01',
          channel: 'stable',
          status: 'recommended',
          summary: 'Improved CallKit reconnect stability',
          highlights: [],
          fixes: [],
          breakingChanges: [],
        },
        {
          version: '2.3.1',
          releaseDate: '2026-11-10',
          channel: 'hotfix',
          status: 'supported',
          summary: 'Fixed audio route leak',
          highlights: [],
          fixes: [],
          breakingChanges: [],
        },
      ],
      flows: [],
      versionSnapshots: [],
      capabilities: [],
      mergeDecisions: [],
    },
    {
      id: 'vbot-miniapp-web',
      group: 'miniapp',
      visibility: 'public',
      platform: 'web',
      role: 'miniapp_client',
      name: 'MiniApp Web SDK',
      packageName: '@vbotma/sdk',
      distribution: 'npm',
      lifecycleStatus: 'active',
      currentVersion: '1.5.0',
      minSupportedVersion: '1.2.0',
      minOsVersion: 'ES2020',
      owner: 'MiniApp Team',
      summary: 'Web bridge SDK for embedded mini apps',
      coreDependencies: [],
      relatedNodeIds: [],
      releases: [
        {
          version: '1.5.0',
          releaseDate: '2026-12-10',
          channel: 'stable',
          status: 'recommended',
          summary: 'Added sandbox permissions helper',
          highlights: [],
          fixes: [],
          breakingChanges: [],
        },
      ],
      flows: [],
      versionSnapshots: [],
      capabilities: [],
      mergeDecisions: [],
    },
  ],
  compatibilityMatrix: [],
};

const sampleCodebaseRegistry: CodebaseRegistryFile = {
  schemaVersion: '1.0',
  updatedAt: '2026-12-25',
  layers: [
    {
      id: 'calling-core',
      name: 'Calling Core',
      description: 'Core VoIP layer',
      order: 1,
      color: 'indigo',
    },
  ],
  files: [
    {
      id: 'ios-callkit-mgr',
      platform: 'ios',
      path: 'VBot/Calling/CallKitManager.swift',
      layerId: 'calling-core',
      domain: 'calling',
      criticality: 'core',
      responsibility: 'Bridges VoIP calls with Apple CallKit provider',
      whenToEdit: 'When modifying incoming call UI or CallKit actions',
      symbols: [
        {
          name: 'CallKitCoordinator',
          kind: 'class',
          role: 'Handles CXProviderDelegate events',
        },
        {
          name: 'reportIncomingCall',
          kind: 'func',
          role: 'Reports push call to system',
        },
      ],
      counterpartFileIds: [],
      dependsOnFileIds: [],
      pitfalls: [],
      relatedNodeIds: [],
      relatedSdkIds: ['vbot-phone-ios'],
    },
  ],
  playbooks: [
    {
      id: 'pb-fix-callkit-drop',
      title: 'Fix CallKit Audio Drop',
      category: 'calling_voip',
      summary: 'Step-by-step guide to debug CallKit audio session loss',
      platforms: ['ios'],
      keywords: ['callkit', 'audio', 'voip'],
      steps: [
        {
          order: 1,
          title: 'Check AVAudioSession activation',
          action: 'Inspect didActivate callback',
          platform: 'ios',
          targetFileIds: ['ios-callkit-mgr'],
          targetSymbols: ['CallKitCoordinator'],
        },
      ],
      guardrails: [],
      checklist: [],
      relatedNodeIds: [],
      relatedSdkIds: [],
    },
  ],
};

function makeBaseInput(overrides: Partial<OmniSearchInput>): OmniSearchInput {
  return {
    query: '',
    allowTechMode: true,
    isMiniAppOnlyMode: false,
    searchFlowNodes: (text) => [
      makeFlowHit('flow-1', `History ${text}`),
      makeFlowHit('flow-2', `CallKit ${text}`),
      makeFlowHit('flow-3', `AutoDial ${text}`),
      makeFlowHit('flow-4', `Phone ${text}`),
      makeFlowHit('flow-5', `Extra Flow 5 ${text}`),
      makeFlowHit('flow-6', `Extra Flow 6 ${text}`),
      makeFlowHit('flow-7', `Extra Flow 7 ${text}`),
    ],
    miniApps: sampleMiniApps,
    uiComponents: sampleUiComponents,
    sdkRegistry: sampleSdkRegistry,
    codebaseRegistry: sampleCodebaseRegistry,
    ...overrides,
  };
}

describe('parseOmniQuery', () => {
  it('parses scoped prefixes and preserves remaining text', () => {
    expect(parseOmniQuery('@ma autodial')).toEqual({ scope: 'miniapp', text: 'autodial' });
    expect(parseOmniQuery('@ui button')).toEqual({ scope: 'uikit', text: 'button' });
    expect(parseOmniQuery('@sdk phone')).toEqual({ scope: 'sdk', text: 'phone' });
    expect(parseOmniQuery('@code callkit')).toEqual({ scope: 'codebase', text: 'callkit' });
    expect(parseOmniQuery('> theme')).toEqual({ scope: 'command', text: 'theme' });
    expect(parseOmniQuery('history')).toEqual({ scope: 'all', text: 'history' });
  });

  it('handles case-insensitive prefixes and extra whitespace', () => {
    expect(parseOmniQuery('  @MA   Foo  ')).toEqual({ scope: 'miniapp', text: 'Foo' });
    expect(parseOmniQuery('@UI  Card')).toEqual({ scope: 'uikit', text: 'Card' });
    expect(parseOmniQuery('@SDK')).toEqual({ scope: 'sdk', text: '' });
    expect(parseOmniQuery('@Code  CallKit ')).toEqual({ scope: 'codebase', text: 'CallKit' });
    expect(parseOmniQuery('>   export')).toEqual({ scope: 'command', text: 'export' });
  });
});

describe('searchOmniWorkspace', () => {
  it('blocks miniapps, uikit, sdks, and codebase when allowTechMode is false even with explicit prefixes', () => {
    for (const query of ['@ma autodial', '@ui button', '@sdk phone', '@code callkit', 'callkit']) {
      const result = searchOmniWorkspace(
        makeBaseInput({
          query,
          allowTechMode: false,
        }),
      );
      expect(result.miniapps).toEqual([]);
      expect(result.uikit).toEqual([]);
      expect(result.sdks).toEqual([]);
      expect(result.codebase).toEqual([]);
    }

    const flowResult = searchOmniWorkspace(
      makeBaseInput({
        query: 'history',
        allowTechMode: false,
      }),
    );
    expect(flowResult.flows.length).toBeGreaterThan(0);
    expect(flowResult.miniapps).toEqual([]);
    expect(flowResult.uikit).toEqual([]);
    expect(flowResult.sdks).toEqual([]);
    expect(flowResult.codebase).toEqual([]);
  });

  it('allows only miniapps and uikit when allowTechMode is true and isMiniAppOnlyMode is true', () => {
    const searchFlowNodes = vi.fn(() => [makeFlowHit('flow-secret', 'Internal Flow')]);
    const result = searchOmniWorkspace(
      makeBaseInput({
        query: 'auto',
        allowTechMode: true,
        isMiniAppOnlyMode: true,
        searchFlowNodes,
      }),
    );

    expect(searchFlowNodes).not.toHaveBeenCalled();
    expect(result.flows).toEqual([]);
    expect(result.sdks).toEqual([]);
    expect(result.codebase).toEqual([]);
    expect(result.miniapps.length).toBeGreaterThan(0);

    const scopedSdk = searchOmniWorkspace(
      makeBaseInput({
        query: '@sdk phone',
        allowTechMode: true,
        isMiniAppOnlyMode: true,
      }),
    );
    expect(scopedSdk.sdks).toEqual([]);
    expect(scopedSdk.flows).toEqual([]);
    expect(scopedSdk.codebase).toEqual([]);

    const scopedUi = searchOmniWorkspace(
      makeBaseInput({
        query: '@ui button',
        allowTechMode: true,
        isMiniAppOnlyMode: true,
      }),
    );
    expect(scopedUi.uikit.length).toBeGreaterThan(0);
    expect(scopedUi.sdks).toEqual([]);
    expect(scopedUi.codebase).toEqual([]);
  });

  it('ranks exact (100) > prefix (70) > substring (40) and caps each group at perGroupLimit (default 6)', () => {
    const uiRes = searchOmniWorkspace(
      makeBaseInput({
        query: '@ui button',
      }),
    );
    expect(uiRes.uikit.map((h) => [h.componentId, h.score])).toEqual([
      ['button', 100],
      ['button-group', 70],
      ['icon-button-legacy', 40],
    ]);

    const maRes = searchOmniWorkspace(
      makeBaseInput({
        query: '@ma auto',
      }),
    );
    expect(maRes.miniapps).toHaveLength(6);

    const allRes = searchOmniWorkspace(
      makeBaseInput({
        query: 'auto',
      }),
    );
    expect(allRes.flows).toHaveLength(6);
    expect(allRes.miniapps).toHaveLength(6);

    const customLimit = searchOmniWorkspace(
      makeBaseInput({
        query: 'auto',
        perGroupLimit: 2,
      }),
    );
    expect(customLimit.flows).toHaveLength(2);
    expect(customLimit.miniapps).toHaveLength(2);
  });

  it('matches codebase files, symbols, and playbooks', () => {
    const fileRes = searchOmniWorkspace(makeBaseInput({ query: '@code CallKitManager.swift' }));
    expect(fileRes.codebase.some((h) => h.matchType === 'file' && h.fileId === 'ios-callkit-mgr' && h.tab === 'files')).toBe(true);

    const symRes = searchOmniWorkspace(makeBaseInput({ query: '@code CallKitCoordinator' }));
    expect(symRes.codebase.some((h) => h.matchType === 'symbol' && h.fileId === 'ios-callkit-mgr' && h.symbolName === 'CallKitCoordinator' && h.score === 100)).toBe(true);

    const pbRes = searchOmniWorkspace(makeBaseInput({ query: '@code pb-fix-callkit-drop' }));
    expect(pbRes.codebase.some((h) => h.matchType === 'playbook' && h.playbookId === 'pb-fix-callkit-drop' && h.tab === 'playbooks' && h.score === 100)).toBe(true);
  });

  it('matches SDK packages by id/name/description and releases by version', () => {
    const pkgRes = searchOmniWorkspace(makeBaseInput({ query: '@sdk VBotPhone' }));
    expect(pkgRes.sdks.some((h) => h.matchType === 'package' && h.sdkId === 'vbot-phone-ios')).toBe(true);

    const descRes = searchOmniWorkspace(makeBaseInput({ query: '@sdk embedded mini apps' }));
    expect(descRes.sdks.some((h) => h.matchType === 'package' && h.sdkId === 'vbot-miniapp-web')).toBe(true);

    const relRes = searchOmniWorkspace(makeBaseInput({ query: '@sdk 2.3.1' }));
    expect(relRes.sdks.some((h) => h.matchType === 'release' && h.sdkId === 'vbot-phone-ios' && h.version === '2.3.1' && h.score === 100)).toBe(true);
  });

  it('returns empty arrays for command scope and blank unscoped query', () => {
    const cmdRes = searchOmniWorkspace(makeBaseInput({ query: '> theme' }));
    expect(cmdRes.scope).toBe('command');
    expect(cmdRes.flows).toEqual([]);
    expect(cmdRes.miniapps).toEqual([]);
    expect(cmdRes.uikit).toEqual([]);
    expect(cmdRes.sdks).toEqual([]);
    expect(cmdRes.codebase).toEqual([]);

    const blankRes = searchOmniWorkspace(makeBaseInput({ query: '   ' }));
    expect(blankRes.flows).toEqual([]);
    expect(blankRes.miniapps).toEqual([]);
    expect(blankRes.uikit).toEqual([]);
    expect(blankRes.sdks).toEqual([]);
    expect(blankRes.codebase).toEqual([]);
  });
});
