#!/usr/bin/env node
/**
 * End-to-end test for quill-mcp server.
 * Tests: init → status → get annotations → respond → resolve → check response file
 */

import { spawn } from "child_process";
import { readFileSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const child = spawn("node", ["dist/index.js"], {
  stdio: ["pipe", "pipe", "pipe"],
});

let buf = "";
const responses = new Map();

child.stdout.on("data", (d) => {
  buf += d.toString();
  const lines = buf.split("\n");
  buf = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.id) responses.set(msg.id, msg);
    } catch {}
  }
});

child.stderr.on("data", (d) => {
  process.stderr.write(d);
});

function send(msg) {
  child.stdin.write(JSON.stringify(msg) + "\n");
}

// Step 1: Initialize
send({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test", version: "1.0" },
  },
});

await sleep(500);
send({ jsonrpc: "2.0", method: "notifications/initialized" });

// Step 2: Get status
send({
  jsonrpc: "2.0",
  id: 10,
  method: "tools/call",
  params: { name: "quill_status", arguments: {} },
});

await sleep(500);

// Step 3: Get annotations
send({
  jsonrpc: "2.0",
  id: 11,
  method: "tools/call",
  params: { name: "quill_get_annotations", arguments: {} },
});

await sleep(500);

// Step 4: Respond to annotation
send({
  jsonrpc: "2.0",
  id: 12,
  method: "tools/call",
  params: {
    name: "quill_respond_to_annotation",
    arguments: {
      annotationId: "a1b2c3d4-0001",
      action: "suggest",
      message: "Removed template transition. Integrated growth credentials directly.",
      suggestedText: "At ADK Group, I built the experimentation program...",
    },
  },
});

await sleep(500);

// Step 5: Resolve another annotation
send({
  jsonrpc: "2.0",
  id: 13,
  method: "tools/call",
  params: {
    name: "quill_resolve_annotation",
    arguments: {
      annotationId: "a1b2c3d4-0002",
      message: "Converted fragment list to flowing prose",
    },
  },
});

await sleep(1000);

// Print results
console.log("\n=== TEST RESULTS ===\n");

const initResp = responses.get(1);
if (initResp) {
  console.log("1. INIT:", initResp.result?.serverInfo ? "OK" : "FAIL");
}

const statusResp = responses.get(10);
if (statusResp) {
  const status = JSON.parse(statusResp.result.content[0].text);
  console.log(`2. STATUS: ${status.status} | "${status.document?.title}" | ${status.annotations?.unresolved} unresolved`);
} else {
  console.log("2. STATUS: No response received");
}

const annResp = responses.get(11);
if (annResp) {
  const anns = JSON.parse(annResp.result.content[0].text);
  console.log(`3. ANNOTATIONS: ${anns.total} total | by severity: ${JSON.stringify(anns.bySeverity)}`);
} else {
  console.log("3. ANNOTATIONS: No response received");
}

const suggestResp = responses.get(12);
if (suggestResp) {
  console.log(`4. SUGGEST: ${suggestResp.result.content[0].text}`);
} else {
  console.log("4. SUGGEST: No response received");
}

const resolveResp = responses.get(13);
if (resolveResp) {
  console.log(`5. RESOLVE: ${resolveResp.result.content[0].text}`);
} else {
  console.log("5. RESOLVE: No response received");
}

// Check agent-response.json was written
try {
  const agentPath = join(homedir(), ".quill", "agent-response.json");
  const agentData = JSON.parse(readFileSync(agentPath, "utf-8"));
  console.log(`\n6. AGENT-RESPONSE.JSON: ${agentData.annotationResponses.length} responses written`);
  for (const r of agentData.annotationResponses) {
    console.log(`   - ${r.annotationId}: [${r.action}] ${r.message}`);
  }
} catch (e) {
  console.log(`6. AGENT-RESPONSE.JSON: Not found or error: ${e.message}`);
}

console.log("\n=== DONE ===");

child.kill();
process.exit(0);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
