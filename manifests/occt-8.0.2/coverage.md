# Coverage of Open CASCADE Technology 8.0.2

Written by `generator/inventory.mjs` 0.1.0. Do not edit: run the generator again.

This report counts what the headers declare. No binding is generated yet, so no signature is callable through the service.

## Conditions

| Item | Value |
| --- | --- |
| Distribution | official Windows x64 binaries, Visual C++ 14, version 8.0.2 |
| Parser | Clang 19.1.5, target x86_64-pc-windows-msvc, C++17, AST matchers through clang-query |
| Definitions | `UNICODE` `_UNICODE` `HAVE_FREETYPE` `HAVE_VTK` `HAVE_FREEIMAGE` `HAVE_OPENVR` `HAVE_FFMPEG` `HAVE_OPENGL_EXT` `HAVE_GLES2_EXT` `HAVE_D3D` `HAVE_TBB` `HAVE_RAPIDJSON` `HAVE_DRACO` `_CRT_SECURE_NO_WARNINGS` `_CRT_NONSTDC_NO_DEPRECATE` `NOMINMAX` `__TBB_NO_IMPLICIT_LINKAGE` `__TBBMALLOC_NO_IMPLICIT_LINKAGE` `HAVE_TK` `VTK_OPENGL2_BACKEND` `NDEBUG` `No_Exception` |
| Include folders | `opencascade-8.0.2-vc14-64/inc` `3rdparty-vc14-64/jemalloc-vc14-64/include` `3rdparty-vc14-64/tbb-2021.13.0-x64/include` |

## Headers

| Measure | Count |
| --- | ---: |
| Headers `.hxx` and `.h` in `inc` | 7090 |
| Inline files `.lxx`, read through the header that includes them | 388 |
| Headers selected for this run | 7090 |
| Headers parsed | 7058 |
| Headers left out because they cannot be preprocessed | 32 |
| Headers parsed with errors, whose declarations may be incomplete | 21 |
| Errors in these headers | 529 |

Headers parsed with errors: `OpenGl_GLESExtensions.hxx` (426), `StepToTopoDS_Builder.hxx` (24), `StepToTopoDS_TranslateFace.hxx` (14), `StepToTopoDS_TranslateCompositeCurve.hxx` (8), `StepToTopoDS_TranslateEdge.hxx` (8), `IntWalk_PWalking.lxx` (6), `StepToTopoDS_MakeTransformed.hxx` (6), `IntWalk_PWalking.hxx` (4), `StepToTopoDS_TranslateCurveBoundedSurface.hxx` (4), `StepToTopoDS_TranslateEdgeLoop.hxx` (4), `StepToTopoDS_TranslatePolyLoop.hxx` (4), `StepToTopoDS_TranslateShell.hxx` (4), `StepToTopoDS_TranslateVertex.hxx` (4), `StepToTopoDS_TranslateVertexLoop.hxx` (4), `StepToTopoDS_TranslateSolid.hxx` (2), `ChFiKPart_ComputeData_ChPlnCyl.hxx` (2), `XCAFDoc_AssemblyIterator.hxx` (1), `Standard_Handle.hxx` (1), `MathLin_Jacobi.hxx` (1), `ChFiKPart_ComputeData_ChPlnCon.hxx` (1), `ChFiKPart_ComputeData_ChPlnPln.hxx` (1).

Reasons, with the number of headers:

| Reason given by Clang | Headers |
| --- | ---: |
| 'vtkType.h' file not found | 16 |
| 'BOPDS_ListOfPaveBlock.hxx' file not found | 4 |
| 'GeomBndLib_InfiniteHelpers.pxx' file not found | 4 |
| 'Graphic3d_MapOfStructure.hxx' file not found | 1 |
| 'vtkActor.h' file not found | 1 |
| 'vtkRenderWindowInteractor.h' file not found | 1 |
| 'vtkSmartPointer.h' file not found | 1 |
| This file is usable only in C++/CLI (.NET) programs | 1 |
| 'rapidjson/document.h' file not found | 1 |
| 'rapidjson/prettywriter.h' file not found | 1 |
| 'TObj_SequenceOfObject.hxx' file not found | 1 |

## Declarations

| Kind | Count |
| --- | ---: |
| Classes, structures and unions | 5474 |
| Class templates | 189 |
| Enumerations outside a class | 452 |
| Type names (`typedef`, `using`) outside a class | 4367 |
| Global variables and constants | 67 |
| Template instantiations met while parsing | 7812 |

## Public signatures

Rule of inclusion: public, written in a header, not implicit, not deleted, not a destructor, not an allocation operator, not a member of a template.

| Kind | Count |
| --- | ---: |
| Constructors | 7314 |
| Instance methods | 47524 |
| Static methods | 9982 |
| Conversion operators | 155 |
| Free functions | 832 |
| Friend functions defined in a class | 45 |
| **Total** | **65852** |

| Left out of the total | Count |
| --- | ---: |
| Members of class templates and function templates | 2749 |
| Deleted functions | 302 |
| Destructors | 486 |
| Allocation operators | 12999 |
| Protected and private members | 37278 |

### Where the code of a signature is

| Place | Count |
| --- | ---: |
| Declared `Standard_EXPORT`, and a symbol of that name is exported for each overload | 47045 |
| Inline in a header | 17085 |
| Pure virtual: no code of its own, called through an object | 1085 |
| Declared `Standard_EXPORT`, and no library exports a symbol of that name | 125 |
| Declared `Standard_EXPORT`, and fewer symbols of that name than overloads | 46 |
| Declared only: neither exported nor inline | 466 |
| Constructors of abstract classes, which cannot be called | 59 |

### What stands in the way of an automatic binding

A signature is counted once for each kind of obstacle it has. This is a reading of the types, not a test.

| Obstacle | Signatures |
| --- | ---: |
| raw pointer | 1233 |
| C++ stream | 1135 |
| type outside the catalogue | 534 |
| type of the C++ standard library | 96 |
| rvalue reference | 82 |
| callback | 40 |
| variable number of arguments | 6 |
| **No obstacle, and code that can be linked** | **61234** |

| Other facts | Count |
| --- | ---: |
| Signatures that return a reference | 10556 |
| Signatures that use a handle | 20027 |
| Parameters that are written by the call (non-const reference) | 13629 |
| Parameters with a default value | 5226 |
| Default values read from the header | 5223 |
| Deprecated signatures | 266 |

The export tables of the installed libraries are read with llvm-readobj. A symbol is matched by class and by name, not by overload.

## Bindings

| Measure | Count |
| --- | ---: |
| Generated | 0 |
| Compiled | 0 |
| Tested | 0 |
| Exposed by the service | 0 |

## By module and library

| Module | Library | Packages | Headers | Classes | Signatures | Exported symbols |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| ModelingData | TKG2d | 6 | 46 | 53 | 968 | 823 |
| ModelingData | TKG3d | 8 | 109 | 114 | 2304 | 1892 |
| ModelingData | TKGeomBase | 26 | 411 | 323 | 3081 | 2653 |
| ModelingData | TKBRep | 10 | 186 | 215 | 2498 | 1785 |
| Visualization | TKV3d | 11 | 302 | 227 | 3660 | 2489 |
| Visualization | TKService | 8 | 257 | 170 | 2781 | 1228 |
| Visualization | TKD3DHost | 1 | 4 | 4 | 41 | 49 |
| Visualization | TKIVtk | 3 | 18 | 3 | 32 | 213 |
| Visualization | TKMeshVS | 1 | 47 | 25 | 312 | 296 |
| Visualization | TKOpenGl | 1 | 100 | 113 | 1229 | 740 |
| DataExchange | TKDESTEP | 29 | 1330 | 1028 | 8735 | 7762 |
| DataExchange | TKBinXCAF | 2 | 18 | 18 | 113 | 129 |
| DataExchange | TKDEIGES | 19 | 503 | 455 | 4607 | 4316 |
| DataExchange | TKDE | 1 | 8 | 9 | 128 | 108 |
| DataExchange | TKDECascade | 2 | 4 | 4 | 60 | 70 |
| DataExchange | TKDEGLTF | 2 | 25 | 15 | 133 | 153 |
| DataExchange | TKDEOBJ | 2 | 14 | 13 | 104 | 86 |
| DataExchange | TKDEPLY | 2 | 4 | 4 | 73 | 50 |
| DataExchange | TKDESTL | 3 | 7 | 7 | 75 | 74 |
| DataExchange | TKDEVRML | 5 | 105 | 85 | 869 | 659 |
| DataExchange | TKXSBase | 8 | 252 | 204 | 2926 | 2687 |
| DataExchange | TKRWMesh | 1 | 13 | 11 | 174 | 61 |
| DataExchange | TKXCAF | 6 | 79 | 53 | 1135 | 946 |
| DataExchange | TKXmlXCAF | 2 | 18 | 18 | 112 | 102 |
| ModelingAlgorithms | TKGeomAlgo | 31 | 434 | 343 | 4092 | 3281 |
| ModelingAlgorithms | TKTopAlgo | 16 | 201 | 161 | 2106 | 1873 |
| ModelingAlgorithms | TKOffset | 4 | 47 | 32 | 464 | 480 |
| ModelingAlgorithms | TKFillet | 9 | 143 | 87 | 1828 | 1382 |
| ModelingAlgorithms | TKBO | 5 | 149 | 138 | 1334 | 961 |
| ModelingAlgorithms | TKBool | 7 | 266 | 170 | 2537 | 2713 |
| ModelingAlgorithms | TKFeat | 2 | 43 | 35 | 363 | 272 |
| ModelingAlgorithms | TKMesh | 4 | 89 | 85 | 636 | 361 |
| ModelingAlgorithms | TKPrim | 5 | 36 | 35 | 414 | 383 |
| ModelingAlgorithms | TKHLR | 8 | 132 | 95 | 1437 | 700 |
| ModelingAlgorithms | TKExpress | 2 | 78 | 65 | 687 | 578 |
| ModelingAlgorithms | TKHelix | 2 | 7 | 7 | 51 | 61 |
| ModelingAlgorithms | TKShHealing | 10 | 121 | 111 | 1552 | 1214 |
| ModelingAlgorithms | TKXMesh | 1 | 1 | 1 | 5 | 7 |
| ApplicationFramework | TKCAF | 3 | 54 | 38 | 524 | 479 |
| ApplicationFramework | TKLCAF | 5 | 138 | 95 | 1443 | 1245 |
| ApplicationFramework | TKBin | 3 | 14 | 13 | 95 | 110 |
| ApplicationFramework | TKBinL | 6 | 54 | 42 | 350 | 305 |
| ApplicationFramework | TKBinTObj | 1 | 8 | 8 | 48 | 52 |
| ApplicationFramework | TKCDF | 7 | 66 | 50 | 525 | 464 |
| ApplicationFramework | TKStd | 5 | 42 | 34 | 377 | 209 |
| ApplicationFramework | TKStdL | 3 | 24 | 24 | 111 | 89 |
| ApplicationFramework | TKTObj | 1 | 23 | 20 | 284 | 293 |
| ApplicationFramework | TKVCAF | 1 | 12 | 11 | 162 | 196 |
| ApplicationFramework | TKXml | 3 | 14 | 14 | 89 | 83 |
| ApplicationFramework | TKXmlL | 6 | 51 | 45 | 298 | 264 |
| ApplicationFramework | TKXmlTObj | 1 | 8 | 8 | 48 | 46 |
| FoundationClasses | TKMath | 14 | 229 | 265 | 3315 | 1244 |
| FoundationClasses | TKernel | 13 | 337 | 259 | 2703 | 1619 |
| Draw | TKTopTest | 8 | 28 | 28 | 231 | 219 |
| Draw | TKD3DHostTest | 1 | 1 | 1 | 2 | 2 |
| Draw | TKDraw | 3 | 61 | 51 | 735 | 548 |
| Draw | TKDCAF | 6 | 36 | 34 | 315 | 329 |
| Draw | TKIVtkDraw | 1 | 3 | 1 | 5 | 61 |
| Draw | TKOpenGlesTest | 1 | 1 | 1 | 2 | 15 |
| Draw | TKQADraw | 3 | 3 | 3 | 33 | 65 |
| Draw | TKTObjDRAW | 1 | 1 | 1 | 2 | 16 |
| Draw | TKViewerTest | 1 | 6 | 7 | 114 | 102 |
| Draw | TKXDEDRAW | 1 | 9 | 9 | 10 | 37 |
| Draw | TKXSDRAW | 1 | 3 | 3 | 48 | 58 |
| Draw | TKXSDRAWDE | 1 | 1 | 1 | 1 | 16 |
| Draw | TKXSDRAWGLTF | 1 | 1 | 1 | 1 | 11 |
| Draw | TKXSDRAWIGES | 1 | 1 | 1 | 1 | 11 |
| Draw | TKXSDRAWOBJ | 1 | 1 | 1 | 1 | 11 |
| Draw | TKXSDRAWPLY | 1 | 1 | 1 | 1 | 11 |
| Draw | TKXSDRAWSTEP | 1 | 1 | 1 | 1 | 12 |
| Draw | TKXSDRAWSTL | 1 | 4 | 4 | 30 | 42 |
| Draw | TKXSDRAWVRML | 1 | 1 | 1 | 1 | 13 |
| (no exported class) | (none) | 35 | 246 | 51 | 290 |  |

A package is given to the library that exports most of its classes. A package whose classes are all inline has no library here.
