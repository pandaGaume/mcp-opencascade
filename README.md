# mcp-opencascade

A generic MCP service over [Open CASCADE Technology](https://dev.opencascade.org/) (OCCT), in native C++. It is meant to publish
the public interface of the installed OCCT at two levels that share one catalogue and one set of bindings: RAW (a call carries
its values and nothing is kept) and STATEFUL (the service keeps native objects in workspaces and calls carry typed references).

## State

On 30 December 2026 the repository holds the inventory of OCCT 8.0.2 and the architecture. **No MCP tool exists yet**: no
binding is generated, compiled or tested, and the service does not build.

| Part | State |
| --- | --- |
| Install script for the pinned OCCT distribution | done, `node/scripts/install-opencascade.ps1` |
| Inventory of the public interface from the Clang AST | done, `generator/inventory.mjs` |
| Catalogue of OCCT 8.0.2 | written, `manifests/occt-8.0.2/` |
| Coverage report | written by the inventory, `manifests/occt-8.0.2/coverage.md` |
| Architecture and decisions | `docs/en-US/architecture.md` |
| Native build, codecs, dispatcher, RAW and STATEFUL tools, tests | not started |

## Layout

```
generator/           inventory of the headers, by Clang AST matchers (clang-query)
manifests/occt-8.0.2 catalogue by package, list of headers left out, coverage report
c/                   native service, modelled on mcp-octave (two CMake files only for now)
node/scripts         installation of the pinned OCCT distribution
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

## Licence of OCCT

OCCT is distributed under the LGPL 2.1 with an exception. Both texts are in the installed folder
(`LICENSE_LGPL_21.txt`, `OCCT_LGPL_EXCEPTION.txt`).
