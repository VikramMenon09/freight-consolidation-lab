import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { analyze } from "../src/model.js";
import { reportCSV, reportJSON } from "../src/report.js";
import { VERSION } from "../src/version.js";

const week = JSON.parse(readFileSync(new URL("../examples/week.json", import.meta.url), "utf8"));

function readLedger(csv) {
  assert.ok(csv.endsWith("\r\n"));
  assert.doesNotMatch(csv.replaceAll("\r\n", ""), /[\r\n]/);
  const [header, ...lines] = csv.slice(0, -2).split("\r\n");
  const keys = header.split(",");
  assert.equal(new Set(keys).size, keys.length);
  return lines.map(line => {
    // Every cell in this schema is present and nonempty. Accept quoted commas
    // and doubled quotation marks, but never skip malformed cell contents.
    const cells = line.match(/"(?:[^"]|"")*"|[^,"]+/g);
    assert.equal(cells.join(","), line);
    assert.equal(cells.length, keys.length);
    return Object.fromEntries(cells.map((cell, i) => [
      keys[i], cell.startsWith('"') ? cell.slice(1, -1).replaceAll('""', '"') : cell,
    ]));
  });
}

function readScenario(row) {
  return {
    schemaVersion: Number(row.schemaVersion),
    palletsByDay: JSON.parse(row.palletsByDay),
    capacity: Number(row.capacityPallets),
    tripCents: Number(row.tripCents),
    holdingCents: Number(row.holdingCentsPerPalletDay),
    roundTripKm: Number(row.roundTripKm),
    gramsCO2ePerKm: Number(row.gramsCO2ePerKm),
  };
}

test("JSON keeps the entire reproducible scenario, units and all alternatives", () => {
  const text = reportJSON(week);
  assert.ok(text.endsWith("\n"));
  const report = JSON.parse(text);
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.tool, "freight-consolidation-lab");
  assert.equal(report.version, VERSION);
  assert.equal(report.dataOrigin, "hypothetical");
  assert.match(report.disclaimer, /hypothetical/i);
  assert.equal(report.units.currency, "USD");
  assert.match(report.units.holdingCents, /pallet.*day/);
  assert.match(report.units.gramsCO2ePerKm, /grams CO2e.*kilometer/);
  assert.deepEqual(report.input, week);
  assert.equal(report.totalPallets, 30);
  assert.equal(report.plans.length, 14);
  assert.deepEqual(report.plans, analyze(week).plans);
  assert.equal(reportJSON(report.input), text);
});

test("each CSV plan reconciles to every load, ready day, charge and emission", () => {
  const scenario = { ...week, palletsByDay: [12, 0, 3, 2, 13] };
  const report = JSON.parse(reportJSON(scenario));
  const rows = readLedger(reportCSV(scenario));
  assert.equal(rows.length, report.plans.reduce((n, plan) => n + plan.tripCount, 0));
  assert.ok(rows.some(row => JSON.parse(row.sources).length > 1));
  for (const plan of report.plans) {
    const trips = rows.filter(r => Number(r.limitDays) === plan.limit && r.objective === plan.objective);
    assert.equal(trips.length, plan.tripCount);
    const demand = scenario.palletsByDay.map(() => 0);
    for (const [i, row] of trips.entries()) {
      assert.deepEqual(readScenario(row), scenario);
      assert.equal(row.reportSchemaVersion, String(report.schemaVersion));
      assert.equal(row.tool, report.tool);
      assert.equal(row.version, VERSION);
      assert.equal(row.dataOrigin, "hypothetical");
      assert.equal(row.currency, "USD");
      assert.equal(row.disclaimer, report.disclaimer);
      assert.equal(Number(row.totalPallets), report.totalPallets);
      assert.equal(row.rowType, "trip");
      assert.equal(Number(row.tripNumber), i + 1);
      assert.equal(Number(row.planTrips), trips.length);
      assert.equal(Number(row.planMaxWaitDays), plan.maxWait);
      const sources = JSON.parse(row.sources);
      assert.deepEqual({
        day: Number(row.departureDay), pallets: Number(row.loadPallets),
        palletDays: Number(row.loadPalletDays), maxWait: Number(row.loadMaxWaitDays), sources,
      }, plan.loads[i]);
      for (const { day, pallets } of sources) demand[day - 1] += pallets;
      assert.equal(Number(row.loadFreightCents), scenario.tripCents);
      assert.equal(Number(row.loadHoldingCents), Number(row.loadPalletDays) * scenario.holdingCents);
      assert.equal(Number(row.loadTotalCents), Number(row.loadFreightCents) + Number(row.loadHoldingCents));
      assert.equal(Number(row.loadGramsCO2e), scenario.roundTripKm * scenario.gramsCO2ePerKm);
    }
    assert.deepEqual(demand, scenario.palletsByDay);
    for (const name of ["PalletDays", "FreightCents", "HoldingCents", "TotalCents", "GramsCO2e"]) {
      const sum = trips.reduce((n, row) => n + Number(row["load" + name]), 0);
      assert.equal(sum, plan[name[0].toLowerCase() + name.slice(1)]);
      assert.ok(trips.every(row => Number(row["plan" + name]) === sum));
    }
  }
});

test("zero demand retains 14 distinct empty alternatives without inventing trips", () => {
  const input = { ...week, palletsByDay: [0, 0, 0] };
  const rows = readLedger(reportCSV(input));
  const { plans } = JSON.parse(reportJSON(input));
  assert.equal(rows.length, 14);
  assert.equal(plans.length, 14);
  assert.equal(new Set(rows.map(row => row.limitDays + row.objective)).size, 14);
  for (const [i, row] of rows.entries()) {
    assert.deepEqual(readScenario(row), input);
    assert.equal(row.rowType, "empty_plan");
    assert.equal(row.objective, plans[i].objective);
    assert.equal(Number(row.limitDays), plans[i].limit);
    assert.deepEqual(plans[i].loads, []);
    assert.deepEqual(JSON.parse(row.sources), []);
    for (const key of Object.keys(row).filter(k => /^(plan|load|tripNumber|totalPallets|departureDay)/.test(k))) {
      assert.equal(row[key], "0", key);
    }
  }
});

test("exports validate fresh inputs and reject precomputed plans or untrusted cells", () => {
  const input = structuredClone(week);
  for (const format of [reportJSON, reportCSV]) {
    const first = format(input);
    assert.deepEqual(input, week);
    input.palletsByDay[0]++;
    assert.notEqual(format(input), first);
    input.palletsByDay[0]--;
    assert.equal(format(input), first);
    for (const invalid of [analyze(input), { ...input, plans: [] }, { ...input, capacity: 0 },
      { ...input, palletsByDay: [1, "=SUM(A1)"] }, { ...input, tripCents: 0.25 }]) {
      assert.throws(() => format(invalid), TypeError);
    }
  }
});
