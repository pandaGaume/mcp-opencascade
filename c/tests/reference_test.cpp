// Reference test of the project, with OCCT called directly and no MCP layer.
// A cylinder of radius 10 mm and height 25 mm, minus a coaxial cylinder of radius 3 mm:
// the volume is 25 * pi * (10^2 - 3^2) = 2275 * pi mm3. Relative tolerance 1e-6.
#include <BRepAlgoAPI_Cut.hxx>
#include <BRepCheck_Analyzer.hxx>
#include <BRepGProp.hxx>
#include <BRepPrimAPI_MakeCylinder.hxx>
#include <GProp_GProps.hxx>
#include <Standard_Failure.hxx>
#include <Standard_VersionInfo.hxx>
#include <TopoDS_Shape.hxx>

#include <cmath>
#include <cstdio>
#include <cstring>

namespace {
constexpr double outer_radius_mm = 10.0;
constexpr double inner_radius_mm = 3.0;
constexpr double height_mm = 25.0;
constexpr double relative_tolerance = 1e-6;
const double pi = std::acos(-1.0);

int fail(const char* message)
{
    std::fprintf(stderr, "FAILED: %s\n", message);
    return 1;
}
}

int main(int argc, char** argv)
{
    try {
        std::printf("OCCT linked: %s\n", OCCT_Version_String_Extended());
        if (argc == 2 && std::strcmp(OCCT_Version_String_Complete(), argv[1]) != 0)
            return fail("the linked OCCT is not the pinned version");

        // Both cylinders stand on the default axis: origin, direction +Z.
        BRepPrimAPI_MakeCylinder outer(outer_radius_mm, height_mm);
        BRepPrimAPI_MakeCylinder inner(inner_radius_mm, height_mm);
        BRepAlgoAPI_Cut cut(outer.Shape(), inner.Shape());
        if (!cut.IsDone() || cut.HasErrors()) return fail("the boolean cut did not complete");
        const TopoDS_Shape tube = cut.Shape();
        if (!BRepCheck_Analyzer(tube).IsValid()) return fail("the result is not a valid shape");

        GProp_GProps properties;
        BRepGProp::VolumeProperties(tube, properties);
        const double volume = properties.Mass();
        const double expected = height_mm * pi * (outer_radius_mm * outer_radius_mm - inner_radius_mm * inner_radius_mm);
        const double error = std::fabs(volume - expected) / expected;
        std::printf("volume: %.9f mm3, expected: %.9f mm3, relative error: %.3e (tolerance %.0e)\n",
                    volume, expected, error, relative_tolerance);
        if (!(error <= relative_tolerance)) return fail("the volume is outside the tolerance");
        return 0;
    } catch (const Standard_Failure& failure) {
        return fail(failure.what());
    } catch (const std::exception& failure) {
        return fail(failure.what());
    }
}
