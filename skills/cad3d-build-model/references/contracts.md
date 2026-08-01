# Output Contracts

## Parser Stage

`cad3d-cli` writes the parser stage under `parse/`:

- `drawing.json`: normalized `cad3d.drawing` document with metadata, units, extents, layers, blocks, entities, warnings, and unsupported-entity statistics.
- `drawing.glb`: optional layer-organized linework GLB. This is a CAD viewing artifact, not a solid architectural model.

## Modeler Stage

`cad3d-modeler` writes the model stage under `model/`:

- `semantic-model.json`: recognized model objects, geometry, semantic types, heights, materials, confidence, assumptions, and spatial regions.
- `modeling-report.json`: overall status, summary counters, issue codes, suggested actions, and assumptions.
- `model.glb`: PBR planning model for Three.js or another glTF-compatible viewer.

## Orchestration Summary

`scripts/build-model.mjs` writes `build-summary.json` at the output root. It records source and output paths, parser summary, modeler status and counts, GLB byte lengths, and validation results.

Status meanings:

- `ready`: modeled from accepted evidence without review assumptions.
- `ready-with-assumptions`: usable for planning review, but defaults or semantic assumptions must be disclosed.
- `needs-review`: important ambiguity or failure requires correction before the model should be presented as a reliable result.
