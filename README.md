# quill-mcp

MCP server for the Quill writing environment. Enables AI agents (Claude Code, Cursor, etc.) to read documents, respond to annotations, and push revisions — all through the standard MCP protocol. No API keys needed.

## What it does

Quill is a writing annotation tool (macOS app + terminal TUI + web). Users mark up their documents with feedback like "this sounds robotic" or "too verbose here". This MCP server lets AI agents:

- **Read** the document and all annotations
- **Respond** to individual annotations (resolve, clarify, suggest, reject)
- **Push** revised content back to Quill
- **Add** their own annotations

The user sees agent responses appear in Quill's sidebar with accept/reject controls. It's Agentation-style bi-directional feedback, but for writing instead of UI.

## Install

```bash
cd ~/quill-mcp
npm install
npm run build
```

## Configure

### Claude Code

```bash
# Add to ~/.claude/config.json
cat <<'EOF'
{
  "mcpServers": {
    "quill": {
      "command": "node",
      "args": ["/Users/YOU/quill-mcp/dist/index.js"]
    }
  }
}
EOF
```

### Cursor

Add to MCP settings (Settings > MCP Servers):

```json
{
  "quill": {
    "command": "node",
    "args": ["/Users/YOU/quill-mcp/dist/index.js"]
  }
}
```

## Tools

### Read tools
- `quill_get_document` — Full document + annotations + prompt
- `quill_get_annotations` — Filtered annotation list
- `quill_get_prompt` — Ready-to-use revision prompt
- `quill_get_preserved_facts` — Facts that must survive revision
- `quill_status` — Quick health check
- `quill_get_agent_responses` — Previous agent activity

### Write tools
- `quill_respond_to_annotation` — Respond (resolve/clarify/suggest/reject)
- `quill_resolve_annotation` — Mark as addressed
- `quill_add_annotation` — Add agent feedback
- `quill_update_document` — Push revised content

### Resources
- `quill://document` — Current document as JSON
- `quill://agent-responses` — Agent activity log

### Prompts
- `quill-revise` — Structured revision from annotations
- `quill-humanize` — Two-pass humanization

## How it works

```
~/.quill/
├── state.json          # Quill app internal state (app writes)
├── document.json       # Export format (app writes, MCP reads)
└── agent-response.json # Agent responses (MCP writes, app reads)
```

The MCP server watches `~/.quill/` for changes via chokidar. When the user updates annotations in Quill, the server picks up the change. When the agent responds, it writes to `agent-response.json` which the Quill app polls for.

## License

MIT
