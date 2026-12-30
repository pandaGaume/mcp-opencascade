// Live test of the link to the broker: start a broker on a loopback port, start the service as
// its provider, then call the diagnostic tool through the Streamable HTTP endpoint of the broker.
//
//   node node/tests/broker.mjs <mcp-opencascade.exe> <bin.js of @cyanmycelium/mcp-broker> [port]
//
// Both processes are started here and stopped here. The broker is started in an empty folder,
// so that it reads no configuration file.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [service, brokerBin, portText = "3917"] = process.argv.slice(2);
if (!service || !brokerBin) throw new Error("usage: broker.mjs <mcp-opencascade.exe> <broker bin.js> [port]");
const port = Number(portText);
const slot = "mcp-opencascade";
const endpoint = "http://127.0.0.1:" + port + "/" + slot + "/mcp";
const version = "2026-07-28";
const meta = {
    "io.modelcontextprotocol/protocolVersion": version,
    "io.modelcontextprotocol/clientInfo": { name: "mcp-opencascade-tests", version: "0.1.0" },
    "io.modelcontextprotocol/clientCapabilities": {},
};
let nextId = 1;

// A stateless POST carries its own protocol metadata.
async function request(method, params = {}) {
    const id = nextId++;
    const headers = {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": version,
        "Mcp-Method": method,
    };
    if (method === "tools/call") headers["Mcp-Name"] = params.name;
    const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params: { ...params, _meta: meta } }),
        signal: AbortSignal.timeout(15000),
    });
    const text = await response.text();
    const frame = response.headers.get("content-type")?.includes("text/event-stream")
        ? text.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => JSON.parse(line.slice(5))).find(entry => entry.id === id)
        : JSON.parse(text);
    assert.equal(frame?.id, id, method + " HTTP " + response.status + " " + text.slice(0, 300));
    if (frame.error) throw new Error(method + " failed: " + JSON.stringify(frame.error));
    return frame.result;
}

const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const folder = mkdtempSync(join(tmpdir(), "mcp-opencascade-broker-"));
const log = { broker: "", service: "" };
const broker = spawn(process.execPath, [brokerBin], {
    cwd: folder,
    env: { ...process.env, MCP_BROKER_PORT: String(port), MCP_BROKER_HOST: "127.0.0.1" },
});
broker.stdout.on("data", chunk => { log.broker += chunk; });
broker.stderr.on("data", chunk => { log.broker += chunk; });
let provider;
try {
    await pause(1500);
    assert.equal(broker.exitCode, null, "The broker did not start: " + log.broker);
    provider = spawn(service, ["--host", "127.0.0.1", "--port", String(port)]);
    provider.stderr.on("data", chunk => { log.service += chunk; });
    for (let i = 0; i < 50 && !log.service.includes("WebSocket open"); ++i) await pause(100);
    assert.ok(log.service.includes("WebSocket open on /provider/" + slot), "The provider did not connect: " + log.service + log.broker);

    const { tools } = await request("tools/list");
    assert.deepEqual(tools.map(tool => tool.name), ["occt.catalog.info"]);
    assert.ok(tools[0].title && tools[0].outputSchema, "Incomplete descriptor through the broker");

    const result = await request("tools/call", { name: "occt.catalog.info", arguments: {} });
    assert.ok(!result.isError, JSON.stringify(result.content));
    const info = result.structuredContent;
    assert.deepEqual(JSON.parse(result.content[0].text), info);
    assert.equal(info.occt.linked, "8.0.2");
    assert.equal(info.occt.catalogueMatchesLibrary, true);
    assert.equal(info.catalogue.signatures.total, 65852);
    assert.deepEqual(info.catalogue.bindings, { generated: 0, compiled: 0, tested: 0, exposed: 0 });

    const refused = await request("tools/call", { name: "occt.catalog.info", arguments: { depth: 2 } });
    assert.equal(refused.isError, true);
    console.log("broker link: tools/list and tools/call answered through " + endpoint);
    console.log("occt.catalog.info: OCCT " + info.occt.linked + ", " + info.catalogue.signatures.total + " signatures in the catalogue");
} finally {
    provider?.kill();
    broker.kill();
    await pause(300);
    rmSync(folder, { recursive: true, force: true });
}
