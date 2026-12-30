#pragma once

#include "lib/json/cm_json_reader.hpp"

#include <string>

namespace mcp_opencascade::catalog {

/// occt.catalog.info: versions of the linked library and of the catalogue, counts of the catalogue.
std::string info(CyanMycelium::JsonReader* args);
std::string info_input_schema();
std::string info_output_schema();
}
