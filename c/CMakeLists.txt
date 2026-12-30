cmake_minimum_required(VERSION 3.21)

# The pinned OCCT distribution ships Release binaries only.
set(CMAKE_CONFIGURATION_TYPES Release CACHE STRING "OCCT is distributed without debug binaries")
if(NOT CMAKE_BUILD_TYPE)
    set(CMAKE_BUILD_TYPE Release CACHE STRING "OCCT is distributed without debug binaries")
endif()

project(mcp_opencascade VERSION 0.1.0 LANGUAGES C CXX)

if(NOT MSVC OR NOT CMAKE_SIZEOF_VOID_P EQUAL 8)
    message(FATAL_ERROR "The pinned OCCT distribution is built with Visual C++ 14 for x64. Use Visual Studio 2022, x64.")
endif()

set(CMAKE_C_STANDARD 99)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
add_compile_options(/utf-8)

set(MCP_BROKER_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../../mcp-broker" CACHE PATH
    "Root of the mcp-broker checkout containing c/libmcpb")
set(CYANMYCELIUM_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../../../CyanMycelium" CACHE PATH
    "Root of the native CyanMycelium checkout containing include/lib/mcp")
set(OCCT_VERSION 8.0.2)
file(TO_CMAKE_PATH "$ENV{LOCALAPPDATA}/mcp-opencascade/occt-${OCCT_VERSION}-vc14-64" occt_default)
set(OCCT_ROOT "${occt_default}" CACHE PATH
    "Folder written by node/scripts/install-opencascade.ps1")

option(MCP_OPENCASCADE_SERVICE "Build the MCP service. It needs the mcp-broker and CyanMycelium checkouts." ON)
option(BUILD_TESTING "Build the native tests" OFF)

# Executables and the DLLs they load go to one folder.
set(CMAKE_RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/bin")

# --- Open CASCADE Technology -------------------------------------------------------------------
set(occt_kernel "${OCCT_ROOT}/opencascade-${OCCT_VERSION}-vc14-64")
if(NOT EXISTS "${occt_kernel}/cmake/OpenCASCADEConfig.cmake")
    message(FATAL_ERROR "OCCT ${OCCT_VERSION} was not found in ${OCCT_ROOT}. Run node/scripts/install-opencascade.ps1 or set OCCT_ROOT.")
endif()
find_package(OpenCASCADE ${OCCT_VERSION} EXACT CONFIG REQUIRED
    COMPONENTS FoundationClasses ModelingData ModelingAlgorithms
    PATHS "${occt_kernel}/cmake" NO_DEFAULT_PATH)

# The OCCT package writes its compile definitions on the directory. Move them to one target,
# so that only the code that includes OCCT headers is compiled with them.
get_property(occt_definitions DIRECTORY PROPERTY COMPILE_DEFINITIONS)
set_property(DIRECTORY PROPERTY COMPILE_DEFINITIONS "")
add_library(mcp_opencascade_occt INTERFACE)
add_library(mcp_opencascade::occt ALIAS mcp_opencascade_occt)
# No_Exception is in the C++ flags of the OCCT build, not in its definitions.
target_compile_definitions(mcp_opencascade_occt INTERFACE ${occt_definitions} No_Exception)
target_include_directories(mcp_opencascade_occt SYSTEM INTERFACE "${OpenCASCADE_INCLUDE_DIR}")

# TKernel.dll imports tbb12.dll and jemalloc.dll, which are not CMake targets.
set(occt_third_party
    "${OCCT_ROOT}/3rdparty-vc14-64/tbb-2021.13.0-x64/bin/tbb12.dll"
    "${OCCT_ROOT}/3rdparty-vc14-64/jemalloc-vc14-64/bin/jemalloc.dll")
foreach(file IN LISTS occt_third_party)
    if(NOT EXISTS "${file}")
        message(FATAL_ERROR "Missing ${file}. Run node/scripts/install-opencascade.ps1 again.")
    endif()
endforeach()

# Copy the OCCT libraries a target links, and the libraries they load, next to the executable.
function(mcp_opencascade_runtime target)
    add_custom_command(TARGET ${target} POST_BUILD
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different
            $<TARGET_RUNTIME_DLLS:${target}> ${occt_third_party} "$<TARGET_FILE_DIR:${target}>"
        COMMAND_EXPAND_LISTS VERBATIM)
endfunction()

if(MCP_OPENCASCADE_SERVICE)
    add_subdirectory(c99)
    add_subdirectory(cpp)
endif()

if(BUILD_TESTING)
    enable_testing()
    add_subdirectory(tests)
endif()
