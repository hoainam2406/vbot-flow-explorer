import { describe, expect, it } from 'vitest';
import {
  buildFlowEndpointIndex,
  redactSnippetSecrets,
  scanHostApis,
  stripCommentsPreservingLines,
} from '../src/core/hostApiScanner';
import type { MergedFlowDataset } from '../src/data/schema';

describe('hostApiScanner', () => {
  it('strips comments while preserving 1-to-1 line count, nested blocks, multiline strings, and URL strings', () => {
    const src = [
      'let url = "https://example.com/api/not-a-comment"',
      'let escaped = "hello \\" // still string"',
      'let multi = """',
      '// inside triple quote',
      '/* also inside triple quote */',
      '"""',
      'let raw = #"https://example.com // raw"#',
      '/* outer /* nested */ still comment',
      '   still commented */ let after = true',
      '// line comment call()',
    ].join('\n');

    const { activeLines, commentedLines } = stripCommentsPreservingLines(src);
    expect(activeLines).toHaveLength(10);
    expect(commentedLines).toHaveLength(10);
    expect(activeLines[0]).toContain('https://example.com/api/not-a-comment');
    expect(activeLines[1]).toContain('hello \\" // still string');
    expect(activeLines[3]).toContain('// inside triple quote');
    expect(activeLines[6]).toContain('raw');
    expect(activeLines[7]).not.toContain('outer');
    expect(commentedLines[7]).toContain('outer');
    expect(activeLines[8]).toContain('let after = true');
    expect(activeLines[8]).not.toContain('still commented');
    expect(commentedLines[9]).toContain('call()');
    expect(activeLines[9]).not.toContain('call()');
  });

  it('redacts secrets and truncates snippets to 200 chars', () => {
    const masked = redactSnippetSecrets(
      'let h = "Bearer eyJhbGciOiJIUzI1NiJ9.payload12345.sig" password="mySecretPassword" client_secret = "abcdef123456"',
    );
    expect(masked).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(masked).not.toContain('mySecretPassword');
    expect(masked).not.toContain('abcdef123456');
    expect(masked).toContain('[REDACTED]');

    const longStr = 'a'.repeat(300);
    expect(redactSnippetSecrets(longStr).length).toBeLessThanOrEqual(200);
  });

  it('scans iOS active, upload, AF.request, BaseService-prefixed, and commented-out declarations accurately', () => {
    const registry = scanHostApis({
      branchId: 'Nam-dev',
      mode: 'git_ref',
      iosRef: 'Nam-dev',
      iosCommit: 'ec029919abcdef12',
      iosFiles: [
        {
          path: 'VBot/Service/API/Endpoints/APIService+Config.swift',
          content: [
            'extension APIService {',
            '  static func postChangeLanguage(uid: String) {',
            '    sendRequest(.post, path: "/api/User/ChangeLanguage", parameters: [:])',
            '  }',
            '  static func getStatusPackage(uid: String) {',
            '    BaseService.sendRequest(.get, path: "/api/Package/getStatusPackageOfUser", parameters: [:])',
            '  }',
            '//  static func postCreateConfigCall() {',
            '//    sendRequest(-.post, path: "/api/Shop/CreateConfigCall", parameters: [:])',
            '//  }',
            '  /* static func oldBlockApi() {',
            '    sendRequest(.delete, path: "/api/Shop/DeleteBlock", parameters: [:])',
            '  } */',
            '  static func getItem(id: String) {',
            '    sendRequest(.get, path: "/api/Item/\\(String(describing: id))", parameters: [:])',
            '  }',
            '  static func dupName() {',
            '    sendRequest(.get, path: "/api/Dup/One", parameters: [:])',
            '  }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/Service/API/Endpoints/APIService+Upload.swift',
          content: [
            'extension APIService {',
            '  static func postUploadAvatar(uid: String) {',
            '    sendUploadRequestt(path: "/api/User/UploadAvatar", formdata: fd)',
            '  }',
            '  static func dupName() {',
            '    sendRequest(.get, path: "/api/Dup/Two", parameters: [:])',
            '  }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/Service/API/Endpoints/APIService+TwoFactor.swift',
          content: [
            'extension APIService {',
            '  static func verifyTwoFactorLogin() {',
            '    let fullUrl = cleanBase + "/api/two-factor-auth/verify-login"',
            '    AF.request(fullUrl, method: .post)',
            '  }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/Service/BaseService.swift',
          content: [
            'class BaseService {',
            '  class func sendRequest(_ method: HTTPMethod, path: String) {}',
            '  class func refreshToken() {',
            '    let path = "/api/User/refreshToken"',
            '    sendRequest(.post, path: path)',
            '  }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/Service/VPMRoleService.swift',
          content: 'let allow = ["/api/Should/BeIgnored"]',
        },
        {
          path: 'VBot/Service/Automation/ModuleTokenScopeHelper.swift',
          content: 'let allow = ["/api/Should/BeIgnored2"]',
        },
        {
          path: 'VBot/Service/UserDefaults+Constant.swift',
          content: 'let k = "/api/Should/BeIgnored3"',
        },
        {
          path: 'VBot/Controller/LanguageViewController.swift',
          content: [
            'class LanguageViewController {',
            '  func change() {',
            '    APIService.postChangeLanguage(uid: "1")',
            '    APIService.getItem { res in print(res) }',
            '    // APIService.getStatusPackage(uid: "1")',
            '  }',
            '}',
          ].join('\n'),
        },
      ],
      androidFiles: [],
    });

    const byId = new Map(registry.entries.map((e) => [e.id.toLowerCase(), e]));

    expect(byId.has('get /api/should/beignored')).toBe(false);
    expect(byId.has('post /api/should/beignored')).toBe(false);
    expect(byId.get('post /api/user/changelanguage')?.ios?.detectedStatus).toBe('active');
    expect(byId.get('get /api/package/getstatuspackageofuser')?.ios?.detectedStatus).toBe('unused');
    expect(byId.get('get /api/package/getstatuspackageofuser')?.ios?.commentedCallerCount).toBe(1);
    expect(byId.get('post /api/shop/createconfigcall')?.ios?.detectedStatus).toBe('commented_out');
    expect(byId.get('post /api/shop/createconfigcall')?.ios?.declarations[0].line).toBe(8);
    expect(byId.get('delete /api/shop/deleteblock')?.ios?.detectedStatus).toBe('commented_out');
    expect(byId.get('post /api/user/uploadavatar')?.method).toBe('POST');
    expect(byId.get('post /api/two-factor-auth/verify-login')?.ios).toBeDefined();
    expect(byId.get('get /api/item/{param}')?.ios?.detectedStatus).toBe('active');
    expect(byId.get('get /api/dup/one')?.ios?.ambiguousSymbol).toBe(true);
    expect(byId.get('get /api/dup/two')?.ios?.ambiguousSymbol).toBe(true);
    expect(byId.get('post /api/user/refreshtoken')?.ios).toBeDefined();
  });

  it('scans Android Retrofit annotations, merges with iOS using Android casing, detects ambiguous symbols and caps callers to 20', () => {
    const callerLines = Array.from(
      { length: 25 },
      (_, i) => `  fun c${i}() { api.fetchMany() }`,
    ).join('\n');

    const registry = scanHostApis({
      branchId: 'Nam-dev',
      mode: 'git_ref',
      iosFiles: [
        {
          path: 'VBot/Service/API/Endpoints/APIService+Items.swift',
          content: [
            'extension APIService {',
            '  static func getItem(id: String) {',
            '    sendRequest(.get, path: "/api/item/\\(id)", parameters: nil)',
            '  }',
            '}',
          ].join('\n'),
        },
      ],
      androidFiles: [
        {
          path: 'app/src/main/java/com/vpmedia/vbot/domain/api/ItemApiService.kt',
          content: [
            'interface ItemApiService {',
            '  @GET("api/Item/{itemId}")',
            '  fun getItem(@Path("itemId") id: String): Call<Unit>',
            '  @Multipart',
            '  @POST("api/Item/Upload")',
            '  fun uploadItem(): Call<Unit>',
            '  @HTTP(',
            '    method = "DELETE",',
            '    path = "api/Item/Remove"',
            '  )',
            '  fun deleteShared(): Call<Unit>',
            '  // @GET("api/Item/Commented")',
            '  // fun commentedApi(): Call<Unit>',
            '  @GET("api/Item/Many")',
            '  fun fetchMany(): Call<Unit>',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/domain/api/OtherApiService.kt',
          content: [
            'interface OtherApiService {',
            '  @DELETE("api/Other/Remove")',
            '  fun deleteShared(): Call<Unit>',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/ItemActivity.kt',
          content: `class ItemActivity {\n${callerLines}\n  fun load() { api.getItem("1") }\n}`,
        },
      ],
    });

    const byKey = new Map(registry.entries.map((e) => [e.id.toLowerCase(), e]));
    const mergedItem = byKey.get('get /api/item/{param}')!;
    expect(mergedItem.path).toBe('/api/Item/{param}');
    expect(mergedItem.ios).toBeDefined();
    expect(mergedItem.android?.detectedStatus).toBe('active');
    expect(byKey.get('post /api/item/upload')?.android).toBeDefined();
    expect(byKey.get('delete /api/item/remove')?.android?.ambiguousSymbol).toBe(true);
    expect(byKey.get('delete /api/other/remove')?.android?.ambiguousSymbol).toBe(true);
    expect(byKey.get('get /api/item/commented')?.android?.detectedStatus).toBe('commented_out');

    const many = byKey.get('get /api/item/many')!;
    expect(many.android?.callerCount).toBe(25);
    expect(many.android?.callers).toHaveLength(20);
  });

  it('computes single-hop informational isDeadWrapper accurately', () => {
    const registry = scanHostApis({
      branchId: 'Nam-dev',
      mode: 'git_ref',
      iosFiles: [],
      androidFiles: [
        {
          path: 'app/src/main/java/com/vpmedia/vbot/domain/api/DeadApiService.kt',
          content: [
            'interface DeadApiService {',
            '  @GET("api/Dead/One")',
            '  fun callDead(): Call<Unit>',
            '  @GET("api/Live/One")',
            '  fun callLive(): Call<Unit>',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/domain/DeadRepository.kt',
          content: [
            'class DeadRepository {',
            '  fun wrapDead() {',
            '    api.callDead()',
            '  }',
            '  fun wrapLive() {',
            '    api.callLive()',
            '  }',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/MainActivity.kt',
          content: 'class MainActivity { fun go() { repo.wrapLive() } }',
        },
      ],
    });

    const byKey = new Map(registry.entries.map((e) => [e.id.toLowerCase(), e]));
    expect(byKey.get('get /api/dead/one')?.android?.isDeadWrapper).toBe(true);
    expect(byKey.get('get /api/live/one')?.android?.isDeadWrapper).toBeFalsy();
  });

  it('builds a cycle-safe flow endpoint index including method-less tokens and byPlatform', () => {
    const dataset = {
      app: { id: 'vbot', name: 'VBot', version: '1.0' },
      rootNode: { id: 'root', label: 'Root', kind: 'root', audience: 'all' },
      branches: [{ id: 'b1', label: 'Branch 1', kind: 'module', audience: 'all' }],
      branchEdges: [],
      subtreesByParentId: {
        b1: {
          title: 'Sub',
          layoutHint: 'flow',
          direction: 'LR',
          entryNodeIds: ['n1'],
          nodes: [
            {
              id: 'n1',
              label: 'N1',
              kind: 'action',
              audience: 'all',
              techDetail: {
                apisOrEvents: ['POST /api/User/ChangeLanguage', '/api/Hotline/getAll'],
                byPlatform: {
                  android: {
                    summary: 'a',
                    apisOrEvents: ['GET api/Package/getPackageOfUser'],
                  },
                },
              },
            },
          ],
          edges: [],
        },
        n1: {
          title: 'Cycle',
          layoutHint: 'flow',
          direction: 'LR',
          entryNodeIds: ['b1'],
          nodes: [],
          edges: [],
        },
      },
    } as unknown as MergedFlowDataset;

    const idx = buildFlowEndpointIndex(dataset);
    expect(idx.get('POST /api/user/changelanguage')).toEqual(['n1']);
    expect(idx.get('* /api/hotline/getall')).toEqual(['n1']);
    expect(idx.get('GET /api/package/getpackageofuser')).toEqual(['n1']);
  });

  it('computes multi-hop Android reachability ignoring stale imports and string literals', () => {
    const registry = scanHostApis({
      branchId: 'Nam-dev',
      mode: 'git_ref',
      iosFiles: [],
      androidFiles: [
        {
          path: 'app/src/main/java/com/vpmedia/vbot/domain/api/ChainApiService.kt',
          content: [
            'interface ChainApiService {',
            '  @GET("api/Chain/Live")',
            '  fun getLive(): Call<Unit>',
            '  @GET("api/Chain/Dead")',
            '  fun getDead(): Call<Unit>',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/SplashActivity.kt',
          content: 'class SplashActivity : BaseActivity() { fun go() { MainActivity() } }',
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/MainActivity.kt',
          content: [
            'package com.vpmedia.vbot.ui',
            'import com.vpmedia.vbot.ui.DeadScreenActivity',
            'class MainActivity : BaseActivity() {',
            '  fun go() {',
            '    Log.d("TAG", "DeadScreenActivity")',
            '    val vm = ViewModelProvider(this)[HomeViewModel::class.java]',
            '    vm.load()',
            '  }',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/HomeViewModel.kt',
          content: 'class HomeViewModel { fun load() { api.getLive() } }',
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/DeadScreenActivity.kt',
          content: 'class DeadScreenActivity : BaseActivity() { fun open() { DeadChildActivity() } }',
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/DeadChildActivity.kt',
          content:
            'class DeadChildActivity : BaseActivity() { fun open() { DeadViewModel().fetch() } }',
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/DeadViewModel.kt',
          content: 'class DeadViewModel { fun fetch() { api.getDead() } }',
        },
      ],
    });

    const byKey = new Map(registry.entries.map((e) => [e.id.toLowerCase(), e]));
    expect(byKey.get('get /api/chain/live')?.android?.reachability).toBe('reachable');
    expect(byKey.get('get /api/chain/dead')?.android?.detectedStatus).toBe('active');
    expect(byKey.get('get /api/chain/dead')?.android?.reachability).toBe('unreachable_chain');
    expect(byKey.get('get /api/chain/dead')?.android?.unreachableReason).toContain(
      'DeadViewModel.kt',
    );
  });

  it('propagates iOS Swift extension AppDelegate reachability and skips reachability when no seeds exist', () => {
    const withSeed = scanHostApis({
      branchId: 'Nam-dev',
      mode: 'git_ref',
      iosFiles: [
        {
          path: 'VBot/Service/API/Endpoints/APIService+VoIP.swift',
          content: [
            'extension APIService {',
            '  static func registerPush() { sendRequest(.post, path: "/api/Push/Register", parameters: [:]) }',
            '  static func unusedLegacy() { sendRequest(.get, path: "/api/Legacy/Dead", parameters: [:]) }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/AppDelegate/AppDelegate.swift',
          content: [
            '@UIApplicationMain',
            'class AppDelegate: UIResponder, UIApplicationDelegate {}',
          ].join('\n'),
        },
        {
          path: 'VBot/AppDelegate/AppDelegate+VoIP.swift',
          content: [
            'extension AppDelegate {',
            '  func setupVoip() { VoipHelper().sync() }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/Service/VoipHelper.swift',
          content: 'class VoipHelper { func sync() { APIService.registerPush() } }',
        },
        {
          path: 'VBot/Controller/OrphanViewController.swift',
          content: 'class OrphanViewController { func go() { APIService.unusedLegacy() } }',
        },
      ],
      androidFiles: [],
    });

    const seedMap = new Map(withSeed.entries.map((e) => [e.id.toLowerCase(), e]));
    expect(seedMap.get('post /api/push/register')?.ios?.reachability).toBe('reachable');
    expect(seedMap.get('get /api/legacy/dead')?.ios?.reachability).toBe('unreachable_chain');
    expect(seedMap.get('get /api/legacy/dead')?.ios?.unreachableReason).toContain(
      'OrphanViewController.swift',
    );

    const noSeed = scanHostApis({
      branchId: 'Nam-dev',
      mode: 'git_ref',
      iosFiles: [
        {
          path: 'VBot/Service/API/Endpoints/APIService+Solo.swift',
          content: [
            'extension APIService {',
            '  static func ping() { sendRequest(.get, path: "/api/Solo/Ping", parameters: [:]) }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/Controller/SomeController.swift',
          content: 'class SomeController { func go() { APIService.ping() } }',
        },
      ],
      androidFiles: [],
    });
    expect(noSeed.entries[0]?.ios?.reachability).toBeUndefined();
  });

  it('tracks lowercase q-prefixed Swift controllers and treats internal APIService callers as unknown', () => {
    const registry = scanHostApis({
      branchId: 'Nam-dev',
      mode: 'git_ref',
      iosFiles: [
        {
          path: 'VBot/Service/API/Endpoints/APIService+Profile.swift',
          content: [
            'extension APIService {',
            '  static func updateProfile() { sendRequest(.post, path: "/api/User/UpdateProfile", parameters: [:]) }',
            '  static func uploadRaw() { sendUploadRequestt(path: "/api/User/UploadRaw", formdata: fd) }',
            '  static func uploadWrapper() { APIService.uploadRaw() }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/AppDelegate/AppDelegate.swift',
          content: [
            '@UIApplicationMain',
            'class AppDelegate: UIResponder, UIApplicationDelegate {',
            '  func open() { let _ = qAccountSecurityViewController() }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/Controller/qAccountSecurityViewController.swift',
          content:
            'class qAccountSecurityViewController { func save() { APIService.updateProfile() } }',
        },
      ],
      androidFiles: [],
    });
    const byKey = new Map(registry.entries.map((e) => [e.id.toLowerCase(), e]));
    expect(byKey.get('post /api/user/updateprofile')?.ios?.reachability).toBe('reachable');
    expect(byKey.get('post /api/user/uploadraw')?.ios?.reachability).toBe('unknown');
  });

  it('extracts unreachable UI screens and ViewModels into deadScreens with accurate kind, lineCount, and attached apiIds', () => {
    const registry = scanHostApis({
      branchId: 'Nam-dev',
      mode: 'git_ref',
      iosFiles: [
        {
          path: 'VBot/Service/API/Endpoints/APIService+Legacy.swift',
          content: [
            'extension APIService {',
            '  static func fetchOldIos() { sendRequest(.get, path: "/api/Old/Ios", parameters: [:]) }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/AppDelegate/AppDelegate.swift',
          content: [
            '@UIApplicationMain',
            'class AppDelegate: UIResponder, UIApplicationDelegate {}',
          ].join('\n'),
        },
        {
          path: 'VBot/Controller/OrphanViewController.swift',
          content: [
            'class OrphanViewController {',
            '  func load() {',
            '    APIService.fetchOldIos()',
            '  }',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/Utils/UnusedHelper.swift',
          content: 'class UnusedHelper { func noop() {} }',
        },
      ],
      androidFiles: [
        {
          path: 'app/src/main/java/com/vpmedia/vbot/domain/api/DeadApiService.kt',
          content: [
            'interface DeadApiService {',
            '  @GET("api/Old/Android")',
            '  fun getOldAndroid(): Call<Unit>',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/MainActivity.kt',
          content: 'class MainActivity : BaseActivity() {}',
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/ui/DeadStoreFragment.kt',
          content: [
            'class DeadStoreFragment : BaseFragment() {',
            '  fun go() {',
            '    DeadStoreViewModel().load()',
            '  }',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/domain/viewmodel/DeadStoreViewModel.kt',
          content: [
            'class DeadStoreViewModel {',
            '  fun load() { api.getOldAndroid() }',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/utils/UnusedFormatUtil.kt',
          content: 'object UnusedFormatUtil { fun f() = "" }',
        },
      ],
    });

    const dead = registry.deadScreens ?? [];
    const byFile = new Map(dead.map((d) => [d.file, d]));
    expect(byFile.get('VBot/Controller/OrphanViewController.swift')).toEqual({
      platform: 'ios',
      file: 'VBot/Controller/OrphanViewController.swift',
      primaryType: 'OrphanViewController',
      kind: 'view_controller',
      lineCount: 5,
      apiIds: ['GET /api/Old/Ios'],
    });
    expect(byFile.get('app/src/main/java/com/vpmedia/vbot/domain/viewmodel/DeadStoreViewModel.kt')).toEqual({
      platform: 'android',
      file: 'app/src/main/java/com/vpmedia/vbot/domain/viewmodel/DeadStoreViewModel.kt',
      primaryType: 'DeadStoreViewModel',
      kind: 'viewmodel',
      lineCount: 3,
      apiIds: ['GET /api/Old/Android'],
    });
    expect(byFile.get('app/src/main/java/com/vpmedia/vbot/ui/DeadStoreFragment.kt')?.kind).toBe(
      'fragment',
    );
    expect(byFile.has('app/src/main/java/com/vpmedia/vbot/ui/MainActivity.kt')).toBe(false);
    expect(byFile.has('VBot/Utils/UnusedHelper.swift')).toBe(false);
    expect(byFile.has('app/src/main/java/com/vpmedia/vbot/utils/UnusedFormatUtil.kt')).toBe(false);
  });
});
