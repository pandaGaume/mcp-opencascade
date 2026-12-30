// Reading of the types of a signature: what each value is, and what stands in the way of a binding
// written by a program. It reads types only. It is not a test and it gives no status of support.

const FUNDAMENTAL = new Set(["bool", "char", "signed char", "unsigned char", "wchar_t", "char8_t", "char16_t", "char32_t",
    "short", "unsigned short", "int", "unsigned int", "long", "unsigned long", "long long", "unsigned long long",
    "float", "double", "long double"]);
const TEXT = new Set(["char", "wchar_t", "char16_t", "char32_t"]);
// Names of the C and C++ libraries for a number, as Clang prints them when it does not expand the type.
const ALIASES = { size_t: "unsigned long long", "std::size_t": "unsigned long long", ptrdiff_t: "long long", intptr_t: "long long",
    uintptr_t: "unsigned long long", int8_t: "signed char", uint8_t: "unsigned char", int16_t: "short", uint16_t: "unsigned short",
    int32_t: "int", uint32_t: "unsigned int", int64_t: "long long", uint64_t: "unsigned long long" };
const STRINGS = /^std::(string|string_view|basic_string<char>|basic_string_view<char>)$/;
const STREAMS = /^std::(basic_)?(o|i|io)?(f|string)?stream\b|^std::(basic_ios|ios_base|basic_streambuf)/;

/** Stable name of a signature: scope, name, canonical parameter types, and the qualifiers that take part in overloading. */
export function operationId(f) {
    const owner = f.kind === "constructor" || f.kind === "method" || f.kind === "conversion" ? f.scope : f.scope;
    return `${owner}${f.name}(${[...f.parameters.map(p => p.canonical), ...(/\.\.\.\)/.test(f.type ?? "") ? ["..."] : [])].join(", ")})${f.isConst ? " const" : ""}${f.reference ? " " + f.reference : ""}`;
}

/**
 * @returns {{category: string, direction: string}} category is one of void, number, enumeration, text, class, handle,
 * instance (of a class template), standard, pointer, callback, stream, array, dependent, unknown.
 */
export function classify(type, ctx, depth = 0) {
    let t = type.trim();
    if (t === "void") return { category: "void", direction: "in" };
    if (/\(\s*[*&]/.test(t) || /^std::function</.test(t)) return { category: "callback", direction: "in" };
    let direction = "in", rvalue = false;
    if (t.endsWith("&&")) { t = t.slice(0, -2).trim(); rvalue = true; }
    else if (t.endsWith("&")) { t = t.slice(0, -1).trim(); direction = /^const /.test(t) ? "in" : "inout"; }
    if (/\[\d*\]$/.test(t)) return { category: "array", direction };
    const constant = /^const /.test(t);
    if (constant) t = t.slice(6).trim();
    if (/\*\s*(const)?$/.test(t)) {
        const pointee = t.replace(/\*\s*(const)?$/, "").trim().replace(/^const /, "");
        const readOnly = /^const /.test(t.replace(/\*\s*(const)?$/, "").trim()) || constant;
        if (TEXT.has(pointee) && readOnly && !/\*/.test(pointee)) return { category: "text", direction: "in" };
        return { category: "pointer", direction };
    }
    if (rvalue) return { category: "rvalue", direction: "in" };
    t = ALIASES[t] ?? t;
    if (FUNDAMENTAL.has(t)) return { category: "number", direction };
    if (STRINGS.test(t)) return { category: "text", direction };
    if (STREAMS.test(t)) return { category: "stream", direction };
    // A type name of the catalogue is read through to the type it names.
    if (ctx.typedefs.has(t) && depth < 8 && ctx.typedefs.get(t) !== t) {
        const named = classify(ctx.typedefs.get(t), ctx, depth + 1);
        return { category: named.category, direction: direction === "inout" || named.direction === "inout" ? "inout" : "in" };
    }
    if (/^(opencascade|occ)::handle</.test(t)) return { category: "handle", direction };
    if (ctx.templateParameters?.some(p => p && new RegExp(`(^|[^A-Za-z0-9_])${p}([^A-Za-z0-9_]|$)`).test(t)) || /type-parameter-\d/.test(t))
        return { category: "dependent", direction };
    if (ctx.enums.has(t)) return { category: "enumeration", direction };
    if (ctx.records.has(t)) return { category: "class", direction };
    const template = /^([A-Za-z_][\w:]*)</.exec(t)?.[1];
    if (template && ctx.templates.has(template)) return { category: "instance", direction };
    if (/^std::/.test(t)) return { category: "standard", direction };
    return { category: "unknown", direction };
}

const OBSTACLES = { pointer: "raw pointer", callback: "callback", stream: "C++ stream", array: "C array", dependent: "type that depends on a template",
                    unknown: "type outside the catalogue", rvalue: "rvalue reference", standard: "type of the C++ standard library" };

export function analyse(f, ctx) {
    const parameters = f.parameters.map(p => classify(p.canonical, ctx));
    const returned = f.kind === "constructor" ? { category: "void" } : classify(f.returns, ctx);
    const obstacles = new Set();
    for (const p of [...parameters, returned]) if (OBSTACLES[p.category]) obstacles.add(OBSTACLES[p.category]);
    if (f.isVariadic) obstacles.add("variable number of arguments");
    return {
        parameters, obstacles: [...obstacles], returnCategory: returned.category,
        returnsReference: f.kind !== "constructor" && /&$/.test(f.returns.trim()),
        outParameters: parameters.filter(p => p.direction === "inout").length,
        handles: [...parameters, returned].some(p => p.category === "handle"),
    };
}
