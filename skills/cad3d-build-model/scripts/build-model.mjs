#!/usr/bin/env node

import { access, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { spawn } from "node:child_process";
import process from "node:process";

try {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    printHelp();
  } else {
    await run(options);
  }
} catch (error) {
  console.error(`cad3d-build-model: ${error.message}`);
  process.exitCode = error.exitCode ?? 1;
}

async function run(options) {
  if (!options.input) throw new Error("Missing DWG, DXF, or drawing.json input. Run with --help for usage.");

  const inputPath = resolve(options.input);
  await access(inputPath);
  const inputStat = await stat(inputPath);
  if (!inputStat.isFile()) throw new Error(`Input is not a file: ${inputPath}`);

  const extension = extname(inputPath).toLowerCase();
  if (![".dwg", ".dxf", ".json"].includes(extension)) {
    throw new Error(`Unsupported input extension: ${extension || "(none)"}`);
  }

  const stem = basename(inputPath, extension).replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "drawing";
  const outputDirectory = resolve(options.output ?? `${stem}-cad3d`);
  const parseDirectory = resolve(outputDirectory, "parse");
  const modelDirectory = resolve(outputDirectory, "model");
  await mkdir(outputDirectory, { recursive: true });

  let drawingPath = inputPath;
  let parserResult = null;
  let linework = null;

  if (extension !== ".json") {
    await mkdir(parseDirectory, { recursive: true });
    const parserCommand = commandFor(options.cad3dCli ?? process.env.CAD3D_CLI_BIN ?? "cad3d");
    const parserArgs = [
      ...parserCommand.prefix,
      inputPath,
      "--output", parseDirectory,
      "--pretty",
      "--glb",
    ];
    if (options.units) parserArgs.push("--units", options.units);
    parserResult = await runJsonCommand(parserCommand.executable, parserArgs, "cad3d-cli");
    drawingPath = resolve(parseDirectory, "drawing.json");
    linework = await validateGlb(resolve(parseDirectory, "drawing.glb"));
  }

  const drawing = JSON.parse(await readFile(drawingPath, "utf8"));
  const parserSummary = summarizeDrawing(drawing);
  const summary = {
    schema: "cad3d.build-summary",
    schemaVersion: "1.1.0",
    source: {
      path: inputPath,
      byteLength: inputStat.size,
      extension,
    },
    outputDirectory,
    drawing: {
      path: drawingPath,
      lineworkGlb: linework,
      commandResult: parserResult,
      ...parserSummary,
    },
    model: null,
  };

  if (!options.lineworkOnly) {
    await mkdir(modelDirectory, { recursive: true });
    const modelerCommand = commandFor(options.modelerCli ?? process.env.CAD3D_MODELER_BIN ?? "cad3d-modeler");
    const modelerArgs = [
      ...modelerCommand.prefix,
      drawingPath,
      "--output", modelDirectory,
      "--pretty",
    ];
    if (options.profile) modelerArgs.push("--profile", resolve(options.profile));
    if (options.noGround) modelerArgs.push("--no-ground");

    const commandResult = await runJsonCommand(modelerCommand.executable, modelerArgs, "cad3d-modeler");
    const semanticPath = resolve(modelDirectory, "semantic-model.json");
    const reportPath = resolve(modelDirectory, "modeling-report.json");
    const modelPath = resolve(modelDirectory, "model.glb");
    const [semanticModel, report, modelGlb] = await Promise.all([
      readJson(semanticPath),
      readJson(reportPath),
      validateGlb(modelPath),
    ]);
    summary.model = {
      status: report.status,
      semanticSchemaVersion: semanticModel.schemaVersion ?? null,
      capabilities: semanticModel.capabilities ?? [],
      objectCount: semanticModel.objects?.length ?? 0,
      siteObjectCount: semanticModel.siteObjects?.length ?? 0,
      regionCount: semanticModel.regions?.length ?? 1,
      issueCount: report.issues?.length ?? 0,
      assumptionCount: report.assumptions?.length ?? 0,
      presentation: semanticModel.presentation ?? null,
      semanticModel: semanticPath,
      modelingReport: reportPath,
      glb: modelGlb,
      commandResult,
    };
  }

  const summaryPath = resolve(outputDirectory, "build-summary.json");
  await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify({ ...summary, buildSummary: summaryPath }, null, 2));

  if (summary.model?.status === "needs-review") process.exitCode = 2;
  else if (options.strict && summary.model?.status !== "ready") process.exitCode = 3;
}

function commandFor(value) {
  const candidate = String(value);
  if (/\.(?:mjs|cjs|js)$/i.test(candidate)) {
    return { executable: process.execPath, prefix: [resolve(candidate)] };
  }
  return { executable: candidate, prefix: [] };
}

async function runJsonCommand(executable, args, label) {
  const result = await new Promise((resolvePromise, reject) => {
    const child = spawn(executable, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => reject(new Error(`${label} could not start: ${error.message}`)));
    child.on("close", (code) => resolvePromise({ code, stdout, stderr }));
  });

  if (result.stderr.trim()) process.stderr.write(result.stderr);
  if (result.code !== 0) {
    const error = new Error(`${label} exited with code ${result.code}.${result.stdout.trim() ? ` Output: ${result.stdout.trim()}` : ""}`);
    error.exitCode = result.code || 1;
    throw error;
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`${label} did not return JSON output: ${result.stdout.slice(0, 500)}`);
  }
}

function summarizeDrawing(drawing) {
  const entities = Array.isArray(drawing.entities) ? drawing.entities : [];
  return {
    schema: drawing.schema ?? null,
    units: drawing.metadata?.units ?? drawing.units ?? null,
    entityCount: entities.length,
    layerCount: Array.isArray(drawing.layers) ? drawing.layers.length : 0,
    blockCount: Array.isArray(drawing.blocks) ? drawing.blocks.length : 0,
    warningCount: Array.isArray(drawing.warnings) ? drawing.warnings.length : 0,
    unsupportedEntityCount: drawing.statistics?.unsupportedEntityCount ?? drawing.stats?.unsupportedEntityCount ?? null,
  };
}

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

async function validateGlb(path) {
  const buffer = await readFile(path);
  if (buffer.byteLength < 12 || buffer.subarray(0, 4).toString("ascii") !== "glTF") {
    throw new Error(`Invalid binary glTF output: ${path}`);
  }
  return { path, byteLength: buffer.byteLength, valid: true };
}

function parseArguments(args) {
  const result = {
    input: null,
    output: null,
    units: null,
    profile: null,
    cad3dCli: null,
    modelerCli: null,
    lineworkOnly: false,
    noGround: false,
    strict: false,
    help: false,
  };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--") continue;
    if (argument === "--help" || argument === "-h") result.help = true;
    else if (argument === "--linework-only") result.lineworkOnly = true;
    else if (argument === "--no-ground") result.noGround = true;
    else if (argument === "--strict") result.strict = true;
    else if (argument === "--output" || argument === "-o") result.output = requireValue(args, ++index, argument);
    else if (argument === "--units") result.units = requireValue(args, ++index, argument);
    else if (argument === "--profile") result.profile = requireValue(args, ++index, argument);
    else if (argument === "--cad3d-cli") result.cad3dCli = requireValue(args, ++index, argument);
    else if (argument === "--modeler-cli") result.modelerCli = requireValue(args, ++index, argument);
    else if (argument.startsWith("-")) throw new Error(`Unknown option: ${argument}`);
    else if (!result.input) result.input = argument;
    else throw new Error(`Unexpected argument: ${argument}`);
  }
  return result;
}

function requireValue(args, index, option) {
  const value = args[index];
  if (!value || value.startsWith("-")) throw new Error(`${option} requires a value.`);
  return value;
}

function printHelp() {
  console.log(`Build a normalized CAD document and optional semantic solid GLB.

Usage:
  node scripts/build-model.mjs <drawing.dwg|drawing.dxf|drawing.json> [options]

Options:
  -o, --output <directory>  Output root
      --units <unit>        Evidence-backed parser unit override
      --profile <file>      cad3d-modeler profile JSON
      --cad3d-cli <path>    cad3d executable or .mjs entry point
      --modeler-cli <path>  cad3d-modeler executable or .mjs entry point
      --linework-only       Stop after drawing.json and drawing.glb
      --no-ground           Omit model ground planes
      --strict              Fail unless model status is ready
  -h, --help                Show this help
`);
}
