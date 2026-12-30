# VBot Flow Explorer — Local Read-Only MCP Server

MCP server stdio chỉ đọc toàn bộ dữ liệu trong `data/` (Flow, Parity, Host API Lifecycle, Dead Screens, Realtime & Push Events, Mini App Registry) để AI agent dùng trực tiếp khi làm việc trên `VBot-iOS`, `VBot-Android` hoặc Mini App.

## Cấu hình MCP (Antigravity / Cursor / Claude Desktop)

```json
{
  "mcpServers": {
    "vbot-flow-explorer": {
      "command": "pnpm",
      "args": [
        "--dir",
        "/Users/namhoang/Documents/GitHub/VBot/vbot-flow-explorer",
        "run",
        "mcp:server"
      ]
    }
  }
}
```

Hoặc chạy trực tiếp từ bất kỳ thư mục nào:

```bash
pnpm --dir /Users/namhoang/Documents/GitHub/VBot/vbot-flow-explorer run mcp:server
```

## Danh sách 7 Tools (read-only)

1. `list_branches` — Danh sách nhánh kèm số Flow node, Host API, Dead Screens và Realtime/Push events.
2. `search_flow` — Tìm node theo nhãn, summary, `codeRefs`, `apisOrEvents`.
3. `get_parity_gaps` — Lấy chênh lệch iOS ↔ Android (`action_needed`, `logic_diff`, `os_impl_only`).
4. `lookup_host_api` — Tra cứu Host API Lifecycle (`active`, `unused`, `commented_out`, `unreachable_chain`) + tùy chọn `includeDeadScreens`.
5. `lookup_realtime_events` — Tra cứu Parity Socket events, Push/VoIP keys và Mini App `emitEvent`.
6. `impact_by_files` — Map danh sách file sửa ở `VBot-iOS`/`VBot-Android` ra Flow Node, Host API, Kịch bản QA, Mini App và Checklist QA `.md`.
7. `get_miniapp_contract` — Target SDK/UI version và cấu hình Mini App từ `data/miniapps.json`.
