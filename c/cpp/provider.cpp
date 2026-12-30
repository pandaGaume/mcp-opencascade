// Executable of the service. One table of tools, two transports:
//   mcp-opencascade                      link to the broker, ws://127.0.0.1:3000/provider/mcp-opencascade
//   mcp-opencascade --host H --port P    link to a broker at another address
//   mcp-opencascade --stdio              MCP over the standard input and output, one JSON-RPC frame per line
#include "occt_tools.hpp"
#include "lib/mcp/cm_mcp_stdio_transport.hpp"
#include "mcpb/mcpb_provider.h"
#include "mcpb_port_host.h"

#include <csignal>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>

namespace {
namespace mcp = CyanMycelium::Mcp;
using mcp_opencascade::frame_size;

volatile std::sig_atomic_t stopping = 0;
void stop(int) { stopping = 1; }

void link_event(void*, const mcpb_event_t* event)
{
    if (event->type == MCPB_EVENT_CONNECTED) {
        std::cerr << "WebSocket open on /provider/" << mcp_opencascade::slot << '\n';
    } else {
        std::cerr << "Provider link: " << mcpb_strerror(event->error) << ' ' << event->reason << '\n';
    }
}

int send_to_broker(void* context, const char* data, int length)
{
    const int rc = mcpb_provider_send(static_cast<mcpb_provider_t*>(context), data, static_cast<size_t>(length));
    return rc == MCPB_OK ? length : rc;
}

int send_to_stdio(void* context, const char* data, int length)
{
    return static_cast<mcp::StdioTransport*>(context)->WriteFrame(data, length);
}

int serve_broker(mcp::McpServer& server, const char* host_name, int port_number)
{
    std::vector<uint8_t> rx(frame_size);
    mcpb_port_t port{};
    mcpb_port_host_t host{};
    mcpb_provider_t provider{};
    mcpb_provider_config_t config{};
    config.host = host_name;
    config.port = static_cast<uint16_t>(port_number);
    config.name = server.Name();
    config.rx_buffer = rx.data();
    config.rx_capacity = rx.size();
    config.on_event = link_event;
    if (mcpb_port_host_init(&port, &host) != MCPB_OK ||
        mcpb_provider_init(&provider, &port, &config) != MCPB_OK) {
        std::cerr << "Broker transport initialization failed\n";
        return 1;
    }
    while (!stopping) {
        const char* request = nullptr;
        size_t length = 0;
        // libmcpb handles timeouts, keepalive and reconnections.
        if (mcpb_provider_poll(&provider, &request, &length, 200) != MCPB_OK) continue;
        // The borrowed bytes expire on the next poll: the frame is answered before it.
        mcp_opencascade::Frame frame(request, static_cast<int>(length), send_to_broker, &provider);
        if (mcp_opencascade::dispatch(server, frame, request, static_cast<int>(length)) < 0)
            std::cerr << "MCP frame delivery failed\n";
    }
    mcpb_provider_stop(&provider);
    return 0;
}

int serve_stdio(mcp::McpServer& server)
{
    mcp::StdioTransport stdio;
    CyanMycelium::MemoryIOStream line(4096);
    while (!stopping && stdio.IsOpen()) {
        line.Clear();
        const int length = stdio.ReadFrame(&line);
        if (length == 0) break;  // The client closed the standard input.
        if (length < 0) {
            std::cerr << "Reading the standard input failed\n";
            return 1;
        }
        mcp_opencascade::Frame frame(line.PeekBuffer(), length, send_to_stdio, &stdio);
        if (mcp_opencascade::dispatch(server, frame, line.PeekBuffer(), length) < 0)
            std::cerr << "MCP frame delivery failed\n";
    }
    return 0;
}

int usage()
{
    std::cerr << "usage: mcp-opencascade [--stdio | --host <name> --port <number>]\n";
    return 2;
}
}

int main(int argc, char** argv)
{
    bool stdio = false;
    std::string host = "127.0.0.1";
    int port = 3000;
    for (int i = 1; i < argc; ++i) {
        const std::string option = argv[i];
        if (option == "--stdio") stdio = true;
        else if (option == "--host" && i + 1 < argc) host = argv[++i];
        else if (option == "--port" && i + 1 < argc) port = std::atoi(argv[++i]);
        else return usage();
    }
    if (port < 1 || port > 65535) return usage();

    try {
        mcp_opencascade::OcctTools tools;
        mcp::McpServer server(mcp_opencascade::slot, mcp_opencascade::version, frame_size, frame_size);
        server.SetInstructions(tools.instructions());
        if (!server.RegisterBehavior(&tools)) {
            std::cerr << "MCP registration failed\n";
            return 1;
        }
        std::signal(SIGINT, stop);
        std::signal(SIGTERM, stop);
        return stdio ? serve_stdio(server) : serve_broker(server, host.c_str(), port);
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
