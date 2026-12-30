// The service called through MCP, in memory: no socket, no broker.
//   mcp_test <fragment of the tool title> <fragment of the instructions> <fragment of the "no argument" phrase>
// The three fragments come from the grammar of the locale under test (SLOT_LOCALE). They are plain
// ASCII: Windows passes the arguments of a program in the code page of the system, not in UTF-8.
#include "occt_tools.hpp"
#include "mcpb/mcpb_provider.h"
#include "mcpb_port_host.h"

#include <iostream>
#include <stdexcept>
#include <string>

namespace {
namespace mcp = CyanMycelium::Mcp;

void require(bool ok, const char* message)
{
    if (!ok) throw std::runtime_error(message);
}

bool has(const std::string& text, const std::string& part) { return text.find(part) != std::string::npos; }

// Initialization builds the slot path. Only polling would open a socket.
void check_provider(const char* name)
{
    mcpb_port_t port{};
    mcpb_port_host_t host{};
    mcpb_provider_t provider{};
    uint8_t rx[4096];
    mcpb_provider_config_t config{};
    config.name = name;
    config.host = "127.0.0.1";
    config.port = 3000;
    config.rx_buffer = rx;
    config.rx_capacity = sizeof(rx);
    require(mcpb_port_host_init(&port, &host) == MCPB_OK, "Host port initialization failed");
    require(mcpb_provider_init(&provider, &port, &config) == MCPB_OK, "Provider initialization failed");
    const std::string path(provider.path);
    mcpb_provider_stop(&provider);
    require(path == "/provider/mcp-opencascade", "Wrong broker slot path");
}

struct Call {
    std::string reply;
    static int keep(void* context, const char* data, int length)
    {
        static_cast<Call*>(context)->reply.assign(data, length);
        return length;
    }
    Call(mcp::McpServer& server, const std::string& request)
    {
        mcp_opencascade::Frame frame(request.data(), static_cast<int>(request.size()), keep, this);
        require(mcp_opencascade::dispatch(server, frame, request.data(), static_cast<int>(request.size())) > 0,
                "MCP dispatch failed");
    }
};
}

int main(int argc, char** argv)
{
    try {
        require(argc == 4, "usage: mcp_test <title> <instructions> <no argument phrase>");
        mcp_opencascade::OcctTools tools;
        mcp::McpServer server(mcp_opencascade::slot, mcp_opencascade::version,
                              mcp_opencascade::frame_size, mcp_opencascade::frame_size);
        server.SetInstructions(tools.instructions());
        check_provider(server.Name());
        require(server.RegisterBehavior(&tools), "MCP registration failed");

        Call init(server, R"({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"0"}}})");
        require(has(init.reply, R"("name":"mcp-opencascade")") && has(init.reply, argv[2]), "Wrong initialize answer");

        Call ping(server, R"({"jsonrpc":"2.0","id":2,"method":"ping"})");
        require(has(ping.reply, R"("id":2)") && has(ping.reply, R"("result":{})"), "Wrong ping answer");

        Call list(server, R"({"jsonrpc":"2.0","id":3,"method":"tools/list","params":{}})");
        require(has(list.reply, R"("name":"occt.catalog.info")"), "The diagnostic tool is not listed");
        require(has(list.reply, R"("title":)") && has(list.reply, argv[1]), "Wrong grammar for the tool title");
        require(has(list.reply, R"("outputSchema":)") && has(list.reply, R"("readOnlyHint":true)"),
                "Incomplete tool descriptor");

        Call info(server, R"({"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"occt.catalog.info","arguments":{}}})");
        std::cout << "MCP " << info.reply << '\n';
        require(has(info.reply, R"("id":4)") && !has(info.reply, R"("isError")"), "The diagnostic call failed");
        require(has(info.reply, R"("structuredContent":{"service":{"name":"mcp-opencascade","version":"0.1.0"})"),
                "Missing structured content");
        require(has(info.reply, R"("occt":{"linked":"8.0.2","development":"","headers":"8.0.2","catalogue":"8.0.2","catalogueMatchesLibrary":true})"),
                "Wrong OCCT versions");
        require(has(info.reply, R"("signatures":{"total":65852,)") &&
                has(info.reply, R"("bindings":{"generated":0,"compiled":0,"tested":0,"exposed":0})"),
                "Wrong catalogue counts");

        Call no_arguments(server, R"({"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"occt.catalog.info"}})");
        require(has(no_arguments.reply, R"("structuredContent")"), "A call without arguments must succeed");

        Call extra(server, R"({"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"occt.catalog.info","arguments":{"depth":2}}})");
        require(has(extra.reply, R"("isError":true)") && has(extra.reply, argv[3]) && has(extra.reply, "depth"),
                "An unknown argument must be refused in the language of the locale");

        Call unknown(server, R"({"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"occt.catalog.nothing","arguments":{}}})");
        require(has(unknown.reply, R"("id":7)") && has(unknown.reply, R"("error")"), "An unknown tool must be an error");
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
