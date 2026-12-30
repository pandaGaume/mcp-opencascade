# Assets of the README

## `logo.png`

The mascot of mcp-opencascade is the mascot of mcp-compute with two regions redrawn. No image generator was used:
`make-logo.mjs` edits the pixels of the base image and is the whole recipe.

- The microprocessor held above the paw is replaced by a solid with a hole: a cube in three shades of blue, glowing
  edges, and a round hole in its top face. It stands for a shape built by a boolean cut.
- The diagram on the chest is replaced by an orange curve with its two end points, its two control points and the
  lines that join them. It stands for the curves and surfaces of the kernel.

Everything else is the base image, unchanged.

```
node docs/assets/make-logo.mjs ../mcp-compute/docs/assets/logo.png docs/assets/logo.png <folder that holds node_modules/pngjs>
```

## `mcp-broker-family.png`

The shared emblem of the family, an unchanged copy of the file every `mcp-*` repository carries.

## `mcp-broker-badge.svg`

The version of mcp-broker the service was tested with: `mcp_opencascade.broker` passes behind a broker 1.18.0. It is a
statement of compatibility, not a certification.
