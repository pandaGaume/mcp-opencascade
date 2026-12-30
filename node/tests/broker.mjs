// Tests of the service behind a broker: start a broker on a loopback port, start the service as
// its provider once per locale, and call it through the Streamable HTTP endpoint of the broker,
// as a client of the broker does.
//
//   node node/tests/broker.mjs <mcp-opencascade.exe> <bin.js of @cyanmycelium/mcp-broker> [port]
//
// Every process is started here and stopped here. The broker is started in an empty folder,
// so that it reads no configuration file.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [service, brokerBin, portText = "3917"] = process.argv.slice(2);
if (!service || !brokerBin) throw new Error("usage: broker.mjs <mcp-opencascade.exe> <broker bin.js> [port]");
const port = Number(portText);
const slot = "mcp-opencascade";
const tool = "occt.catalog.info";
const endpoint = "http://127.0.0.1:" + port + "/" + slot + "/mcp";
const version = "2026-07-28";
const meta = {
    "io.modelcontextprotocol/protocolVersion": version,
    "io.modelcontextprotocol/clientInfo": { name: "mcp-opencascade-tests", version: "0.1.0" },
    "io.modelcontextprotocol/clientCapabilities": {},
};
const grammar = (language) => JSON.parse(readFileSync(new URL("../../grammars/default/" + language + ".json", import.meta.url), "utf8"));
const manifest = JSON.parse(readFileSync(new URL("../../manifests/occt-8.0.2/manifest.json", import.meta.url), "utf8"));
let nextId = 1;

// A stateless POST carries its own protocol metadata. Returns the JSON-RPC frame of the answer.
async function post(method, params = {}) {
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
    return frame;
}

async function request(method, params) {
    const frame = await post(method, params);
    if (frame.error) throw new Error(method + " failed: " + JSON.stringify(frame.error));
    return frame.result;
}

const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const stopped = (child) => new Promise(resolve => child.exitCode === null ? child.once("exit", resolve) : resolve());

// One locale: the provider is started with SLOT_LOCALE, and the wording that comes back through
// the broker is compared, byte for byte, with the grammar file of that locale.
async function checkLocale(locale, language) {
    const words = grammar(language);
    const env = { ...process.env };
    delete env.SLOT_LOCALE;
    if (locale) env.SLOT_LOCALE = locale;
    let log = "";
    const provider = spawn(service, ["--host", "127.0.0.1", "--port", String(port)], { env });
    provider.stderr.on("data", chunk => { log += chunk; });
    try {
        for (let i = 0; i < 50 && !log.includes("WebSocket open"); ++i) await pause(100);
        assert.ok(log.includes("WebSocket open on /provider/" + slot), "The provider did not connect: " + log);

        const discovered = await request("server/discover");
        assert.ok(discovered.supportedVersions.includes(version), "server/discover");
        assert.ok(discovered.capabilities.tools, "Missing tools capability");
        assert.deepEqual(discovered._meta?.["io.modelcontextprotocol/serverInfo"], { name: slot, version: "0.1.0" });
        assert.equal(discovered.instructions, words.server.instructions);

        const { tools } = await request("tools/list");
        assert.deepEqual(tools.map(entry => entry.name), [tool]);
        assert.equal(tools[0].title, words.tools[tool].title);
        assert.equal(tools[0].description, words.tools[tool].description);
        assert.deepEqual(tools[0].inputSchema, { type: "object", properties: {}, additionalProperties: false });
        assert.equal(tools[0].outputSchema.type, "object");
        assert.equal(tools[0].annotations.readOnlyHint, true);

        const result = await request("tools/call", { name: tool, arguments: {} });
        assert.ok(!result.isError, JSON.stringify(result.content));
        const info = result.structuredContent;
        assert.deepEqual(JSON.parse(result.content[0].text), info);
        assert.deepEqual(Object.keys(info), tools[0].outputSchema.required);
        assert.deepEqual(info.service, { name: slot, version: "0.1.0" });
        assert.deepEqual(info.occt, { linked: "8.0.2", development: "", headers: "8.0.2", catalogue: manifest.occt, catalogueMatchesLibrary: true });
        // The counts that come back are the counts of the manifest in the repository.
        const kinds = ["constructors", "methods", "staticMethods", "conversions", "freeFunctions", "friendFunctions"];
        assert.equal(info.catalogue.signatures.total, kinds.reduce((sum, kind) => sum + manifest.signatures[kind], 0));
        assert.equal(info.catalogue.signatures.withoutObstacle, manifest.signatures.withoutObstacle);
        assert.equal(info.catalogue.headers.parsed, manifest.headers.parsed);
        assert.equal(info.catalogue.declarations.classes, manifest.declarations.classes);
        assert.equal(info.catalogue.modules.reduce((sum, module) => sum + module.signatures, 0), info.catalogue.signatures.total);
        assert.deepEqual(info.catalogue.bindings, { generated: 0, compiled: 0, tested: 0, exposed: 0 });

        const omitted = await request("tools/call", { name: tool });
        assert.deepEqual(omitted.structuredContent, info, "A call without arguments");

        const refused = await request("tools/call", { name: tool, arguments: { depth: 2 } });
        assert.equal(refused.isError, true);
        assert.equal(refused.content[0].text, words.phrases.noArgument.replace("{tool}", tool).replace("{name}", "depth"));

        const unknown = await post("tools/call", { name: "occt.catalog.nothing", arguments: {} });
        assert.ok(unknown.error, "An unknown tool must be a JSON-RPC error: " + JSON.stringify(unknown));
        console.log("locale " + (locale || "(unset)") + ": passed, title \"" + tools[0].title + "\"");
        return info;
    } finally {
        provider.kill();
        await stopped(provider);
    }
}

const folder = mkdtempSync(join(tmpdir(), "mcp-opencascade-broker-"));
let brokerLog = "";
const broker = spawn(process.execPath, [brokerBin], {
    cwd: folder,
    env: { ...process.env, MCP_BROKER_PORT: String(port), MCP_BROKER_HOST: "127.0.0.1" },
});
broker.stdout.on("data", chunk => { brokerLog += chunk; });
broker.stderr.on("data", chunk => { brokerLog += chunk; });
try {
    await pause(1500);
    assert.equal(broker.exitCode, null, "The broker did not start: " + brokerLog);
    let info;
    for (const [locale, language] of [["", "en"], ["en-US", "en"], ["fr", "fr"], ["fr-FR", "fr"]]) {
        info = await checkLocale(locale, language);
        await pause(300);  // The broker frees the slot when the socket of the provider closes.
    }
    console.log("endpoint " + endpoint);
    console.log(tool + ": OCCT " + info.occt.linked + ", " + info.catalogue.signatures.total + " signatures in the catalogue");
} catch (error) {
    console.error(brokerLog.slice(-2000));
    throw error;
} finally {
    broker.kill();
    await stopped(broker);
    rmSync(folder, { recursive: true, force: true });
}
