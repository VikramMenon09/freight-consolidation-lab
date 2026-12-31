import assert from "node:assert/strict";
import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { appServer } from "../scripts/serve.mjs";
import { standalone } from "../scripts/standalone.mjs";
import { EXAMPLE, formValues, readInputs } from "../src/inputs.js";
import { analyze } from "../src/model.js";
import { VERSION } from "../src/version.js";
import { reportCSV, reportJSON } from "../src/report.js";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("the browser and CLI examples reproduce the worked comparison", () => {
  assert.equal(VERSION, JSON.parse(read("package.json")).version);
  assert.deepEqual(readInputs(formValues(EXAMPLE)), JSON.parse(read("examples/week.json")));
  const { plans, totalPallets } = analyze(EXAMPLE);
  assert.equal(totalPallets, 30);
  const numbers = p => [p.tripCount, p.palletDays, p.totalCents, p.gramsCO2e];
  assert.deepEqual(numbers(plans[0]), [6, 0, 120000, 612000]);
  assert.deepEqual(numbers(plans[4]), [4, 13, 108600, 408000]);
  assert.deepEqual(numbers(plans[5]), [3, 25, 115000, 306000]);
});

test("one cent per pallet-day changes the optimal number of trips at the example threshold", () => {
  for (const [price, expectedTrips, expectedCents] of [["16.66", 3, 101650], ["16.67", 4, 101671]]) {
    const input = readInputs({ ...formValues(EXAMPLE), holdingCents: price });
    const cost = analyze(input).plans[4];
    assert.equal(cost.tripCount, expectedTrips);
    assert.equal(cost.totalCents, expectedCents);
  }
});

test("entry in dollars is exact to the cent and retains explicit empty days", () => {
  const values = { ...formValues(EXAMPLE), palletsByDay: " 1, 0,\n3", tripCents: "1.15", holdingCents: ".09" };
  const input = readInputs(values);
  assert.deepEqual(input.palletsByDay, [1, 0, 3]);
  assert.equal(input.tripCents, 115);
  assert.equal(input.holdingCents, 9);
  assert.deepEqual(readInputs(formValues(input)), input);
  for (const [field, cases] of Object.entries({
    palletsByDay: ["", "1,", "1,,2", "-1", "101", "0,".repeat(28) + "0"],
    tripCents: ["", "1.001", "-0.1", "1e4", "100000.01", "3.0.1"],
    holdingCents: [".", "$29", "10000.01", "NaN"],
    capacity: ["", "0", "1.1", "1e1", "101"],
    roundTripKm: ["0", "10001", "0x10"],
    gramsCO2ePerKm: ["", "-1", "10001", "2.1"],
  })) {
    for (const value of cases) {
      assert.throws(() => readInputs({ ...values, [field]: value }), e => e.field === field);
    }
  }
});

test("offline copy embeds the license and runs the same input and report modules", () => {
  const html = standalone();
  assert.equal(html, standalone());
  assert.ok(html.includes(read("LICENSE")));
  assert.doesNotMatch(html, /<(script|link)[^>]+(?:src|href)="(?!data:)/);
  const script = html.match(/<script>([\s\S]+)<\/script>/)[1];
  // Inspect the exact generated module closures up to the DOM entry point.
  const modules = script.slice(0, script.indexOf("const appModule ="));
  const [json, csv] = runInNewContext(modules + `
    const scenario = inputsModule.readInputs(inputsModule.formValues(inputsModule.EXAMPLE));
    return [reportModule.reportJSON(scenario), reportModule.reportCSV(scenario)];
  })();`);
  assert.equal(json, reportJSON(EXAMPLE));
  assert.equal(csv, reportCSV(EXAMPLE));
});

test("the builder preserves existing files and the preview rejects invalid ports", t => {
  const cwd = mkdtempSync(join(tmpdir(), "freight-check-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (script, env) => spawnSync(process.execPath,
    [fileURLToPath(new URL("../scripts/" + script, import.meta.url))],
    { cwd, encoding: "utf8", env: { ...process.env, ...env }, timeout: 5000 });
  const target = join(cwd, "freight-consolidation-lab.html");
  writeFileSync(target, "saved copy");
  const build = run("standalone.mjs");
  assert.equal(build.status, 1);
  assert.match(build.stderr.trim(), /^.*already exists.*$/);
  assert.equal(readFileSync(target, "utf8"), "saved copy");
  for (const PORT of ["abc", "65536", "1.5", ""]) {
    const preview = run("serve.mjs", { PORT });
    assert.equal(preview.status, 1);
    assert.match(preview.stderr.trim(), /^PORT must be an integer.*$/);
  }
});

test("loopback preview only serves browser assets", async t => {
  const server = appServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(url + "/?example");
  assert.equal(await page.text(), read("index.html"));
  for (const name of ["style.css", "version.js", "model.js", "inputs.js", "report.js", "app.js"]) {
    const asset = await fetch(url + "/src/" + name);
    assert.match(asset.headers.get("Content-Type"), name.endsWith(".js") ? /javascript/ : /css/);
    assert.equal(await asset.text(), read("src/" + name));
  }
  for (const path of ["/.git/config", "/examples/week.json", "/cli.js", "/src/%2e%2e/README.md"]) {
    assert.equal((await fetch(url + path)).status, 404);
  }
  assert.equal((await fetch(url, { method: "POST" })).status, 404);
});
