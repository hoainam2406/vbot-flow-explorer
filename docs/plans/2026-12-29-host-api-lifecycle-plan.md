# Host API Lifecycle Management Implementation Plan

> **For Antigravity:** REQUIRED SUB-SKILL: Load `executing-plans` (or `subagent-driven-development` per `task-delivery-workflow`) to implement this plan task-by-task.

**Goal:** Build a branch-aware Host API Lifecycle management sub-tab inside Dev Tools → API Atlas to inspect, scan (read-only Git ref or working tree), triage, export, and create cleanup tasks for active, unused, commented-out, exception, and removed REST APIs across `VBot-iOS` and `VBot-Android`.

**Architecture:** Dedicated per-branch JSON registry (`data/host-apis.json` and `data/branches/Nam-dev-SBSI/host-apis.json`, returning `null` when missing with no silent cross-branch fallback) validated with strict Zod v4 schemas, populated by a pure O(N) static Swift/Kotlin scanner wrapped in hardened read-only Git/FS adapters inside Vite dev middleware and a CLI sync script. Exposed internally via `virtual:host-api-registry` (always `null` in public builds) and rendered inside a lazy-loaded `HostApiLifecyclePanel.vue` sub-tab in `ApiAtlasPanel.vue` with compact delta `localStorage` draft, Undo/Atomic Save, exact-line Source Peek, Flow Node jump, shared `CreateVbotWorkTaskModal` integration, and formula-safe MD/CSV export.

**Tech Stack:** Vue 3 (`<script setup>`), TypeScript (`strict: true`, `noUnusedLocals`, `allowImportingTsExtensions` — use `.ts` suffix on internal imports in `plugins/**/*.ts` and `scripts/**/*.ts`), Zod v4 (`.strict()`), Tailwind CSS v4, Lucide icons, Vite 8, Vitest, Biome (`quoteStyle: 'single'`, `semicolons: 'always'`, `lineWidth: 100`), Node.js `child_process` (`execFile`/`execFileSync` read-only git).

**Design Spec:** [2026-12-29-host-api-lifecycle-design.md](./2026-12-29-host-api-lifecycle-design.md)

---

### Task 1: Host API Schema & Validation

**Files:**
- Create: `src/data/hostApiSchema.ts`
- Test: `tests/hostApiSchema.test.ts`

**Step 1: Write failing tests**
In `tests/hostApiSchema.test.ts`, cover:
- Valid `HostApiRegistryFile` with entries covering all 5 statuses passes `validateHostApiRegistry`.
- Rejects duplicate entry `id` (case-insensitive canonical key).
- Rejects unsafe `declarations[].file` / `callers[].file` (`../`, absolute path, control chars, `.pem`).
- `isSafeHttpUrl` accepts `http://` and `https://`, rejects `javascript:`, `data:`, `vscode://`, `cursor://`, `antigravity-ide://`, control chars, and URLs containing `username`/`password`.
- Rejects invalid `verifiedAt`/`removedAt` dates, invalid `scannedAt` ISO datetime, invalid `iosCommit`/`androidCommit` SHA format, `line < 1`, `callerCount < 0`, `commentedCallerCount < 0`, `callers.length > 20`, `callerCount < callers.length`, `declarations: []`, extra unknown keys (`.strict()`), and invalid `branchId` (`.`, `..`, `.hidden`).
- `canonicalizeHostApiPath` strips query/fragment, strips leading `\(baseUrl)` / `{baseUrl}` before `/api/`, handles nested Swift `\(String(describing: id))` via paren-depth scanner, collapses `//`, strips trailing `/` (preserving root `/`).
- Warns for `keep_exception` without `reason`, unknown `flowNodeIds` when `knownNodeIds` is provided, and potential secret-like strings left in `callers[].snippet`.

**Step 2: Run test to verify failure**
Run: `pnpm test -- tests/hostApiSchema.test.ts`
Expected: FAIL (module not found).

**Step 3: Write minimal implementation**
Create `src/data/hostApiSchema.ts`:
- Reuse `DATE_YMD_RE` and `isSafeCodebaseRelativePath` from `./codebaseSchema.ts`.
- Export `SAFE_HOST_API_BRANCH_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/` + `isSafeHostApiBranchId(id: string): boolean` (regex + `!id.includes('..')`).
- Export `isSafeHttpUrl(raw: string): boolean` (strict `http:`/`https:`, no ASCII control chars, no `username`/`password`).
- Export `canonicalizeHostApiPath(raw: string): string` (paren-depth interpolation normalizer, strip prefix before `/api/`, query/fragment removal, leading `/`, collapse `//`, strip trailing `/`).
- Export `buildHostApiId(method: HostApiHttpMethod, path: string): string`.
- Export `HostApiHttpMethodSchema` (`'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'OTHER'`), `HostApiDetectedStatusSchema`, `HostApiLifecycleStatusSchema`, `HostApiCleanupStageSchema`, `HostApiDomainSchema`, `HostApiDeclarationSchema`, `HostApiCallSiteSchema`, `HostApiPlatformPresenceSchema`, `HostApiTriageSchema`, `HostApiEntrySchema`, `HostApiScanMetaSchema`, `HostApiRegistryFileSchema` — all with `.strict()`, `z.iso.datetime()`, integer & max-length bounds, and `entries.max(2500)`.
- Export `validateHostApiRegistry(raw: unknown, knownNodeIds?: ReadonlySet<string>)` using `Map` for duplicate checks, cross-checking `callerCount >= callers.length`, and returning `{ ok: true; data; warnings } | { ok: false; errors }`.

**Step 4: Run test to verify pass**
Run: `pnpm test -- tests/hostApiSchema.test.ts`
Expected: PASS.

---

### Task 2: Lifecycle Engine, Single-Platform-Safe Merge, Filter, Export & Cleanup Task Draft

**Files:**
- Create: `src/core/hostApiEngine.ts` (note: `buildHostApiCleanupTaskDraft` lives HERE — NOT in `src/core/vbotWorkTemplates.ts`, because `vbotWorkTemplates.ts` is statically imported by public `src/App.vue`!)
- Test: `tests/hostApiEngine.test.ts`

**Step 1: Write failing tests**
In `tests/hostApiEngine.test.ts`, cover:
- `resolveHostApiLifecycleStatus` for all combinations (`overrideStatus: 'removed'`, `'keep_exception'`, neither platform → `removed`, active+unused → `active`, unused+commented → `unused`, commented only → `commented_out`).
- `inferHostApiDomain` for `auth`, `project`, `contact`, `campaign`, `customer`, `hotline`, `shop`, `ticket`, `chat`, `config`, `report`, `analytics`, `system`, `other`.
- `mergeHostApiRegistries(existing, scanned, scannedPlatforms)`:
  - Preserves `triage` across re-scans and keeps `existing.path` casing stability (for brand-new entries, prefers Android casing then iOS).
  - **Single-platform scan safety:** when `scannedPlatforms: { ios: true, android: false }`, Android-only entries and Android presences on shared entries are preserved untouched (NOT marked `removedAt`).
  - When both platforms scanned and entry missing → `ios: undefined, android: undefined`, sets `triage.removedAt`, adds to `vanishedIds`.
  - When previously vanished entry reappears → clears `removedAt`, adds to `reappearedIds`.
  - When manual `overrideStatus: 'removed'` entry reappears → preserves manual override, adds to `reappearedIds`, emits warning.
  - Uses `Map` (immune to `__proto__` / `constructor` keys).
  - Computes `massVanishRatio` accurately (`vanishedIds.length / existingActiveCount`, where `existingActiveCount` counts entries in `existing` present on at least one platform in `scannedPlatforms`).
  - Deterministic sorting by `domain`, `path.toLowerCase()`, `method`.
- `computeHostApiStats` & `filterHostApiEntries` across query, status, domain, platform parity (`both`, `ios_only`, `android_only`, `mismatch`, `unmapped_flow`), per-platform status (`ios_unused`, `android_unused`, `ios_commented`, `android_commented`), cleanupStage.
- `escapeCsvCell` & `exportHostApiCsv`: neutralizes leading `=`, `+`, `-`, `@`, `\t`, `\r`, `|` including after whitespace / `\n` / `\u00A0` / `\uFEFF` BOM; quotes commas, double quotes, newlines (RFC-4180); escapes **every** column; download helper prepends `\uFEFF` UTF-8 BOM.
- `exportHostApiMarkdown`: escapes backticks/HTML brackets in user-supplied `notes`/`reason`/`path`.
- `buildHostApiCleanupTaskDraft`: returns `itemKey: \`host-api:${entry.id}\``, accepts `fallbackUrl?: string`, includes method/path/declarations/callers/`isDeadWrapper`/`ambiguousSymbol`/`commented_out` context.

**Step 2: Run test to verify failure**
Run: `pnpm test -- tests/hostApiEngine.test.ts`
Expected: FAIL.

**Step 3: Write minimal implementation**
Create `src/core/hostApiEngine.ts` (pure TS, zero Node/DOM imports, uses `Map`/`Set` for all dynamic keys). Export `HostApiFilterState`, `HostApiMergeResult`, `HostApiStats`, `resolveHostApiLifecycleStatus`, `inferHostApiDomain`, `hasPlatformStatusMismatch`, `computeHostApiStats`, `filterHostApiEntries`, `mergeHostApiRegistries`, `escapeCsvCell`, `exportHostApiCsv`, `exportHostApiMarkdown`, `buildHostApiCleanupTaskDraft`.

**Step 4: Run test to verify pass**
Run: `pnpm test -- tests/hostApiEngine.test.ts`
Expected: PASS.

---

### Task 3: Pure O(N) Static Swift & Kotlin Host API Scanner

**Files:**
- Create: `src/core/hostApiScanner.ts`
- Test: `tests/hostApiScanner.test.ts`

**Step 1: Write failing tests**
In `tests/hostApiScanner.test.ts`, cover:
- `stripCommentsPreservingLines`: 1-to-1 line count preserved; `//` line comments; **nested** `/* /* ... */ */` block comments (`blockCommentDepth`); escaped quotes `\"`; triple-quoted multiline strings `"""..."""`; Swift extended strings `#"..."#`; `"https://example.com"` does NOT start a comment.
- `redactSnippetSecrets`: masks `Bearer ...`, `Basic ...`, JWTs `eyJ...`, quoted `password`/`token`/`secret`/`api_key`/`client_secret`/`access_token`/`refresh_token`/`x-api-key`/`Authorization` values, and long flat non-backtracking literals (`/[A-Za-z0-9+/=_-]{24,}/g`); caps at 200 chars.
- Swift declarations: `sendRequest(.post, path: "/api/User/ChangeLanguage")`, `BaseService.sendRequest(.get, path: "/api/Package/getStatusPackageOfUser")`, `sendRequestJson`, `sendUploadRequestt(..., path: "/api/User/UploadAvatar")` → `'POST'`, `AF.request(cleanBase + "/api/two-factor-auth/verify-login")`, commented-out `// static func getAllConfigCall` + typo `sendRequest(-.post, path: "/api/Shop/CreateConfigCall")` (`isCommented: true`, accurate `line`), `/* ... */` commented declaration.
- Swift exclusions: `VPMRoleService.swift`, `ModuleTokenScopeHelper.swift`, `UserDefaults+Constant.swift` excluded; generic helper `BaseService.sendRequest(_ method:, path: String, ...)` skipped.
- Swift callers: active call `fn(`, trailing closure `fn {`, commented caller (`commentedCallerCount`), **`ambiguousSymbol: true`** on duplicate iOS method names.
- Android declarations: `@GET("api/Hotline/getAllForCallByProject")`, `@POST`, `@DELETE`, `@HTTP(method = "DELETE", path = "api/...")`, multiline annotations, `@Multipart @POST`, commented-out `@GET` function (`isCommented: true`).
- Android callers: active call `.fn(` outside declaring interface, **`ambiguousSymbol: true`** on duplicate interface method names.
- Cross-platform merge: Swift `\(String(describing: id))` and Retrofit `{id}` merge into the same canonical `GET /api/Item/{param}` entry (preferring Android casing).
- Single-hop `isDeadWrapper`: `true` when ALL active callers live inside uncalled internal methods of `*Repository`/`*ViewModel`/`*Store`; `false` when wrapper has an external caller, when wrapper is `@objc`/`@IBAction`/`override`/lifecycle hook, or when any caller is outside a wrapper.
- Caps `callers` to max 20 while preserving exact `callerCount`.
- `buildFlowEndpointIndex`: extracts optional method + `/api/...` from `apisOrEvents` and `byPlatform.*.apisOrEvents`, handles method-less tokens (`* /path`), handles subtree cycles safely.
- Repo-relative file paths (no `VBot-iOS/` or `VBot-Android/` prefix).

**Step 2: Run test to verify failure**
Run: `pnpm test -- tests/hostApiScanner.test.ts`
Expected: FAIL.

**Step 3: Write minimal implementation**
Create `src/core/hostApiScanner.ts` (pure TS, zero `node:fs`/`child_process`, zero dynamic `new RegExp`, `Map`/`Set` only):
- `stripCommentsPreservingLines`
- `redactSnippetSecrets`
- `scanIosSources` (inclusion/exclusion lists, 40-line bounded window, `(?:BaseService\.)?sendRequest(?:Json)?\(-?\.`, trailing closure caller support)
- `scanAndroidSources` (25-line bounded window, Retrofit annotations)
- Single-pass O(total bytes) caller extraction via `/[A-Za-z_][A-Za-z0-9_]*\s*[\(\{]/g`
- Brace-depth single-hop `isDeadWrapper` heuristic
- `buildFlowEndpointIndex(dataset: MergedFlowDataset): Map<string, string[]>`
- `scanHostApis(input: HostApiScanInput): HostApiRegistryFile`

**Step 4: Run test to verify pass**
Run: `pnpm test -- tests/hostApiScanner.test.ts`
Expected: PASS.

---

### Task 4: Hardened Local Git/FS Routes, Registry Persistence, Virtual Module & Public Leak Guard

**Files:**
- Modify: `plugins/dev/gitRoutes.ts` (export `SKIP_WALK_DIRS`, `GIT_SAFE_FLAGS`, and `runGitBuffer(repoPath, args, options?)`)
- Create: `plugins/dev/hostApiRoutes.ts`
- Modify: `plugins/dev/registryRoutes.ts` (tighten `SAFE_BRANCH_ID_RE`, add realpath/symlink containment in `resolveBranchDir`, export `resolveBranchDir`/`readBranchManifest`/`resolveDefaultBranchId`, add `loadHostApiRegistryForBranch` returning `null`-on-missing, add `saveHostApiRegistryToDisk` with 2 MB cap + `branchId` match + symlink check, register `POST /__vbot-dev/host-apis/save` using `handleDevJsonPost`)
- Modify: `plugins/devWorkspaceMiddleware.ts` (register `hostApiRoutes` & re-export `scanHostApisFromLocalRepos`)
- Modify: `plugins/flowDataPlugin.ts` (add `virtual:host-api-registry` + `virtual:host-api-registry-branch/<id>` gated on `buildTarget === 'internal'` in **both** `resolveId` and `load`, add both to `invalidateFlowModules`, add `capabilities.hostApiRegistrySave: true`, `capabilities.hostApiScan: true`, re-export `loadHostApiRegistryForBranch`, `saveHostApiRegistryToDisk`, `scanHostApisFromLocalRepos`)
- Modify: `src/env.d.ts` (declare `virtual:host-api-registry`)
- Modify: `src/core/auditSyncEngine.ts` (expand `PUBLIC_LEAK_FORBIDDEN_TOKENS` with all 15 Host API internal tokens)
- Modify: `plugins/dev/httpUtils.ts` (add optional `strictOrigin?: boolean` / `failClosedPort?: boolean` to `DevRequestValidationOptions`, and forward optional last param `validationOptions?: Pick<DevRequestValidationOptions, 'strictOrigin' | 'failClosedPort'>` in `handleDevJsonPost` — keep existing routes backward-compatible)
- Test: `tests/hostApiRoutes.test.ts`

**Exact Request/Response Contract for `/__vbot-dev/host-apis/scan`:**
- Request Zod schema (`HostApiScanRequestSchema`, body limit 64 KB):
  `{ mode: 'git_ref' | 'working_tree', branchId: string, iosRepoPath?: string, androidRepoPath?: string, iosRef?: string, androidRef?: string }` (at least one repo path required).
- Response (read-only — never calls `onChanged()`, does NOT merge with disk):
  `{ ok: true, scanned: HostApiRegistryFile, scannedPlatforms: { ios: boolean, android: boolean }, durationMs: number, skippedFilesCount: number, warnings: string[], iosError?: string, androidError?: string }`.
- Concurrency guard: HTTP `429` if a scan is already in flight.
- Optional env allowlist `VBOT_ALLOWED_REPO_ROOTS` (comma-separated absolute dirs) restricts `iosRepoPath`/`androidRepoPath` via exact boundary check (`realRepoRoot === realAllowed || realRepoRoot.startsWith(realAllowed + path.sep)`).
- Git Ref mode trims left-padded `<size>` from `ls-tree -r -l -z` (`Number.isSafeInteger(size) && size >= 0`), handles `<sha> missing\n` cleanly in `cat-file --batch`, and prefers async `execFile` (with `AbortSignal` & 15s timeout) inside the HTTP scan handler.
- Working Tree mode checks `!fs.lstatSync(subdirPath).isSymbolicLink()` before `realpathSync(subdirPath)`.

**Step 1: Write failing tests**
In `tests/hostApiRoutes.test.ts` (temp git repos via `fs.mkdtempSync`):
- `git_ref` mode reads without altering working tree/HEAD, handles UTF-8 multi-byte Vietnamese comments with exact `Buffer` byte slicing, trims padded `<size>`, skips symlinks (`120000`) / submodules (`160000`), skips files > 1 MB with `skippedFilesCount++`, rejects crafted filenames safely (SHA-only stdin to `cat-file --batch`), returns accurate `iosCommit`/`androidCommit`.
- `working_tree` mode enforces `lstatSync` + `realSubdir` symlink containment, skips `SKIP_WALK_DIRS` (including `.build` & `Carthage`), skips non-source extensions, rejects files with null bytes in first 4 KB, enforces cumulative 32 MB cap.
- Rejects invalid `gitRef` (`--exec=...`, `foo..bar`, spaces) with 400; rejects second concurrent scan with HTTP `429`; verifies `strictOrigin` and `failClosedPort` on `handleDevJsonPost`.
- `loadHostApiRegistryForBranch` returns `null` when file is missing (NO silent fallback from `Nam-dev-SBSI` to `Nam-dev`).
- `saveHostApiRegistryToDisk` writes atomically, rejects symlinked branch dir or target file, rejects mismatched `validated.data.branchId !== effectiveBranchId`, rejects `vbotWorkTaskUrl: "javascript:alert(1)"` and `"vscode://foo"`, rejects `.`, `..`, `.hidden` branch IDs.
- Verify `PUBLIC_LEAK_FORBIDDEN_TOKENS` contains `HostApiLifecyclePanel`, `virtual:host-api-registry`, `__vbot-dev/host-apis`, `host-apis.json`, `useHostApiWorkspace`, `buildHostApiCleanupTaskDraft`, `APIService+`, `sendUploadRequestt`, `CallAutomationApiService`.

**Step 2: Run test to verify failure**
Run: `pnpm test -- tests/hostApiRoutes.test.ts`
Expected: FAIL.

**Step 3: Write minimal implementation**
Implement files listed above using `.ts` extension on relative imports in `plugins/**/*.ts`. Sanitize unexpected error messages in `hostApiRoutes.ts` (no stack traces or raw git stderr). Keep `MAX_HOST_API_SAVE_BODY_BYTES = 2 * 1024 * 1024` (2 MB).

**Step 4: Run test to verify pass**
Run: `pnpm test -- tests/hostApiRoutes.test.ts`
Expected: PASS.

---

### Task 5: CLI Sync Script, Data Validation & Initial Snapshots

**Files:**
- Create: `scripts/sync-host-apis.ts` (using `.ts` imports matching `scripts/sync-miniapps.ts`)
- Modify: `scripts/validate-data.ts` (handle `null` cleanly with info log; validate & print warnings when present, passing `knownNodeIds`)
- Modify: `package.json` (add `"sync:host-apis": "tsx scripts/sync-host-apis.ts"`)
- Generate: `data/host-apis.json` (`Nam-dev`) and `data/branches/Nam-dev-SBSI/host-apis.json` (`Nam-dev-SBSI`)

**Step 1: Implement CLI script & validation integration**
- Flags: `--branch <id>`, `--ref <gitRef>`, `--working-tree`, `--ios-dir <path>`, `--android-dir <path>`, `--dry-run`, `--write`, `--force`.
- Strict arg validation (mirroring `scripts/sync-miniapps.ts`): reject unknown flags, reject `--working-tree` + `--ref`, reject `--dry-run` + `--write`, validate `--branch` via `isSafeHostApiBranchId`, `--ref` via `validateGitRef`, repo dirs via `assertValidGitRepo`.
- Calls `scanHostApisFromLocalRepos` + `mergeHostApiRegistries(existing, scanned, scannedPlatforms)`.
- Aborts `--write` with non-zero exit if `existingActiveCount >= 10 && vanishedIds.length / existingActiveCount > 0.3` unless `--force` is passed.
- Prints concise summary (`active`, `unused`, `commented_out`, `keep_exception`, `removed`, `added`, `vanished`, `reappeared`, `skippedFilesCount`, `durationMs`, `warnings`).

**Step 2: Generate initial snapshots & validate**
Run:
- `pnpm run sync:host-apis --branch Nam-dev --ref Nam-dev --write`
- `pnpm run sync:host-apis --branch Nam-dev-SBSI --ref Nam-dev-SBSI --write`
- `pnpm run validate:data`
Expected: Both JSON files generated cleanly and `validate:data` prints `✅` for both branches (with zero secret warnings!).

**Step 3: Sanity-check real snapshot accuracy**
Inspect sample entries from `data/host-apis.json` (active, unused, commented_out, Android `api/` prefix alignment vs iOS `/api/`). Refine any regex edge case in Task 3 and re-run Step 2 if needed.

---

### Task 6: Source Peek Line Jump, Client, Compact Delta Draft Store, Composable & App Wiring

**Files:**
- Modify: `src/core/sourcePeekClient.ts` (add `iosLine?: number; androidLine?: number;` to `SourcePeekLaunchContext`)
- Modify: `src/components/SourcePeekModal.vue` (scroll to explicit `iosLine` / `androidLine` before falling back to `symbolQuery`; show friendly hint if file exceeds 300 KB Source Peek cap)
- Create: `src/core/hostApiClient.ts` (calls `/__vbot-dev/host-apis/scan` and `/__vbot-dev/host-apis/save`; maps `DevWorkspaceSettings.localIosRepoPath` → `iosRepoPath`, `localAndroidRepoPath` → `androidRepoPath`, supports `AbortSignal`)
- Create: `src/core/hostApiDraftStore.ts` (key `vbot-flow:host-api-draft:v1:${branchId}`; stores **compact triage delta** `{ schemaVersion: '1.0', branchId, triageById }` keyed by **lowercase canonical key** `${method} ${path.toLowerCase()}`; validated by strict Zod delta schema rejecting prototype keys `__proto__`/`constructor`/`prototype`; preserves **orphan** `triageById` keys not yet in `base` so triage on newly scanned entries re-attaches on re-scan; returns `{ ok: boolean; error?: string }` so `QuotaExceededError` is surfaced via toast; rejects draft where `draft.branchId !== branchId`)
- Create: `src/composables/useHostApiWorkspace.ts` (every method starts with `if (!__ENABLE_TECH_MODE__) return;` and dynamically `await import(...)`s `hostApiClient.ts` / `hostApiEngine.ts` so Vite DCE removes all Host API tokens from `dist-public`; **probes `/__vbot-dev/status` capabilities directly inside `if (!__ENABLE_TECH_MODE__ || !import.meta.env.DEV) return;`** — do NOT touch public-reachable `useFlowDrafts.ts`!; tracks `hostApiLoadSeq`, `hostApiSaveSeq`, `hostApiScanSeq`, `hasUnsavedScan`, `reappearedIds`, `massVanishWarning`, and `AbortController`; registers `beforeunload` warning when `hasUnsavedScan` is true; resets all transient scan/warning state on branch switch & `resetHostApiOnLock()`)
- Modify: `src/components/GovernanceHubModal.vue` (accept/forward Host API props & emits including `hostApiHasUnsavedScan`, `hostApiReappearedIds`, `hostApiMassVanishWarning`, add `:suspended?: boolean` prop to guard capture-phase `Escape` when `CreateVbotWorkTaskModal` is open)
- Modify: `src/App.vue`:
  - Wire `useHostApiWorkspace` (never statically import `hostApiClient.ts`, `hostApiEngine.ts`, or read `capabilities.hostApiScan`/`hostApiRegistrySave` in public-reachable top-level code!)
  - Lazy-load `loadHostApiRegistryForCurrentBranch` when opening `GovernanceHubModal` tab `'atlas'`
  - Reload on `handleSwitchBranch` (only if Host API workspace was loaded or atlas tab open) & `hydrateAdminWorkspace`
  - Call `resetHostApiOnLock()` inside `onLockReset`
  - Reuse `CreateVbotWorkTaskModal` for `@create-task-draft`, pass `:suspended="taskModalOpen"` to `GovernanceHubModal`, capture `{ branchId, entryId }` on open, and on `@created` where `itemKey.startsWith('host-api:')`, check `isSafeHttpUrl(task.url)` and matching `branchId` before writing `task.url` into `entry.triage.vbotWorkTaskUrl` via `handleUpdateHostApiRegistry`
- Test: `tests/hostApiWorkspace.test.ts` (must `vi.mock('virtual:host-api-registry', ...)`!)

**Step 1: Write failing tests**
In `tests/hostApiWorkspace.test.ts`, cover:
- `hostApiDraftStore`: compact lowercase-keyed delta save/load/clear per branch, strict Zod rejects invalid/prototype keys, preserves orphan `triageById` keys not present in `base` and re-attaches when entry appears later, rejects mismatched `branchId`, ignores corrupted JSON, returns `{ ok: false, error }` on `QuotaExceededError`.
- `useHostApiWorkspace`: loads registry (including `null` empty state), probes capabilities safely inside DEV/tech guard, applies delta draft, supports update + undo + discard, client-side merge preserves unsaved triage during `scanHostApis` and sets `hasUnsavedScan: true`, keeps newer draft if edited during in-flight save, clears `reappearedIds`/`massVanishWarning`/`hasUnsavedScan` and aborts stale `scanHostApis` on branch switch or `resetHostApiOnLock()`, guards `!isMiniAppOnlyMode`.
- `SourcePeekModal` line-jump test verifying explicit `iosLine`/`androidLine` takes precedence over `symbolQuery`.

**Step 2: Run test to verify failure**
Run: `pnpm test -- tests/hostApiWorkspace.test.ts`
Expected: FAIL.

**Step 3: Write minimal implementation**
Implement all files above cleanly following `useCodebaseWorkspace.ts` conventions.

**Step 4: Run test to verify pass**
Run: `pnpm test -- tests/hostApiWorkspace.test.ts`
Expected: PASS.

---

### Task 7: UI — `ApiAtlasPanel.vue` Sub-Tabs & `HostApiLifecyclePanel.vue`

**Files:**
- Create: `src/components/HostApiLifecyclePanel.vue`
- Modify: `src/components/ApiAtlasPanel.vue` (change root to `flex min-h-0 flex-1 flex-col overflow-hidden`, add fixed 2-tab bar `Flow Atlas` | `Host API Lifecycle` with `unused + commented_out` badge, lazy-load `HostApiLifecyclePanel` via `defineAsyncComponent`, forward exact props/emits)
- Test: `tests/hostApiLifecyclePanel.test.ts`

**Exact Props/Emits on `HostApiLifecyclePanel.vue`:**
- Props: `registry`, `activeBranchId`, `hasDraft`, `hasUnsavedScan`, `canUndo`, `saving`, `scanning`, `localDevWritable`, `canScan`, `canSave`, `vbotWorkFallbackUrl`, `reappearedIds`, `massVanishWarning`.
- Emits: `updateRegistry [HostApiRegistryFile]`, `undoDraft`, `discardDraft`, `saveLocal`, `scan [{ mode: 'git_ref' | 'working_tree'; iosRef?: string; androidRef?: string }]`, `createTaskDraft [VbotWorkTaskDraft]`, `openSourcePeek [SourcePeekLaunchContext]`, `jumpToNode [string]`.
- Note: When `hasUnsavedScan` is true, render a distinct banner explaining *"Kết quả quét mới chưa lưu vào `data/` — tải lại trang (F5) sẽ mất kết quả quét (triage thủ công vẫn giữ trong draft)"*.

**Step 1: Write failing tests**
In `tests/hostApiLifecyclePanel.test.ts` (`@vue/test-utils`):
- `ApiAtlasPanel` renders both sub-tabs, defaults to `Flow Atlas`, switches to `Host API Lifecycle`.
- `HostApiLifecyclePanel` renders all 5 KPI filter cards with accurate counts; clicking a card filters rows.
- Multi-facet filters (search, domain, platform parity, per-platform status, cleanup stage, reset) work together.
- Selecting a row opens detail drawer showing declarations/callers, `ambiguousSymbol`/`isDeadWrapper`/`reappeared` warning badges, Source Peek button emitting `{ iosRef/androidRef, iosLine/androidLine }`, Flow Node jump emitting `jumpToNode`.
- Triage form updates entry and emits `updateRegistry` (works even when `localDevWritable: false`).
- Scan/Save buttons disabled when `canScan`/`canSave` is `false`; Undo/Discard/Save buttons emit correctly; mass-vanish confirmation shown when `massVanishWarning` is present.
- `Tạo task VBot Work dọn API` emits `createTaskDraft` with `itemKey: 'host-api:...'`.
- Export `.md` / `.csv` triggers `copyTextToClipboard` / `downloadTextFile` cleanly using `slugifyFilename`.
- Zero `v-html`; unsafe `vbotWorkTaskUrl` (`javascript:`, `vscode://`) blocked from `<a href>`.
- Empty state rendered when `registry === null`.

**Step 2: Run test to verify failure**
Run: `pnpm test -- tests/hostApiLifecyclePanel.test.ts`
Expected: FAIL.

**Step 3: Write minimal implementation**
Create `src/components/HostApiLifecyclePanel.vue` and update `src/components/ApiAtlasPanel.vue` with clean Tailwind v4 light/dark styling and Lucide icons. Always bind external links with `v-if="isSafeHttpUrl(url)"` + `target="_blank" rel="noopener noreferrer"`.

**Step 4: Run test to verify pass**
Run: `pnpm test -- tests/hostApiLifecyclePanel.test.ts`
Expected: PASS.

---

### Task 8: Full Verification Suite & Doc Sync

**Commands:**
1. `pnpm run validate:data` — all branch datasets & Host API registries pass.
2. `pnpm test` — all unit tests pass (0 failures).
3. `pnpm run typecheck` — `vue-tsc --noEmit` exits 0.
4. `pnpm run lint && pnpm run format:check` — Biome lint & format checks pass.
5. `pnpm run build:internal` — exits 0.
6. `pnpm run build:public && pnpm run check:public-leak` — prints `✅ CLEAN_PUBLIC_BUNDLE`.
7. Sync `docs/plans/2026-12-29-host-api-lifecycle-design.md` if any detail diverged during implementation, and inspect `git status` / `git diff`.
