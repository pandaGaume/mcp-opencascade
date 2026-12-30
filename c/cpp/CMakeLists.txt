if(NOT EXISTS "${CYANMYCELIUM_ROOT}/include/lib/mcp/cm_mcp_server.hpp")
    message(FATAL_ERROR "Set CYANMYCELIUM_ROOT to the native CyanMycelium checkout with include/lib/mcp, "
                        "or configure with -DMCP_OPENCASCADE_SERVICE=OFF to build the native tests only.")
endif()

if(NOT WIN32)
    message(FATAL_ERROR "The CyanMycelium host platform used by this project requires Windows.")
endif()

# The MCP subset of CyanMycelium, as in mcp-octave, plus its stdio transport.
set(cm_lib "${CYANMYCELIUM_ROOT}/src/lib")
add_library(mcp_opencascade_cpp STATIC
    "${cm_lib}/mcp/cm_mcp_server.cpp"
    "${cm_lib}/mcp/cm_mcp_stdio_transport.cpp"
    "${cm_lib}/json/cm_json_reader.cpp"
    "${cm_lib}/json/cm_json_writer.cpp"
    "${cm_lib}/jsonrpc/cm_jsonrpc_frame.cpp"
    "${cm_lib}/io/cm_stream.cpp"
    "${cm_lib}/io/cm_stdio_stream.cpp"
    "${cm_lib}/cm_base64.cpp"
    "${cm_lib}/cm_lib_alloc_stats.cpp"
)
target_include_directories(mcp_opencascade_cpp PUBLIC
    "${CYANMYCELIUM_ROOT}/include"
    "${CYANMYCELIUM_ROOT}/integrations/win/platform/include"
)
target_compile_features(mcp_opencascade_cpp PUBLIC cxx_std_17)
set_target_properties(mcp_opencascade_cpp PROPERTIES CXX_EXTENSIONS OFF)
target_compile_definitions(mcp_opencascade_cpp PUBLIC _CRT_SECURE_NO_WARNINGS NOMINMAX)

add_library(mcp_opencascade::cpp ALIAS mcp_opencascade_cpp)
target_link_libraries(mcp_opencascade_cpp PUBLIC mcp_opencascade::c99)

# Wording and catalogue summary, compiled into the service.
find_program(NODE_EXECUTABLE node REQUIRED)
get_filename_component(repo "${CMAKE_CURRENT_SOURCE_DIR}/../.." ABSOLUTE)
set(grammar_generator "${repo}/node/scripts/generate-grammars.mjs")
set(words "${CMAKE_CURRENT_BINARY_DIR}/generated_words.hpp")
add_custom_command(OUTPUT "${words}"
    COMMAND "${NODE_EXECUTABLE}" "${grammar_generator}" "${words}"
    DEPENDS "${grammar_generator}" "${repo}/grammars/default/en.json" "${repo}/grammars/default/fr.json"
    VERBATIM
)
set(summary_generator "${repo}/generator/emit-summary.mjs")
set(manifest "${repo}/manifests/occt-${OCCT_VERSION}/manifest.json")
set(summary "${CMAKE_CURRENT_BINARY_DIR}/generated_catalog.hpp")
add_custom_command(OUTPUT "${summary}"
    COMMAND "${NODE_EXECUTABLE}" "${summary_generator}" "${manifest}" "${summary}"
    DEPENDS "${summary_generator}" "${manifest}"
    VERBATIM
)

add_library(mcp_opencascade_tools STATIC
    words.cpp catalog_info.cpp occt_tools.cpp "${words}" "${summary}")
target_include_directories(mcp_opencascade_tools PRIVATE "${CMAKE_CURRENT_BINARY_DIR}")
target_include_directories(mcp_opencascade_tools PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
target_compile_definitions(mcp_opencascade_tools PRIVATE MCP_OPENCASCADE_CONFIGURATION="$<CONFIG>")
target_link_libraries(mcp_opencascade_tools PUBLIC mcp_opencascade::cpp mcp_opencascade::occt TKernel)

add_executable(mcp-opencascade provider.cpp)
target_link_libraries(mcp-opencascade PRIVATE mcp_opencascade_tools)
mcp_opencascade_runtime(mcp-opencascade)
