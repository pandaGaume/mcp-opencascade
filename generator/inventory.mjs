// Inventory of the public C++ interface of an installed Open CASCADE Technology distribution.
//
//   node generator/inventory.mjs [--occt <kernel folder>] [--llvm <LLVM bin folder>] [--out <folder>]
//                                [--jobs <n>] [--only <package,package>] [--fresh]
//
// Every header is parsed by Clang with the definitions of the OCCT build. The declarations are selected
// with AST matchers (clang-query) and read from the AST dump. Nothing is taken from the text of a header
// except the text of a default argument, read at the position Clang gives.
// The result is a catalogue: it states what exists. It does not state that a signature can be called.
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, createWriteStream, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cpus } from "node:os";
import { readDump } from "./lib/dump.mjs";
import { analyse, operationId } from "./lib/analyse.mjs";

const GENERATOR = "0.1.0";
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const option = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i < 0 ? fallback : process.argv[i + 1]; };
const flag = (name) => process.argv.includes("--" + name);
const slash = (p) => p.replace(/\\/g, "/");

const install = slash(join(process.env.LOCALAPPDATA ?? "", "mcp-opencascade", "occt-8.0.2-vc14-64"));
const occt = slash(option("occt", join(install, "opencascade-8.0.2-vc14-64")));
const llvm = slash(option("llvm", "C:/Program Files/Microsoft Visual Studio/2022/Community/VC/Tools/Llvm/x64/bin"));
const jobs = +option("jobs", Math.max(2, cpus().length - 2));
const only = option("only", "").split(",").filter(Boolean);
const inc = occt + "/inc";
const version = /#define\s+OCC_VERSION_COMPLETE\s+"([^"]+)"/.exec(readFileSync(inc + "/Standard_Version.hxx", "utf8"))[1];
const out = slash(option("out", join(repo, "manifests", "occt-" + version)));
const work = slash(join(repo, "generator", ".work"));
mkdirSync(work, { recursive: true });
const clangVersion = /version (\S+)/.exec(execFileSync(llvm + "/clang++.exe", ["--version"], { encoding: "utf8" }))[1];

// --- The definitions of the OCCT build, read from its CMake package.
const flagsFile = readFileSync(occt + "/cmake/OpenCASCADECompileDefinitionsAndFlags-release.cmake", "utf8");
const defines = [...flagsFile.matchAll(/\$<\$<CONFIG:Release>:([A-Za-z0-9_]+)>/g)].map(m => m[1]);
for (const m of /OpenCASCADE_CXX_FLAGS_RELEASE\s+"([^"]*)"/.exec(flagsFile)[1].matchAll(/[\/-]D([A-Za-z0-9_]+)/g)) defines.push(m[1]);
const thirdParty = dirname(occt) + "/3rdparty-vc14-64";
const includes = [inc];
if (existsSync(thirdParty)) for (const d of readdirSync(thirdParty)) if (existsSync(`${thirdParty}/${d}/include`)) includes.push(`${thirdParty}/${d}/include`);
const compile = ["-x", "c++", "-std=c++17", "-w", "-ferror-limit=0", ...includes.map(i => "-I" + i), ...defines.map(d => "-D" + d)];

// --- Headers and packages. A package is the part of the file name before the first underscore.
const packageOf = (file) => basename(file).replace(/\.[a-z]+$/, "").split("_")[0];
const headers = readdirSync(inc).filter(f => /\.(hxx|h)$/.test(f)).sort();
const inlineFiles = readdirSync(inc).filter(f => /\.lxx$/.test(f)).length;

function run(exe, args, onLine) {
    return new Promise((done) => {
        const child = spawn(exe, args, { stdio: ["ignore", onLine ? "pipe" : "ignore", "pipe"] });
        let errors = "";
        child.stderr.on("data", d => { if (errors.length < 1 << 20) errors += d; });
        const reading = onLine ? onLine(createInterface({ input: child.stdout, crlfDelay: Infinity })) : Promise.resolve();
        child.on("close", async (code) => { await reading; done({ code, errors }); });
    });
}

async function pool(items, size, task) {
    let next = 0;
    await Promise.all(Array.from({ length: size }, async () => { while (next < items.length) await task(items[next++]); }));
}

// --- 1. Which headers can be preprocessed alone. A missing include stops Clang, so such a header is left out and reported.
async function prescan() {
    const cache = work + "/prescan.json";
    if (!flag("fresh") && existsSync(cache)) {
        const saved = JSON.parse(readFileSync(cache, "utf8"));
        if (saved.version === version && saved.count === headers.length) return saved.results;
    }
    const results = {};
    let done = 0;
    await pool(headers, jobs, async (header) => {
        const { code, errors } = await run(llvm + "/clang++.exe", ["-E", "-o", "NUL", ...compile, `${inc}/${header}`]);
        const line = errors.split(/\r?\n/).find(l => / error: /.test(l)) ?? "";
        results[header] = code === 0 ? null : (/error: (.*)$/.exec(line)?.[1] ?? "preprocessing failed");
        if (++done % 1000 === 0) console.log(`  preprocessed ${done} of ${headers.length}`);
    });
    writeFileSync(cache, JSON.stringify({ version, count: headers.length, results }));
    return results;
}

// --- 2. One translation unit per group of packages, read by clang-query.
const outer = "unless(hasAncestor(cxxRecordDecl())), unless(hasAncestor(namespaceDecl())), unless(hasAncestor(functionDecl()))";
const matchers = (here, anywhere) => [
    `cxxRecordDecl(isDefinition(), unless(isImplicit()), unless(classTemplateSpecializationDecl()), unless(hasParent(classTemplateDecl())), ${outer}, ${here})`,
    `classTemplateDecl(${outer}, ${here})`,
    `functionDecl(unless(cxxMethodDecl()), unless(isImplicit()), unless(hasParent(functionTemplateDecl())), unless(isTemplateInstantiation()), ${outer}, ${here})`,
    `functionTemplateDecl(${outer}, ${here})`,
    `enumDecl(${outer}, ${here})`,
    `typedefNameDecl(${outer}, ${here})`,
    `varDecl(hasGlobalStorage(), unless(isImplicit()), ${outer}, ${here})`,
    `namespaceDecl(unless(hasAncestor(namespaceDecl())), ${here})`,
    `classTemplateSpecializationDecl(${anywhere})`,
    // Inline definitions written after the class, usually in a .lxx file, which may belong to another package.
    `cxxMethodDecl(isDefinition(), unless(isImplicit()), unless(hasParent(cxxRecordDecl())), unless(hasParent(functionTemplateDecl())), unless(isTemplateInstantiation()), ofClass(cxxRecordDecl(${here})))`,
];

const catalogue = { records: new Map(), functions: [], enums: new Map(), typedefs: new Map(), variables: new Map(),
                    specializations: new Map(), namespaces: new Set() };
const diagnostics = [];

function collect(matcher, decl, registry) {
    const scope = (space) => {
        for (const r of space.records ?? []) addRecord(r);
        for (const f of space.functions ?? []) catalogue.functions.push(f);
        for (const e of space.enums ?? []) if (!catalogue.enums.has(e.qualified)) catalogue.enums.set(e.qualified, e);
        for (const t of space.typedefs ?? []) if (!catalogue.typedefs.has(t.qualified)) catalogue.typedefs.set(t.qualified, t);
        for (const v of space.variables ?? []) if (!catalogue.variables.has(v.scope + v.name)) catalogue.variables.set(v.scope + v.name, v);
    };
    const addRecord = (r) => {
        if (!r || r.name === "(anonymous)" || catalogue.records.has(r.qualified)) return;
        catalogue.records.set(r.qualified, r);
        for (const f of r.friends ?? []) { f.file ??= r.file; catalogue.functions.push(f); }
        delete r.friends;
    };
    if (matcher === 9) { // The declaration this definition completes has a body in a header.
        const declared = registry.get(decl.previous);
        if (declared) declared.hasBody = true;
        return;
    }
    switch (decl.kind) {
    case "class": case "struct": case "union": return addRecord(decl);
    case "classtemplate": return addRecord(decl.pattern);
    case "functiontemplate": return decl.pattern && scope({ functions: [decl.pattern] });
    case "function": return scope({ functions: [decl] });
    case "enum": return scope({ enums: [decl] });
    case "typedef": return scope({ typedefs: [decl] });
    case "variable": return scope({ variables: [decl] });
    case "namespace": catalogue.namespaces.add(decl.name); return scope(decl);
    case "specialization": {
        const name = `${decl.name}<${decl.arguments.join(", ")}>`;
        if (!catalogue.specializations.has(name)) catalogue.specializations.set(name, { name, template: decl.name, arguments: decl.arguments });
    }
    }
}

async function parseGroup(index, group, usable) {
    const names = [...new Set(group.map(packageOf))].join("|");
    const here = `isExpansionInFileMatching("inc.(${names})(_[A-Za-z0-9_]*)?[.](hxx|lxx|h)$")`;
    const anywhere = `isExpansionInFileMatching("inc.[A-Za-z0-9_]*[.](hxx|lxx|h)$")`;
    const unit = `${work}/unit_${index}.cpp`, query = `${work}/query_${index}.txt`;
    writeFileSync(unit, group.filter(h => usable(h)).map(h => `#include "${h}"\n`).join(""));
    writeFileSync(query, "set output dump\n" + matchers(here, anywhere).map(m => "match " + m + "\n").join(""));
    const registry = new Map();
    const started = Date.now();
    const { code, errors } = await run(llvm + "/clang-query.exe", ["-f", query, unit, "--", ...compile],
        (lines) => readDump(lines, (matcher, decl) => collect(matcher, decl, registry), registry));
    writeFileSync(`${work}/errors_${index}.txt`, errors);
    const count = (errors.match(/ error: /g) ?? []).length;
    diagnostics.push({ group: index, headers: group.length, exitCode: code, errors: count, seconds: Math.round((Date.now() - started) / 1000) });
    console.log(`  group ${index}: ${group.length} headers, ${count} errors, ${Math.round((Date.now() - started) / 1000)} s`);
}

// --- 3. Which library exports which class, read from the export tables of the installed libraries.
function exportedClasses() {
    const bin = occt + "/win64/vc14/bin";
    const byClass = new Map(), symbols = {}, members = new Map();
    const note = (owner, member) => {
        if (!members.has(owner)) members.set(owner, new Map());
        members.get(owner).set(member, (members.get(owner).get(member) ?? 0) + 1);
    };
    for (const dll of readdirSync(bin).filter(f => /^TK.*\.dll$/.test(f))) {
        const toolkit = dll.replace(/\.dll$/, "");
        const text = execFileSync(llvm + "/llvm-readobj.exe", ["--coff-exports", `${bin}/${dll}`], { encoding: "utf8", maxBuffer: 1 << 30 });
        const names = [...text.matchAll(/^\s*Name: (\S+)/gm)].map(m => m[1]);
        symbols[toolkit] = names.length;
        for (const name of names) {
            if (!name.startsWith("?")) { note("", name); continue; } // A function with C linkage keeps its plain name.
            // Decorated names of Visual C++: ?member@Class@@..., ??0Class@@... for a constructor, ??<code>Class@@... for an operator.
            let s = name.slice(1), owner, member;
            if (s.startsWith("?$")) continue; // Instance of a function template.
            if (s.startsWith("?")) {
                const code = s[1] === "_" ? s.slice(1, 3) : s[1];
                s = s.slice(1 + code.length);
                owner = /^(?:\?\$)?([A-Za-z_]\w*)@/.exec(s);
                member = code === "0" ? "(constructor)" : code === "1" || code.startsWith("_") ? null : "(operator)";
            } else {
                member = /^[^@?]+/.exec(s)?.[0];
                owner = /^[^@?]+@(?:\?\$)?([A-Za-z_]\w*)@/.exec(s) ?? (/^[^@?]+@@/.test(s) ? [null, ""] : null);
            }
            if (!owner) continue;
            if (owner[1] && !byClass.has(owner[1])) byClass.set(owner[1], toolkit);
            if (member) note(owner[1], member);
        }
    }
    return { byClass, symbols, members };
}

// --- Run.
console.log(`Open CASCADE Technology ${version}, Clang ${clangVersion}, ${headers.length} headers, ${jobs} jobs`);
const failures = await prescan();
const usable = (h) => failures[h] === null;
const selected = headers.filter(h => !only.length || only.includes(packageOf(h)));
const packages = [...new Set(selected.map(packageOf))];
const groups = Array.from({ length: Math.min(jobs, packages.length) }, () => []);
const sized = packages.map(p => selected.filter(h => packageOf(h) === p)).sort((a, b) => b.length - a.length);
for (const files of sized) groups.reduce((a, b) => (a.length <= b.length ? a : b)).push(...files);
console.log(`Parsing ${selected.filter(usable).length} headers in ${groups.length} groups`);
await pool(groups.map((g, i) => [i, g]), groups.length, ([i, g]) => parseGroup(i, g, usable));

const exportsOf = exportedClasses();
const config = readFileSync(occt + "/cmake/OpenCASCADEConfig.cmake", "utf8");
const moduleOf = new Map();
for (const m of config.matchAll(/set \(OpenCASCADE_(\w+)_LIBRARIES ([^)]*)\)/g)) for (const t of m[2].split(";")) moduleOf.set(t.trim(), m[1]);

// --- 4. Assemble the manifest by package.
// Every name a signature may use: classes, templates, enumerations and type names, nested ones included.
const ctx = { records: new Set(), enums: new Set(catalogue.enums.keys()), typedefs: new Map(), templates: new Set() };
for (const t of catalogue.typedefs.values()) ctx.typedefs.set(t.qualified, t.canonical);
const visit = (r) => {
    (r.isTemplate ? ctx.templates : ctx.records).add(r.qualified);
    for (const e of r.enums) ctx.enums.add(e.qualified);
    for (const t of r.typedefs) ctx.typedefs.set(t.qualified, t.canonical);
    r.records.forEach(visit);
};
for (const r of catalogue.records.values()) visit(r);
const topTemplates = [...catalogue.records.values()].filter(r => r.isTemplate).length;
const withErrors = {};
for (const d of diagnostics) for (const m of readFileSync(`${work}/errors_${d.group}.txt`, "utf8").matchAll(/inc[\\/]([A-Za-z0-9_.]+):\d+:\d+: error:/g))
    withErrors[m[1]] = (withErrors[m[1]] ?? 0) + 1;
const byPackage = new Map();
const pack = (file) => {
    const name = file ? packageOf(file) : "(no header)";
    if (!byPackage.has(name)) byPackage.set(name, { package: name, toolkit: null, module: null, headers: selected.filter(h => packageOf(h) === name),
        classes: [], functions: [], enums: [], typedefs: [], variables: [] });
    return byPackage.get(name);
};
const totals = { constructors: 0, methods: 0, staticMethods: 0, conversions: 0, freeFunctions: 0, friendFunctions: 0,
                 templateMembers: 0, deleted: 0, implicit: 0, destructors: 0, allocationOperators: 0, nonPublicMembers: 0,
                 exported: 0, inline: 0, declarationOnly: 0, pureVirtual: 0, exportedWithoutSymbol: 0, exportedFewerSymbols: 0, withoutObstacle: 0, obstacles: {}, outParameters: 0, referenceReturns: 0, handles: 0,
                 defaults: 0, defaultsRead: 0, deprecated: 0, abstractConstructors: 0 };

function finishEnum(e) {
    let last = -1n;
    for (const c of e.constants) { last = c.value === null ? last + 1n : BigInt(c.value); c.value = last.toString(); }
    return e;
}

const template_ = (f, record) => f.isTemplate || !!record?.isTemplate;
const symbolName = (f, record) => f.kind === "constructor" ? "(constructor)" : /^operator\b/.test(f.name) ? "(operator)" : f.name;

function signatures(functions, record) {
    const kept = [], seen = new Set();
    // The symbols the libraries export under the name of this class, and how many signatures claim each name.
    const symbols = exportsOf.members.get(record ? record.name : "") ?? new Map();
    const claimed = new Map();
    const place = (f) => f.isPure ? "pure" : f.hasBody || f.isInline || f.isConstexpr || f.isDefaulted ? "inline"
        : f.isExported || record?.isExported ? "exported" : "declaration";
    for (const f of functions) if (!f.isImplicit && !f.isDeleted && place(f) === "exported")
        claimed.set(symbolName(f, record), (claimed.get(symbolName(f, record)) ?? 0) + 1);
    for (const f of functions) {
        if (f.isImplicit) { totals.implicit++; continue; }
        if (f.kind === "destructor") { totals.destructors++; continue; }
        if (/^operator (new|delete)/.test(f.name)) { totals.allocationOperators++; continue; }
        if (f.isDeleted) { totals.deleted++; continue; }
        const id = operationId(f);
        if (seen.has(id)) continue;
        seen.add(id);
        const template = template_(f, record);
        let linkage = place(f);
        const found = symbols.get(symbolName(f, record)) ?? 0;
        if (linkage === "exported" && !template_(f, record)) {
            if (found === 0) linkage = "exported, no symbol";
            else if (found < claimed.get(symbolName(f, record))) linkage = "exported, fewer symbols than overloads";
        }
        f.isVariadic = /\.\.\.\)/.test(f.type ?? "");
        const analysis = analyse(f, { ...ctx, templateParameters: [...(record?.templateParameters ?? []), ...(f.templateParameters ?? [])] });
        const abstract = f.kind === "constructor" && record?.traits.includes("abstract");
        if (template) totals.templateMembers++;
        else {
            totals[f.isFriend ? "friendFunctions" : { constructor: "constructors", conversion: "conversions", function: "freeFunctions" }[f.kind]
                ?? (f.isStatic ? "staticMethods" : "methods")]++;
            totals[{ inline: "inline", exported: "exported", declaration: "declarationOnly", pure: "pureVirtual",
                     "exported, no symbol": "exportedWithoutSymbol", "exported, fewer symbols than overloads": "exportedFewerSymbols" }[linkage]]++;
            if (abstract) totals.abstractConstructors++;
            for (const o of analysis.obstacles) totals.obstacles[o] = (totals.obstacles[o] ?? 0) + 1;
            if (!analysis.obstacles.length && (linkage === "inline" || linkage === "exported") && !abstract) totals.withoutObstacle++;
            totals.outParameters += analysis.outParameters; totals.handles += analysis.handles ? 1 : 0;
            totals.referenceReturns += analysis.returnsReference ? 1 : 0;
            totals.deprecated += f.deprecated !== null ? 1 : 0;
            for (const p of f.parameters) if (p.hasDefault) { totals.defaults++; if (p.default !== null) totals.defaultsRead++; }
        }
        kept.push({
            operationId: id, kind: f.isFriend ? "friend" : f.kind === "method" && f.isStatic ? "static" : f.kind, name: f.name,
            returns: f.kind === "constructor" ? null : { type: functionReturn(f.type), canonical: f.returns },
            parameters: f.parameters.map((p, i) => ({ name: p.name, type: p.type, canonical: p.canonical, ...analysis.parameters[i],
                ...(p.hasDefault ? { default: p.default } : {}) })),
            ...(f.isConst ? { const: true } : {}), ...(f.isVirtual ? { virtual: true } : {}), ...(f.isPure ? { pure: true } : {}),
            ...(f.isConstexpr ? { constexpr: true } : {}), ...(f.isNoexcept ? { noexcept: true } : {}), ...(f.reference ? { reference: f.reference } : {}),
            ...(template ? { template: true } : {}), ...(f.isVariadic ? { variadic: true } : {}), ...(abstract ? { abstractClass: true } : {}),
            ...(f.deprecated !== null ? { deprecated: f.deprecated } : {}),
            linkage, line: f.line, doc: f.doc.trim(),
            analysis: { obstacles: analysis.obstacles, returnsReference: analysis.returnsReference, returnCategory: analysis.returnCategory },
            status: "inventoried",
        });
    }
    return kept;
}
function functionReturn(type) {
    let depth = 0;
    for (let i = type.length - 1; i >= 0; i--) {
        if (type[i] === ")") depth++;
        else if (type[i] === "(" && --depth === 0) return type.slice(0, i).trim();
    }
    return type;
}

function classEntry(r) {
    totals.nonPublicMembers += r.hidden.protected + r.hidden.private;
    return {
        name: r.qualified, kind: r.kind, header: basename(r.file ?? ""), line: r.line,
        bases: r.bases, ...(r.isTemplate ? { template: true, templateParameters: r.templateParameters } : {}),
        ...(r.traits.includes("abstract") ? { abstract: true } : {}), ...(r.traits.includes("polymorphic") ? { polymorphic: true } : {}),
        ...(r.traits.includes("trivially_copyable") ? { triviallyCopyable: true } : {}),
        ...(r.deprecated !== null ? { deprecated: r.deprecated } : {}), doc: r.doc.trim(),
        signatures: signatures(r.functions, r),
        fields: r.fields.map(v => ({ name: v.name, type: v.type, canonical: v.canonical, ...(v.isStatic ? { static: true } : {}) })),
        enums: r.enums.map(e => ({ name: e.qualified, scoped: e.isScoped, constants: finishEnum(e).constants.map(c => ({ name: c.name, value: c.value })) })),
        typedefs: r.typedefs.map(t => ({ name: t.qualified, type: t.type, canonical: t.canonical })),
        nested: r.records.map(classEntry),
        hiddenMembers: r.hidden,
    };
}

for (const r of catalogue.records.values()) pack(r.file).classes.push(classEntry(r));
const free = new Map();
for (const f of catalogue.functions) {
    if (!free.has(f.file)) free.set(f.file, []);
    free.get(f.file).push(f);
}
for (const [file, found] of free) pack(file).functions.push(...signatures(found, null).map(s => ({ ...s, header: basename(file ?? "") })));
for (const e of catalogue.enums.values()) pack(e.file).enums.push({ name: e.qualified, scoped: e.isScoped, header: basename(e.file ?? ""), doc: e.doc.trim(),
    constants: finishEnum(e).constants.map(c => ({ name: c.name, value: c.value, ...(c.doc ? { doc: c.doc.trim() } : {}) })) });
for (const t of catalogue.typedefs.values()) pack(t.file).typedefs.push({ name: t.qualified, type: t.type, canonical: t.canonical, header: basename(t.file ?? "") });
for (const v of catalogue.variables.values()) pack(v.file).variables.push({ name: v.scope + v.name, type: v.type, canonical: v.canonical, header: basename(v.file ?? "") });
for (const h of selected) pack(h);

for (const p of byPackage.values()) {
    const votes = {};
    for (const c of p.classes) { const t = exportsOf.byClass.get(c.name); if (t) votes[t] = (votes[t] ?? 0) + 1; }
    const own = exportsOf.byClass.get(p.package);
    if (own) votes[own] = (votes[own] ?? 0) + 1;
    p.toolkit = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    p.module = p.toolkit ? moduleOf.get(p.toolkit) ?? null : null;
}

// --- 5. Write.
rmSync(out, { recursive: true, force: true });
mkdirSync(out + "/packages", { recursive: true });
const list = (items) => items.length ? "[\n" + items.map(i => JSON.stringify(i)).join(",\n") + "\n]" : "[]";
const own = (c) => c.signatures.filter(s => !s.template).length + c.nested.reduce((n, inner) => n + own(inner), 0);
const count = (p) => p.classes.reduce((n, c) => n + own(c), 0) + p.functions.filter(s => !s.template).length;
for (const p of byPackage.values()) {
    const stream = createWriteStream(`${out}/packages/${p.package.replace(/[^A-Za-z0-9_]/g, "_")}.json`);
    stream.write(`{"occt":${JSON.stringify(version)},"package":${JSON.stringify(p.package)},"toolkit":${JSON.stringify(p.toolkit)},"module":${JSON.stringify(p.module)},\n` +
        `"headers":${JSON.stringify(p.headers)},\n"classes":${list(p.classes)},\n"functions":${list(p.functions)},\n"enums":${list(p.enums)},\n` +
        `"typedefs":${list(p.typedefs)},\n"variables":${list(p.variables)}}\n`);
    await new Promise(done => stream.end(done));
}
const unparsed = Object.fromEntries(selected.filter(h => !usable(h)).map(h => [h, failures[h]]));
writeFileSync(out + "/unparsed.json", JSON.stringify(unparsed, null, 1) + "\n");
writeFileSync(out + "/instantiations.json", list([...catalogue.specializations.values()].sort((a, b) => a.name.localeCompare(b.name))) + "\n");

const modules = {};
for (const p of [...byPackage.values()].sort((a, b) => a.package.localeCompare(b.package))) {
    const m = (modules[p.module ?? "(no exported class)"] ??= {});
    const t = (m[p.toolkit ?? "(none)"] ??= { packages: [], headers: 0, classes: 0, signatures: 0 });
    t.packages.push(p.package); t.headers += p.headers.length; t.classes += p.classes.length; t.signatures += count(p);
}
const summary = {
    occt: version, generator: GENERATOR, clang: clangVersion, target: "x86_64-pc-windows-msvc", standard: "c++17", definitions: defines,
    includeFolders: includes.map(i => i.replace(dirname(occt) + "/", "")),
    headers: { declared: headers.length, inlineFiles, selected: selected.length, parsed: selected.filter(usable).length, unparsed: Object.keys(unparsed).length },
    declarations: { classes: [...catalogue.records.values()].filter(r => !r.isTemplate).length, classTemplates: topTemplates,
        enums: catalogue.enums.size, typedefs: catalogue.typedefs.size, variables: catalogue.variables.size,
        instantiationsSeen: catalogue.specializations.size, namespaces: [...catalogue.namespaces].sort() },
    signatures: totals, headersWithErrors: withErrors,
    bindings: { generated: 0, compiled: 0, tested: 0, exposed: 0 },
    exportedSymbols: exportsOf.symbols, modules, parsing: diagnostics.sort((a, b) => a.group - b.group),
};
writeFileSync(out + "/manifest.json", JSON.stringify(summary, null, 1) + "\n");

// --- 6. The coverage report, from the same numbers.
const callable = totals.constructors + totals.methods + totals.staticMethods + totals.conversions + totals.freeFunctions + totals.friendFunctions;
const reasons = {};
for (const r of Object.values(unparsed)) reasons[r] = (reasons[r] ?? 0) + 1;
const row = (...cells) => "| " + cells.join(" | ") + " |";
const md = [
    `# Coverage of Open CASCADE Technology ${version}`, "",
    `Written by \`generator/inventory.mjs\` ${GENERATOR}. Do not edit: run the generator again.`, "",
    "This report counts what the headers declare. No binding is generated yet, so no signature is callable through the service.", "",
    "## Conditions", "",
    row("Item", "Value"), row("---", "---"),
    row("Distribution", `official Windows x64 binaries, Visual C++ 14, version ${version}`),
    row("Parser", `Clang ${clangVersion}, target x86_64-pc-windows-msvc, C++17, AST matchers through clang-query`),
    row("Definitions", defines.map(d => "`" + d + "`").join(" ")),
    row("Include folders", summary.includeFolders.map(d => "`" + d + "`").join(" ")), "",
    "## Headers", "",
    row("Measure", "Count"), row("---", "---:"),
    row("Headers `.hxx` and `.h` in `inc`", headers.length),
    row("Inline files `.lxx`, read through the header that includes them", inlineFiles),
    row("Headers selected for this run", selected.length),
    row("Headers parsed", summary.headers.parsed),
    row("Headers left out because they cannot be preprocessed", summary.headers.unparsed),
    row("Headers parsed with errors, whose declarations may be incomplete", Object.keys(withErrors).length),
    row("Errors in these headers", Object.values(withErrors).reduce((a, b) => a + b, 0)), "",
    ...(Object.keys(withErrors).length ? ["Headers parsed with errors: " + Object.entries(withErrors).sort((a, b) => b[1] - a[1])
        .map(([h, n]) => `\`${h}\` (${n})`).join(", ") + ".", ""] : []),
    ...(Object.keys(reasons).length ? ["Reasons, with the number of headers:", "",
        row("Reason given by Clang", "Headers"), row("---", "---:"),
        ...Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([r, n]) => row(r.replace(/\|/g, "\\|"), n)), ""] : []),
    "## Declarations", "",
    row("Kind", "Count"), row("---", "---:"),
    row("Classes, structures and unions", summary.declarations.classes),
    row("Class templates", summary.declarations.classTemplates),
    row("Enumerations outside a class", summary.declarations.enums),
    row("Type names (`typedef`, `using`) outside a class", summary.declarations.typedefs),
    row("Global variables and constants", summary.declarations.variables),
    row("Template instantiations met while parsing", summary.declarations.instantiationsSeen), "",
    "## Public signatures", "",
    "Rule of inclusion: public, written in a header, not implicit, not deleted, not a destructor, not an allocation operator, not a member of a template.", "",
    row("Kind", "Count"), row("---", "---:"),
    row("Constructors", totals.constructors), row("Instance methods", totals.methods), row("Static methods", totals.staticMethods),
    row("Conversion operators", totals.conversions), row("Free functions", totals.freeFunctions), row("Friend functions defined in a class", totals.friendFunctions),
    row("**Total**", `**${callable}**`), "",
    row("Left out of the total", "Count"), row("---", "---:"),
    row("Members of class templates and function templates", totals.templateMembers),
    row("Deleted functions", totals.deleted), row("Destructors", totals.destructors),
    row("Allocation operators", totals.allocationOperators), row("Protected and private members", totals.nonPublicMembers), "",
    "### Where the code of a signature is", "",
    row("Place", "Count"), row("---", "---:"),
    row("Declared `Standard_EXPORT`, and a symbol of that name is exported for each overload", totals.exported),
    row("Inline in a header", totals.inline),
    row("Pure virtual: no code of its own, called through an object", totals.pureVirtual),
    row("Declared `Standard_EXPORT`, and no library exports a symbol of that name", totals.exportedWithoutSymbol),
    row("Declared `Standard_EXPORT`, and fewer symbols of that name than overloads", totals.exportedFewerSymbols),
    row("Declared only: neither exported nor inline", totals.declarationOnly),
    row("Constructors of abstract classes, which cannot be called", totals.abstractConstructors), "",
    "### What stands in the way of an automatic binding", "",
    "A signature is counted once for each kind of obstacle it has. This is a reading of the types, not a test.", "",
    row("Obstacle", "Signatures"), row("---", "---:"),
    ...Object.entries(totals.obstacles).sort((a, b) => b[1] - a[1]).map(([o, n]) => row(o, n)),
    row("**No obstacle, and code that can be linked**", `**${totals.withoutObstacle}**`), "",
    row("Other facts", "Count"), row("---", "---:"),
    row("Signatures that return a reference", totals.referenceReturns), row("Signatures that use a handle", totals.handles),
    row("Parameters that are written by the call (non-const reference)", totals.outParameters),
    row("Parameters with a default value", totals.defaults), row("Default values read from the header", totals.defaultsRead),
    row("Deprecated signatures", totals.deprecated), "",
    "The export tables of the installed libraries are read with llvm-readobj. A symbol is matched by class and by name, not by overload.", "",
    "## Bindings", "",
    row("Measure", "Count"), row("---", "---:"),
    row("Generated", 0), row("Compiled", 0), row("Tested", 0), row("Exposed by the service", 0), "",
    "## By module and library", "",
    row("Module", "Library", "Packages", "Headers", "Classes", "Signatures", "Exported symbols"), row("---", "---", "---:", "---:", "---:", "---:", "---:"),
    ...Object.entries(modules).flatMap(([m, kits]) => Object.entries(kits).map(([t, v]) =>
        row(m, t, v.packages.length, v.headers, v.classes, v.signatures, exportsOf.symbols[t] ?? ""))), "",
    "A package is given to the library that exports most of its classes. A package whose classes are all inline has no library here.", "",
];
writeFileSync(out + "/coverage.md", md.join("\n"));
console.log(`Wrote ${byPackage.size} packages, ${callable} signatures, to ${out}`);
