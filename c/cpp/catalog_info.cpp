#include "catalog_info.hpp"
#include "generated_catalog.hpp"
#include "occt_tools.hpp"
#include "words.hpp"

#include <Standard_Version.hxx>
#include <Standard_VersionInfo.hxx>

#include <algorithm>
#include <cstring>
#include <stdexcept>

namespace mcp_opencascade::catalog {
namespace {
using CyanMycelium::JsonReader;
using CyanMycelium::JsonWriter;
using CyanMycelium::MemoryIOStream;

constexpr char tool_name[] = "occt.catalog.info";

void no_argument(JsonReader* args)
{
    if (!args) return;
    if (args->StartObject() != CM_OK)
        throw std::invalid_argument(words::phrase("argumentsNotObject", {{"tool", tool_name}}));
    if (args->HasNext()) {
        char key[64]{};
        if (args->NextName(key, sizeof(key)) != CM_OK) key[0] = 0;
        throw std::invalid_argument(words::phrase("noArgument", {{"tool", tool_name}, {"name", key}}));
    }
}
}

std::string info_input_schema()
{
    return R"({"type":"object","properties":{},"additionalProperties":false})";
}

std::string info_output_schema()
{
    const char text[] = R"({"type":"string"})";
    std::string schema = R"({"type":"object","properties":{)";
    schema += std::string(R"("service":{"type":"object","properties":{"name":)") + text + R"(,"version":)" + text +
              R"(},"required":["name","version"],"additionalProperties":false},)";
    schema += std::string(R"("occt":{"type":"object","properties":{"linked":)") + text + R"(,"development":)" + text +
              R"(,"headers":)" + text + R"(,"catalogue":)" + text +
              R"(,"catalogueMatchesLibrary":{"type":"boolean"}},)"
              R"("required":["linked","development","headers","catalogue","catalogueMatchesLibrary"],)"
              R"("additionalProperties":false},)";
    schema += std::string(R"("build":{"type":"object","properties":{"compiler":)") + text + R"(,"configuration":)" + text +
              R"(,"platform":)" + text +
              R"(},"required":["compiler","configuration","platform"],"additionalProperties":false},)";
    schema += std::string(R"("catalogue":)") + summary_schema;
    schema += R"(},"required":["service","occt","build","catalogue"],"additionalProperties":false})";
    return schema;
}

std::string info(JsonReader* args)
{
    no_argument(args);
    // The linked version is asked to TKernel.dll at run time. The headers version is the one
    // this code was compiled with. The catalogue version is the one the inventory read.
    const char* linked = OCCT_Version_String_Complete();
    MemoryIOStream out(8192);
    JsonWriter writer(&out);
    writer.OpenObject();
    writer.OpenObject("service");
    writer.Write(slot, "name");
    writer.Write(version, "version");
    writer.CloseObject();
    writer.OpenObject("occt");
    writer.Write(linked, "linked");
    writer.Write(OCCT_DevelopmentVersion(), "development");
    writer.Write(OCC_VERSION_COMPLETE, "headers");
    writer.Write(occt_version, "catalogue");
    writer.Write(std::strcmp(linked, occt_version) == 0, "catalogueMatchesLibrary");
    writer.CloseObject();
    writer.OpenObject("build");
    writer.Write(("MSVC " + std::to_string(_MSC_FULL_VER)).c_str(), "compiler");
    writer.Write(MCP_OPENCASCADE_CONFIGURATION, "configuration");
    writer.Write("windows-x64", "platform");
    writer.CloseObject();
    writer.WriteRaw(summary_json, "catalogue");
    writer.CloseObject();
    return std::string(out.PeekBuffer(), out.Available());
}
}
