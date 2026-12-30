# Architecture of mcp-opencascade

Status on 30 December 2026: phase P0 of the brief is partly done, and the inventory of phase P1 is done. No binding, no codec,
no dispatcher and no MCP tool exists yet. Every number below comes from a run on one machine; the command is given with it.

## 1. Purpose

A generic MCP service over Open CASCADE Technology (OCCT). The kernel runs as native C++. The service publishes the public
interface of the installed OCCT, not a list of operations chosen by a developer, at two levels that share one catalogue and one
set of bindings:

- **RAW.** A call carries all its values and returns values. Nothing geometric is kept between two calls.
- **STATEFUL.** The service keeps native objects in workspaces. Calls carry typed references. Data crosses the network only
  when the client asks for it.

The parametric history, the graph of dependencies, the optimisation loops and the model that drives them stay in Cyan Mycelium
Studio. The service must also be usable from a plain MCP client without the Studio.

## 2. What already exists

Searched before writing: the sibling repositories on the development machine, the tools installed on it, and the notes of
the earlier work.

| Thing | Where | Use here |
| --- | --- | --- |
| Native MCP provider behind the broker: `provider.cpp`, discovery of tools and of the skill, wording per locale, tests in memory | `mcp-octave/c` | Model of the transport layer. Adapted: the tool surface differs (section 5, decision 4) |
| Typed tool contract `McpFunction` and its JSON Schema writer | `mcp-octave/c/cpp/mcp_function.*` | Kept for the fixed tools (catalogue, invoke, batch, workspace). The 65 852 signatures do not become 65 852 tools |
| Tunnel client to the broker, WebSocket, path `/provider/<slot>` | `mcp-broker/c/libmcpb`, `c/ports/host` | Used as it is |
| MCP server, JSON reader and writer, JSON-RPC frames, stdio transport | native `CyanMycelium` (`src/lib/mcp`, `json`, `jsonrpc`) | Used as it is. `cm_mcp_stdio_transport` gives the local adapter the brief asks for |
| Grammars `grammars/default/<locale>.json`, skill files, `generate-grammars.mjs` | `mcp-octave` | Same layout and same generator, to be copied when the first tool exists |
| Script that installs a pinned distribution from the Downloads folder after a SHA-256 check | `mcp-octave/node/scripts/install-octave.ps1` | Adapted: `node/scripts/install-opencascade.ps1` |
| Clang 19.1.5 with `clang-query` (AST matchers) and `llvm-readobj` | Visual Studio 2022, LLVM component | Used by the inventory. Nothing was installed for it |
| Quantity and unit names | `@spacexr/quantia` | Used for the units of results (decision 10) |
| Placement of the geometry nodes and of the slots `geometry`, `cad` | an earlier internal specification | Read. The brief widens the slot `geometry` from thirteen calls to the whole interface |
| Code or installation of OCCT, a geometry or CAD plugin | everywhere searched | None found |

## 3. Measured facts

| Fact | Value | How it was obtained |
| --- | --- | --- |
| Distribution | OCCT 8.0.2, official Windows x64 binaries built with Visual C++ 14, release `V8_0_2` of `Open-Cascade-SAS/OCCT` | `occt-combined-release-no-pch.zip`, 257 765 432 bytes, SHA-256 `5924e99c...cf4e92` checked by the install script |
| Installed part | OCCT, TBB 2021.13.0, jemalloc: 8 074 files, 197 MiB | The modelling libraries load only `tbb12.dll` and `jemalloc.dll` (read with `dumpbin -dependents`) |
| Compiler for the service | Visual Studio 2022, MSVC 14.38 | `libmcpb`, its host port and the CyanMycelium MCP sources compile with it without error (trial build, 30 December 2026) |
| Headers | 7 090 `.hxx` and `.h`, 388 `.lxx` | `generator/inventory.mjs` |
| Headers parsed | 7 058; 32 left out; 21 parsed with errors (529 errors) | same; reasons in `manifests/occt-8.0.2/coverage.md` |
| Declarations | 5 474 classes, 189 class templates, 452 enumerations, 4 367 type names | same |
| Public signatures | 65 852: 7 314 constructors, 47 524 instance methods, 9 982 static methods, 155 conversions, 877 free and friend functions | same |
| Code present | 47 045 exported with a symbol found by class and name, 17 085 inline, 1 085 pure virtual, 125 declared exported with no symbol, 46 with fewer symbols than overloads, 466 declared only | same, export tables read with `llvm-readobj` |
| Reading of the types | 61 234 signatures have no obstacle and code that can be linked. Obstacles: raw pointer 1 233, C++ stream 1 135, type outside the catalogue 534, standard library type 96, rvalue reference 82, callback 40, variable number of arguments 6 | same. A reading of types, not a test |
| Bindings | generated 0, compiled 0, tested 0, exposed 0 | nothing is written yet |
| Time of the inventory | 30 s with 14 processes, once each header has been preprocessed alone (about 5 minutes the first time, then kept in a cache) | wall clock of the runs of 30 December 2026, 16 logical processors |

By module:

| Module | Libraries | Packages | Headers | Classes | Signatures |
| --- | ---: | ---: | ---: | ---: | ---: |
| FoundationClasses | 2 | 27 | 566 | 524 | 6 018 |
| ModelingData | 4 | 50 | 752 | 705 | 8 851 |
| ModelingAlgorithms | 14 | 106 | 1 747 | 1 365 | 17 506 |
| Visualization | 6 | 25 | 728 | 542 | 8 055 |
| ApplicationFramework | 13 | 45 | 508 | 402 | 4 354 |
| DataExchange | 14 | 84 | 2 380 | 1 924 | 19 244 |
| Draw | 19 | 35 | 163 | 150 | 1 534 |
| Packages with no exported class | | 35 | 246 | 51 | 290 |

Limits of these numbers:

- The 32 headers left out: 19 need VTK and 2 need RapidJSON, which the install script does not extract; 10 include four
  files that are not in the `inc` folder of the distribution; 1 is for C++/CLI. Their declarations are absent from the catalogue.
- The 21 headers parsed with errors may have incomplete declarations. `OpenGl_GLESExtensions.hxx` has 426 of the 529 errors.
- A symbol is matched by class and by name, not by overload. The exact match needs the decorated name of each signature, which
  `clang-query` does not print.
- Members of class templates (2 749) are counted apart. The 7 812 instantiations met while parsing are listed by name only.
- A package is attributed to the library that exports most of its classes. The source tree, which holds the true list, is not
  part of the binary distribution.
- "No obstacle" says that every type of the signature belongs to a family for which a codec can be written. It says nothing
  about side effects, global state or thread safety.

## 4. Components

```
generator/          inventory (done), rules, emission of trampolines (to write)
manifests/occt-<v>/ catalogue: manifest.json, packages/<Package>.json, instantiations.json, unparsed.json, coverage.md
c/c99, c/cpp        transport to the broker (libmcpb) and native MCP server (CyanMycelium), as in mcp-octave:
                    provider.cpp (the two transports), occt_tools (table of tools, behaviour `occt`),
                    catalog_info (the diagnostic tool), words (wording of the locale)
c/tests             reference test with OCCT alone, MCP calls in memory per locale, the executable over stdio
node/tests          live test of the service behind a broker
c/cpp/codecs        values to and from JSON, shapes to and from BREP (to write)
c/cpp/dispatcher    table operationId -> trampoline, shared by RAW and STATEFUL (to write)
c/cpp/raw           arena of one request, batch with local references (to write)
c/cpp/store         workspaces, typed references, revisions, quotas (to write)
c/cpp/cad           tools with names and typed parameters, built on the dispatcher (to write)
grammars/           wording per locale, as in mcp-octave: tools and error sentences, same keys in every locale
skills/             as in mcp-octave (to write with the first geometry tool)
```

Order of a call: transport, validation of the JSON against the descriptor, decoding by the codecs into an arena, the trampoline
calls OCCT, encoding of the return value and of the arguments the call wrote, answer. STATEFUL adds one step before and one
after: references are resolved to native objects, and selected results are stored and returned as references. STATEFUL calls
the dispatcher directly; it never calls RAW through the network.

## 5. Decisions

Each decision gives its origin. "Brief" means the implementation brief of 30 December 2026. "Proposed" means a choice of this
document that is not confirmed.

1. **Pinned version: OCCT 8.0.2, official binaries, Visual C++.** Origin: the instruction to install OCCT; 8.0.2 is the release
   that was installed. Consequence: the service is built with Visual Studio 2022, where `mcp-octave` uses MinGW.
   Open: Linux. The earlier specification asks for Linux and Windows; the CyanMycelium host platform used by the model
   refuses any system but Windows.
2. **Inventory by the Clang AST, through `clang-query`.** Origin: brief, section 3.1. The matchers select the declarations
   written in the OCCT headers and Clang prints their AST. Set aside: `clang-doc` (tried: it records neither `const` nor
   `static`); the JSON dump of a whole translation unit (tried: 524 MiB for two headers); a program on `libclang` (its C headers
   are not on the machine). Limit: no decorated names, so symbols are matched by name.
3. **Catalogue by package, one line per declaration.** Proposed. 407 files, 43 MiB. `operationId` is the scope, the name, the
   canonical parameter types as Clang spells them, and the qualifiers that take part in overloading, for example
   `gp_Pnt::Distance(const gp_Pnt &) const`. Every signature has `status: "inventoried"` and nothing else until a binding is
   compiled and tested.
4. **A small fixed set of tools.** Origin: brief, section 3.3: `occt.catalog.*`, `occt.raw.invoke`, `occt.raw.batch`,
   `occt.cad.*`. The native server routes a tool name on its first dot, so one behaviour with the namespace `occt` receives
   `catalog.info`, `raw.invoke` and the others. This differs from `mcp-octave`, which publishes one tool per function (641).
5. **Trampolines generated and compiled.** Origin: brief. One C++ function per signature decodes the arguments, calls the
   exact overload and encodes the results. No code sent by a caller is compiled. Open: the size and the build time of 61 234
   trampolines, to measure on one package before the rest.
6. **Codecs by family of type.** Origin: brief, section 4.2. The inventory gives the families: numbers, enumerations, text,
   classes passed by value or by reference, handles, instances of class templates. Shapes travel as BREP. Each codec is
   accepted on a round trip test.
7. **RAW keeps nothing.** Origin: brief. An arena lives for one request or one batch and is destroyed at its end.
8. **STATEFUL in memory, by workspace.** Origin: brief, sections 5.1 to 5.6. Opaque identifiers checked at each access, a
   revision per object, explicit release, quotas. After a restart the references are invalid and the answer says so.
9. **Two transports from one executable.** Origin: brief. Provider of the broker through `libmcpb`, and stdio through the
   CyanMycelium transport. The brief speaks of MQTT topics: the broker has none; a provider connects outbound over WebSocket
   to `/provider/<slot>` (README of `mcp-broker`). Both transports answer the diagnostic call (section 9).
   Open: the frame of the model is 128 KiB, and a BREP can be larger.
10. **Units stated on every result.** Origin: project rule of 16 December 2026, and brief, section 6.2 (millimetre and radian
    proposed). A result is `{value, quantity, unit}` with the names of `@spacexr/quantia`. Open: quantia has no cubic
    millimetre and no geometric moment of inertia.
11. **Wording in grammar files per locale**, error sentences included. Origin: project rule of 21 September 2026 and the model.
12. **Reference test.** Origin: brief, section 9.1: a cylinder of radius 10 mm and height 25 mm minus a coaxial cylinder of
    radius 3 mm; expected volume 2275 pi mm3; relative tolerance 1e-6; run natively, in RAW, in a RAW batch, in STATEFUL and
    in a STATEFUL batch. The native run is done (section 9); the four others need the tools of P1 and P2.
13. **Licence of OCCT.** LGPL 2.1 with an exception; both texts are in the installed folder. The service links the official
    DLLs dynamically. Not reviewed by a lawyer.
14. **Limits of what a caller can do.** Origin: brief, principles and section 6.3. No compilation of code sent by a caller, no
    shell, no memory address in a message. A call names an `operationId` of the catalogue and nothing else. No path and no
    URL chosen by the caller: files enter and leave as content, or through folders named in the configuration. Permissions
    are separate for the catalogue, RAW and STATEFUL. Quotas bound the size of a message, the time of a call, the number of
    steps of a batch, and the memory and the number of objects of a workspace. The values of the quotas are not chosen.

## 6. Where the brief and the repositories differ

| Brief | Found |
| --- | --- |
| Adapter "MQTT" to the broker | The broker has no MQTT. Providers use WebSocket; `libmcpb` implements it |
| Clang LibTooling | The LibTooling libraries and the `libclang` headers are not installed. `clang-query`, which is built on them, is |
| Indicative layout `src/`, `generated/`, `tests/` | The repository follows `mcp-octave`: `c/`, `grammars/`, `skills/`, `node/`, `docs/`; it adds `generator/` and `manifests/` |
| "Inventory the whole public surface" | 32 headers of 7 090 are not parsed (section 3) |

## 7. Phases

| Phase | Item | State |
| --- | --- | --- |
| P0 | Pinned version, install script, toolchain | done |
| P0 | Decisions on generation, codecs, state, transport, security | this document, as proposals |
| P0 | Native build of the service | done with Visual Studio 2022, Release, x64 (section 9) |
| P0 | Diagnostic MCP call | done: `occt.catalog.info`, over stdio and behind a broker (section 9) |
| P0 | Continuous integration | `.github/workflows/ci.yml`, passed on 30 December 2026 for commits `555921e` and `c160f85`: the scripts on Linux, the reference test on Windows (1 test of 1). It builds the reference test, not the service: the CyanMycelium checkout is not public |
| P0 | Reference test, native run | done: relative error below 1e-12 for a tolerance of 1e-6 |
| P1 | AST extractor, complete manifest, classification | inventory done; the statuses `raw`, `stateful_only`, `unsupported` are not assigned |
| P1 | Generated dispatcher, codecs, catalogue and invoke tools | not started |
| P2 | Object store, workspaces, batch | not started |
| P3 | Named CAD tools, tessellation, STEP and GLB, Studio node, benchmark | not started |

## 8. How to run the inventory

```
powershell.exe -NoProfile -NonInteractive -File node/scripts/install-opencascade.ps1
node --max-old-space-size=16384 generator/inventory.mjs
```

The first command expects `occt-combined-release-no-pch.zip` in the Downloads folder. The second writes
`manifests/occt-8.0.2/` and needs the LLVM component of Visual Studio 2022.

## 9. Build and tests of P0

Measured on 30 December 2026, Windows 11 x64, Visual Studio 2022 (compiler 19.38.33145), CMake 4.2.1, OCCT 8.0.2.

```
cmake -S c -B c/build -G "Visual Studio 17 2022" -A x64 -DBUILD_TESTING=ON
cmake --build c/build --config Release
ctest --test-dir c/build -C Release --output-on-failure
```

The build needs the checkouts of `mcp-broker` (`MCP_BROKER_ROOT`) and of CyanMycelium (`CYANMYCELIUM_ROOT`) and Node. With
`-DMCP_OPENCASCADE_SERVICE=OFF` it needs OCCT alone and builds the reference test only. The executables and the DLLs they
load are written to `c/build/bin/Release`: the OCCT libraries the target links, `tbb12.dll` and `jemalloc.dll`.

The tests of the service go through a broker. `mcp_opencascade.broker` is part of the suite when a built broker is found at
`<MCP_BROKER_ROOT>/node/packages/broker/dist/bin.js` (or at `MCP_OPENCASCADE_BROKER_BIN`); the configuration prints a warning
when it is not. The test starts its own broker on the loopback port 3917 in an empty folder and stops it.

| Test | What it checks | Result |
| --- | --- | --- |
| `mcp_opencascade.reference.native` | The reference test of decision 12 with OCCT called directly: `BRepPrimAPI_MakeCylinder` twice, `BRepAlgoAPI_Cut`, `BRepCheck_Analyzer`, `BRepGProp::VolumeProperties` | volume 7147.123286917 mm3, expected 7147.123286917 mm3; passed |
| `mcp_opencascade.mcp.default`, `en-US`, `fr`, `fr-FR` | In memory, no socket: `initialize`, `ping`, `tools/list` with title and output schema in the language of the locale, `occt.catalog.info` with the linked version and the counts, refusal of an unknown argument in the language of the locale, error on an unknown tool | passed (4) |
| `mcp_opencascade.stdio` | The executable started with `--stdio` and fed four frames on its standard input | passed |
| `mcp_opencascade.broker` (`node/tests/broker.mjs`) | A broker 1.18.0 started on a loopback port; for each locale (unset, `en-US`, `fr`, `fr-FR`) the executable connects as the provider `mcp-opencascade` and is called through the Streamable HTTP endpoint of the broker: `server/discover`, `tools/list` (title and description equal to the grammar file, byte for byte), `occt.catalog.info` (versions, counts equal to the manifest), a call without arguments, refusal of an unknown argument with the sentence of the grammar, JSON-RPC error on an unknown tool | passed |

What `occt.catalog.info` returns: the name and the version of the service; the OCCT version asked to `TKernel.dll` at run
time, the version of the headers the service was compiled with, the version the catalogue was extracted from, and whether the
first and the last are the same; the compiler; the counts of the catalogue, which `generator/emit-summary.mjs` reads from
`manifest.json` at build time and refuses to emit when the signatures by kind, by place of the code and by module do not sum to
the same total. Every number is a count.

Limits of P0:

- One tool, and it calls no geometry. No signature of the catalogue is bound: the four counts of bindings are 0.
- OCCT is compiled with `/EHa` and the service with the default `/EHsc`. Nothing in P0 depends on it; the handling of the
  OCCT signals has to be decided with the first trampolines.
- The OCCT messages are sent to the standard error, because the standard output carries the MCP frames of the stdio transport.
- The service has no skill, no resource and no quota. The broker of the test is open: no authorization is tested.
- The in-memory tests and the stdio test stay: they need no broker and no port.
- The continuous integration runs the reference test alone. The six tests of the service run on a workstation only.
