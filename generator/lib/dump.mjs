// Reader of the AST dump that clang-query prints for each match ("set output dump").
// One line is one AST node. The tree is given by the indentation. Source locations are
// printed as differences from the previous one, so every line is read, in order.
import { readFileSync } from "node:fs";

const FLAGS = new Set(["implicit", "used", "referenced", "invalid", "constexpr", "consteval", "class", "struct",
    "union", "hidden", "inline", "nrvo", "mutable"]);
const FUNCTIONS = new Set(["FunctionDecl", "CXXMethodDecl", "CXXConstructorDecl", "CXXDestructorDecl", "CXXConversionDecl"]);
const RECORDS = new Set(["CXXRecordDecl", "ClassTemplateSpecializationDecl", "ClassTemplatePartialSpecializationDecl"]);

const sources = new Map();
function sourceLines(file) {
    if (!sources.has(file)) {
        let lines = null;
        try { lines = readFileSync(file, "utf8").split(/\r?\n/); } catch { /* A macro buffer has no file. */ }
        sources.set(file, lines);
    }
    return sources.get(file);
}

/** Text of a default argument, read in the header from the start of the parameter. Null when it cannot be read. */
function defaultText(at) {
    const lines = at.file && sourceLines(at.file);
    if (!lines || !lines[at.line - 1]) return null;
    let text = "", depth = 0, line = at.line - 1, column = at.col - 1;
    for (let guard = 0; guard < 4000; guard++) {
        const row = lines[line];
        if (row === undefined) return null;
        if (column >= row.length) { line++; column = 0; text += " "; continue; }
        const c = row[column++];
        if ("([{".includes(c)) depth++;
        else if (")]}".includes(c)) { if (depth === 0) break; depth--; }
        else if (c === "," && depth === 0) break;
        text += c;
    }
    const equal = /^[^=]*?[^=!<>]=(?!=)/.exec(text);
    return equal ? text.slice(equal[0].length).replace(/\s+/g, " ").trim() : null;
}

/** "double (const gp_Pnt &) const noexcept" gives the return type and what follows the parameter list. */
function functionType(type) {
    let depth = 0, close = -1, open = -1;
    for (let i = type.length - 1; i >= 0; i--) {
        const c = type[i];
        if (c === ")") { if (depth === 0 && close < 0) close = i; depth++; }
        else if (c === "(") { depth--; if (depth === 0 && close >= 0) { open = i; break; } }
    }
    if (open < 0) return { returns: type, qualifiers: "" };
    return { returns: type.slice(0, open).trim(), qualifiers: type.slice(close + 1).trim() };
}

class Locations {
    file = null; line = 0;
    read(token) {
        if (token.startsWith("col:")) return { file: this.file, line: this.line, col: +token.slice(4) };
        const local = /^line:(\d+):(\d+)$/.exec(token);
        if (local) { this.line = +local[1]; return { file: this.file, line: this.line, col: +local[2] }; }
        const full = /^(.*):(\d+):(\d+)$/.exec(token);
        if (full) { this.file = full[1]; this.line = +full[2]; return { file: this.file, line: this.line, col: +full[3] }; }
        return null; // <invalid sloc>
    }
}

/** Split one node line into its kind, its locations and the text that follows them. */
function readNode(text, locations) {
    const head = /^([A-Za-z]+) 0x[0-9a-f]+ ?(.*)$/.exec(text);
    if (!head) return { kind: text.split(" ", 1)[0], rest: text, plain: true };
    let rest = head[2].replace(/^(?:(?:prev|parent) 0x[0-9a-f]+ )+/, "");
    const node = { kind: head[1], begin: null, at: null, address: /0x[0-9a-f]+/.exec(text)[0],
                   previous: /(?:^| )prev (0x[0-9a-f]+) /.exec(head[2])?.[1] ?? null };
    if (rest.startsWith("<")) {
        let depth = 0, end = 0;
        for (; end < rest.length; end++) {
            if (rest[end] === "<") depth++;
            else if (rest[end] === ">" && --depth === 0) break;
        }
        const parts = rest.slice(1, end).split(", ");
        node.begin = locations.read(parts[0]);
        if (parts[1]) locations.read(parts[1]);
        rest = rest.slice(end + 1).trimStart();
        const where = /^(<invalid sloc>|col:\d+|line:\d+:\d+|(?:<[^>]*>|[^<>' ]+):\d+:\d+)(?: |$)/.exec(rest);
        if (where) { node.at = locations.read(where[1]); rest = rest.slice(where[0].length); }
    }
    node.rest = rest;
    // A name pasted by a macro is located in a buffer of the compiler: the start of the declaration is in the header.
    const real = [node.at, node.begin].find(p => p?.file && !p.file.startsWith("<"));
    node.file = real?.file ?? null;
    node.line = real?.line ?? null;
    return node;
}

/** "used theOther 'const gp_Pnt &':'const gp_Pnt &' cinit" gives the name, the two spellings of the type and the flags. */
function nameAndType(rest) {
    const i = rest.indexOf("'");
    const before = (i < 0 ? rest : rest.slice(0, i)).trim().split(" ").filter(Boolean);
    const flags = [];
    while (before.length > 1 && FLAGS.has(before[0])) flags.push(before.shift());
    if (i < 0) return { name: before.join(" "), flags, type: null, canonical: null, after: [] };
    if (before.length === 1 && FLAGS.has(before[0])) flags.push(before.shift()); // Unnamed parameter.
    const j = rest.indexOf("'", i + 1);
    const type = rest.slice(i + 1, j);
    let canonical = type, end = j;
    if (rest.startsWith(":'", j + 1)) { end = rest.indexOf("'", j + 3); canonical = rest.slice(j + 3, end); }
    return { name: before.join(" "), flags, type, canonical, after: rest.slice(end + 1).trim().split(" ").filter(Boolean) };
}

function makeFunction(node, scope) {
    const { name, flags, type, canonical, after } = nameAndType(node.rest);
    const shape = functionType(canonical ?? "");
    const f = {
        kind: { CXXConstructorDecl: "constructor", CXXDestructorDecl: "destructor", CXXConversionDecl: "conversion" }[node.kind]
            ?? (node.kind === "CXXMethodDecl" ? "method" : "function"),
        name, scope, type, canonical, returns: shape.returns, parameters: [], line: node.line, file: node.file,
        isStatic: after.includes("static"), isConst: /(^|\s)const(\s|$)/.test(shape.qualifiers),
        isVirtual: after.includes("virtual"), isPure: after.includes("pure"),
        isDeleted: after.includes("delete"), isDefaulted: after.includes("default"),
        isImplicit: flags.includes("implicit"), isConstexpr: flags.includes("constexpr"),
        isNoexcept: /noexcept/.test(shape.qualifiers), reference: /&&/.test(shape.qualifiers) ? "&&" : /&/.test(shape.qualifiers) ? "&" : "",
        isInline: after.includes("inline") || after.includes("implicit-inline") || after.includes("default"),
        hasBody: false, isExported: false, deprecated: null, doc: "", isTemplate: false, isFriend: false,
    };
    Object.defineProperty(f, "previous", { value: node.previous, enumerable: false });
    return f;
}

/**
 * Read the dump of one clang-query run.
 * @param lines   async iterable of text lines
 * @param onMatch called with (matcherIndex, declaration) for the root of every match
 */
export async function readDump(lines, onMatch, registry = new Map()) {
    let matcher = 0, expectRoot = false, stack = [], locations = new Locations(), root = null;
    const flush = () => { if (root) onMatch(matcher, root); root = null; stack = []; };
    for await (const line of lines) {
        const tree = /^((?:\| |  )*)(\|-|`-)(.*)$/.exec(line);
        if (!tree) {
            if (/^\d+ match(es)?\.$/.test(line)) { flush(); matcher++; continue; }
            if (line.startsWith("Match #")) { flush(); locations = new Locations(); continue; }
            if (line.startsWith("Binding for ")) { expectRoot = true; continue; }
            if (expectRoot && line) {
                expectRoot = false;
                const node = readNode(line, locations);
                const frame = open(node, { type: "top", scope: "", depth: -1, registry });
                frame.depth = 0;
                root = frame.decl ?? null;
                stack = [frame];
            }
            continue;
        }
        if (!stack.length) continue;
        const depth = tree[1].length / 2 + 1;
        while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
        const parent = stack[stack.length - 1];
        if (!parent) continue;
        const frame = open(readNode(tree[3], locations), parent);
        frame.depth = depth;
        stack.push(frame);
    }
    flush();
}

/** Decide what a node is from its parent, attach it, and return the frame its children will see. */
function open(node, parent) {
    const pass = { type: "other", owner: parent.owner, constant: parent.constant, scope: parent.scope, registry: parent.registry };
    const kind = node.kind;

    // Documentation comment of the nearest declaration.
    if (kind === "FullComment") return { ...pass, owner: parent.decl ?? parent.owner, type: "comment" };
    if (parent.type === "comment" || parent.type === "paragraph") {
        const documented = parent.owner && typeof parent.owner.doc === "string";
        if (kind === "ParagraphComment" && documented && parent.owner.doc) parent.owner.doc += "\n";
        if (kind === "TextComment" && documented) {
            const text = /Text="(.*)"$/.exec(node.rest)?.[1].trim() ?? "";
            if (text && !/^[=\-*_/ ]+$/.test(text)) parent.owner.doc += (parent.owner.doc && !parent.owner.doc.endsWith("\n") ? " " : "") + text;
        }
        return { ...pass, type: kind === "ParagraphComment" ? "paragraph" : parent.type };
    }

    switch (parent.type) {
    case "top": case "namespace": case "record": case "classtemplate": case "functiontemplate": case "friend":
        return openDeclaration(node, parent, pass);
    case "function": {
        const f = parent.decl;
        if (kind === "ParmVarDecl") {
            const { name, type, canonical, after } = nameAndType(node.rest);
            const hasDefault = after.some(a => a === "cinit" || a === "callinit" || a === "listinit");
            f.parameters.push({ name: name || null, type, canonical, hasDefault,
                                default: hasDefault && node.begin ? defaultText(node.begin) : null });
        } else if (kind === "CompoundStmt" || kind === "CXXTryStmt") f.hasBody = true;
        else if (kind === "DLLImportAttr" || kind === "DLLExportAttr") f.isExported = true;
        else if (kind === "DeprecatedAttr") f.deprecated = /"([^"]*)"/.exec(node.rest)?.[1] ?? "";
        return pass;
    }
    case "enum":
        if (kind === "EnumConstantDecl") {
            const constant = { name: nameAndType(node.rest).name, value: null, doc: "" };
            parent.decl.constants.push(constant);
            return { ...pass, type: "constant", constant, decl: constant };
        }
        return pass;
    case "specialization":
        if (kind === "TemplateArgument" && node.plain) {
            const quoted = /'([^']*)'/.exec(node.rest);
            parent.decl.arguments.push(quoted ? quoted[1] : node.rest.replace(/^TemplateArgument \w+ ?/, ""));
        } else if (kind === "DefinitionData") return pass;
        return pass;
    default:
        if (kind === "value:" && parent.constant && parent.constant.value === null) {
            const number = /^value: Int (-?\d+)/.exec(node.rest);
            if (number) parent.constant.value = number[1];
        }
        return pass;
    }
}

function openDeclaration(node, parent, pass) {
    const kind = node.kind, scope = parent.scope, container = parent.decl;
    const add = (list, item) => { if (container && container[list]) container[list].push(item); return item; };
    const access = parent.type === "record" ? container.access : "public";

    if (parent.type === "record") {
        if (kind === "AccessSpecDecl") { container.access = node.rest.trim(); return pass; }
        if (node.plain && /^(virtual )?(public|protected|private)( virtual)? '/.test(node.rest)) {
            const base = /^(virtual )?(public|protected|private)( virtual)? '([^']*)'/.exec(node.rest);
            container.bases.push({ name: base[4], access: base[2], isVirtual: !!(base[1] || base[3]) });
            return pass;
        }
        if (kind === "DLLImportAttr" || kind === "DLLExportAttr") { container.isExported = true; return pass; }
        if (node.plain && kind === "DefinitionData") { container.traits = node.rest.split(" ").slice(1); return pass; }
        if (kind === "DeprecatedAttr") { container.deprecated = /"([^"]*)"/.exec(node.rest)?.[1] ?? ""; return pass; }
    }
    if (parent.type === "classtemplate" || parent.type === "functiontemplate") {
        if (/Template(Type|Template)ParmDecl$|NonTypeTemplateParmDecl$/.test(kind)) {
            container.templateParameters.push(nameAndType(node.rest.replace(/^(typename|class) depth \d+ index \d+ ?(\.\.\. )?/, "")).name
                || node.rest);
            return pass;
        }
        if (container.pattern) return pass; // The instantiations that follow the pattern are read by their own matcher.
    }

    if (RECORDS.has(kind)) {
        const words = node.rest.trim().split(" ");
        const defined = words.includes("definition");
        const tag = words.find(w => w === "class" || w === "struct" || w === "union");
        const after = words[words.indexOf(tag) + 1];
        const name = !after || after === "definition" ? "(anonymous)" : after;
        if (kind !== "CXXRecordDecl") {
            const spec = { kind: "specialization", name, arguments: [], file: node.file };
            if (parent.type === "top") return { ...pass, type: "specialization", decl: spec };
            return pass;
        }
        if (!defined || words.includes("implicit")) return pass;
        const record = {
            kind: tag, name, scope, qualified: scope + name, file: node.file, line: node.line,
            bases: [], doc: "", isTemplate: parent.type === "classtemplate", templateParameters: container?.templateParameters ?? [],
            isExported: false, deprecated: null, access: tag === "class" ? "private" : "public", memberAccess: access,
            functions: [], fields: [], enums: [], typedefs: [], records: [], hidden: { protected: 0, private: 0 }, traits: [],
        };
        if (parent.type === "classtemplate") { container.pattern = record; container.attach(record); }
        else if (parent.type === "record") { if (access === "public") container.records.push(record); else container.hidden[access]++; }
        else add("records", record);
        return { ...pass, type: "record", decl: record, owner: record, scope: scope + name + "::" };
    }
    if (kind === "ClassTemplateDecl") {
        const holder = { kind: "classtemplate", templateParameters: [], pattern: null, memberAccess: access, records: container?.records,
                         outer: container, outerType: parent.type };
        // The pattern is attached to the outer scope when it is read.
        const frame = { ...pass, type: "classtemplate", decl: holder };
        holder.attach = (record) => {
            if (parent.type === "record") { if (access === "public") container.records.push(record); else container.hidden[access]++; }
            else if (container?.records) container.records.push(record);
        };
        return frame;
    }
    if (kind === "FunctionTemplateDecl") {
        return { ...pass, type: "functiontemplate",
                 decl: { kind: "functiontemplate", templateParameters: [], pattern: null, outer: container, outerType: parent.type, access } };
    }
    if (kind === "FriendDecl" && parent.type === "record") return { ...pass, type: "friend", decl: container, friendOf: container };
    if (FUNCTIONS.has(kind)) {
        const f = makeFunction(node, scope);
        parent.registry?.set(node.address, f);
        let target = container, level = access, where = parent.type;
        if (parent.type === "functiontemplate") {
            container.pattern = f; f.isTemplate = true; f.templateParameters = container.templateParameters;
            target = container.outer; level = container.access; where = container.outerType;
        }
        if (where === "friend") { f.isFriend = true; f.kind = "function"; f.scope = ""; (target.friends ??= []).push(f); }
        else if (where === "record") { if (level === "public") target.functions.push(f); else target.hidden[level]++; }
        else if (target?.functions) target.functions.push(f);
        return { ...pass, type: "function", decl: f, owner: f };
    }
    if (kind === "EnumDecl") {
        const { name, flags, type } = nameAndType(node.rest);
        const e = { kind: "enum", name, scope, qualified: scope + name, isScoped: flags.includes("class") || flags.includes("struct"),
                    underlying: type, constants: [], doc: "", file: node.file, line: node.line };
        if (parent.type === "record") { if (access === "public") container.enums.push(e); else container.hidden[access]++; }
        else add("enums", e);
        return { ...pass, type: "enum", decl: e, owner: e };
    }
    if (kind === "TypedefDecl" || kind === "TypeAliasDecl") {
        const { name, type, canonical } = nameAndType(node.rest);
        const t = { kind: "typedef", name, scope, qualified: scope + name, type, canonical, doc: "", file: node.file, line: node.line };
        if (parent.type === "record") { if (access === "public") container.typedefs.push(t); else container.hidden[access]++; }
        else add("typedefs", t);
        return { ...pass, owner: t, decl: t };
    }
    if (kind === "FieldDecl" || kind === "VarDecl") {
        const { name, type, canonical, after } = nameAndType(node.rest);
        const v = { kind: kind === "FieldDecl" ? "field" : "variable", name, scope, type, canonical, isStatic: after.includes("static"),
                    isConstexpr: nameAndType(node.rest).flags.includes("constexpr"), doc: "", file: node.file, line: node.line };
        if (parent.type === "record") { if (access === "public") container.fields.push(v); else container.hidden[access]++; }
        else add("variables", v);
        return { ...pass, owner: v, decl: v };
    }
    if (kind === "NamespaceDecl") {
        const name = nameAndType(node.rest).name.replace(/^inline /, "");
        const space = container && parent.type === "namespace" ? container
            : { kind: "namespace", name, records: [], functions: [], enums: [], typedefs: [], variables: [], file: node.file };
        return { ...pass, type: "namespace", decl: space, scope: scope + (name ? name + "::" : "") };
    }
    return pass;
}

/** Wrap a single top-level declaration the way a namespace holds its members. */
export function emptyScope() {
    return { records: [], functions: [], enums: [], typedefs: [], variables: [] };
}
