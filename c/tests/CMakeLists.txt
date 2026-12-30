# Reference test of the project: OCCT called directly, no MCP layer, no other checkout needed.
add_executable(mcp_opencascade_reference_test reference_test.cpp)
target_link_libraries(mcp_opencascade_reference_test PRIVATE
    mcp_opencascade::occt TKernel TKMath TKBRep TKGeomBase TKTopAlgo TKPrim TKBO)
mcp_opencascade_runtime(mcp_opencascade_reference_test)
add_test(NAME mcp_opencascade.reference.native
    COMMAND mcp_opencascade_reference_test "${OCCT_VERSION}")
set_tests_properties(mcp_opencascade.reference.native PROPERTIES TIMEOUT 60)

if(NOT MCP_OPENCASCADE_SERVICE)
    return()
endif()

# The service through MCP, in memory, once per locale.
add_executable(mcp_opencascade_mcp_test mcp_test.cpp)
target_link_libraries(mcp_opencascade_mcp_test PRIVATE mcp_opencascade_tools)
mcp_opencascade_runtime(mcp_opencascade_mcp_test)

function(test_grammar locale title instructions phrase)
    set(setting "SLOT_LOCALE=${locale}")
    if(locale STREQUAL "default")
        set(setting "--unset=SLOT_LOCALE")
    endif()
    add_test(NAME mcp_opencascade.mcp.${locale}
        COMMAND "${CMAKE_COMMAND}" -E env "${setting}"
            "$<TARGET_FILE:mcp_opencascade_mcp_test>" "${title}" "${instructions}" "${phrase}")
    set_tests_properties(mcp_opencascade.mcp.${locale} PROPERTIES TIMEOUT 30)
endfunction()

test_grammar(default "the service and its catalogue" "This service publishes" "takes no argument")
test_grammar(en-US "the service and its catalogue" "This service publishes" "takes no argument")
test_grammar(fr "le service et son catalogue" "Ce service publie" "ne prend aucun argument")
test_grammar(fr-FR "le service et son catalogue" "Ce service publie" "ne prend aucun argument")

# The executable itself, over its standard input and output.
add_test(NAME mcp_opencascade.stdio
    COMMAND "${CMAKE_COMMAND}" "-DSERVICE=$<TARGET_FILE:mcp-opencascade>"
        "-DREQUESTS=${CMAKE_CURRENT_SOURCE_DIR}/stdio_requests.jsonl"
        -P "${CMAKE_CURRENT_SOURCE_DIR}/stdio_test.cmake")
set_tests_properties(mcp_opencascade.stdio PROPERTIES TIMEOUT 60)

# The service behind a broker: the broker is started on a loopback port, the executable connects
# as its provider once per locale, and the calls go through the Streamable HTTP endpoint of the broker.
set(MCP_OPENCASCADE_BROKER_BIN "${MCP_BROKER_ROOT}/node/packages/broker/dist/bin.js" CACHE FILEPATH
    "bin.js of a built @cyanmycelium/mcp-broker")
if(EXISTS "${MCP_OPENCASCADE_BROKER_BIN}")
    add_test(NAME mcp_opencascade.broker
        COMMAND "${NODE_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/../../node/tests/broker.mjs"
            "$<TARGET_FILE:mcp-opencascade>" "${MCP_OPENCASCADE_BROKER_BIN}")
    set_tests_properties(mcp_opencascade.broker PROPERTIES TIMEOUT 120)
else()
    message(WARNING "No built broker at ${MCP_OPENCASCADE_BROKER_BIN}: the test mcp_opencascade.broker is not added. "
                    "Build the broker in ${MCP_BROKER_ROOT}/node or set MCP_OPENCASCADE_BROKER_BIN.")
endif()
