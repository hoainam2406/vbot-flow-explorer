# Host API Lifecycle Management — Design Spec

- **Date:** 2026-12-29
- **Status:** Implemented & Verified (2026-12-29) — 390 endpoints (`Nam-dev`, ~600 KB) & 392 endpoints (`Nam-dev-SBSI`, ~606 KB)
- **Track:** Full Track (`task-delivery-workflow`)
- **Workspace:** `vbot-flow-explorer` (+ read-only scanning of sibling `VBot-iOS` & `VBot-Android` repos)

---

## 1. Goals & User-Approved Scope

Build a **Host API Lifecycle** management view inside `vbot-flow-explorer` so the team can inspect, audit, triage, and track cleanup of every REST API declared in the Host Apps (`VBot-iOS` and `VBot-Android`):

1. **Placement:** Sub-tab **`Host API Lifecycle (iOS ↔ Android)`** inside **Dev Tools → API Atlas** ([GovernanceHubModal.vue](../../src/components/GovernanceHubModal.vue) → [ApiAtlasPanel.vue](../../src/components/ApiAtlasPanel.vue)), alongside the existing **`Flow Atlas`** sub-tab. URL deep-link `atlasView` is explicitly **deferred** (out of scope for v1).
2. **5 Lifecycle Statuses:**
   - `active` — Đang dùng (ít nhất 1 nền tảng khai báo đang mở và có `>= 1` caller active, không bị override `removed`).
   - `unused` — Không còn dùng / chưa xóa (khai báo đang mở nhưng `0` caller active trên nền tảng có mặt; kèm `commentedCallerCount` và cờ cảnh báo thông tin `isDeadWrapper`).
   - `commented_out` — Đã comment out chưa xóa (khai báo hàm/endpoint bị `//` hoặc `/* */` nhưng chưa xóa khỏi file).
   - `keep_exception` — Ngoại lệ / Giữ lại (đánh dấu thủ công có lý do, không báo cần dọn).
   - `removed` — Đã xóa (đánh dấu thủ công hoặc từng có trong snapshot trước nhưng lần quét mới trên **cả 2 nền tảng đã được quét** không còn thấy, lưu kèm `removedAt`).
3. **Dual Scan Modes & Offline Snapshot Persistence:**
   - **Git Ref mode** (default for branch snapshots `Nam-dev`, `Nam-dev-SBSI`): reads trees/blobs directly via read-only `git ls-tree -r -l -z` + binary `Buffer` `git cat-file --batch` using validated hex blob SHAs only — never running `git checkout`.
   - **Working Tree mode**: scans current files on disk inside `VBot-iOS` and `VBot-Android` (ideal when verifying cleanup branches such as `chore/remove-unused-apis`).
   - Persisted per branch in `data/host-apis.json` (`Nam-dev` base) and `data/branches/Nam-dev-SBSI/host-apis.json` (`Nam-dev-SBSI`). **No silent fallback** across branches: if a branch has no snapshot file yet, the loader returns `null` and the UI displays an empty state (*"Chưa có snapshot cho nhánh này — Quét ngay"*).
4. **Full Triage & Cleanup Workflow:**
   - Manual triage fields (`overrideStatus`, `cleanupStage`, `reason`, `notes`, `owner`, `targetRelease`, `vbotWorkTaskUrl`, `verifiedAt`) preserved across re-scans.
   - Triage drafts persist in `localStorage` as a compact **delta map** (`triageById`, keyed by **lowercase canonical key** `${method} ${path.toLowerCase()}`) with strict Zod validation, prototype-key rejection, and explicit quota/error handling (never swallowing `QuotaExceededError` silently); users on static `dist-internal` (`localDevWritable: false`) can still draft triage locally, while **Scan** and **Save to `data/`** require local dev capabilities.
   - **Scan vs reload behavior:** In-memory scan results live in RAM until saved to `data/host-apis.json` (`hasUnsavedScan: true` shows a distinct warning banner + lightweight `beforeunload` guard). Orphan keys in `triageById` (e.g., triage edited on a newly scanned entry before reload) are **preserved** in `localStorage` and automatically re-attached when that entry reappears after re-scan/save.
   - Undo/Discard/Atomic Save (`/__vbot-dev/host-apis/save`) gated behind local dev capability flags (`capabilities.hostApiRegistrySave`, `capabilities.hostApiScan`).
   - Export reports in Markdown (`.md`) and formula-safe UTF-8 CSV (`.csv`).
   - Trigger **Tạo task VBot Work (`VbM-*`)** via the shared `createTaskDraft` → `CreateVbotWorkTaskModal` flow in `App.vue`, automatically writing `task.url` back into `entry.triage.vbotWorkTaskUrl` on `@created`.
   - Jump directly to **Source Peek** at the exact **file + line** (`iosLine` / `androidLine`) and linked **Flow Node** (when mapped).

### Non-Goals
- Mutating, editing, or deleting code inside `VBot-iOS` or `VBot-Android` automatically.
- Executing network calls against backend APIs or inspecting live runtime traffic.
- Exposing any Host API inventory or dev routes in `dist-public`.

---

## 2. Verified Real Contracts

Inspected directly in the local workspace on `2026-12-29`:

- **VBot-iOS (`/Users/namhoang/Documents/GitHub/VBot/VBot-iOS`)**:
  - Primary declarations: `VBot/Service/API/Endpoints/APIService+*.swift` (~14 files, ~110 `sendRequest`, `BaseService.sendRequest`, `sendRequestJson`, `sendUploadRequestt`, and `AF.request` call sites).
  - Additional declarations: `VBot/Service/Automation/CallTicketRepository.swift`, `VBot/Service/Automation/CallAutomationConfigStore.swift`, `VBot/Service/ProjectUserStateRepository.swift`, `VBot/Service/BaseService.swift` (excluding generic HTTP transport helper signatures whose `path` is a parameter variable).
  - Excluded allowlist/scope/constant files: `VBot/Service/VPMRoleService.swift`, `VBot/Service/Automation/ModuleTokenScopeHelper.swift`, `VBot/Service/UserDefaults+Constant.swift`.
  - Contains commented-out API functions including typos such as `// sendRequest(-.post, path: "/api/Shop/CreateConfigCall", ...)` in `APIService+Config.swift:52` and prefixed calls `BaseService.sendRequest(.get, ...)` at `APIService+Config.swift:92`.
  - Has `Nam-dev` and `Nam-dev-SBSI` branches; currently checked out on `chore/remove-unused-apis`.
- **VBot-Android (`/Users/namhoang/Documents/GitHub/VBot/VBot-Android`)**:
  - `app/src/main/java/com/vpmedia/vbot/domain/api/` has **13 Retrofit service interfaces** with ~354 `@GET/@POST/@PUT/@DELETE/@PATCH/@HTTP` annotations: **12** extended by `ApiService.kt` (`AuthApiService`, `AnalyticsApiService`, `CampaignApiService`, `ChatApiService`, `ConfigApiService`, `ContactApiService`, `CustomerApiService`, `HotlineApiService`, `ProjectApiService`, `ReportApiService`, `ShopApiService`, `TicketApiService`) plus standalone `CallAutomationApiService.kt`.
  - Has `Nam-dev` and `Nam-dev-SBSI` branches; currently checked out on `feat/dialpad-empty-search-state`.
- **`vbot-flow-explorer` integration points**:
  - `plugins/flowDataPlugin.ts`: virtual modules, `invalidateFlowModules`, `/__vbot-dev/status` capabilities.
  - `plugins/dev/registryRoutes.ts`: `readBaseManifest`, `resolveDefaultBranchId`, `resolveBranchDir`, `readBranchManifest` (currently private — will export needed helpers), `loadMiniAppRegistry` (`null`-on-missing pattern), `writeFileAtomic`, `DevPatchError`, `MAX_SDK_SAVE_BODY_BYTES = 2 MB`.
  - `plugins/dev/gitRoutes.ts`: `validateGitRef`, `assertValidGitRepo`, `runGit`, `SKIP_WALK_DIRS` (currently private — will export `SKIP_WALK_DIRS` and `GIT_SAFE_FLAGS`), `MAX_SOURCE_READ_BYTES = 300 KB` (Source Peek limit).
  - `plugins/dev/httpUtils.ts`: `validateDevRequest`, `getServerPort`, `readJsonBodyWithLimit`, `handleDevJsonPost`, `sendJson`, `writeFileAtomic`, `DevMiddlewareError`.
  - `src/core/workspaceSettings.ts`: `DevWorkspaceSettings.localIosRepoPath` / `localAndroidRepoPath` (mapped to `iosRepoPath` / `androidRepoPath` in dev API payloads). **Note:** `isSafeExternalUrl` allows IDE schemes (`vscode:`, `cursor:`, `antigravity-ide:`, `antigravity:`), so Host API URLs MUST use a dedicated `isSafeHttpUrl` helper (`http:` / `https:` only).
  - `src/core/sourcePeekClient.ts` & `src/components/SourcePeekModal.vue`: `SourcePeekLaunchContext` currently lacks `iosLine`/`androidLine` — will be extended to support exact line scrolling.
  - `src/core/vbotWorkTemplates.ts`: statically imported in public `src/App.vue:47` — therefore `buildHostApiCleanupTaskDraft` MUST live in internal-only `src/core/hostApiEngine.ts`, NOT `vbotWorkTemplates.ts`.
  - `src/components/CreateVbotWorkTaskModal.vue`: invoked from `src/App.vue` via shared state (`fallbackUrl` prop + `@created` emitting `{ itemKey, task }`). `GovernanceHubModal.vue` needs `:suspended` guard for capture-phase `Escape` when `CreateVbotWorkTaskModal` is open.
  - `src/core/downloadHelper.ts`: `downloadTextFile`, `copyTextToClipboard`, `slugifyFilename`.
  - `scripts/validate-data.ts`, `scripts/check-public-leak.ts`, `src/core/auditSyncEngine.ts` (`PUBLIC_LEAK_FORBIDDEN_TOKENS`).

---

## 3. Architecture Decision Record

| Option | Summary | Decision | Why |
|---|---|---|---|
| **Option A** | Dedicated per-branch `host-apis.json` registry + hybrid read-only Git Ref / Working Tree scanner + client-side merge + sub-tab inside `ApiAtlasPanel.vue` | **Chosen** | Works offline on static `dist-internal`, preserves manual triage and unsaved browser drafts across re-scans, never mutates Host App working trees, isolates concerns cleanly from `codebase.json`, and keeps `dist-public` 100% leak-free. |
| **Option B** | Live-only local dev scan (no JSON snapshots) | Rejected | Breaks on static `dist-internal` deployments and has no durable store for manual triage. |
| **Option C** | Embed Host API inventory inside `data/codebase.json` | Rejected | Bloats `codebase.json` (~170 KB), couples unrelated lifecycle triage to file/symbol registry validation, and risks regressions in `codebaseSchema`. |

---

## 4. Data Model & Lifecycle State Machine

### 4.1. Files & Path Convention
- `data/host-apis.json` — Snapshot for `Nam-dev` (default branch).
- `data/branches/Nam-dev-SBSI/host-apis.json` — Snapshot for `Nam-dev-SBSI`.
- **Missing file contract:** `loadHostApiRegistryForBranch(rootDir, branchId?): HostApiRegistryFile | null` returns **`null`** when the snapshot file does not exist (no silent fallback from `Nam-dev-SBSI` to `Nam-dev`). It throws only if the file exists with invalid JSON/Zod or if a non-default `branchId` directory does not exist.
- **Declaration & caller file paths:** Always stored as **repo-relative** paths (no `VBot-iOS/` or `VBot-Android/` prefix), validated with `isSafeCodebaseRelativePath`. Call sites always pass explicit `platform: 'ios' | 'android'` when launching Source Peek.

### 4.2. Zod Schema (`src/data/hostApiSchema.ts`) — Zod v4 with `.strict()`
Every `z.object(...)` uses `.strict()` with explicit bounds:
- **`HostApiHttpMethod`**: `'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'OTHER'` (Alamofire/iOS `sendUploadRequestt` performs HTTP POST and normalizes deterministically to `'POST'`).
- **`HostApiDetectedStatus`**: `'active' | 'unused' | 'commented_out' | 'missing'`
- **`HostApiLifecycleStatus`**: `'active' | 'unused' | 'commented_out' | 'keep_exception' | 'removed'`
- **`HostApiCleanupStage`**: `'none' | 'candidate' | 'scheduled' | 'done'`
- **`HostApiDomain`**: `'auth' | 'project' | 'contact' | 'campaign' | 'customer' | 'hotline' | 'shop' | 'ticket' | 'chat' | 'config' | 'report' | 'analytics' | 'system' | 'other'`
- **`HostApiDeclaration`**: `{ file: string (safe rel path, max 400); line: int >= 1; symbol: string (1..160); serviceName: string (1..160); isCommented: boolean }`
- **`HostApiCallSite`**: `{ file: string (safe rel path, max 400); line: int >= 1; snippet: string (max 200, secret-redacted) }`
- **`HostApiPlatformPresence`**:
  - `detectedStatus`: `'active' | 'unused' | 'commented_out'`
  - `declarations`: `HostApiDeclaration[]` (min 1, max 50)
  - `callerCount`: `int >= 0` (must satisfy `callerCount >= callers.length`)
  - `callers`: `HostApiCallSite[]` (max 20)
  - `commentedCallerCount`: `int >= 0`
  - `isDeadWrapper`: `boolean` (optional informational flag)
  - `ambiguousSymbol`: `boolean` (optional; enabled for **both iOS and Android**)
- **`HostApiTriage`**:
  - `overrideStatus`: `'keep_exception' | 'removed' | null` (optional)
  - `cleanupStage`: `HostApiCleanupStage` (default `'none'`)
  - `reason`: `string` (max 500, optional)
  - `notes`: `string` (max 2000, optional)
  - `owner`: `string` (max 120, optional)
  - `targetRelease`: `string` (max 80, optional)
  - `vbotWorkTaskUrl`: `string` (max 500, optional; **MUST pass `isSafeHttpUrl`**, strictly `http:`/`https:` with no ASCII control chars and no URL `username`/`password`)
  - `verifiedAt`: `YYYY-MM-DD` (optional)
  - `removedAt`: `YYYY-MM-DD` (optional; auto-set when an entry vanishes from all scanned platforms)
- **`HostApiEntry`**:
  - `id`: deterministic canonical key `${METHOD} ${canonicalPath}` (e.g., `POST /api/User/ChangeLanguage`, max 300)
  - `method`, `path` (max 280), `domain`
  - `flowNodeIds`: `string[]` (max 50)
  - `ios?`, `android?`: `HostApiPlatformPresence`
  - `triage?`: `HostApiTriage`
  - `lastSeenAt?`: `YYYY-MM-DD`
- **`HostApiScanMeta`**:
  - `mode`: `'git_ref' | 'working_tree'`
  - `scannedAt`: `z.iso.datetime()`
  - `iosRef?` (max 120), `iosCommit?` (`/^[0-9a-f]{7,64}$/i`)
  - `androidRef?` (max 120), `androidCommit?` (`/^[0-9a-f]{7,64}$/i`)
  - `iosFileCount?`: `int >= 0`, `androidFileCount?`: `int >= 0`
- **`HostApiRegistryFile`**:
  - `schemaVersion`: `'1.0'`
  - `branchId`: validated safe branch ID (`/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/` and `!id.includes('..')`)
  - `scanMeta`: `HostApiScanMeta`
  - `entries`: `HostApiEntry[]` (max 2500)

`validateHostApiRegistry(raw, knownNodeIds?)` checks:
- Strict Zod schema pass
- Unique lowercase canonical IDs (`${method} ${path.toLowerCase()}`) using `Map`
- Cross-check `callerCount >= callers.length` per platform
- Warnings for: `keep_exception` without `reason`, `flowNodeIds` missing from `knownNodeIds`, or potential unredacted secret patterns in `callers[].snippet`.

### 4.3. Deterministic Canonicalization
- **HTTP method:** Retrofit `@HTTP(method = "...")` uppercased; `sendUploadRequestt` → `'POST'`; unknown/unparsed verb → `'OTHER'`.
- **Path (`canonicalizeHostApiPath`):**
  - Trim whitespace and strip query string (`?...`) and fragment (`#...`).
  - If the raw path starts with a Swift interpolation or variable prefix before `/api/` (e.g., `\(baseUrl)/api/User/Profile` or `{baseUrl}/api/User/Profile`), strip everything before `/api/`.
  - Ensure single leading `/`, collapse duplicate `//`, strip trailing `/` (except root `/`).
  - Replace Swift `\(...)` using a **paren-depth scanner** (handles nested `\(String(describing: id))`) and Retrofit `{...}` variables with `{param}`.
  - Dynamic lookup keys in scanner/engine/merger **always** use `Map` / `Set` with `${method} ${canonicalPath.toLowerCase()}` (immune to prototype keys like `__proto__` / `constructor` and casing drift).
- **Casing stability:** On merge, keep `existing.path` if the entry already exists; for brand-new entries, prefer **Android** casing, then **iOS** casing.

### 4.4. Lifecycle Status Resolution (`resolveHostApiLifecycleStatus`)
1. `triage?.overrideStatus === 'removed'` → **`removed`**
2. `triage?.overrideStatus === 'keep_exception'` → **`keep_exception`**
3. Neither `ios` nor `android` present → **`removed`**
4. If any present platform has `detectedStatus === 'active'` → **`active`**
5. Else if any present platform has `detectedStatus === 'unused'` → **`unused`**
6. Else → **`commented_out`**

### 4.5. Pure Merge Algorithm (Single-Platform Safe & Draft-Safe)
`mergeHostApiRegistries(existing, scanned, scannedPlatforms: { ios: boolean; android: boolean })`:
- **Scan vs Merge separation:** `POST /__vbot-dev/host-apis/scan` returns ONLY the raw `scanned` result + `scannedPlatforms` + diagnostics (`durationMs`, `skippedFilesCount`, `warnings`, `iosError?`, `androidError?`). It does **NOT** merge on the server, so unsaved browser triage drafts are never clobbered.
  - Client (`useHostApiWorkspace`) merges in memory against `activeRegistry` (supports Undo).
  - CLI (`scripts/sync-host-apis.ts`) merges against the existing snapshot file on disk.
- For each entry in `scanned`:
  - Preserve `triage` intact from `existing` (matched by lowercase canonical key).
  - Keep `existing.path` for stable `id` casing.
  - For each platform `p`: if `scannedPlatforms[p]` is `true`, replace with `scanned[p]`; if `false` (platform not scanned or errored), retain `existing[p]`.
  - If `existing.triage.removedAt` was set and entry reappeared, clear `removedAt` and record in `reappearedIds`.
  - If manual `existing.triage.overrideStatus === 'removed'` is set on a reappearing active/unused entry, keep the manual override and emit a warning + mark in `reappearedIds` (UI renders a warning badge).
- For each entry in `existing` missing from `scanned`:
  - Update only platforms where `scannedPlatforms[p]` is `true` (set to `undefined`); preserve un-scanned platforms!
  - Only when both `ios` and `android` become `undefined`, retain the entry as history and set `triage.removedAt = scanDate` (if not already set), adding its ID to `vanishedIds`.
- **Mass-vanish safety guard:** Let `existingActiveCount` be the count of entries in `existing` that have at least one platform present among the platforms just scanned (`scannedPlatforms`). If `existingActiveCount >= 10 && vanishedIds.length / existingActiveCount > 0.3`, CLI `--write` aborts unless `--force` is passed, and UI Save displays a prominent confirmation dialog warning that the wrong branch/ref may have been scanned.
- Sort entries deterministically by `domain`, `path.toLowerCase()`, `method`.

---

## 5. Scanner Design (`src/core/hostApiScanner.ts` + `plugins/dev/hostApiRoutes.ts`)

### 5.1. Pure Static Scanner (No FS / Git / Child Process)
- **Line-preserving tokenizer (`stripCommentsPreservingLines`):**
  - Produces `{ activeLines: string[]; commentedLines: string[] }` with **exact 1-to-1 length equal to input lines** (non-matching spans replaced with spaces so every `line` number matches the original file).
  - Handles: `//` line comments, **nested** `/* /* ... */ */` block comments (`blockCommentDepth: number` for both Swift and Kotlin), escaped quotes `\"`, triple-quoted multiline strings `"""..."""`, and Swift extended strings `#"..."#` (so `"https://..."` never triggers a comment).
- **Secret redaction (`redactSnippetSecrets`):**
  - Truncates `callers[].snippet` to 200 chars and masks `Bearer <token>`, `Basic <token>`, JWTs (`eyJ...`), quoted literals assigned to `password|token|secret|api[_-]?key`, and long hex/base64 literals (`>= 24` chars).
- **Swift (iOS) Declaration Extraction:**
  - Inclusion: `VBot/Service/API/Endpoints/APIService+*.swift`, `VBot/Service/Automation/CallTicketRepository.swift`, `VBot/Service/Automation/CallAutomationConfigStore.swift`, `VBot/Service/ProjectUserStateRepository.swift`, `VBot/Service/BaseService.swift`.
  - Exclusion: `VBot/Service/VPMRoleService.swift`, `VBot/Service/Automation/ModuleTokenScopeHelper.swift`, `VBot/Service/UserDefaults+Constant.swift`.
  - Bounded line-window scanning (max 40 lines after `func <symbol>(` — zero catastrophic multiline regex backtracking).
  - Matches `(?:BaseService\.)?sendRequest(?:Json)?\(-?\.(get|post|put|delete|patch)...path:\s*"..."` (allows `-` typo in commented-out lines like `APIService+Config.swift:52`), `sendUploadRequestt(...path:\s*"...")` → `'POST'`, and `AF.request(... + "/api/...")` / `let (path|normalizedPath|fullUrl) = ..."/api/..."`.
  - Skips generic helpers whose path is a parameter variable rather than a literal `/api/...` string.
- **Kotlin/Java (Android) Declaration Extraction:**
  - Scans `.kt`/`.java` under `app/src/main/java/` containing Retrofit annotations `@(GET|POST|PUT|DELETE|PATCH|HTTP)\(` (both active and commented-out, bounded 25-line window).
  - Extracts HTTP method (supporting `@HTTP(method = "...", path = "...")`), path literal (including multiline), `symbol`, and enclosing `serviceName`.
- **O(total bytes) Caller Scanning (Zero Dynamic Regex):**
  - Single linear pass per file extracting identifier calls via `/[A-Za-z_][A-Za-z0-9_]*\s*[\(\{]/g` (includes Swift trailing closures `{`) and checking membership in a `Set` of declared symbols (`Map` lookup — zero ReDoS, zero dynamic `new RegExp`).
  - Also counts `commentedCallerCount` from `commentedLines`.
  - Sets `ambiguousSymbol: true` for **both iOS and Android** when two or more distinct declarations on that platform share the same `symbol`.
  - Single-hop informational `isDeadWrapper`: uses brace-depth tracking to find the enclosing method name of each call site; marks `isDeadWrapper: true` ONLY when ALL active callers sit inside internal methods (not `@objc`, `@IBAction`, `override`, or lifecycle hooks) of `*Repository`/`*ViewModel`/`*Store` files whose method names have 0 external active callers. Never auto-removes an endpoint.
- **Flow Endpoint Index (`buildFlowEndpointIndex`):**
  - Cycle-safe walk (`visited` set) over `dataset.rootNode`, `dataset.branches`, and `dataset.subtreesByParentId`.
  - Extracts optional HTTP method + `/api/[^\s,;)\]]+` from `techDetail.apisOrEvents` and `byPlatform.*.apisOrEvents`, canonicalizing via `canonicalizeHostApiPath`.
  - Tokens with an HTTP method index under `${METHOD} ${path.toLowerCase()}`; method-less tokens index under `* ${path.toLowerCase()}` so they link to any matching HTTP method for that path.

### 5.2. Local Dev Git & Filesystem Adapter (`plugins/dev/hostApiRoutes.ts`)
- **Hardcoded subdirs (never accepted from client):** iOS `'VBot'`, Android `'app/src/main'`.
- **Concurrency lock:** In-flight scan flag returns HTTP **`429`** if another scan is already running.
- **Git Ref Mode (`readRepoFilesAtGitRef`):**
  - Validates repo (`assertValidGitRepo`) and ref (`validateGitRef`); resolves exact SHA via `runGit(repo, ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`])`.
  - Lists entries with `git ls-tree -r -l -z <ref> -- <subdir>` (`encoding: 'buffer'`), parsing `<mode> <type> <sha> <size>\t<path>\0` (`.trim()` the left-padded `<size>` column and check `Number.isSafeInteger(size) && size >= 0`).
  - Pre-filters strictly BEFORE reading blobs: `type === 'blob'`, `mode === '100644' || mode === '100755'` (reject symlinks/gitlinks), allowed extensions (`.swift` for iOS; `.kt`/`.java` for Android), not inside exported `SKIP_WALK_DIRS`, `isSafeCodebaseRelativePath(path)`, `size <= 1 MB` (`MAX_SINGLE_SOURCE_BYTES`), cumulative `totalBytes <= 32 MB` (`MAX_TOTAL_SCAN_BYTES`), max `4000` files (`MAX_SCAN_FILES`).
  - Feeds **only validated hex blob SHAs** (`/^[0-9a-f]{40,64}$/`) to `git cat-file --batch` (chunked, `encoding: 'buffer'`, prefer async `execFile` in HTTP handler with `AbortSignal` & 15s timeout, no filename/colon/newline injection possible), handling `<sha> missing\n` cleanly, slicing each blob by exact decimal byte size and verifying trailing `\n`, skipping files with null bytes in the first 4 KB.
- **Working Tree Mode (`readRepoFilesFromWorkingTree`):**
  - Resolves `realRepoRoot = fs.realpathSync(assertValidGitRepo(repoPath))`; checks `!fs.lstatSync(path.join(realRepoRoot, hardcodedSubdir)).isSymbolicLink()` before `realSubdir = fs.realpathSync(...)`; verifies `realSubdir` is a directory strictly inside `realRepoRoot + path.sep`.
  - Explicitly skips `entry.isSymbolicLink()`, skips exported `SKIP_WALK_DIRS` (including `.build` & `Carthage`), allowlists `.swift` / `.kt` / `.java`, checks `isSafeCodebaseRelativePath`, `statSync` size `<= 1 MB`, cumulative `<= 32 MB`, max `4000` files, and null-byte binary probe in first 4 KB.
- **Trust Boundary Note:** Like `gitRoutes.ts`, `repoPath` comes from client-side `localStorage` (`DevWorkspaceSettings.localIosRepoPath` / `localAndroidRepoPath`). Optional env var `VBOT_ALLOWED_REPO_ROOTS` (comma-separated absolute dirs) restricts allowed repo roots using exact boundary matching (`realRepoRoot === realAllowed || realRepoRoot.startsWith(realAllowed + path.sep)`).

---

## 6. Security & Public Build Isolation

1. **Public Build Isolation:**
   - `virtual:host-api-registry` and `virtual:host-api-registry-branch/<id>` are gated on `buildTarget === 'internal'` in **both** `resolveId` and `load`, returning `null` stubs in `public` builds.
   - Both IDs/prefixes are registered in `invalidateFlowModules` inside `plugins/flowDataPlugin.ts`.
   - `HostApiLifecyclePanel.vue` is loaded via `defineAsyncComponent` inside `ApiAtlasPanel.vue` (internal-only via `GovernanceHubModal.vue`).
   - `buildHostApiCleanupTaskDraft` lives in internal-only `src/core/hostApiEngine.ts` (NOT `vbotWorkTemplates.ts`).
   - Expand `PUBLIC_LEAK_FORBIDDEN_TOKENS` in `src/core/auditSyncEngine.ts` with:
     `HostApiLifecyclePanel`, `virtual:host-api-registry`, `__vbot-dev/host-apis`, `__vbot-dev/host-apis/scan`, `__vbot-dev/host-apis/save`, `host-apis.json`, `hostApiDraftStore`, `useHostApiWorkspace`, `buildHostApiCleanupTaskDraft`, `hostApiRegistrySave`, `hostApiScan`, `vbot-flow:host-api-draft`, `APIService+`, `sendUploadRequestt`, `CallAutomationApiService`.
2. **Local Dev Endpoint Hardening:**
   - Registered only when `buildTarget === 'internal'`:
     - `POST /__vbot-dev/host-apis/scan` (body limit 64 KB, read-only, never calls `onChanged()`, sanitized errors without raw stderr/stack traces)
     - `POST /__vbot-dev/host-apis/save` (body limit **2 MB**, matching `MAX_SDK_SAVE_BODY_BYTES`, calls `onChanged()`)
   - Enforces `validateDevRequest` (loopback host, matching port — fail closed if `allowedPort` undefined, reject cross-site `Sec-Fetch-Site`, require `Origin` when `Sec-Fetch-Site` is present, strict `Content-Type: application/json`).
   - Tightened `SAFE_BRANCH_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/` + `!id.includes('..')`; `resolveBranchDir` verifies `!lstatSync().isSymbolicLink()` and `realpathSync()` containment inside `branchesRoot + path.sep`; rejects symlinked `targetPath`.
   - `saveHostApiRegistryToDisk` enforces `validated.data.branchId === effectiveBranchId` and uses `writeFileAtomic`.
3. **XSS, URL & Export Injection Prevention:**
   - Zero `v-html` in `HostApiLifecyclePanel.vue`.
   - `vbotWorkTaskUrl` validated via strict `isSafeHttpUrl` (`http:` / `https:` only, no control chars/credentials) in both Zod schema and template `<a :href="..." target="_blank" rel="noopener noreferrer">`.
   - CSV export (`escapeCsvCell`): normalize `\r\n`/`\r` → `\n`, test `/^[\s\uFEFF\u00A0]*[=+\-@\t\r|]/`, prepend `'`, RFC-4180 quote, apply uniformly to **every column**, prepend UTF-8 BOM `\uFEFF` on download.
   - Markdown export escapes backticks/HTML brackets in user-supplied `reason`/`notes`/`path`; export filenames pass through `slugifyFilename()`.
- **Admin Gate & Race Safety:**
   - Every method in `useHostApiWorkspace` starts with `if (!__ENABLE_TECH_MODE__) return;` and dynamically `await import(...)`s `hostApiClient.ts` / `hostApiEngine.ts` so Vite dead-code elimination removes all Host API identifiers from `dist-public`. Host API capability probing (`/__vbot-dev/status`) runs **inside `useHostApiWorkspace`** (guarded by `if (!__ENABLE_TECH_MODE__ || !import.meta.env.DEV) return;`) — **not** in public-reachable `useFlowDrafts.ts`.
   - `useHostApiWorkspace` maintains `hostApiLoadSeq`, `hostApiSaveSeq`, `hostApiScanSeq`, and `AbortController` aborted on `resetHostApiOnLock()` / branch switch. Also resets `reappearedIds`, `massVanishWarning`, and `hasUnsavedScan` on branch switch and lock. Checks `!isMiniAppOnlyMode.value` before/after awaits.
   - When opening `CreateVbotWorkTaskModal` from an API row, `App.vue` captures `{ branchId, entryId }` so `@created` verifies `isSafeHttpUrl(task.url)` and writes back only to that exact entry & branch.
   - `loadHostApiDraft` validates with a strict Zod delta schema, drops prototype keys (`__proto__`, `constructor`, `prototype`), and verifies `draft.branchId === branchId`.

---

## 7. UI & Component Contracts (`ApiAtlasPanel.vue` + `HostApiLifecyclePanel.vue`)

- **`ApiAtlasPanel.vue`:** root changed to `flex min-h-0 flex-1 flex-col overflow-hidden` so the 2-tab bar (`Flow Atlas` | `Host API Lifecycle`) stays fixed while panels scroll independently. `HostApiLifecyclePanel` loaded via `defineAsyncComponent`.
- **Exact Props/Emits chain (`App.vue` → `GovernanceHubModal` → `ApiAtlasPanel` → `HostApiLifecyclePanel`):**
  - `GovernanceHubModal` / `ApiAtlasPanel` props: `hostApiRegistry: HostApiRegistryFile | null`, `activeBranchId: string`, `hostApiHasDraft: boolean`, `hostApiHasUnsavedScan: boolean`, `hostApiCanUndo: boolean`, `hostApiSaving: boolean`, `hostApiScanning: boolean`, `localDevWritable: boolean`, `hostApiCapabilities: { scan: boolean; save: boolean }`, `hostApiReappearedIds: string[]`, `hostApiMassVanishWarning: string | null`, `vbotWorkFallbackUrl?: string`. (`ApiAtlasPanel` maps `hostApiCapabilities.scan` → `canScan`, `hostApiCapabilities.save` → `canSave`, `hostApiHasUnsavedScan` → `hasUnsavedScan`, `hostApiReappearedIds` → `reappearedIds`, `hostApiMassVanishWarning` → `massVanishWarning` on `HostApiLifecyclePanel`.)
  - Emits: `update:hostApiRegistry [HostApiRegistryFile]`, `undoHostApiDraft`, `discardHostApiDraft`, `saveHostApiLocal`, `scanHostApis [{ mode: 'git_ref' | 'working_tree'; iosRef?: string; androidRef?: string }]`, `createTaskDraft [VbotWorkTaskDraft]`, `openSourcePeek [SourcePeekLaunchContext]`, `jumpToNode [string]`.
- **`HostApiLifecyclePanel.vue` features:**
  - Empty state when `registry === null` with direct Scan trigger (when local dev scan capability enabled) or CLI instruction (`pnpm run sync:host-apis`).
  - Header bar: branch badge, mode badge (`git_ref` / `working_tree`), short commit SHAs + `scannedAt`, Draft badge + Undo/Discard/Save (Save warns/confirms if >30% vanished), Scan control, Export `.md` / `.csv`.
  - 5 clickable KPI cards (`active`, `unused`, `commented_out`, `keep_exception`, `removed`).
  - Multi-facet filters: search, domain, platform parity, per-platform status, cleanup stage, reset.
  - Split master-detail list + triage drawer: Method, Path, Domain, iOS/Android badges (caller count, `commentedCallerCount`, `Dead wrapper?`, `Ambiguous`, `Reappeared!`), Flow link count, Triage badge, Source Peek buttons passing explicit `platform` + `iosLine`/`androidLine`, triage edit form (works as local draft even when `localDevWritable === false`), and **Tạo task VBot Work dọn API**.

---

## 8. Edge Cases & Known Limitations

- **Dynamic/Concatenated URLs:** Endpoints built dynamically at runtime rather than string literals may be missed; `ambiguousSymbol` and manual `keep_exception` / `notes` triage cover exceptions.
- **Caller Blind Spots:** Function references without trailing `(`/`{` (e.g., `items.map(APIService.getItem)`, `viewModel::load`), XML DataBinding, Compose/SwiftUI indirect lambdas, and DI wiring cannot be 100% resolved statically. Single-hop `isDeadWrapper` is strictly informational, never auto-removing an endpoint.
- **Source Peek 300 KB Limit:** Scanner accepts source files up to `1 MB`, whereas `readLocalSourceFile` in `plugins/dev/gitRoutes.ts` caps Source Peek at `300 KB` / `4000 lines`; UI shows a friendly notice when a file exceeds Source Peek's limit.
- **Large Repo / Timeout Safety:** Bounded blob SHAs, 32 MB cumulative byte cap, 15s timeout, HTTP 429 concurrency lock, and sanitized errors prevent dev-server crashes or OOM.
- **Local Dev `useAdminGate` Note:** `useAdminGate` is a client-side UI gate (starts unlocked in `import.meta.env.DEV`); real write protection is enforced server-side by `validateDevRequest` (loopback-only, internal dev server only).
