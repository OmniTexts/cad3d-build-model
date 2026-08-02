# Output Contracts

## Parser Stage

`cad3d-cli` writes the parser stage under `parse/`:

- `drawing.json`: normalized `cad3d.drawing` document with metadata, units, extents, layers, blocks, entities, warnings, and unsupported-entity statistics.
- `drawing.glb`: optional layer-organized linework GLB. This is a CAD viewing artifact, not a solid architectural model.

## Modeler Stage

`cad3d-modeler` writes the model stage under `model/`:

- `semantic-model.json`: versioned `cad3d.semantic-model` data containing building objects, site objects, geometry, parameters, materials, confidence, assumptions, scheme regions, capabilities, and presentation hints.
- `modeling-report.json`: overall status, summary counters, issue codes, suggested actions, and assumptions.
- `model.glb`: normal glTF 2.0 binary with PBR geometry and a compatible subset of semantic data in glTF extras.

### Semantic model 1.1

The 1.1 contract keeps the existing `objects` and `regions` collections and adds:

- `capabilities`: supported contract features;
- `presentation`: viewer hints such as material mode, environment, and layer definitions;
- `siteObjects`: explicit `site`, `road`, `greenery`, and `redline` polygons;
- scheme-oriented regions with `role`, `schemeId`, and `siteObjectIds`;
- complete building parameters and source provenance in GLB extras.

The GLB hierarchy is organized as scheme region -> semantic layer -> object. A CAD3D-aware viewer should understand `buildings`, `site`, `landscape`, `traffic`, and `redline` layer roles. Generic glTF viewers may ignore extras but must still render the geometry.

The semantic JSON remains authoritative. The GLB embeds the fields needed for local review, but does not replace the complete modeling report.

## Orchestration Summary

`scripts/build-model.mjs` writes `build-summary.json` at the output root. It records source and output paths, parser summary, semantic protocol version, modeler status and capabilities, building/site-object/region counts, GLB byte lengths, and validation results.

Status meanings:

- `ready`: modeled from accepted evidence without review assumptions.
- `ready-with-assumptions`: usable for planning review, but defaults or semantic assumptions must be disclosed.
- `needs-review`: important ambiguity or failure requires correction before the model should be presented as a reliable result.
