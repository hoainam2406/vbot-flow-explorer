// tests/mcpQueryEngine.test.ts
import { describe, expect, it } from 'vitest';
import {
  executeMcpTool,
  handleMcpJsonRpcRequest,
  MCP_TOOL_DEFINITIONS,
} from '../src/core/mcpQueryEngine';

const ROOT = process.cwd();

describe('mcpQueryEngine', () => {
  it('handles MCP JSON-RPC 2.0 handshake, tools/list, ping, notifications, and error codes', () => {
    const init = handleMcpJsonRpcRequest(ROOT, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {},
    }) as { result: { serverInfo: { name: string } } };
    expect(init.result.serverInfo.name).toBe('vbot-flow-explorer');

    expect(
      handleMcpJsonRpcRequest(ROOT, {
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      }),
    ).toBeNull();

    expect(
      handleMcpJsonRpcRequest(ROOT, { jsonrpc: '2.0', id: 2, method: 'ping' }),
    ).toEqual({ jsonrpc: '2.0', id: 2, result: {} });

    const list = handleMcpJsonRpcRequest(ROOT, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/list',
    }) as { result: { tools: typeof MCP_TOOL_DEFINITIONS } };
    expect(list.result.tools).toHaveLength(7);

    const unknown = handleMcpJsonRpcRequest(ROOT, {
      jsonrpc: '2.0',
      id: 4,
      method: 'unknown/method',
    }) as { error: { code: number } };
    expect(unknown.error.code).toBe(-32601);

    const badEnv = handleMcpJsonRpcRequest(ROOT, { foo: 'bar' }) as {
      error: { code: number };
    };
    expect(badEnv.error.code).toBe(-32600);
  });

  it('executes all 7 read-only tools against real data/ snapshots', () => {
    const branches = executeMcpTool(ROOT, 'list_branches', {});
    expect(branches.ok).toBe(true);
    if (branches.ok) {
      const list = (branches.data as { branches: Array<{ id: string }> }).branches;
      expect(list.some((b) => b.id === 'Nam-dev')).toBe(true);
    }

    const flow = executeMcpTool(ROOT, 'search_flow', { query: 'Call', limit: 5 });
    expect(flow.ok).toBe(true);

    const parity = executeMcpTool(ROOT, 'get_parity_gaps', {
      verdict: 'action_needed',
      limit: 10,
    });
    expect(parity.ok).toBe(true);

    const api = executeMcpTool(ROOT, 'lookup_host_api', {
      status: 'unreachable_chain',
      includeDeadScreens: true,
      limit: 10,
    });
    expect(api.ok).toBe(true);
    if (api.ok) {
      const data = api.data as { entries: unknown[]; deadScreens: unknown[] };
      expect(data.entries.length).toBeGreaterThan(0);
      expect(data.deadScreens.length).toBeGreaterThan(0);
    }

    const rt = executeMcpTool(ROOT, 'lookup_realtime_events', {
      kind: 'socket_event',
      limit: 10,
    });
    expect(rt.ok).toBe(true);
    if (rt.ok) {
      expect((rt.data as { entries: unknown[] }).entries.length).toBeGreaterThan(0);
    }

    const impact = executeMcpTool(ROOT, 'impact_by_files', {
      files: ['app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt'],
      includeQaChecklist: true,
    });
    expect(impact.ok).toBe(true);
    if (impact.ok) {
      const data = impact.data as {
        affectedNodes: unknown[];
        scopedQaChecklistMarkdown: string;
      };
      expect(data.affectedNodes.length).toBeGreaterThan(0);
      expect(data.scopedQaChecklistMarkdown).toContain('# Scoped QA Regression Checklist');
    }

    const mini = executeMcpTool(ROOT, 'get_miniapp_contract', {});
    expect(mini.ok).toBe(true);

    const bad = handleMcpJsonRpcRequest(ROOT, {
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'search_flow', arguments: {} },
    }) as { result: { isError: boolean } };
    expect(bad.result.isError).toBe(true);
  });
});
