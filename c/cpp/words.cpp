#include "words.hpp"
#include "generated_words.hpp"

#include <cctype>
#include <cstdlib>
#include <cstring>
#include <stdexcept>

namespace mcp_opencascade::words {
namespace {
const Grammar& select()
{
    const char* locale = std::getenv("SLOT_LOCALE");
    if (locale && *locale) {
        // Compare the base language: letters before the first '-' or '_'.
        std::string base;
        for (const char* c = locale; *c && *c != '-' && *c != '_'; ++c)
            base += static_cast<char>(std::tolower(static_cast<unsigned char>(*c)));
        for (const auto& candidate : grammars)
            if (base == candidate.language) return candidate;
    }
    return grammars[0];
}
}

const Grammar& grammar()
{
    static const Grammar& selected = select();
    return selected;
}

const ToolWords& tool(const char* name)
{
    for (const auto& entry : grammar().tools)
        if (std::strcmp(entry.name, name) == 0) return entry;
    throw std::logic_error(std::string("Missing grammar entry for ") + name);
}

std::string phrase(const char* key, std::initializer_list<std::pair<const char*, std::string>> values)
{
    for (const auto& entry : grammar().phrases) {
        if (std::strcmp(entry.key, key) != 0) continue;
        std::string text = entry.text;
        for (const auto& [name, value] : values) {
            const std::string hole = std::string("{") + name + "}";
            for (auto at = text.find(hole); at != std::string::npos; at = text.find(hole, at + value.size()))
                text.replace(at, hole.size(), value);
        }
        return text;
    }
    throw std::logic_error(std::string("Missing phrase ") + key);
}
}
