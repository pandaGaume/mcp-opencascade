#include "occt_tools.hpp"
#include "catalog_info.hpp"
#include "words.hpp"

#include <Message.hxx>
#include <Message_Messenger.hxx>
#include <Message_PrinterOStream.hxx>

#include <algorithm>
#include <cstring>
#include <stdexcept>

namespace mcp_opencascade {
namespace {
using namespace CyanMycelium;
namespace rpc = CyanMycelium::JsonRpc;
using Mcp::McpServer;

std::string describe(const Tool& tool)
{
    const auto& wording = words::tool(tool.name);
    MemoryIOStream out(4096);
    JsonWriter writer(&out);
    writer.OpenObject();
    writer.Write(tool.name, "name");
    writer.Write(wording.title, "title");
    writer.Write(wording.description, "description");
    writer.WriteRaw(tool.input_schema.c_str(), "inputSchema");
    writer.WriteRaw(tool.output_schema.c_str(), "outputSchema");
    writer.OpenObject("annotations");
    writer.Write(tool.read_only, "readOnlyHint");
    writer.CloseObject();
    writer.OpenObject("_meta");
    writer.OpenObject("io.cyanmycelium/execution");
    writer.Write(tool.stateless, "stateless");
    writer.Write(tool.deterministic, "deterministic");
    writer.CloseObject();
    writer.CloseObject();
    writer.CloseObject();
    return std::string(out.PeekBuffer(), out.Available());
}

std::vector<Tool> build()
{
    std::vector<Tool> table = {
        {"occt.catalog.info", catalog::info_input_schema(), catalog::info_output_schema(),
         true, true, true, catalog::info, {}},
    };
    for (auto& tool : table) tool.descriptor = describe(tool);
    return table;
}

int respond(JsonWriter& writer, const std::string& text, bool error)
{
    writer.OpenObject();
    if (error) writer.Write(true, "isError");
    else writer.WriteRaw(text.c_str(), "structuredContent");
    writer.OpenArray("content");
    writer.OpenObject();
    writer.Write("text", "type");
    writer.Write(text.c_str(), "text");
    writer.CloseObject();
    writer.CloseArray();
    writer.CloseObject();
    return CM_OK;
}
}

const char* Tool::short_name() const { return std::strchr(name, '.') + 1; }

const std::vector<Tool>& tools()
{
    // One table supplies discovery, validation and execution.
    static const std::vector<Tool> table = build();
    return table;
}

OcctTools::OcctTools()
{
    // Fail at start, not at the first call, when the grammar lacks a tool.
    (void)tools();
    // OCCT prints its messages on the standard output by default. That stream carries the MCP
    // frames of the stdio transport: send the messages to the standard error instead.
    const Handle(Message_Messenger)& messenger = Message::DefaultMessenger();
    messenger->RemovePrinters(STANDARD_TYPE(Message_PrinterOStream));
    messenger->AddPrinter(new Message_PrinterOStream("cerr", false));
}

const char* OcctTools::instructions() const { return words::grammar().instructions; }

int OcctTools::GetTools(Mcp::McpTool* out, int capacity) const
{
    int count = 0;
    for (const auto& tool : tools()) {
        if (count >= capacity) break;
        out[count++] = {tool.short_name(), words::tool(tool.name).description, tool.input_schema.c_str()};
    }
    return count;
}

int OcctTools::ExecuteTool(const char* name, JsonReader* args, JsonWriter* result)
{
    const auto& table = tools();
    const auto tool = std::find_if(table.begin(), table.end(),
        [&](const Tool& t) { return std::strcmp(name, t.short_name()) == 0; });
    if (tool == table.end()) return McpServer::InvalidParams;
    try {
        return respond(*result, tool->run(args), false);
    } catch (const std::exception& failure) {
        // Standard_Failure, the base of the OCCT exceptions, is a std::exception.
        return respond(*result, failure.what(), true);
    }
}

int dispatch(McpServer& server, Mcp::IMessageTransport& transport, const char* request, int length)
{
    MemoryIOStream input(length);
    if (input.Write(request, length) != length) return -CM_ERR_INVALID_LENGTH;
    rpc::ParsedFrame frame{};
    if (rpc::ParseFrame(&input, &frame) != CM_OK || !frame.has_id ||
        std::strcmp(frame.method, "tools/list") != 0)
        return server.Step(&transport);

    int capacity = 4096;
    for (const auto& tool : tools()) capacity += static_cast<int>(tool.descriptor.size()) + 1;
    MemoryIOStream result(capacity);
    JsonWriter writer(&result);
    writer.OpenObject();
    writer.OpenArray("tools");
    for (const auto& tool : tools()) writer.WriteRaw(tool.descriptor.c_str());
    writer.CloseArray();
    writer.CloseObject();
    MemoryIOStream envelope(capacity + 512);
    const int rc = rpc::WriteResultEnvelope(&envelope, frame.id, result.PeekBuffer(), result.Available());
    if (rc < 0) return rc;
    return transport.WriteFrame(envelope.PeekBuffer(), envelope.Available());
}
}
