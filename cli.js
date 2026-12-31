import { createReadStream } from "node:fs";
import { reportCSV, reportJSON } from "./src/report.js";

const limit = 64 * 1024;
const usage = "Usage: node cli.js [--csv] <scenario.json|->";

async function readScenario(path) {
  const chunks = [];
  let size = 0;
  const stream = path === "-" ? process.stdin : createReadStream(path);
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw new Error("Scenario exceeds the 64 KiB input limit.");
    chunks.push(chunk);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } catch {
    throw new Error("Scenario must use valid UTF-8.");
  }
}

function parseScenario(text) {
  let scenario;
  try {
    scenario = JSON.parse(text);
  } catch {
    throw new Error("Scenario must contain valid JSON.");
  }

  // JSON.parse checks the grammar, but collapses duplicate keys and rounds
  // numbers. Recheck the original tokens, skipping complete string values.
  const scopes = [];
  const tokens = /"(?:\\.|[^"\\])*"\s*:?|[{}]|-?\d[\d.eE+-]*/g;
  for (const [token] of text.matchAll(tokens)) {
    if (token === "{") {
      scopes.push(new Set());
    } else if (token === "}") {
      scopes.pop();
    } else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1)); // Resolve Unicode escapes.
      const keys = scopes.at(-1);
      if (keys.has(key)) throw new Error("Duplicate JSON field. Provide each field once.");
      keys.add(key);
    } else if (!token.startsWith('"') && /[.eE]/.test(token)) {
      throw new Error("Write integer values without decimal points or exponents.");
    }
  }
  return scenario;
}

async function run(args) {
  if (args.length === 1 && args[0] === "--help") {
    return usage + "\nRead a UTF-8 JSON scenario (up to 64 KiB). Use - for standard input.\n";
  }
  const csv = args[0] === "--csv";
  const path = args.at(-1);
  if (args.length !== (csv ? 2 : 1) || !path || (path !== "-" && path.startsWith("-"))) {
    throw new Error(usage);
  }
  const scenario = parseScenario(await readScenario(path));
  return csv ? reportCSV(scenario) : reportJSON(scenario);
}

try {
  process.stdout.write(await run(process.argv.slice(2)));
} catch (error) {
  // Filesystem errors can include untrusted file names and control characters.
  const detail = error.code ? "Could not read the scenario (" + error.code + ")." : error.message;
  console.error("Error: " + detail);
  process.exitCode = 1;
}
