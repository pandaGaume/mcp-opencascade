#pragma once

#include <initializer_list>
#include <string>
#include <utility>
#include <vector>

// Wording of the service, compiled from grammars/default/<language>.json.
// No sentence for a client is written in the C++ code: the code holds keys.
namespace mcp_opencascade::words {

struct ToolWords {
    const char* name;
    const char* title;
    const char* description;
};

struct Phrase {
    const char* key;
    const char* text;
};

struct Grammar {
    const char* language;
    const char* description;
    const char* instructions;
    std::vector<ToolWords> tools;
    std::vector<Phrase> phrases;
};

/// Grammar of the locale named by SLOT_LOCALE. A regional tag resolves to its base language,
/// an unknown or missing one to the first grammar.
const Grammar& grammar();

/// Wording of a tool by its full name. Throws when the grammar has no entry.
const ToolWords& tool(const char* name);

/// A phrase of the grammar with its {holes} filled. Throws when the key is unknown.
std::string phrase(const char* key, std::initializer_list<std::pair<const char*, std::string>> values = {});
}
