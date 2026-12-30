#pragma once

#include "cm.h"
#include "cm_commons.h"
#include "lib/mcp/cm_mcp_server.hpp"

#include <string>
#include <vector>

namespace mcp_opencascade {

inline constexpr char slot[] = "mcp-opencascade";
inline constexpr char version[] = "0.1.0";
inline constexpr int frame_size = 128 * 1024;

/// One published tool. The table of tools is the MCP contract: names and schemas are here,
/// titles and descriptions come from the grammar of the locale.
struct Tool {
    const char* name;           ///< Full name, with the namespace: "occt.catalog.info".
    std::string input_schema;   ///< JSON schema of the arguments.
    std::string output_schema;  ///< JSON schema of structuredContent.
    bool read_only;
    bool stateless;
    bool deterministic;
    /// Reads the arguments and returns the JSON of structuredContent. Throws
    /// std::invalid_argument with a phrase of the grammar when the arguments are wrong.
    std::string (*run)(CyanMycelium::JsonReader* args);
    std::string descriptor;     ///< Entry of tools/list, built once from the fields above.

    const char* short_name() const;  ///< Name without the namespace: "catalog.info".
};

const std::vector<Tool>& tools();

/// Behaviour of the namespace "occt". The native server splits a tool name at its first dot,
/// so this one behaviour receives "catalog.info", and later "raw.invoke" and "cad.invoke".
class OcctTools final : public CyanMycelium::Mcp::IMcpBehavior {
public:
    OcctTools();
    const char* Namespace() const override { return "occt"; }
    const char* instructions() const;
    int GetTools(CyanMycelium::Mcp::McpTool* out, int capacity) const override;
    int ExecuteTool(const char* tool, CyanMycelium::JsonReader* args, CyanMycelium::JsonWriter* result) override;
};

/// Answer tools/list with the full descriptors (title, output schema, annotations), which the
/// native server does not write. Every other method goes to the native server.
int dispatch(CyanMycelium::Mcp::McpServer& server, CyanMycelium::Mcp::IMessageTransport& transport,
             const char* request, int length);

/// One request, already read, given to the native server. `send` writes the answer.
class Frame final : public CyanMycelium::Mcp::IMessageTransport {
public:
    using Send = int (*)(void* context, const char* data, int length);
    Frame(const char* data, int length, Send send, void* context)
        : data_(data), length_(length), send_(send), context_(context) {}

    int ReadFrame(CyanMycelium::IOutputStream* dest) override
    {
        if (!data_) return 0;
        const int copied = dest->Write(data_, length_);
        data_ = nullptr;
        return copied == length_ ? copied : -CM_ERR_INVALID_LENGTH;
    }
    int WriteFrame(const char* data, int length) override { return send_(context_, data, length); }
    bool IsOpen() const override { return data_ != nullptr; }
    void Close() override { data_ = nullptr; }

private:
    const char* data_;
    int length_;
    Send send_;
    void* context_;
};
}
