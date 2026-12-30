[![mcp-broker 1.18.0](docs/assets/mcp-broker-badge.svg)](https://github.com/pandaGaume/mcp-broker) [![CI](https://github.com/pandaGaume/mcp-opencascade/actions/workflows/ci.yml/badge.svg)](https://github.com/pandaGaume/mcp-opencascade/actions/workflows/ci.yml) [![OCCT 8.0.2](https://img.shields.io/badge/OCCT-8.0.2-357a40)](https://github.com/Open-Cascade-SAS/OCCT/releases/tag/V8_0_2) [![Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue)](docs/en-US/architecture.md)

<p align="center">
  <img src="docs/assets/logo.png" alt="MCP OpenCascade panda holding a glowing solid with a hole, with an orange curve and its control points on its chest" width="180" />
  <img src="docs/assets/mcp-broker-family.png" alt="MCP Broker Family" width="64" height="64" />
</p>

# mcp-opencascade

A generic MCP service over [Open CASCADE Technology](https://dev.opencascade.org/) (OCCT), in native C++. It is meant to publish
the public interface of the installed OCCT at two levels that share one catalogue and one set of bindings: RAW (a call carries
its values and nothing is kept) and STATEFUL (the service keeps native objects in workspaces and calls carry typed references).

> **Working with an AI coding agent?** Point it at **[AGENTS.md](AGENTS.md)** first: what the service answers today, how to
> read the catalogue, how to build and test, the rules of the project, and a symptom-to-fix table.

## State

On 30 December 2026 the repository holds the inventory of OCCT 8.0.2, the architecture, and a service that builds and
answers one diagnostic tool, `occt.catalog.info`. **No geometry operation is exposed yet**: no binding is generated,
compiled or tested.

| Part | State |
| --- | --- |
| Install script for the pinned OCCT distribution | done, `node/scripts/install-opencascade.ps1` |
| Inventory of the public interface from the Clang AST | done, `generator/inventory.mjs` |
| Catalogue of OCCT 8.0.2 | written, `manifests/occt-8.0.2/` |
| Coverage report | written by the inventory, `manifests/occt-8.0.2/coverage.md` |
| Architecture and decisions | `docs/en-US/architecture.md` |
| Native build of the service, Visual Studio 2022, Release, x64 | done, `c/` |
| Diagnostic tool `occt.catalog.info`, over stdio and behind the broker | done, tested |
| Reference test (cylinder minus cylinder, 2275 pi mm3), native run | done, passed |
| Continuous integration | `.github/workflows/ci.yml`, passed on 30 December 2026 (scripts on Linux, reference test on Windows) |
| Codecs, dispatcher, RAW and STATEFUL tools | not started |

## Layout

```
AGENTS.md            start here if you are an AI coding agent
generator/           inventory of the headers, by Clang AST matchers (clang-query)
manifests/occt-8.0.2 catalogue by package, list of headers left out, coverage report
generator/emit-summary.mjs  counts of the catalogue compiled into the service
c/c99                link to the broker (libmcpb)
c/cpp                native service, modelled on mcp-octave: MCP server, table of tools, two transports
c/tests              native tests
grammars/default     wording per locale (en, fr)
node/scripts         installation of the pinned OCCT distribution, compilation of the grammars
node/tests           tests of the service behind a broker, run by ctest
docs/assets          logo, family emblem, broker badge, and how the logo was made
docs/en-US           architecture
```

## Run the inventory

Requirements: Windows x64, Visual Studio 2022 with its LLVM component (Clang 19), Node 22, and the file
`occt-combined-release-no-pch.zip` of the OCCT release `V8_0_2` in the Downloads folder.

```
powershell.exe -NoProfile -NonInteractive -File node/scripts/install-opencascade.ps1
node --max-old-space-size=16384 generator/inventory.mjs
```

The install script checks the SHA-256 of the archive and extracts OCCT, TBB and jemalloc into
`%LOCALAPPDATA%\mcp-opencascade\occt-8.0.2-vc14-64`. The inventory rewrites `manifests/occt-8.0.2/`.

## Build and test the service

Requirements: Windows x64, Visual Studio 2022, CMake 3.21 or later, Node, the installed OCCT 8.0.2 (above), and the checkouts
of `mcp-broker` and of CyanMycelium beside this repository (or `-DMCP_BROKER_ROOT=...` and `-DCYANMYCELIUM_ROOT=...`).

```
cmake -S c -B c/build -G "Visual Studio 17 2022" -A x64 -DBUILD_TESTING=ON
cmake --build c/build --config Release
ctest --test-dir c/build -C Release --output-on-failure
```

The suite calls the service three ways: in memory, over the standard input and output of the executable, and behind a broker
(`mcp_opencascade.broker`). The last one starts the built broker of the `mcp-broker` checkout
(`node/packages/broker/dist/bin.js`) on the loopback port 3917 and stops it; without a built broker the configuration prints a
warning and the test is not added.

With `-DMCP_OPENCASCADE_SERVICE=OFF` the build needs OCCT alone and produces the reference test only.

## Run the service

```
c/build/bin/Release/mcp-opencascade.exe --stdio
c/build/bin/Release/mcp-opencascade.exe --host 127.0.0.1 --port 3000
```

The first form speaks MCP on the standard input and output, one JSON-RPC frame per line: an MCP client that starts a
program, such as Claude Desktop, uses it with the path of the executable as the command and `--stdio` as its argument. The
second form connects to a broker as the provider of the slot `mcp-opencascade`; clients then use
`http://<broker>/mcp-opencascade/mcp`. The variable `SLOT_LOCALE` selects the language of the wording (`en`, `fr`).

## Licence of OCCT

OCCT is distributed under the LGPL 2.1 with an exception. Both texts are in the installed folder
(`LICENSE_LGPL_21.txt`, `OCCT_LGPL_EXCEPTION.txt`).
