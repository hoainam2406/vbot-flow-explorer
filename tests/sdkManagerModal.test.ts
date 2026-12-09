// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SdkManagerModal from '../src/components/SdkManagerModal.vue';
import type { SdkRegistryFile } from '../src/data/sdkSchema';

function buildFixtureRegistry(): SdkRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt: '2026-12-01',
    sdks: [
      {
        id: 'call-ios-public',
        group: 'call',
        visibility: 'public',
        platform: 'ios',
        role: 'voip_core',
        name: 'VBotPhoneSDK iOS (Public)',
        packageName: 'VBotPhoneSDKiOS-Public',
        distribution: 'cocoapods_git',
        lifecycleStatus: 'active',
        currentVersion: '1.1.11',
        publishedVersion: '1.1.10',
        minSupportedVersion: '1.1.8',
        minOsVersion: 'iOS 12.0+',
        owner: 'Mobile iOS Team',
        summary: 'Lõi VoIP Call iOS Public',
        coreDependencies: ['PJSIP', 'CallKit'],
        relatedNodeIds: ['call-incoming'],
        releases: [
          {
            version: '1.1.10',
            releaseDate: '2026-09-11',
            channel: 'stable',
            status: 'recommended',
            summary: 'Bản publish 1.1.10',
            highlights: ['SIP 417/419'],
            fixes: [],
            breakingChanges: ['Loại bỏ LinphoneAPI'],
            migrationNotes: 'Chuyển sang VBotPhoneSDK',
          },
          {
            version: '1.1.11',
            releaseDate: '2026-10-07',
            channel: 'rc',
            status: 'supported',
            summary: 'Bản source 1.1.11',
            highlights: ['Fix end call context'],
            fixes: [],
            breakingChanges: [],
          },
        ],
        flows: [
          {
            id: 'ios-incoming-flow',
            title: 'Cuộc gọi đến PushKit + CallKit',
            category: 'incoming',
            trigger: 'Nhận PushKit VoIP từ APNs',
            summary: 'Báo CallKit incoming trước khi SIP REGISTER/INVITE hoàn tất.',
            steps: [
              {
                order: 1,
                title: 'Reset cờ bypass micro',
                layer: 'VBotSIPRuntimePatcher',
                method: 'patchStartIncomingCall()',
                detail: 'Đặt lại cờ bypass mic và tăng generation chống endCall trễ.',
                guardCondition: 'Kiểm tra generation hiện tại trước khi kết thúc',
                codeRef: 'VBot-iOS/TelephoneSDK/TelephoneManager.swift:42',
                symbolQuery: 'patchStartIncomingCall',
              },
            ],
            apiMethods: ['startIncomingCall(payload:)'],
            callbacks: ['callDidAccept(uuid:)'],
            guards: ['Generation match guard'],
            edgeCases: ['PushKit timeout nếu không báo CallKit kịp'],
            codeRefs: ['VBot-iOS/TelephoneSDK/TelephoneManager.swift:42'],
          },
          {
            id: 'ios-dtmf-flow',
            title: 'Gửi DTMF RFC2833',
            category: 'dtmf_transfer',
            trigger: 'Người dùng bấm phím số trên bàn phím cuộc gọi',
            summary: 'Gửi tín hiệu DTMF qua luồng RTP PJSIP.',
            steps: [
              {
                order: 1,
                title: 'Gọi pjsua_call_dial_dtmf',
                layer: 'TelephoneSDK',
                method: 'sendDTMF(_:)',
                detail: 'Gửi ký tự DTMF khi call state là CONFIRMED.',
              },
            ],
            apiMethods: ['sendDTMF(_:)'],
            callbacks: [],
            guards: ['Call must be CONFIRMED'],
            edgeCases: [],
            codeRefs: [],
          },
        ],
        versionSnapshots: [
          {
            id: 'snap-legacy',
            version: '1.0.x',
            label: 'Legacy Linphone',
            era: 'legacy',
            releaseDate: '2025-12-01',
            engine: 'Linphone SDK',
            summary: 'Kiến trúc cũ dựa trên Linphone core.',
            architectureNotes: ['Khó hot-patch CallKit audio route'],
            flowSpecs: {
              'ios-incoming-flow': {
                status: 'partial',
                mechanism: 'LinphoneCore incoming ring + CallKit wrapper rời',
                steps: ['APNs -> LinphoneCore -> CallKit'],
                methods: ['LinphoneManager.acceptCall'],
                guards: [],
                limitations: ['Dễ bị lỗi kẹt mute khi đổi route Bluetooth'],
                codeRefs: [],
              },
              'ios-dtmf-flow': {
                status: 'supported',
                mechanism: 'Gửi DTMF trực tiếp qua RTP engine',
                steps: ['sendDTMF -> engine'],
                methods: ['sendDTMF'],
                guards: ['Call must be CONFIRMED'],
                limitations: [],
                codeRefs: [],
              },
            },
          },
          {
            id: 'snap-previous',
            version: '1.1.10',
            label: 'PJSIP Base 1.1.10',
            era: 'previous',
            releaseDate: '2026-09-11',
            engine: 'PJSIP 2.x',
            summary: 'Bản PJSIP nền trước khi thêm runtime patcher.',
            architectureNotes: ['Đã chuyển sang PJSIP nhưng chưa có runtime patcher'],
            flowSpecs: {
              'ios-incoming-flow': {
                status: 'partial',
                mechanism: 'Gọi trực tiếp TelephoneSDK.startIncomingCall',
                steps: ['PushKit -> TelephoneSDK -> CallKit'],
                methods: ['startIncomingCall(payload:)'],
                guards: [],
                limitations: ['Dính trạng thái bypass mic từ cuộc gọi trước'],
                codeRefs: [],
              },
              'ios-dtmf-flow': {
                status: 'supported',
                mechanism: 'Gửi DTMF trực tiếp qua RTP engine',
                steps: ['sendDTMF -> engine'],
                methods: ['sendDTMF'],
                guards: ['Call must be CONFIRMED'],
                limitations: [],
                codeRefs: [],
              },
            },
          },
          {
            id: 'snap-current',
            version: '1.1.11',
            label: 'Host SDK Hiện tại (PJSIP + Runtime Patcher)',
            era: 'current',
            releaseDate: '2026-10-07',
            engine: 'PJSIP 2.x + VBotSIPRuntimePatcher',
            summary: 'Bổ sung VBotSIPRuntimePatcher bảo vệ audio route và generation.',
            architectureNotes: ['Chống endCall trễ bằng callAttemptGeneration'],
            flowSpecs: {
              'ios-incoming-flow': {
                status: 'supported',
                mechanism: 'VBotSIPRuntimePatcher bọc trước startIncomingCall + CallKit',
                steps: ['Reset bypass mic -> Bump generation -> CallKit'],
                methods: ['patchStartIncomingCall()', 'startIncomingCall(payload:)'],
                guards: ['Generation match guard'],
                limitations: [],
                codeRefs: ['VBot-iOS/TelephoneSDK/TelephoneManager.swift:42'],
              },
              'ios-dtmf-flow': {
                status: 'supported',
                mechanism: 'Gửi DTMF trực tiếp qua RTP engine',
                steps: ['sendDTMF -> engine'],
                methods: ['sendDTMF'],
                guards: ['Call must be CONFIRMED'],
                limitations: [],
                codeRefs: [],
              },
            },
          },
        ],
        capabilities: [
          {
            id: 'cap-incoming-callkit',
            title: 'Nhận cuộc gọi đến qua PushKit & CallKit',
            domain: 'call_core',
            status: 'patched',
            plainSummary: 'Đánh thức app khi có cuộc gọi đến và bật CallKit hệ thống.',
            howToUse: 'Gọi startIncomingCall(payload:) khi nhận PushKit.',
            apiCalls: ['startIncomingCall(payload:)'],
            events: ['callDidAccept(uuid:)'],
            hostUsageRefs: ['VBot-iOS/TelephoneSDK/TelephoneManager.swift:42'],
            knownLimits: ['Đang vá cờ bypass mic khi chuyển sang gọi thường'],
            linkedFlowIds: ['ios-incoming-flow'],
          },
        ],
        mergeDecisions: [],
      },
      {
        id: 'miniapp-web',
        group: 'miniapp',
        visibility: 'private',
        platform: 'web',
        role: 'miniapp_client',
        name: 'VBot Mini App Web SDK',
        packageName: '@vbotma/sdk',
        distribution: 'cloudflare_tgz',
        lifecycleStatus: 'active',
        currentVersion: '1.3.3',
        publishedVersion: '1.3.3',
        minSupportedVersion: '1.2.4',
        minOsVersion: 'WebView iOS 15+',
        owner: 'Mini App Team',
        summary: 'SDK giao tiếp Mini App',
        coreDependencies: ['VbMABridge.post'],
        relatedNodeIds: ['mod-miniapp-hub'],
        releases: [
          {
            version: '1.3.3',
            releaseDate: '2026-09-25',
            channel: 'stable',
            status: 'recommended',
            summary: 'Hỗ trợ createRequestId',
            highlights: ['createRequestId'],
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
    compatibilityMatrix: [
      {
        id: 'compat-ios-3-2-4',
        hostRelease: 'VBot-iOS 3.2.4',
        branch: 'Nam-dev',
        status: 'verified',
        callIosVersion: 'TelephoneSDK 1.1.11',
        callAndroidVersion: '-',
        miniAppHostIosVersion: 'VbMaSDKPod 0.1.0',
        miniAppHostAndroidVersion: '-',
        miniAppWebSdkRange: '1.3.2 - 1.3.3 (.tgz)',
        minIosOs: 'iOS 15.6+',
        minAndroidApi: '-',
        notes: 'Đã kiểm duyệt',
      },
    ],
  };
}

describe('SdkManagerModal', () => {
  it('renders drift badge, updates detail panel when switching group filter, and switches tabs', async () => {
    const wrapper = mount(SdkManagerModal, {
      props: {
        open: true,
        registry: buildFixtureRegistry(),
        activeBranchId: 'Nam-dev',
      },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('SDK Call theo hệ điều hành');
    expect(wrapper.text()).toContain('SDK giao tiếp Mini App');
    expect(wrapper.text()).toContain('Source ≠ Publish');

    // Switch catalog filter to SDK Mini App — detail panel must automatically switch off call-ios-public
    const miniAppFilterBtn = wrapper
      .findAll('button')
      .find((b) => b.text().trim() === 'SDK Mini App');
    expect(miniAppFilterBtn).toBeDefined();
    await miniAppFilterBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).not.toContain('Lõi VoIP Call iOS Public');
    expect(wrapper.text()).toContain('SDK giao tiếp Mini App');

    // Reset filter to Tất cả and switch to Release & Breaking tab
    const allFilterBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Tất cả ('));
    await allFilterBtn!.trigger('click');
    await flushPromises();

    const releaseTabBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Release & Breaking'));
    expect(releaseTabBtn).toBeDefined();
    await releaseTabBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Bản source 1.1.11');
    expect(wrapper.text()).toContain('Bản publish 1.1.10');

    const breakingCheckbox = wrapper.get('input[type="checkbox"]');
    await breakingCheckbox.setValue(true);
    await flushPromises();

    expect(wrapper.text()).not.toContain('Bản source 1.1.11');
    expect(wrapper.text()).toContain('Loại bỏ LinphoneAPI');

    // Switch to Compatibility Matrix tab
    const matrixTabBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Ma trận tương thích'));
    expect(matrixTabBtn).toBeDefined();
    await matrixTabBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('VBot-iOS 3.2.4');
    expect(wrapper.text()).toContain('1.3.2 - 1.3.3 (.tgz)');
  });

  it('targets releaseSdkFilter SDK when clicking Thêm Release on Release tab', async () => {
    const wrapper = mount(SdkManagerModal, {
      props: {
        open: true,
        registry: buildFixtureRegistry(),
        activeBranchId: 'Nam-dev',
      },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });
    await flushPromises();

    const releaseTabBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Release & Breaking'));
    await releaseTabBtn!.trigger('click');
    await flushPromises();

    // Select miniapp-web in releaseSdkFilter even though call-ios-public was selected in catalog
    const selects = wrapper.findAll('select');
    await selects[0].setValue('miniapp-web');
    await flushPromises();

    const addRelBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Thêm Release'));
    expect(addRelBtn).toBeDefined();
    await addRelBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('VBot Mini App Web SDK');

    const versionInput = wrapper.get('input[placeholder="vd: 2.2.0"]');
    await versionInput.setValue('1.3.4');
    const textareas = wrapper.findAll('textarea');
    await textareas[0].setValue('Bản phát hành thử nghiệm mới');

    await wrapper.get('form').trigger('submit.prevent');
    await flushPromises();

    const emitted = wrapper.emitted('update:registry');
    expect(emitted).toHaveLength(1);
    const updated = emitted![0][0] as SdkRegistryFile;
    const webSdk = updated.sdks.find((s) => s.id === 'miniapp-web');
    expect(webSdk?.currentVersion).toBe('1.3.4');
    expect(webSdk?.releases[0].version).toBe('1.3.4');
  });

  it('switches to Luồng & Logic detail sub-tab and emits openSourcePeek from step codeRef', async () => {
    const wrapper = mount(SdkManagerModal, {
      props: {
        open: true,
        registry: buildFixtureRegistry(),
        activeBranchId: 'Nam-dev',
      },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });
    await flushPromises();

    const flowsSubTabBtn = wrapper
      .findAll('button[role="tab"]')
      .find((b) => b.text().includes('Luồng & Logic'));
    expect(flowsSubTabBtn).toBeDefined();
    await flowsSubTabBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.emitted('update:detailTab')?.at(-1)).toEqual(['flows']);
    expect(wrapper.text()).toContain('Cuộc gọi đến PushKit + CallKit');
    expect(wrapper.text()).toContain('patchStartIncomingCall()');

    const peekBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('TelephoneManager.swift:42'));
    expect(peekBtn).toBeDefined();
    await peekBtn!.trigger('click');

    const peekEmitted = wrapper.emitted('openSourcePeek');
    expect(peekEmitted).toHaveLength(1);
    expect(peekEmitted![0][0]).toMatchObject({
      iosRef: 'VBot-iOS/TelephoneSDK/TelephoneManager.swift:42',
    });
  });

  it('switches to So sánh bản SDK sub-tab, applies Legacy Linphone preset, and filters changed flows', async () => {
    const wrapper = mount(SdkManagerModal, {
      props: {
        open: true,
        registry: buildFixtureRegistry(),
        activeBranchId: 'Nam-dev',
      },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });
    await flushPromises();

    const compareSubTabBtn = wrapper
      .findAll('button[role="tab"]')
      .find((b) => b.text().includes('So sánh bản SDK'));
    expect(compareSubTabBtn).toBeDefined();
    await compareSubTabBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.emitted('update:detailTab')?.at(-1)).toEqual(['compare']);
    expect(wrapper.text()).toContain('PJSIP Base 1.1.10');
    expect(wrapper.text()).toContain('Host SDK Hiện tại');

    // Preset: Legacy Linphone ↔ Hiện tại
    const legacyPresetBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Legacy Linphone ↔ Hiện tại'));
    expect(legacyPresetBtn).toBeDefined();
    await legacyPresetBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Linphone SDK');
    expect(wrapper.text()).toContain('Cuộc gọi đến PushKit + CallKit');
    expect(wrapper.text()).toContain('Gửi DTMF RFC2833');

    // Toggle "Chỉ hiện luồng có thay đổi" -> unchanged DTMF flow is hidden
    const onlyChangedCheckbox = wrapper
      .findAll('label')
      .find((l) => l.text().includes('Chỉ hiện luồng có thay đổi'))
      ?.find('input[type="checkbox"]');
    expect(onlyChangedCheckbox).toBeDefined();
    await onlyChangedCheckbox!.setValue(true);
    await flushPromises();

    expect(wrapper.text()).toContain('Cuộc gọi đến PushKit + CallKit');
    expect(wrapper.text()).not.toContain('Gửi DTMF RFC2833');
  });

  it('supports collapsing SDK sidebar and toggling fullscreen with Escape priority', async () => {
    const wrapper = mount(SdkManagerModal, {
      props: {
        open: true,
        registry: buildFixtureRegistry(),
        activeBranchId: 'Nam-dev',
      },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });
    await flushPromises();

    // Collapse SDK list via sidebar header button
    const collapseBtn = wrapper.get('button[aria-label="Thu gọn danh sách SDK"]');
    await collapseBtn.trigger('click');
    await flushPromises();

    expect(wrapper.find('button[aria-label="Mở rộng danh sách SDK"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Hiện danh sách SDK');

    // Expand again via detail header toggle button
    const showSidebarBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Hiện danh sách SDK'));
    expect(showSidebarBtn).toBeDefined();
    await showSidebarBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.find('button[aria-label="Thu gọn danh sách SDK"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Ẩn danh sách SDK');

    // Toggle fullscreen
    const fullscreenBtn = wrapper.get('button[aria-label="Mở toàn màn hình"]');
    await fullscreenBtn.trigger('click');
    await flushPromises();

    const section = wrapper.get('section');
    expect(section.classes()).toContain('fixed');
    expect(section.classes()).toContain('inset-0');
    expect(wrapper.find('button[aria-label="Thu nhỏ khỏi toàn màn hình"]').exists()).toBe(true);

    // Pressing Escape exits fullscreen first without closing modal
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();

    expect(wrapper.emitted('update:open')).toBeUndefined();
    expect(wrapper.get('section').classes()).not.toContain('fixed');

    wrapper.unmount();
  });

  it('switches to Chức năng & Cách hoạt động tab and jumps to linked flow on Luồng & Logic tab', async () => {
    const wrapper = mount(SdkManagerModal, {
      props: {
        open: true,
        registry: buildFixtureRegistry(),
        activeBranchId: 'Nam-dev',
      },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });
    await flushPromises();

    const capTabBtn = wrapper
      .findAll('button[role="tab"]')
      .find((b) => b.text().includes('Chức năng & Cách hoạt động'));
    expect(capTabBtn).toBeDefined();
    await capTabBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.emitted('update:detailTab')?.at(-1)).toEqual(['capabilities']);
    expect(wrapper.text()).toContain('Đánh thức app khi có cuộc gọi đến và bật CallKit hệ thống.');
    expect(wrapper.text()).toContain('startIncomingCall(payload:)');

    const jumpFlowBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Xem luồng: Cuộc gọi đến PushKit + CallKit'));
    expect(jumpFlowBtn).toBeDefined();
    await jumpFlowBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.emitted('update:detailTab')?.at(-1)).toEqual(['flows']);
    expect(wrapper.text()).toContain('patchStartIncomingCall()');
  });

  it('saves Merge Decision strategy directly from So sánh bản SDK comparison cards', async () => {
    const wrapper = mount(SdkManagerModal, {
      props: {
        open: true,
        registry: buildFixtureRegistry(),
        activeBranchId: 'Nam-dev',
      },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });
    await flushPromises();

    const compareSubTabBtn = wrapper
      .findAll('button[role="tab"]')
      .find((b) => b.text().includes('So sánh bản SDK'));
    expect(compareSubTabBtn).toBeDefined();
    await compareSubTabBtn!.trigger('click');
    await flushPromises();

    const keepBaseBtn = wrapper
      .findAll('button')
      .find((b) => b.text().trim() === 'Giữ bản cũ');
    expect(keepBaseBtn).toBeDefined();
    await keepBaseBtn!.trigger('click');
    await flushPromises();

    const emitted = wrapper.emitted('update:registry');
    expect(emitted).toHaveLength(1);
    const updated = emitted![0][0] as SdkRegistryFile;
    const iosSdk = updated.sdks.find((s) => s.id === 'call-ios-public');
    expect(iosSdk?.mergeDecisions).toHaveLength(1);
    expect(iosSdk?.mergeDecisions[0]).toMatchObject({
      flowId: 'ios-incoming-flow',
      strategy: 'keep_base',
    });
  });

  it('renders SdkArchitectureDiagram inside Chức năng & Cách hoạt động and switches scenarios / filters domains', async () => {
    const reg = buildFixtureRegistry();
    reg.sdks[0] = {
      ...reg.sdks[0],
      id: 'call-ios-host',
      name: 'TelephoneSDK (VBot-iOS Host)',
    };

    const wrapper = mount(SdkManagerModal, {
      props: {
        open: true,
        registry: reg,
        activeBranchId: 'Nam-dev',
      },
      global: {
        stubs: {
          Teleport: true,
        },
      },
    });
    await flushPromises();

    const capTabBtn = wrapper
      .findAll('button[role="tab"]')
      .find((b) => b.text().includes('Chức năng & Cách hoạt động'));
    await capTabBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Sơ đồ tổng quan: TelephoneSDK (VBot-iOS) đứng ở đâu?');
    expect(wrapper.text()).toContain('Bản 0.0.1 (Ổn định cũ)');

    const listenScenarioBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Giám sát 1# (Không bật Mic)'));
    expect(listenScenarioBtn).toBeDefined();
    await listenScenarioBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Mini App gửi lệnh gọi đầu số prefix 1#');

    // Click layer 2 (domainFilter = call_core) -> keeps cap-incoming-callkit visible
    const coreLayerBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Lớp 2: VBotPhoneSDK 1.1.11'));
    expect(coreLayerBtn).toBeDefined();
    await coreLayerBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Đang lọc');
    expect(wrapper.text()).toContain('Nhận cuộc gọi đến qua PushKit & CallKit');

    // Click "Mở bảng So sánh & Gộp" jumps to compare tab
    const openCompareBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Mở bảng So sánh & Gộp'));
    expect(openCompareBtn).toBeDefined();
    await openCompareBtn!.trigger('click');
    await flushPromises();

    expect(wrapper.emitted('update:detailTab')?.at(-1)).toEqual(['compare']);
  });
});
