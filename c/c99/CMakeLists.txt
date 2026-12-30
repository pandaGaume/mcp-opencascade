if(NOT EXISTS "${MCP_BROKER_ROOT}/c/libmcpb/CMakeLists.txt" OR
   NOT EXISTS "${MCP_BROKER_ROOT}/c/ports/host/CMakeLists.txt")
    message(FATAL_ERROR "Set MCP_BROKER_ROOT to a checkout of mcp-broker with c/libmcpb and c/ports/host.")
endif()

# Use the broker's own build rules, including the host socket libraries.
set(MCPB_MUX OFF)
add_subdirectory("${MCP_BROKER_ROOT}/c/libmcpb" libmcpb)
add_subdirectory("${MCP_BROKER_ROOT}/c/ports/host" host)

add_library(mcp_opencascade_c99 INTERFACE)
add_library(mcp_opencascade::c99 ALIAS mcp_opencascade_c99)
target_compile_features(mcp_opencascade_c99 INTERFACE c_std_99)
target_link_libraries(mcp_opencascade_c99 INTERFACE mcpb_port_host)
