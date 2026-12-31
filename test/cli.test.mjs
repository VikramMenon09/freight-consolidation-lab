import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { reportCSV, reportJSON } from "../src/report.js";

const root = new URL("../", import.meta.url);
const example = "examples/week.json";
const source = readFileSync(new URL(example, root), "utf8");
const scenario = JSON.parse(source);

function run(args, input = "") {
  const result = spawnSync(process.execPath, ["cli.js", ...args], {
    cwd: root, input, encoding: "utf8", timeout: 10_000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return result;
}

function fails(args, input, message) {
  const result = run(args, input);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, message);
  assert.equal(result.stderr.trim().split("\n").length, 1);
}

test("file and standard input return the same complete JSON and CSV reports", () => {
  for (const [flags, render] of [[[], reportJSON], [["--csv"], reportCSV]]) {
    const expected = render(scenario);
    assert.ok(expected.endsWith("\n"));
    for (const path of [example, "-"]) {
      const result = run([...flags, path], path === "-" ? source : "");
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stderr, "");
      assert.equal(result.stdout, expected);
    }
  }
});

test("the 64 KiB limit includes whitespace and applies before parsing", () => {
  const padded = source + " ".repeat(65536 - Buffer.byteLength(source));
  const result = run(["-"], padded);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, reportJSON(scenario));
  fails(["--csv", "-"], padded + " ", /64 KiB/);
  fails(["-"], Buffer.from([0xff, 0xfe]), /UTF-8/);
});

test("duplicate keys, including escaped spellings, cannot silently replace values", () => {
  for (const key of ["capacity", "capa\\u0063ity"]) {
    fails(["-"], '{"' + key + '" : 5, ' + source.slice(source.indexOf("{") + 1), /Duplicate/);
  }
});

test("integer tokens are checked before floating-point rounding can hide a fraction", () => {
  for (const number of ["1.0", "1.00000000000000001", "1e0", "1E-500"]) {
    const text = JSON.stringify(scenario).replace('"schemaVersion":1', '"schemaVersion":' + number);
    fails(["-"], text, /integer/);
  }
});

test("invalid input, including in CSV mode, yields one error and no partial report", () => {
  fails(["--csv", "-"], JSON.stringify({ ...scenario, capacity: 0 }), /capacity/);
  fails(["-"], "{", /valid JSON/);
  fails(["-"], JSON.stringify({ ...scenario, extra: 'fake":1.5' }), /unexpected field/);
  fails(["missing\nfile.json"], "", /ENOENT/);
  for (const args of [[], ["--csv"], ["--other"], ["-", "--csv"]]) {
    fails(args, "", /Usage/);
  }
  const help = run(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: node cli\.js/);
  assert.equal(help.stderr, "");
});
