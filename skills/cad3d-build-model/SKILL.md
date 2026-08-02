---
name: cad3d-build-model
description: Convert and diagnose DWG or DXF drawings into normalized CAD JSON, linework GLB, semantic solid GLB, and modeling reports with cad3d-cli and cad3d-modeler. Use when inspecting CAD units, layers, blocks, unsupported entities, generating a Three.js-ready GLB, recognizing factory or site-plan footprints, or explaining and repairing conversion and modeling failures.
---

# CAD3D Build Model

Convert CAD drawings through the existing deterministic tools. Treat the Skill as an orchestrator and diagnostic layer; do not reimplement parsing or modeling logic in ad hoc scripts.

## Choose The Output

- For CAD inspection or a faithful layer-organized wireframe, run only `cad3d-cli` and return `drawing.json` plus optional `drawing.glb`.
- For a planning-level solid model, run the complete pipeline and return `drawing.json`, `semantic-model.json`, `modeling-report.json`, and `model.glb`.
- For an existing `cad3d.drawing` JSON document, skip parsing and run the modeler directly.
- Do not describe the result as BIM or construction-grade geometry. It is a review model derived from explicit drawing data and declared rules.

## Run The Workflow

1. Inspect the source without modifying it. Record the extension, byte size, drawing purpose if known, and requested output directory.
2. Resolve `cad3d` and `cad3d-modeler` from `PATH`. In a source checkout, pass their `.mjs` entry points explicitly to `scripts/build-model.mjs`.
3. Run the bundled orchestration script:

```bash
node scripts/build-model.mjs drawing.dwg --output output/drawing
```

Use explicit local entry points when the packages are not installed globally:

```bash
node scripts/build-model.mjs drawing.dwg \
  --output output/drawing \
  --cad3d-cli /path/to/cad3d-cli/bin/cad3d.mjs \
  --modeler-cli /path/to/cad3d-modeler/bin/cad3d-modeler.mjs
```

4. Read `parse/drawing.json` before accepting the model. Check units, extents, layer counts, block counts, unsupported entities, warnings, and whether geometry is split into remote plan regions.
5. Read `model/modeling-report.json` and `model/semantic-model.json`. Report protocol version, capabilities, building and site-object counts, scheme-region count, status, assumptions, omissions, warnings, and errors.
6. Validate that each requested GLB exists, is nonempty, and starts with the binary glTF magic `glTF`. The script performs this check and writes `build-summary.json`.
7. Provide the exact output paths and distinguish source-derived values from defaults or inferred values.
8. For `cad3d.semantic-model` 1.1 or later, verify that scheme regions, layer roles, presentation hints, and source provenance survive into GLB extras. Treat a generic GLB viewer as a fallback; use a CAD3D-aware viewer for scheme, layer, and parameter review.

For issue meanings and recovery actions, read [references/diagnostics.md](references/diagnostics.md). For output contracts, read [references/contracts.md](references/contracts.md).

## Handle Review Status

- `ready`: deliver the artifacts and report that no modeling assumption requires review.
- `ready-with-assumptions`: deliver the artifacts, enumerate every assumption, and identify which dimensions or semantic types should be confirmed.
- `needs-review`: keep generated diagnostics, explain the blocking codes, and make only evidence-based corrections before retrying.

Use `--strict` when automation must fail on anything other than `ready`. Without `--strict`, `ready-with-assumptions` succeeds and `needs-review` exits with code 2.

## Apply Corrections Conservatively

- Set `--units` only when title blocks, dimension values, project conventions, or user confirmation provide evidence. Never choose units merely to make extents look plausible.
- Use `--profile` to adjust recognition patterns, default heights, limits, or material mappings for a known drawing family. Preserve the profile alongside outputs for reproducibility.
- Use `profile.regionLabels` only when scheme order and identity are supported by the drawing or user confirmation. Do not rename automatically clustered regions to B/C/D without evidence.
- Review site objects separately from buildings. Road, greenery, site, and redline polygons come from explicit layer matches; unsupported planting blocks, vehicles, people, or open traffic lines remain omissions unless a deterministic asset rule exists.
- Prefer correcting source layers, closed boundaries, labels, or units in CAD when geometry is ambiguous. Re-upload the corrected DWG or DXF and rerun the same command.
- Never invent missing buildings, doors, windows, floors, heights, or structural details. Record a proposed value as an assumption if a planning preview is still useful.
- Do not silently discard unsupported entities. Keep them in the report and explain whether they affect linework fidelity or solid modeling.

## Deliver The Result

Return a concise handoff containing:

- source filename and detected/overridden units;
- parser entity, layer, and block counts;
- semantic protocol version, model status, building/site-object counts, scheme-region count, and GLB size;
- assumptions and unresolved issues grouped by severity;
- absolute paths to `drawing.json`, `drawing.glb` when requested, `semantic-model.json`, `modeling-report.json`, `model.glb`, and `build-summary.json`;
- the next concrete correction when status is `needs-review`.

Keep the original drawing untouched and write all generated files under a separate output directory.
