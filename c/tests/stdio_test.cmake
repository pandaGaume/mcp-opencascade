# The real executable called over its standard input and output, as an MCP client that starts
# the service would do.
#   cmake -DSERVICE=<mcp-opencascade.exe> -DREQUESTS=<file> -P stdio_test.cmake
execute_process(COMMAND "${SERVICE}" --stdio
    INPUT_FILE "${REQUESTS}"
    OUTPUT_VARIABLE answers ERROR_VARIABLE errors RESULT_VARIABLE status TIMEOUT 30)
if(NOT status EQUAL 0)
    message(FATAL_ERROR "The service ended with ${status}: ${errors}")
endif()
string(REGEX MATCHALL "\"jsonrpc\"" frames "${answers}")
list(LENGTH frames count)
# Three requests carry an id. The notification gets no answer.
if(NOT count EQUAL 3)
    message(FATAL_ERROR "Expected 3 answers, got ${count}: ${answers}")
endif()
foreach(part IN ITEMS
        "\"name\":\"mcp-opencascade\""
        "\"name\":\"occt.catalog.info\""
        "\"linked\":\"8.0.2\""
        "\"catalogueMatchesLibrary\":true"
        "\"total\":65852")
    string(FIND "${answers}" "${part}" at)
    if(at EQUAL -1)
        message(FATAL_ERROR "Missing ${part} in: ${answers}")
    endif()
endforeach()
string(FIND "${answers}" "isError" at)
if(NOT at EQUAL -1)
    message(FATAL_ERROR "The diagnostic call failed: ${answers}")
endif()
message(STATUS "stdio answers: ${answers}")
