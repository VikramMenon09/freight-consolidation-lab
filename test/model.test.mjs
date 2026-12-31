import assert from "node:assert/strict";
import test from "node:test";
import { analyze, validateScenario } from "../src/model.js";

const scenario = {
  schemaVersion: 1, palletsByDay: [3, 3, 3], capacity: 5,
  tripCents: 100, holdingCents: 45, roundTripKm: 100, gramsCO2ePerKm: 400,
};

test("splitting a day's quantity can save a trip but increase total cost", () => {
  const { totalPallets, plans } = analyze(scenario);
  assert.equal(totalPallets, 9);
  assert.equal(plans.length, 14);
  plans.forEach((plan, i) => {
    assert.equal(plan.limit, Math.floor(i / 2));
    assert.equal(plan.objective, i % 2 === 0 ? "cost" : "trips");
  });
  const [, immediate, cost, trips] = plans;
  assert.deepEqual(immediate.loads.map(load => [load.day, load.pallets]), [[1, 3], [2, 3], [3, 3]]);
  assert.deepEqual(cost.loads, immediate.loads);
  assert.equal(cost.totalCents, 300);
  assert.equal(cost.gramsCO2e, 120_000);
  // Two trips need four pallet-days. Saving 100 cents costs 180 in holding.
  assert.deepEqual(trips, {
    limit: 1, objective: "trips", tripCount: 2, palletDays: 4,
    freightCents: 200, holdingCents: 180, totalCents: 380, gramsCO2e: 80_000,
    maxWait: 1,
    loads: [
      { day: 2, pallets: 5, palletDays: 3, maxWait: 1,
        sources: [{ day: 1, pallets: 3 }, { day: 2, pallets: 2 }] },
      { day: 3, pallets: 4, palletDays: 1, maxWait: 1,
        sources: [{ day: 2, pallets: 1 }, { day: 3, pallets: 3 }] },
    ],
  });
});

test("empty calendar days count toward the deadline, including the sixth day", () => {
  const input = { ...scenario, palletsByDay: [2, 0, 0, 0, 0, 0, 1], holdingCents: 1 };
  const { plans } = analyze(input);
  for (const plan of plans.slice(0, 12)) assert.equal(plan.tripCount, 2);
  for (const plan of plans.slice(12)) {
    assert.equal(plan.tripCount, 1);
    assert.equal(plan.loads[0].day, 7);
    assert.equal(plan.maxWait, 6);
    assert.equal(plan.palletDays, 12);
  }
  input.palletsByDay = [2, 0, 0, 0, 0, 0, 0, 1];
  for (const plan of analyze(input).plans) assert.equal(plan.tripCount, 2);
});

test("equal bills favor fewer trips, then less waiting, then a fuller last truck recursively", () => {
  const tied = { ...scenario, palletsByDay: [1, 1], holdingCents: 100 };
  const cost = analyze(tied).plans[2];
  assert.equal(cost.totalCents, 200);
  assert.equal(cost.tripCount, 1);
  const free = { ...scenario, palletsByDay: [1, 1, 1], capacity: 2, tripCents: 0, holdingCents: 0 };
  for (const plan of analyze(free).plans.slice(2)) {
    assert.equal(plan.palletDays, 1);
    assert.deepEqual(plan.loads.map(load => [load.day, load.pallets]), [[1, 1], [3, 2]]);
  }
  const sameDay = analyze({ ...free, palletsByDay: [7], capacity: 3 });
  for (const plan of sameDay.plans) assert.deepEqual(plan.loads.map(load => load.pallets), [1, 3, 3]);
});

test("no pallets means no trips, delay, emissions or charges", () => {
  const { plans, totalPallets } = analyze({ ...scenario, palletsByDay: [0, 0] });
  assert.equal(totalPallets, 0);
  for (const { limit, objective, ...rest } of plans) {
    assert.deepEqual(rest, {
      tripCount: 0, palletDays: 0, freightCents: 0, holdingCents: 0,
      totalCents: 0, gramsCO2e: 0, maxWait: 0, loads: [],
    });
  }
});

test("upper bounds preserve integer totals above 32 bits", () => {
  const result = analyze({
    schemaVersion: 1, palletsByDay: Array(28).fill(100), capacity: 1,
    tripCents: 10_000_000, holdingCents: 1_000_000, roundTripKm: 10_000, gramsCO2ePerKm: 10_000,
  });
  for (const plan of result.plans) {
    assert.equal(plan.tripCount, 2800);
    assert.equal(plan.palletDays, 0);
    assert.equal(plan.totalCents, 28_000_000_000);
    assert.equal(plan.gramsCO2e, 280_000_000_000);
    assert.equal(plan.loads.at(-1).day, 28);
  }
});

test("snapshots preserve inputs, normalize zero and isolate each load manifest", () => {
  const input = Object.freeze({ ...scenario, gramsCO2ePerKm: -0, palletsByDay: Object.freeze([1, -0]) });
  const copy = validateScenario(input);
  assert.notEqual(copy, input);
  assert.notEqual(copy.palletsByDay, input.palletsByDay);
  assert.deepEqual(copy.palletsByDay, [1, 0]);
  assert.equal(copy.gramsCO2ePerKm, 0);
  const result = analyze(input);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  result.plans[0].loads[0].sources[0].pallets = 99;
  assert.equal(result.plans[1].loads[0].sources[0].pallets, 1);
  assert.equal(result.plans[0].gramsCO2e, 0);
});

function rejects(input, field) {
  assert.throws(() => analyze(input),
    error => error instanceof TypeError && error.message.startsWith(field + ": "),
    `expected a validation error for ${field}`);
}

test("only the exact fields and bounded integer inputs are accepted", () => {
  for (const input of [null, [], true, { ...scenario, extra: true }]) rejects(input, "scenario");
  const invalid = {
    schemaVersion: [0, 2, "1"], palletsByDay: [null, [], Array(2), Array(29).fill(1)],
    capacity: [0, 101, 1.5, "2"], tripCents: [-1, 10_000_001, NaN],
    holdingCents: [-1, 1_000_001, Infinity], roundTripKm: [0, 10_001],
    gramsCO2ePerKm: [-1, 10_001, false, Number.MAX_SAFE_INTEGER + 1],
  };
  for (const [key, values] of Object.entries(invalid)) {
    for (const value of values) rejects({ ...scenario, [key]: value }, key);
    const missing = { ...scenario };
    delete missing[key];
    rejects(missing, key);
    rejects(Object.assign(Object.create(scenario), missing), key);
  }
  for (const value of [null, -1, 101, 1.5, "0", NaN]) {
    rejects({ ...scenario, palletsByDay: [1, value] }, "palletsByDay[1]");
  }
  rejects({ ...scenario, palletsByDay: Object.assign([0], { extra: 1 }) }, "palletsByDay");
  const accessor = Object.defineProperty({ ...scenario }, "capacity", {
    get() { throw new Error("validation should not execute an accessor"); },
  });
  rejects(accessor, "capacity");
});

// Independent small-case oracle. Assign each pallet any feasible departure
// day, without restricting it to FIFO. Each day then needs ceil(n/capacity)
// trips. Extra trucks on the same day cannot improve either objective.
function enumerate(input, limit) {
  const ready = input.palletsByDay.flatMap((n, i) => Array(n).fill(i));
  const shipped = input.palletsByDay.map(() => 0);
  const options = [];
  function visit(i, wait) {
    if (i === ready.length) {
      const trips = shipped.reduce((sum, n) => sum + Math.ceil(n / input.capacity), 0);
      options.push({ trips, wait, cost: trips * input.tripCents + wait * input.holdingCents });
      return;
    }
    for (let day = ready[i]; day <= ready[i] + limit && day < shipped.length; day++) {
      shipped[day]++;
      visit(i + 1, wait + day - ready[i]);
      shipped[day]--;
    }
  }
  visit(0, 0);
  return options;
}

test("both objectives match independent departure assignments for small calendars", () => {
  for (const palletsByDay of [[1, 2, 0, 2], [2, 1, 1, 2], [1, 0, 1, 0, 2, 1]]) {
    for (const capacity of [2, 3, 4]) {
      const input = { ...scenario, palletsByDay, capacity };
      for (const plan of analyze(input).plans) {
        const options = enumerate(input, plan.limit);
        const [best] = options.sort((a, b) =>
          (plan.objective === "cost" ? a.cost - b.cost : 0) || a.trips - b.trips || a.wait - b.wait);
        assert.deepEqual([plan.tripCount, plan.palletDays, plan.totalCents], [best.trips, best.wait, best.cost]);
      }
    }
  }
});
