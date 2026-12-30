// src/core/hostApiScanner.ts
import {
  buildHostApiCanonicalKey,
  canonicalizeHostApiPath,
  type HostApiCallSite,
  type HostApiDeadScreenItem,
  type HostApiDeadScreenKind,
  type HostApiDeclaration,
  type HostApiEntry,
  type HostApiHttpMethod,
  type HostApiPlatformPresence,
  type HostApiRegistryFile,
} from '../data/hostApiSchema.ts';
import type { FlowNodeData, MergedFlowDataset } from '../data/schema.ts';
import { inferHostApiDomain } from './hostApiEngine.ts';

export interface HostApiSourceFile {
  path: string;
  content: string;
}

export interface HostApiScanInput {
  branchId: string;
  mode: 'git_ref' | 'working_tree';
  scannedAt?: string;
  iosRef?: string;
  iosCommit?: string;
  androidRef?: string;
  androidCommit?: string;
  iosFiles: readonly HostApiSourceFile[];
  androidFiles: readonly HostApiSourceFile[];
  flowEndpoints?: ReadonlyMap<string, readonly string[]>;
}

const MAX_CALLERS_PER_PLATFORM = 20;
const MAX_SNIPPET_LENGTH = 200;

const IOS_DECLARATION_INCLUDED_EXACT = new Set([
  'VBot/Service/Automation/CallTicketRepository.swift',
  'VBot/Service/Automation/CallAutomationConfigStore.swift',
  'VBot/Service/ProjectUserStateRepository.swift',
  'VBot/Service/BaseService.swift',
]);

const IOS_DECLARATION_EXCLUDED_EXACT = new Set([
  'VBot/Service/VPMRoleService.swift',
  'VBot/Service/Automation/ModuleTokenScopeHelper.swift',
  'VBot/Service/UserDefaults+Constant.swift',
]);

function isIosDeclarationFile(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (IOS_DECLARATION_EXCLUDED_EXACT.has(norm)) return false;
  if (IOS_DECLARATION_INCLUDED_EXACT.has(norm)) return true;
  return norm.startsWith('VBot/Service/API/Endpoints/APIService+') && norm.endsWith('.swift');
}

function isAndroidDeclarationFile(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  return norm.startsWith('app/src/main/java/') && (norm.endsWith('.kt') || norm.endsWith('.java'));
}

export function stripCommentsPreservingLines(content: string): {
  activeLines: string[];
  commentedLines: string[];
} {
  const activeChars: string[] = [];
  const commentedChars: string[] = [];

  let i = 0;
  const n = content.length;
  let inLineComment = false;
  let blockCommentDepth = 0;
  let inString = false;
  let inTripleString = false;
  let rawStringHashes = 0;

  const pushBoth = (active: string, commented: string) => {
    activeChars.push(active);
    commentedChars.push(commented);
  };

  while (i < n) {
    const ch = content[i];
    const next = i + 1 < n ? content[i + 1] : '';

    if (ch === '\r') {
      i += 1;
      continue;
    }

    if (ch === '\n') {
      inLineComment = false;
      pushBoth('\n', '\n');
      i += 1;
      continue;
    }

    if (inLineComment) {
      pushBoth(' ', ch);
      i += 1;
      continue;
    }

    if (blockCommentDepth > 0) {
      if (ch === '/' && next === '*') {
        blockCommentDepth += 1;
        pushBoth('  ', '/*');
        i += 2;
        continue;
      }
      if (ch === '*' && next === '/') {
        blockCommentDepth -= 1;
        pushBoth('  ', '*/');
        i += 2;
        continue;
      }
      pushBoth(' ', ch);
      i += 1;
      continue;
    }

    if (inTripleString) {
      if (ch === '"' && content[i + 1] === '"' && content[i + 2] === '"') {
        inTripleString = false;
        pushBoth('"""', '   ');
        i += 3;
        continue;
      }
      pushBoth(ch, ' ');
      i += 1;
      continue;
    }

    if (inString) {
      if (rawStringHashes === 0 && ch === '\\' && i + 1 < n && content[i + 1] !== '\n') {
        pushBoth(ch + content[i + 1], '  ');
        i += 2;
        continue;
      }
      if (ch === '"') {
        if (rawStringHashes > 0) {
          let hashes = 0;
          while (i + 1 + hashes < n && content[i + 1 + hashes] === '#') {
            hashes += 1;
          }
          if (hashes >= rawStringHashes) {
            const close = `"${'#'.repeat(rawStringHashes)}`;
            pushBoth(close, ' '.repeat(close.length));
            i += close.length;
            inString = false;
            rawStringHashes = 0;
            continue;
          }
        } else {
          inString = false;
          pushBoth('"', ' ');
          i += 1;
          continue;
        }
      }
      pushBoth(ch, ' ');
      i += 1;
      continue;
    }

    // Check comment starts
    if (ch === '/' && next === '/') {
      inLineComment = true;
      pushBoth('  ', '//');
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      blockCommentDepth = 1;
      pushBoth('  ', '/*');
      i += 2;
      continue;
    }

    // Swift raw extended string #"..."#
    if (ch === '#') {
      let hashes = 0;
      while (i + hashes < n && content[i + hashes] === '#') {
        hashes += 1;
      }
      if (i + hashes < n && content[i + hashes] === '"') {
        rawStringHashes = hashes;
        inString = true;
        const opener = `${'#'.repeat(hashes)}"`;
        pushBoth(opener, ' '.repeat(opener.length));
        i += opener.length;
        continue;
      }
    }

    // Triple-quoted string """..."""
    if (ch === '"' && content[i + 1] === '"' && content[i + 2] === '"') {
      inTripleString = true;
      pushBoth('"""', '   ');
      i += 3;
      continue;
    }

    if (ch === '"') {
      inString = true;
      pushBoth('"', ' ');
      i += 1;
      continue;
    }

    pushBoth(ch, ' ');
    i += 1;
  }

  return {
    activeLines: activeChars.join('').split('\n'),
    commentedLines: commentedChars.join('').split('\n'),
  };
}

export function redactSnippetSecrets(raw: string): string {
  let s = raw.trim().replace(/\s+/g, ' ');
  s = s.replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]');
  s = s.replace(/\bBasic\s+\S+/gi, 'Basic [REDACTED]');
  s = s.replace(/\beyJ[A-Za-z0-9._-]+/g, '[REDACTED]');
  s = s.replace(
    /(\b(?:password|passwd|secret|client_secret|access_token|refresh_token|token|api[_-]?key|x-api-key|authorization)\b\s*[:=]\s*["'])[^"']*(["'])/gi,
    '$1[REDACTED]$2',
  );
  s = s.replace(/[A-Za-z0-9+/=_-]{24,}/g, (match) => {
    // Preserve readable URL paths and identifier names without digits/secret entropy
    if (/^[a-zA-Z]+$/.test(match)) return match;
    return '[REDACTED]';
  });
  return s.slice(0, MAX_SNIPPET_LENGTH);
}

function normalizeHttpMethod(raw: string): HostApiHttpMethod {
  const m = raw
    .trim()
    .toUpperCase()
    .replace(/^[.-]+/, '');
  if (m === 'GET' || m === 'POST' || m === 'PUT' || m === 'DELETE' || m === 'PATCH') {
    return m;
  }
  return 'OTHER';
}

function extractServiceName(relPath: string): string {
  const base = relPath.split('/').pop() ?? relPath;
  return base.replace(/\.(swift|kt|java)$/i, '');
}

interface ScannedDecl {
  method: HostApiHttpMethod;
  path: string;
  declaration: HostApiDeclaration;
}

const SWIFT_FUNC_RE = /\bfunc\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/;
const SWIFT_SEND_REQ_RE =
  /(?:BaseService\.)?sendRequest(?:Json)?\s*\(\s*-?\.([A-Za-z]+)[\s\S]*?path\s*:\s*"([^"]+)"/;
const SWIFT_SEND_REQ_SIMPLE_RE = /(?:BaseService\.)?sendRequest(?:Json)?\s*\(\s*-?\.([A-Za-z]+)/;
const SWIFT_UPLOAD_RE = /sendUploadRequestt\s*\([^)]*path\s*:\s*"([^"]+)"/;
const SWIFT_PATH_VAR_RE =
  /\blet\s+(?:normalizedPath|path|fullUrl)\s*=\s*[^"]*"([^"]*\/api\/[^"]+)"/i;
const SWIFT_AF_REQ_RE = /AF\.request\s*\([^"]*"([^"]*\/api\/[^"]+)"/i;
const SWIFT_AF_METHOD_RE = /method\s*:\s*\.([A-Za-z]+)/;

function parseSwiftDeclarationsFromLines(
  lines: readonly string[],
  filePath: string,
  serviceName: string,
  isCommented: boolean,
): ScannedDecl[] {
  const decls: ScannedDecl[] = [];
  const seenLocal = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fnMatch = SWIFT_FUNC_RE.exec(line);
    if (!fnMatch) continue;
    const symbol = fnMatch[1];

    // Skip generic HTTP transport helpers in BaseService.swift whose path is a parameter variable
    if (
      filePath.endsWith('/BaseService.swift') &&
      (symbol === 'sendRequest' || symbol === 'sendRequestJson' || symbol === 'sendUploadRequestt')
    ) {
      continue;
    }

    const windowEnd = Math.min(lines.length, i + 40);
    let bodyChunk = '';
    for (let j = i; j < windowEnd; j += 1) {
      if (j > i && SWIFT_FUNC_RE.test(lines[j])) break;
      bodyChunk += `${lines[j]}\n`;
    }

    let method: HostApiHttpMethod | null = null;
    let rawPath: string | null = null;

    const uploadMatch = SWIFT_UPLOAD_RE.exec(bodyChunk);
    if (uploadMatch) {
      method = 'POST';
      rawPath = uploadMatch[1];
    }

    if (!rawPath) {
      const sendMatch = SWIFT_SEND_REQ_RE.exec(bodyChunk);
      if (sendMatch) {
        method = normalizeHttpMethod(sendMatch[1]);
        rawPath = sendMatch[2];
      }
    }

    if (!rawPath) {
      const pathVarMatch = SWIFT_PATH_VAR_RE.exec(bodyChunk);
      if (pathVarMatch) {
        rawPath = pathVarMatch[1];
        const sendMethodMatch = SWIFT_SEND_REQ_SIMPLE_RE.exec(bodyChunk);
        const afMethodMatch = SWIFT_AF_METHOD_RE.exec(bodyChunk);
        method = sendMethodMatch
          ? normalizeHttpMethod(sendMethodMatch[1])
          : afMethodMatch
            ? normalizeHttpMethod(afMethodMatch[1])
            : 'POST';
      }
    }

    if (!rawPath) {
      const afMatch = SWIFT_AF_REQ_RE.exec(bodyChunk);
      if (afMatch) {
        rawPath = afMatch[1];
        const afMethodMatch = SWIFT_AF_METHOD_RE.exec(bodyChunk);
        method = afMethodMatch ? normalizeHttpMethod(afMethodMatch[1]) : 'POST';
      }
    }

    if (!rawPath || !method || !rawPath.toLowerCase().includes('/api/')) continue;

    const canonicalPath = canonicalizeHostApiPath(rawPath);
    const dedupeKey = `${method}|${canonicalPath.toLowerCase()}|${symbol}`;
    if (seenLocal.has(dedupeKey)) continue;
    seenLocal.add(dedupeKey);

    decls.push({
      method,
      path: canonicalPath,
      declaration: {
        file: filePath,
        line: i + 1,
        symbol,
        serviceName,
        isCommented,
      },
    });
  }

  return decls;
}

const RETROFIT_ANN_RE = /@(GET|POST|PUT|DELETE|PATCH|HTTP)\s*\(/;
const RETROFIT_SIMPLE_PATH_RE = /@(GET|POST|PUT|DELETE|PATCH)\s*\(\s*"([^"]+)"/;
const RETROFIT_HTTP_METHOD_RE = /method\s*=\s*"([A-Za-z]+)"/;
const RETROFIT_HTTP_PATH_RE = /path\s*=\s*"([^"]+)"/;
const ANDROID_FUN_RE = /\bfun\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/;
const ANDROID_JAVA_METHOD_RE = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/;

function parseAndroidDeclarationsFromLines(
  lines: readonly string[],
  filePath: string,
  serviceName: string,
  isCommented: boolean,
): ScannedDecl[] {
  const decls: ScannedDecl[] = [];
  const seenLocal = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const annMatch = RETROFIT_ANN_RE.exec(lines[i]);
    if (!annMatch) continue;

    const windowEnd = Math.min(lines.length, i + 25);
    const chunkLines: string[] = [];
    for (let j = i; j < windowEnd; j += 1) {
      chunkLines.push(lines[j]);
    }
    const chunk = chunkLines.join('\n');

    let method: HostApiHttpMethod | null = null;
    let rawPath: string | null = null;

    if (annMatch[1].toUpperCase() === 'HTTP') {
      const mMatch = RETROFIT_HTTP_METHOD_RE.exec(chunk);
      const pMatch = RETROFIT_HTTP_PATH_RE.exec(chunk);
      if (mMatch && pMatch) {
        method = normalizeHttpMethod(mMatch[1]);
        rawPath = pMatch[1];
      }
    } else {
      const sMatch = RETROFIT_SIMPLE_PATH_RE.exec(chunk);
      if (sMatch) {
        method = normalizeHttpMethod(sMatch[1]);
        rawPath = sMatch[2];
      }
    }

    if (!method || !rawPath) continue;

    let symbol: string | null = null;
    for (let j = i + 1; j < windowEnd; j += 1) {
      const l = lines[j];
      if (!l.trim()) continue;
      if (l.trim().startsWith('@')) continue;
      const funMatch = ANDROID_FUN_RE.exec(l);
      if (funMatch) {
        symbol = funMatch[1];
        break;
      }
      if (!l.includes('=') && !l.trim().startsWith('method') && !l.trim().startsWith('path')) {
        const jMatch = ANDROID_JAVA_METHOD_RE.exec(l);
        if (jMatch && jMatch[1] !== 'if' && jMatch[1] !== 'for' && jMatch[1] !== 'while') {
          symbol = jMatch[1];
          break;
        }
      }
    }

    if (!symbol) continue;
    const canonicalPath = canonicalizeHostApiPath(rawPath);
    const dedupeKey = `${method}|${canonicalPath.toLowerCase()}|${symbol}`;
    if (seenLocal.has(dedupeKey)) continue;
    seenLocal.add(dedupeKey);

    decls.push({
      method,
      path: canonicalPath,
      declaration: {
        file: filePath,
        line: i + 1,
        symbol,
        serviceName,
        isCommented,
      },
    });
  }

  return decls;
}

const CALL_IDENT_RE = /[A-Za-z_][A-Za-z0-9_]*\s*[({]/g;
const WRAPPER_FILE_RE = /(?:Repository|ViewModel|Store)\.(?:swift|kt|java)$/i;
const METHOD_DEF_SWIFT_RE = /\bfunc\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/;
const METHOD_DEF_KT_RE = /\bfun\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/;
const LIFECYCLE_SKIP_NAMES = new Set([
  'onCreate',
  'onStart',
  'onResume',
  'onPause',
  'onStop',
  'onDestroy',
  'onCleared',
  'viewDidLoad',
  'viewWillAppear',
  'viewDidAppear',
  'deinit',
  'init',
]);

interface EnclosingMethodInfo {
  name: string;
  isPublicHook: boolean;
}

function findEnclosingMethodForLine(
  activeLines: readonly string[],
  targetLineIdx: number,
  isSwift: boolean,
): EnclosingMethodInfo | null {
  const defRe = isSwift ? METHOD_DEF_SWIFT_RE : METHOD_DEF_KT_RE;
  let braceBalance = 0;

  for (let i = targetLineIdx; i >= 0; i -= 1) {
    const line = activeLines[i];
    const m = defRe.exec(line);
    if (m && braceBalance <= 0) {
      const prevLine = i > 0 ? activeLines[i - 1] : '';
      const header = `${prevLine} ${line}`;
      const isPublicHook =
        LIFECYCLE_SKIP_NAMES.has(m[1]) ||
        /\boverride\b/.test(header) ||
        /@objc\b/.test(header) ||
        /@IBAction\b/.test(header);
      return { name: m[1], isPublicHook };
    }
    for (let k = line.length - 1; k >= 0; k -= 1) {
      const ch = line[k];
      if (ch === '}') braceBalance += 1;
      else if (ch === '{') braceBalance -= 1;
    }
  }
  return null;
}

interface RawCallerEntry {
  site: HostApiCallSite;
  wrapperMethod: EnclosingMethodInfo | null;
  isWrapperFile: boolean;
}

const EXCLUDED_CONTAINER_TYPES = new Set(['APIService', 'BaseService', 'API']);
const GENERIC_TYPE_DENY_LIST = new Set([
  'Data',
  'Error',
  'State',
  'Type',
  'Item',
  'Node',
  'View',
  'Result',
  'Builder',
  'Companion',
  'Factory',
  'Callback',
  'Listener',
  'Delegate',
]);

const ANDROID_API_SINK_FILE_RE = /(?:^|\/)(?:API|[A-Za-z0-9_]*ApiService)\.(?:kt|java)$/i;
const SWIFT_TYPE_DECL_RE = /\b(?:class|struct|enum|actor|protocol)\s+((?:[A-Z]|q[A-Z])[A-Za-z0-9_]*)\b/g;
const SWIFT_EXT_DECL_RE = /\bextension\s+((?:[A-Z]|q[A-Z])[A-Za-z0-9_]*)\b/g;
const KT_TYPE_DECL_RE = /\b(?:class|object|interface|enum\s+class)\s+([A-Z][A-Za-z0-9_]*)\b/g;
const PASCAL_IDENT_RE = /\b((?:[A-Z]|q[A-Z])[A-Za-z0-9_]{2,})\b/g;
const IMPORT_OR_PKG_LINE_RE = /^\s*(?:import|package)\s+/;

const IOS_SEED_BASENAME_RE = /^(AppDelegate|SceneDelegate|NotificationService)(\+[^.]+)?\.swift$/i;
const IOS_SEED_CODE_RE =
  /@(?:UIApplicationMain|main)\b|\b(?:UIApplicationDelegate|UISceneDelegate|UNNotificationServiceExtension|UNNotificationContentExtension|CXCallDirectoryProvider|PKPushRegistryDelegate)\b|:\s*App\b/;

const ANDROID_SEED_BASENAME_RE = /^(MyApplication|SplashActivity|MainActivity)\.(kt|java)$/i;
const ANDROID_SEED_CODE_RE =
  /(?<!abstract\s)\bclass\s+[A-Za-z0-9_]+[^{]*:\s*[^{]*\b(Application|LocalizationApplication|FirebaseMessagingService|BroadcastReceiver|Service|LocalizationService|ContentProvider|Worker|CoroutineWorker|JobService|TileService|ConnectionService)\b/;

function isApiSinkFile(relPath: string, platform: 'ios' | 'android'): boolean {
  if (platform === 'ios') {
    return isIosDeclarationFile(relPath);
  }
  return ANDROID_API_SINK_FILE_RE.test(relPath);
}

function stripStringsFromActiveLines(activeLines: readonly string[]): string[] {
  const joined = activeLines.join('\n');
  const out: string[] = [];
  let i = 0;
  const n = joined.length;
  let inString = false;
  let inTripleString = false;
  let rawStringHashes = 0;

  while (i < n) {
    const ch = joined[i];
    if (ch === '\n') {
      out.push('\n');
      i += 1;
      continue;
    }

    if (inTripleString) {
      if (ch === '"' && joined[i + 1] === '"' && joined[i + 2] === '"') {
        inTripleString = false;
        out.push('   ');
        i += 3;
        continue;
      }
      out.push(' ');
      i += 1;
      continue;
    }

    if (inString) {
      if (rawStringHashes === 0 && ch === '\\' && i + 1 < n && joined[i + 1] !== '\n') {
        out.push('  ');
        i += 2;
        continue;
      }
      if (ch === '"') {
        if (rawStringHashes > 0) {
          let hashes = 0;
          while (i + 1 + hashes < n && joined[i + 1 + hashes] === '#') {
            hashes += 1;
          }
          if (hashes >= rawStringHashes) {
            out.push(' '.repeat(1 + rawStringHashes));
            i += 1 + rawStringHashes;
            inString = false;
            rawStringHashes = 0;
            continue;
          }
        } else {
          inString = false;
          out.push(' ');
          i += 1;
          continue;
        }
      }
      out.push(' ');
      i += 1;
      continue;
    }

    if (ch === '#') {
      let hashes = 0;
      while (i + hashes < n && joined[i + hashes] === '#') {
        hashes += 1;
      }
      if (i + hashes < n && joined[i + hashes] === '"') {
        rawStringHashes = hashes;
        inString = true;
        out.push(' '.repeat(hashes + 1));
        i += hashes + 1;
        continue;
      }
    }

    if (ch === '"' && joined[i + 1] === '"' && joined[i + 2] === '"') {
      inTripleString = true;
      out.push('   ');
      i += 3;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out.push(' ');
      i += 1;
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out
    .join('')
    .split('\n')
    .map((line) => (IMPORT_OR_PKG_LINE_RE.test(line) ? '' : line));
}

function isValidIndexedType(name: string): boolean {
  if (name.length < 4) return false;
  if (EXCLUDED_CONTAINER_TYPES.has(name)) return false;
  if (GENERIC_TYPE_DENY_LIST.has(name)) return false;
  return true;
}

function buildUnreachableReason(callers: readonly RawCallerEntry[]): string {
  const uniqueBasenames: string[] = [];
  const seen = new Set<string>();
  for (const caller of callers) {
    const base = caller.site.file.split('/').pop() ?? caller.site.file;
    if (seen.has(base)) continue;
    seen.add(base);
    uniqueBasenames.push(base);
  }
  const shown = uniqueBasenames.slice(0, 3);
  const remaining = uniqueBasenames.length - shown.length;
  const suffix = remaining > 0 ? ` (+${remaining} file khác)` : '';
  const msg = `Chỉ gọi từ ${shown.join(', ')}${suffix} — không tìm thấy đường dẫn từ entry point`;
  return msg.slice(0, 300);
}

function classifyDeadScreenKind(
  relPath: string,
  primaryType: string,
  platform: 'ios' | 'android',
): HostApiDeadScreenKind | null {
  const base = relPath.split('/').pop() ?? relPath;
  if (platform === 'ios') {
    if (/ViewController\.swift$/i.test(base) || /ViewController$/i.test(primaryType)) {
      return 'view_controller';
    }
    if (/ViewModel\.swift$/i.test(base) || /ViewModel$/i.test(primaryType)) {
      return 'viewmodel';
    }
    if (/BottomSheet/i.test(base) || /BottomSheet/i.test(primaryType)) {
      return 'bottom_sheet';
    }
    if (/(?:Dialog|Popup|AlertView)/i.test(base) || /(?:Dialog|Popup|AlertView)/i.test(primaryType)) {
      return 'dialog';
    }
    return null;
  }
  if (/Activity\.(?:kt|java)$/i.test(base) || /Activity$/.test(primaryType)) {
    return 'activity';
  }
  if (/Fragment\.(?:kt|java)$/i.test(base) || /Fragment$/.test(primaryType)) {
    return 'fragment';
  }
  if (/ViewModel[A-Za-z0-9_]*\.(?:kt|java)$/i.test(base) || /ViewModel/.test(primaryType)) {
    return 'viewmodel';
  }
  if (/(?:BottomSheet|BS)\.(?:kt|java)$/i.test(base) || /BottomSheet/.test(primaryType)) {
    return 'bottom_sheet';
  }
  if (/(?:Dialog|Popup)\.(?:kt|java)$/i.test(base) || /Dialog/.test(primaryType)) {
    return 'dialog';
  }
  return null;
}

function sortDeadScreens(items: HostApiDeadScreenItem[]): HostApiDeadScreenItem[] {
  return [...items].sort((a, b) => {
    const apiDiff = b.apiIds.length - a.apiIds.length;
    if (apiDiff !== 0) return apiDiff;
    const lineDiff = b.lineCount - a.lineCount;
    if (lineDiff !== 0) return lineDiff;
    return a.file.localeCompare(b.file);
  });
}

function computePlatformReachability(
  tokenizedCache: ReadonlyMap<
    string,
    { rawLines: string[]; activeLines: string[]; commentedLines: string[] }
  >,
  platform: 'ios' | 'android',
): {
  hasSeeds: boolean;
  reachableFiles: Set<string>;
  declaredTypesByFile: Map<string, Set<string>>;
} {
  const isSwift = platform === 'ios';
  const codeByFile = new Map<string, string>();
  const typeToFiles = new Map<string, Set<string>>();
  const declaredTypesByFile = new Map<string, Set<string>>();

  const addTypeFile = (typeName: string, relPath: string) => {
    let set = typeToFiles.get(typeName);
    if (!set) {
      set = new Set<string>();
      typeToFiles.set(typeName, set);
    }
    set.add(relPath);
  };

  // Pass 1: strip strings/imports and index declared types
  for (const [relPath, tok] of tokenizedCache.entries()) {
    const codeLines = stripStringsFromActiveLines(tok.activeLines);
    const codeText = codeLines.join('\n');
    codeByFile.set(relPath, codeText);

    if (isApiSinkFile(relPath, platform)) continue;

    const declRe = isSwift ? SWIFT_TYPE_DECL_RE : KT_TYPE_DECL_RE;
    declRe.lastIndex = 0;
    let match = declRe.exec(codeText);
    while (match !== null) {
      const typeName = match[1];
      if (isValidIndexedType(typeName)) {
        addTypeFile(typeName, relPath);
        let fileTypes = declaredTypesByFile.get(relPath);
        if (!fileTypes) {
          fileTypes = new Set<string>();
          declaredTypesByFile.set(relPath, fileTypes);
        }
        fileTypes.add(typeName);
      }
      match = declRe.exec(codeText);
    }
  }

  // Pass 2 (iOS only): index `extension TypeName` for already-known project types
  if (isSwift) {
    for (const [relPath, codeText] of codeByFile.entries()) {
      if (isIosDeclarationFile(relPath)) continue;
      SWIFT_EXT_DECL_RE.lastIndex = 0;
      let match = SWIFT_EXT_DECL_RE.exec(codeText);
      while (match !== null) {
        const typeName = match[1];
        if (isValidIndexedType(typeName) && typeToFiles.has(typeName)) {
          addTypeFile(typeName, relPath);
        }
        match = SWIFT_EXT_DECL_RE.exec(codeText);
      }
    }
  }

  // Detect entry-point seed files
  const seedFiles = new Set<string>();
  const seedBasenameRe = isSwift ? IOS_SEED_BASENAME_RE : ANDROID_SEED_BASENAME_RE;
  const seedCodeRe = isSwift ? IOS_SEED_CODE_RE : ANDROID_SEED_CODE_RE;

  for (const [relPath, codeText] of codeByFile.entries()) {
    const basename = relPath.split('/').pop() ?? relPath;
    if (seedBasenameRe.test(basename) || seedCodeRe.test(codeText)) {
      seedFiles.add(relPath);
    }
  }

  if (seedFiles.size === 0) {
    return { hasSeeds: false, reachableFiles: new Set<string>(), declaredTypesByFile };
  }

  // Forward BFS from seed files (and all files defining/extending seed types)
  const reachableFiles = new Set<string>();
  const queue: string[] = [];
  const enqueue = (file: string) => {
    if (reachableFiles.has(file)) return;
    reachableFiles.add(file);
    queue.push(file);
  };

  for (const seed of seedFiles) {
    enqueue(seed);
    const seedTypes = declaredTypesByFile.get(seed);
    if (!seedTypes) continue;
    for (const typeName of seedTypes) {
      const filesForType = typeToFiles.get(typeName);
      if (!filesForType) continue;
      for (const extFile of filesForType) {
        enqueue(extFile);
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (isApiSinkFile(current, platform)) continue;

    const codeText = codeByFile.get(current);
    if (!codeText) continue;

    PASCAL_IDENT_RE.lastIndex = 0;
    let match = PASCAL_IDENT_RE.exec(codeText);
    while (match !== null) {
      const ident = match[1];
      const targets = typeToFiles.get(ident);
      if (targets) {
        for (const targetFile of targets) {
          enqueue(targetFile);
        }
      }
      match = PASCAL_IDENT_RE.exec(codeText);
    }
  }

  return { hasSeeds: true, reachableFiles, declaredTypesByFile };
}

function scanPlatform(
  files: readonly HostApiSourceFile[],
  platform: 'ios' | 'android',
): {
  entries: Map<
    string,
    { method: HostApiHttpMethod; path: string; presence: HostApiPlatformPresence }
  >;
  deadScreens: HostApiDeadScreenItem[];
} {
  const isSwift = platform === 'ios';
  const tokenizedCache = new Map<
    string,
    { rawLines: string[]; activeLines: string[]; commentedLines: string[] }
  >();
  const declarations: ScannedDecl[] = [];
  const symbolCounts = new Map<string, number>();
  const declFileSymbols = new Set<string>();

  for (const file of files) {
    const relPath = file.path.replace(/\\/g, '/').replace(/^\/+/, '');
    const tokens = stripCommentsPreservingLines(file.content);
    const rawLines = file.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    tokenizedCache.set(relPath, { rawLines, ...tokens });

    const isDeclFile = isSwift ? isIosDeclarationFile(relPath) : isAndroidDeclarationFile(relPath);
    if (!isDeclFile) continue;

    const serviceName = extractServiceName(relPath);
    const activeDecls = isSwift
      ? parseSwiftDeclarationsFromLines(tokens.activeLines, relPath, serviceName, false)
      : parseAndroidDeclarationsFromLines(tokens.activeLines, relPath, serviceName, false);
    const commentedDecls = isSwift
      ? parseSwiftDeclarationsFromLines(tokens.commentedLines, relPath, serviceName, true)
      : parseAndroidDeclarationsFromLines(tokens.commentedLines, relPath, serviceName, true);

    for (const d of [...activeDecls, ...commentedDecls]) {
      declarations.push(d);
      symbolCounts.set(d.declaration.symbol, (symbolCounts.get(d.declaration.symbol) ?? 0) + 1);
      declFileSymbols.add(`${relPath}|${d.declaration.symbol}|${d.declaration.line}`);
    }
  }

  const declaredSymbols = new Set(symbolCounts.keys());
  const activeCallersBySymbol = new Map<string, RawCallerEntry[]>();
  const commentedCountBySymbol = new Map<string, number>();
  const allActiveCallCounts = new Map<string, number>();

  for (const [relPath, tok] of tokenizedCache.entries()) {
    const isWrapperFile = WRAPPER_FILE_RE.test(relPath);

    for (let i = 0; i < tok.activeLines.length; i += 1) {
      const line = tok.activeLines[i];
      if (!line.trim()) continue;
      CALL_IDENT_RE.lastIndex = 0;
      let match = CALL_IDENT_RE.exec(line);
      while (match !== null) {
        const sym = match[0].slice(0, -1).trim();
        allActiveCallCounts.set(sym, (allActiveCallCounts.get(sym) ?? 0) + 1);
        if (!declaredSymbols.has(sym)) {
          match = CALL_IDENT_RE.exec(line);
          continue;
        }
        // Skip declaration line itself
        if (declFileSymbols.has(`${relPath}|${sym}|${i + 1}`)) {
          match = CALL_IDENT_RE.exec(line);
          continue;
        }
        if (isSwift && /\bfunc\s+$/.test(line.slice(0, match.index))) {
          match = CALL_IDENT_RE.exec(line);
          continue;
        }
        if (!isSwift && /\bfun\s+$/.test(line.slice(0, match.index))) {
          match = CALL_IDENT_RE.exec(line);
          continue;
        }
        // On Android, skip calls inside the declaring Retrofit interface file itself
        if (!isSwift && isAndroidDeclarationFile(relPath)) {
          const isOwnDecl = declarations.some(
            (d) => d.declaration.file === relPath && d.declaration.symbol === sym,
          );
          if (isOwnDecl) {
            match = CALL_IDENT_RE.exec(line);
            continue;
          }
        }

        const list = activeCallersBySymbol.get(sym) ?? [];
        const wrapperMethod = isWrapperFile
          ? findEnclosingMethodForLine(tok.activeLines, i, isSwift)
          : null;
        list.push({
          site: {
            file: relPath,
            line: i + 1,
            snippet: redactSnippetSecrets(tok.rawLines[i] ?? line),
          },
          wrapperMethod,
          isWrapperFile,
        });
        activeCallersBySymbol.set(sym, list);
        match = CALL_IDENT_RE.exec(line);
      }
    }

    for (let i = 0; i < tok.commentedLines.length; i += 1) {
      const line = tok.commentedLines[i];
      if (!line.trim()) continue;
      CALL_IDENT_RE.lastIndex = 0;
      let match = CALL_IDENT_RE.exec(line);
      while (match !== null) {
        const sym = match[0].slice(0, -1).trim();
        if (
          declaredSymbols.has(sym) &&
          !declFileSymbols.has(`${relPath}|${sym}|${i + 1}`) &&
          !/\bfunc?\s+$/.test(line.slice(0, match.index))
        ) {
          commentedCountBySymbol.set(sym, (commentedCountBySymbol.get(sym) ?? 0) + 1);
        }
        match = CALL_IDENT_RE.exec(line);
      }
    }
  }

  // Group declarations by canonical key
  const grouped = new Map<
    string,
    { method: HostApiHttpMethod; path: string; decls: HostApiDeclaration[] }
  >();
  for (const d of declarations) {
    const key = buildHostApiCanonicalKey(d.method, d.path);
    const existing = grouped.get(key);
    if (existing) {
      existing.decls.push(d.declaration);
    } else {
      grouped.set(key, {
        method: d.method,
        path: d.path,
        decls: [d.declaration],
      });
    }
  }

  const out = new Map<
    string,
    { method: HostApiHttpMethod; path: string; presence: HostApiPlatformPresence }
  >();
  const reachabilityInfo = computePlatformReachability(tokenizedCache, platform);
  const fileToApiIds = new Map<string, Set<string>>();

  for (const [key, item] of grouped.entries()) {
    const hasActiveDecl = item.decls.some((d) => !d.isCommented);
    const allCallers: RawCallerEntry[] = [];
    let commentedCallerCount = 0;
    let ambiguousSymbol = false;
    const seenCallerKey = new Set<string>();

    for (const d of item.decls) {
      if ((symbolCounts.get(d.symbol) ?? 0) > 1) {
        ambiguousSymbol = true;
      }
      commentedCallerCount += commentedCountBySymbol.get(d.symbol) ?? 0;
      for (const entry of activeCallersBySymbol.get(d.symbol) ?? []) {
        const ck = `${entry.site.file}:${entry.site.line}`;
        if (!seenCallerKey.has(ck)) {
          seenCallerKey.add(ck);
          allCallers.push(entry);
        }
      }
    }

    const callerCount = allCallers.length;
    const detectedStatus = !hasActiveDecl ? 'commented_out' : callerCount > 0 ? 'active' : 'unused';

    let isDeadWrapper = false;
    if (callerCount > 0) {
      isDeadWrapper = allCallers.every((c) => {
        if (!c.isWrapperFile || !c.wrapperMethod || c.wrapperMethod.isPublicHook) {
          return false;
        }
        // Wrapper method has only its own definition occurrence (<= 1 call hit)
        const totalOccurrences = allActiveCallCounts.get(c.wrapperMethod.name) ?? 0;
        return totalOccurrences <= 1;
      });
    }

    let reachability: 'reachable' | 'unreachable_chain' | 'unknown' | undefined;
    let unreachableReason: string | undefined;
    if (reachabilityInfo.hasSeeds && detectedStatus === 'active' && callerCount > 0) {
      const hasReachableCaller = allCallers.some((c) =>
        reachabilityInfo.reachableFiles.has(c.site.file),
      );
      if (hasReachableCaller) {
        reachability = 'reachable';
      } else if (allCallers.some((c) => isApiSinkFile(c.site.file, platform))) {
        reachability = 'unknown';
      } else {
        reachability = 'unreachable_chain';
        unreachableReason = buildUnreachableReason(allCallers);
      }
    }

    const presence: HostApiPlatformPresence = {
      detectedStatus,
      declarations: item.decls.slice(0, 50),
      callerCount,
      callers: allCallers.slice(0, MAX_CALLERS_PER_PLATFORM).map((c) => c.site),
      commentedCallerCount,
      ...(isDeadWrapper ? { isDeadWrapper: true } : {}),
      ...(ambiguousSymbol ? { ambiguousSymbol: true } : {}),
      ...(reachability ? { reachability } : {}),
      ...(unreachableReason ? { unreachableReason } : {}),
    };

    if (detectedStatus === 'active') {
      const apiId = `${item.method} ${item.path}`;
      for (const c of allCallers) {
        let set = fileToApiIds.get(c.site.file);
        if (!set) {
          set = new Set<string>();
          fileToApiIds.set(c.site.file, set);
        }
        set.add(apiId);
      }
    }

    out.set(key, {
      method: item.method,
      path: item.path,
      presence,
    });
  }

  const deadScreens: HostApiDeadScreenItem[] = [];
  if (reachabilityInfo.hasSeeds) {
    for (const [relPath, tok] of tokenizedCache.entries()) {
      if (reachabilityInfo.reachableFiles.has(relPath)) continue;
      if (isApiSinkFile(relPath, platform)) continue;
      const types = reachabilityInfo.declaredTypesByFile.get(relPath);
      if (!types || types.size === 0) continue;

      const stem = (relPath.split('/').pop() ?? relPath).replace(/\.(swift|kt|java)$/i, '');
      const typeList = [...types];
      const primaryType =
        typeList.find((t) => t.toLowerCase() === stem.toLowerCase()) ?? typeList[0];
      const kind = classifyDeadScreenKind(relPath, primaryType, platform);
      if (!kind) continue;

      const apiIds = [...(fileToApiIds.get(relPath) ?? [])].sort().slice(0, 100);
      deadScreens.push({
        platform,
        file: relPath,
        primaryType: primaryType.slice(0, 160),
        kind,
        lineCount: Math.max(1, tok.rawLines.length),
        apiIds,
      });
    }
  }

  return { entries: out, deadScreens: sortDeadScreens(deadScreens) };
}

const FLOW_ENDPOINT_RE = /\b(GET|POST|PUT|DELETE|PATCH)?\s*(\/?api\/[^\s,;)\]]+)/gi;

export function buildFlowEndpointIndex(dataset: MergedFlowDataset): Map<string, string[]> {
  const index = new Map<string, string[]>();
  const addRef = (key: string, nodeId: string) => {
    const list = index.get(key) ?? [];
    if (!list.includes(nodeId)) {
      list.push(nodeId);
      index.set(key, list);
    }
  };

  const inspectNode = (node: FlowNodeData) => {
    const tokens: string[] = [
      ...(node.techDetail?.apisOrEvents ?? []),
      ...(node.techDetail?.byPlatform?.ios?.apisOrEvents ?? []),
      ...(node.techDetail?.byPlatform?.android?.apisOrEvents ?? []),
    ];
    for (const token of tokens) {
      FLOW_ENDPOINT_RE.lastIndex = 0;
      let m = FLOW_ENDPOINT_RE.exec(token);
      while (m !== null) {
        const rawMethod = m[1]?.trim().toUpperCase();
        const canonicalPath = canonicalizeHostApiPath(m[2]);
        const lowerPath = canonicalPath.toLowerCase();
        if (rawMethod) {
          addRef(`${rawMethod} ${lowerPath}`, node.id);
        } else {
          addRef(`* ${lowerPath}`, node.id);
        }
        m = FLOW_ENDPOINT_RE.exec(token);
      }
    }
  };

  const visited = new Set<string>();
  const walk = (parentId: string) => {
    if (visited.has(parentId)) return;
    visited.add(parentId);
    const sub = dataset.subtreesByParentId[parentId];
    if (!sub) return;
    for (const node of sub.nodes) {
      inspectNode(node);
      if (dataset.subtreesByParentId[node.id]) {
        walk(node.id);
      }
    }
  };

  inspectNode(dataset.rootNode);
  for (const b of dataset.branches) {
    inspectNode(b);
    walk(b.id);
  }
  for (const parentId of Object.keys(dataset.subtreesByParentId)) {
    walk(parentId);
  }

  return index;
}

export function scanHostApis(input: HostApiScanInput): HostApiRegistryFile {
  const scannedAt = input.scannedAt ?? new Date().toISOString();
  const scanDate = scannedAt.slice(0, 10);

  const iosResult = scanPlatform(input.iosFiles, 'ios');
  const androidResult = scanPlatform(input.androidFiles, 'android');

  const allKeys = new Set<string>([...iosResult.entries.keys(), ...androidResult.entries.keys()]);
  const entries: HostApiEntry[] = [];

  for (const key of allKeys) {
    const iosItem = iosResult.entries.get(key);
    const androidItem = androidResult.entries.get(key);
    const primary = androidItem ?? iosItem;
    if (!primary) continue;

    const lowerPath = primary.path.toLowerCase();
    const flowIds = new Set<string>([
      ...(input.flowEndpoints?.get(`${primary.method} ${lowerPath}`) ?? []),
      ...(input.flowEndpoints?.get(`* ${lowerPath}`) ?? []),
    ]);

    const serviceHint = primary.presence.declarations[0]?.serviceName ?? '';

    entries.push({
      id: `${primary.method} ${primary.path}`,
      method: primary.method,
      path: primary.path,
      domain: inferHostApiDomain(primary.path, serviceHint),
      flowNodeIds: [...flowIds].slice(0, 50),
      ...(iosItem ? { ios: iosItem.presence } : {}),
      ...(androidItem ? { android: androidItem.presence } : {}),
      lastSeenAt: scanDate,
    });
  }

  entries.sort((a, b) => {
    const dom = a.domain.localeCompare(b.domain);
    if (dom !== 0) return dom;
    const p = a.path.toLowerCase().localeCompare(b.path.toLowerCase());
    if (p !== 0) return p;
    return a.method.localeCompare(b.method);
  });

  const canonicalIdMap = new Map<string, string>();
  for (const e of entries) {
    canonicalIdMap.set(buildHostApiCanonicalKey(e.method, e.path), e.id);
  }
  const deadScreens = sortDeadScreens([...iosResult.deadScreens, ...androidResult.deadScreens])
    .slice(0, 500)
    .map((screen) => ({
      ...screen,
      apiIds: screen.apiIds.map((rawId) => {
        const sp = rawId.indexOf(' ');
        if (sp <= 0) return rawId;
        const m = rawId.slice(0, sp) as HostApiHttpMethod;
        const p = rawId.slice(sp + 1);
        return canonicalIdMap.get(buildHostApiCanonicalKey(m, p)) ?? rawId;
      }),
    }));

  return {
    schemaVersion: '1.0',
    branchId: input.branchId,
    scanMeta: {
      mode: input.mode,
      scannedAt,
      ...(input.iosRef ? { iosRef: input.iosRef } : {}),
      ...(input.iosCommit ? { iosCommit: input.iosCommit } : {}),
      ...(input.androidRef ? { androidRef: input.androidRef } : {}),
      ...(input.androidCommit ? { androidCommit: input.androidCommit } : {}),
      iosFileCount: input.iosFiles.length,
      androidFileCount: input.androidFiles.length,
    },
    entries,
    ...(deadScreens.length > 0 ? { deadScreens } : {}),
  };
}
