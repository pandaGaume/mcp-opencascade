# AGENTS.md, mcp-opencascade

Read this file first. It is written for an AI coding agent that has to use this service or to continue its implementation, with no prior knowledge, and it is meant to be enough on its own. The [README](README.md) is the short form for a person; [docs/en-US/architecture.md](docs/en-US/architecture.md) holds the measured facts, the decisions and the state of each phase.

## 1. What this is, and where it stands

A generic MCP service over [Open CASCADE Technology](https://dev.opencascade.org/) (OCCT), in native C++. The goal is to publish the public interface of the installed OCCT at two levels that share **one catalogue and one set of bindings**: RAW (a call carries its values, nothing is kept) and STATEFUL (the service keeps native objects in workspaces, calls carry typed references).

**Today the service has one tool, `occt.catalog.info`, and exposes no geometry.** The catalogue of OCCT 8.0.2 is complete as an inventory (65 852 public signatures); no signature is bound. Do not describe any OCCT operation as available through this service.

| your situation | do this |
|---|---|
| You need to know what OCCT 8.0.2 declares: a class, an overload, a default value, the library of a symbol | Read the catalogue in `manifests/occt-8.0.2/` (section 4). Do not parse the headers again |
| You are an MCP client and want to call the service | Start the executable with `--stdio`, or reach it behind a broker (section 3). One tool answers |
| You continue the implementation (codecs, dispatcher, RAW, STATEFUL) | Read sections 5 and 7 of the architecture document, then sections 5 to 8 of this file |
| You change a title, a description or an error sentence | Edit `grammars/default/en.json` **and** `fr.json` (section 6) |
| You move to another OCCT version | Install it, run the inventory into a new `manifests/occt-<version>/` folder, update `OCCT_VERSION` in `c/CMakeLists.txt`. Never edit a manifest by hand |

## 2. Layout

| path | what |
|---|---|
| `generator/inventory.mjs`, `generator/lib/` | the inventory: Clang AST matchers (`clang-query`) over the OCCT headers, export tables of the DLLs, one `operationId` per signature |
| `generator/emit-summary.mjs` | compiles the counts of the manifest into the service; refuses to emit when three ways of counting the signatures disagree |
| `manifests/occt-8.0.2/` | the catalogue: `manifest.json`, `packages/<Package>.json` (407 files), `unparsed.json`, `instantiations.json`, `coverage.md`. Generated |
| `c/CMakeLists.txt` | finds the pinned OCCT, defines `mcp_opencascade::occt` and the copy of the runtime DLLs |
| `c/c99/` | the link to the broker: `libmcpb` and its host port, from the `mcp-broker` checkout |
| `c/cpp/provider.cpp` | the executable and its two transports: provider of a broker, stdio |
| `c/cpp/occt_tools.*` | the table of tools (`tools()`), the behaviour of the namespace `occt`, the full `tools/list` answer |
| `c/cpp/catalog_info.*` | the tool `occt.catalog.info` |
| `c/cpp/words.*` | wording of the locale, read from the compiled grammars |
| `c/tests/` | `reference_test.cpp` (OCCT alone), `mcp_test.cpp` (MCP in memory), `stdio_test.cmake` (the executable over stdio) |
| `node/tests/broker.mjs` | the service behind a broker, once per locale; run by `ctest` |
| `grammars/default/` | wording per locale: `server`, `tools`, `phrases` |
| `node/scripts/` | `install-opencascade.ps1` (pinned distribution, SHA-256 checked), `generate-grammars.mjs` |
| `docs/assets/` | logo, family emblem, broker badge, and the script that made the logo |

## 3. Use the service

```
c/build/bin/Release/mcp-opencascade.exe --stdio
c/build/bin/Release/mcp-opencascade.exe --host 127.0.0.1 --port 3000
```

- **stdio**: one JSON-RPC frame per line on the standard input and output. An MCP host that starts a program is configured with the absolute path of the executable as `command` and `["--stdio"]` as `args`. The transport is tested by `mcp_opencascade.stdio`; it has not been tried inside a host application.
- **Broker**: the executable connects outbound to `ws://<host>:<port>/provider/mcp-opencascade` and reconnects by itself. Clients then use `http://<broker>/mcp-opencascade/mcp`. The broker has no MQTT.
- **Locale**: the environment variable `SLOT_LOCALE` selects the wording (`en`, `fr`; a regional tag such as `fr-FR` resolves to its language; anything else gives English).

`occt.catalog.info` takes no argument and returns, in `structuredContent` and as JSON text in `content[0].text`:

| field | meaning |
|---|---|
| `service` | name and version of the service |
| `occt.linked` | version asked to `TKernel.dll` at run time |
| `occt.headers` | version of the headers the service was compiled with |
| `occt.catalogue`, `occt.catalogueMatchesLibrary` | version the catalogue was extracted from, and whether it equals `occt.linked` |
| `build` | compiler, configuration, platform |
| `catalogue` | counts read from `manifest.json`: headers, declarations, signatures by kind, by place of the code and by module, bindings |

Every number is a count. `catalogue.bindings` is `{generated: 0, compiled: 0, tested: 0, exposed: 0}`: that is the measure of what the service can call. An unknown argument is refused with `isError: true` and a sentence in the language of the locale. An unknown tool is a JSON-RPC error.

## 4. Read the catalogue

`manifests/occt-8.0.2/packages/<Package>.json` holds one package (the part of a header name before its first `_`). The file is JSON with one declaration per line, so `grep` finds a class or an `operationId` without loading 43 MiB.

- Package: `occt`, `package`, `toolkit` (the library), `module`, `headers`, `classes`, `functions`, `enums`, `typedefs`, `variables`.
- Class: `name`, `kind`, `header`, `line`, `bases`, `doc`, `signatures`, `fields`, `enums`, `typedefs`, `nested`.
- Signature: `operationId`, `kind` (`constructor`, `method`, `static`, `conversion`, `function`, `friend`), `name`, `returns`, `parameters` (each with `name`, `type`, `canonical`, `category`, `direction` `in` or `inout`, and its default value when it has one), `const`, `linkage`, `doc`, `analysis.obstacles`, `status`.

`operationId` is the scope, the name, the canonical parameter types as Clang spells them, and the qualifiers that take part in overloading: `gp_Pnt::Distance(const gp_Pnt &) const`. It is extracted, never invented: copy it, do not rebuild it from a header.

`linkage` says where the code is: `exported` (a symbol was found in a DLL, by class and name), `inline`, `pure`, `declaration` (declared, no code found), `exported, no symbol`, `exported, fewer symbols than overloads`. `analysis.obstacles` lists what stands between the signature and a JSON binding: `raw pointer`, `C++ stream`, `callback`, `type outside the catalogue`, `type of the C++ standard library`, `rvalue reference`, `type that depends on a template`, `variable number of arguments`.

Every signature has `status: "inventoried"` and nothing else. The statuses `raw`, `stateful_only`, `unsupported` and `disabled_by_policy` are not assigned yet.

```
node --max-old-space-size=16384 generator/inventory.mjs [--only <package,package>] [--fresh] [--jobs <n>] [--out <folder>]
```

It needs the LLVM component of Visual Studio 2022. The first run preprocesses every header alone (about five minutes) and keeps the result in a cache; later runs take about thirty seconds with 14 processes.

## 5. Build and test

Requirements: Windows x64, Visual Studio 2022, CMake 3.21 or later, Node 22, OCCT 8.0.2 installed by `node/scripts/install-opencascade.ps1` (it expects the official archive `occt-combined-release-no-pch.zip` in the Downloads folder and checks its SHA-256), and the checkouts of `mcp-broker` and of CyanMycelium beside this repository (or `-DMCP_BROKER_ROOT=`, `-DCYANMYCELIUM_ROOT=`).

```
cmake -S c -B c/build -G "Visual Studio 17 2022" -A x64 -DBUILD_TESTING=ON
cmake --build c/build --config Release
ctest --test-dir c/build -C Release --output-on-failure
```

Seven tests: the reference test, MCP in memory for four locales, the executable over stdio, the service behind a broker. With `-DMCP_OPENCASCADE_SERVICE=OFF` the build needs OCCT alone and produces the reference test only; that is what the continuous integration builds.

The reference test of the project is a cylinder of radius 10 mm and height 25 mm minus a coaxial cylinder of radius 3 mm: volume 2275 pi mm3, relative tolerance 1e-6. It runs natively today. It has to run again, with the same numbers, through RAW separate calls, a RAW batch, STATEFUL separate calls and a STATEFUL batch.

## 6. Rules

- **Bind OCCT, do not rewrite it.** No algorithm of OCCT is implemented again here.
- **RAW is not a small CAD toolbox.** Bindings are generated from the catalogue for every signature that can be bound, not written by hand for a chosen few. A named tool of `occt.cad.*` is built on the shared dispatcher, and STATEFUL calls that dispatcher directly, never RAW through the network.
- **Nothing is operational until it is compiled and tested.** A signature changes status only with a binding that compiles and a test that ran. Report counts, not promises.
- **No number typed by hand.** Counts come from the manifest through `generator/emit-summary.mjs`. Results of tests come from a run.
- **No sentence for a client in the C++ code.** Titles, descriptions and error sentences live in `grammars/default/<language>.json`, with the same keys and the same `{holes}` in every locale; the code holds keys (`words::phrase("noArgument", ...)`). Lines for the operator on the standard error are written in the code, in English.
- **The standard output belongs to the MCP frames.** Never print on it. The OCCT messages are redirected to the standard error at start; keep it that way.
- **A new tool is four things**: an entry in `tools()` (`c/cpp/occt_tools.cpp`) with exact input and output schemas, its wording in both grammars, a check in `c/tests/mcp_test.cpp`, and a check behind a broker in `node/tests/broker.mjs`.
- **Tests go through a broker.** The in-memory and stdio tests stay, but a tool is not tested until `mcp_opencascade.broker` calls it.
- **Limits of a caller.** No code sent by a caller is compiled, no shell, no memory address in a message, no path and no URL chosen by a caller. A call names an `operationId` of the catalogue and nothing else.
- **No mesh in between.** A shape travels as BREP. A tessellation is a result asked for, never a step of a conversion.
- **A number with a dimension carries its unit.** Lengths in millimetres and angles in radians are proposed, not confirmed (decision 10). A count says it is a count.
- **Proposed is not decided.** The decisions marked "Proposed" or "Open" in section 5 of the architecture document are not confirmed. Ask before building on one.
- **Generated files are not edited**: `manifests/`, and the headers written into the build folder. Change the generator and run it again.
- **Release, Visual C++, x64 only.** The pinned OCCT distribution has no debug binaries.

## 7. Symptom to fix

| symptom | cause | fix |
|---|---|---|
| CMake: `OCCT 8.0.2 was not found` | the distribution is not installed where `OCCT_ROOT` points | run `node/scripts/install-opencascade.ps1`, or set `-DOCCT_ROOT=` |
| CMake: `Set CYANMYCELIUM_ROOT` or `Set MCP_BROKER_ROOT` | a checkout the service needs is missing | set the path, or configure with `-DMCP_OPENCASCADE_SERVICE=OFF` for the reference test alone |
| The program does not start: `TKernel.dll` is not found | the executable was moved away from its DLLs | run it from `c/build/bin/Release`, where the build copies the OCCT libraries, `tbb12.dll` and `jemalloc.dll` |
| CMake warning `No built broker`, and `ctest` shows six tests | `<MCP_BROKER_ROOT>/node/packages/broker/dist/bin.js` does not exist | build the broker, or set `-DMCP_OPENCASCADE_BROKER_BIN=` |
| `mcp_opencascade.broker`: `The provider did not connect`, or the broker did not start | the loopback port 3917 is taken | pass another port as the third argument of `node/tests/broker.mjs` |
| An MCP host reads broken JSON over stdio | something was printed on the standard output | print on the standard error only |
| A test that passes accented text as a program argument fails on Windows | arguments arrive in the code page of the system, not in UTF-8 | compare with the grammar file inside the test (as `broker.mjs` does), or pass plain ASCII |
| `server/discover` through the broker has no `serverInfo` field | the broker puts it under `_meta["io.modelcontextprotocol/serverInfo"]` | read it there |
| The linker reports an unresolved OCCT symbol | the target does not link the library of that class | the `toolkit` field of the package file names the library; add it to `target_link_libraries` |
| The inventory seems stuck at its first run | every header is being preprocessed alone, once | wait about five minutes; the result is kept in a cache |

## 8. Anti-goals, stated plainly

- This is **not** a CAD application. The parametric history, the graph of dependencies, the optimisation loops and the orchestration by a model belong to the client.
- `withoutObstacle` (61 234) is a reading of the types of each signature. It is **not** a list of calls that work.
- The catalogue is **not** complete: 32 headers of 7 090 are not parsed (`manifests/occt-8.0.2/unparsed.json` says why), and 2 749 template members are counted apart.
- A symbol is matched to a signature by class and name, **not** by overload.
- A reference of STATEFUL will **not** survive a restart of the service.
- The broker badge of the README is a statement of the version tested, **not** a certification.

## 9. Writing and Git

- Files of the repository are in English. No em dash (U+2014) anywhere: code, comments, documents, commits.
- Use the Git identity configured by the user. No co-author or sign-off trailer, no assistant attribution in a commit, a pull request, a tag or a release note.
- Commit and push only when the maintainer asks.
- The repository is public: no name of a private repository, no personal data, no absolute path of a workstation in a file.
