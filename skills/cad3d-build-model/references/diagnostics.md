# Diagnostics And Recovery

Inspect the generated JSON rather than diagnosing from a screenshot alone.

## Parser Problems

| Symptom | Meaning | Recovery |
| --- | --- | --- |
| Unsupported input format | The source is not DWG or supported ASCII DXF | Export a supported DWG or ASCII DXF; retain the original for traceability |
| Binary DXF rejected | The parser handles ASCII DXF, not binary DXF | Re-export as ASCII DXF or provide DWG |
| Units unknown | The file does not provide trustworthy unit metadata | Confirm from title block, dimensions, author, or project standard, then rerun with `--units` |
| LibreDWG/WASM conversion failure | The DWG decoder could not normalize the file | Try a supported DWG revision or an ASCII DXF export and keep the decoder log |
| Unsupported entity count is high | Some CAD objects are preserved only as diagnostics or approximations | Identify the affected layers and decide whether linework fidelity or modeling boundaries are compromised |

## Modeler Issue Codes

| Code | Meaning | Recovery |
| --- | --- | --- |
| `UNIT_UNCONFIRMED` | Model scale is not trustworthy | Confirm units and rerun parsing; do not tune heights around an unknown scale |
| `NO_MODEL_OBJECTS` | No acceptable closed semantic footprint was found | Check closed polylines, relevant layers, labels, extents, and profile patterns |
| `OBJECT_LIMIT` | Candidate count exceeded the configured safety limit | Review remote方案 regions or revise a documented profile limit; do not silently truncate production output |
| `UNCLASSIFIED_CANDIDATES` | Closed footprints exist but semantic evidence is insufficient | Add or correct nearby labels/layer naming, or explicitly extend the profile patterns |
| `GEOMETRY_TEXT_MISMATCH` | A label and nearby footprint disagree materially, often in area or placement | Verify label association and boundary selection; avoid forcing the label onto the nearest large outline |
| `CURVE_APPROXIMATED` | Curves were tessellated for polygon or GLB output | Check tolerance and visually inspect curved boundaries when precision matters |
| `MULTIPLE_MODEL_REGIONS` | The drawing contains separated方案 or layouts | Present regions independently in the viewer; do not use one ground plane or camera framing for all regions |

## Retry Rules

1. Correct one evidence-backed cause at a time.
2. Save a custom profile next to the generated artifacts.
3. Rerun into a new output directory or retain the previous `build-summary.json` for comparison.
4. Compare object count, region count, issue codes, and GLB byte length.
5. Stop after a retry if the remaining correction requires domain judgment; ask for the unit, intended方案, height, or semantic label instead of guessing.
