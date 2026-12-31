// Hypothetical one-lane dispatch model. All quantities, cents and grams are
// integers. Even 2,800 separate trips emit at most 280,000,000,000 grams here,
// and the upper bound on freight plus holding is 44,800,000,000 cents.
const fields = [
  "schemaVersion", "palletsByDay", "capacity", "tripCents", "holdingCents",
  "roundTripKm", "gramsCO2ePerKm",
];

function ownValue(object, key, path = key) {
  const field = Object.getOwnPropertyDescriptor(object, key);
  if (!field?.enumerable || !Object.hasOwn(field, "value")) {
    throw new TypeError(`${path}: a value is required.`);
  }
  return field.value;
}

function integer(value, min, max, path) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new TypeError(`${path}: expected an integer from ${min} to ${max}.`);
  }
  return value === 0 ? 0 : value; // Normalize JavaScript's negative zero.
}

/** Validate the complete input and take a fresh snapshot, including day zeroes. */
export function validateScenario(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("scenario: expected a JSON object.");
  }
  if (Reflect.ownKeys(input).some(key => !fields.includes(key))) {
    throw new TypeError(`scenario: unexpected field. Allowed fields are ${fields.join(", ")}.`);
  }
  if (ownValue(input, "schemaVersion") !== 1) {
    throw new TypeError("schemaVersion: expected version 1.");
  }
  const days = ownValue(input, "palletsByDay");
  if (!Array.isArray(days) || days.length < 1 || days.length > 28
      || Reflect.ownKeys(days).length !== days.length + 1) {
    throw new TypeError("palletsByDay: provide 1 to 28 consecutive days, including zeroes.");
  }
  const palletsByDay = [];
  for (let i = 0; i < days.length; i++) {
    const path = `palletsByDay[${i}]`;
    palletsByDay.push(integer(ownValue(days, i, path), 0, 100, path));
  }
  const read = (key, min, max) => integer(ownValue(input, key), min, max, key);
  return {
    schemaVersion: 1,
    palletsByDay,
    capacity: read("capacity", 1, 100),
    tripCents: read("tripCents", 0, 10_000_000),
    holdingCents: read("holdingCents", 0, 1_000_000),
    roundTripKm: read("roundTripKm", 1, 10_000),
    gramsCO2ePerKm: read("gramsCO2ePerKm", 0, 10_000),
  };
}

function preferred(next, best, objective) {
  if (!best) return true;
  if (objective === "cost" && next.totalCents !== best.totalCents) {
    return next.totalCents < best.totalCents;
  }
  if (next.tripCount !== best.tripCount) return next.tripCount < best.tripCount;
  if (next.palletDays !== best.palletDays) return next.palletDays < best.palletDays;
  // At a fixed end, an earlier first pallet means a fuller final load.
  // The preceding prefix already used the same rule to resolve its own ties.
  return next.first < best.first;
}

function manifest(ready, first, end) {
  const day = ready[end - 1];
  const sources = [];
  let palletDays = 0;
  for (let i = first; i < end; i++) {
    if (sources.at(-1)?.day !== ready[i]) sources.push({ day: ready[i], pallets: 0 });
    sources.at(-1).pallets++;
    palletDays += day - ready[i];
  }
  return { day, pallets: end - first, palletDays, maxWait: day - ready[first], sources };
}

function plan(input, ready, limit, objective) {
  // With a common deadline offset, swapping two out-of-order pallets keeps
  // both trips feasible and preserves total waiting. Thus an optimum can use
  // FIFO groups. Departing when the last pallet is ready minimizes waiting.
  const best = [{ tripCount: 0, palletDays: 0, totalCents: 0 }];
  for (let end = 1; end <= ready.length; end++) {
    // best[end] covers the first 'end' pallets. Try each feasible final load
    // [first, end), accumulating its wait as we extend it backwards.
    const day = ready[end - 1];
    let wait = 0;
    let winner;
    for (let first = end - 1; first >= Math.max(0, end - input.capacity); first--) {
      if (day - ready[first] > limit) break;
      wait += day - ready[first];
      const tripCount = best[first].tripCount + 1;
      const palletDays = best[first].palletDays + wait;
      const totalCents = tripCount * input.tripCents + palletDays * input.holdingCents;
      const candidate = { first, tripCount, palletDays, totalCents };
      if (preferred(candidate, winner, objective)) winner = candidate;
    }
    best.push(winner);
  }

  const loads = [];
  let maxWait = 0;
  for (let end = ready.length; end > 0; end = best[end].first) {
    const load = manifest(ready, best[end].first, end);
    maxWait = Math.max(maxWait, load.maxWait);
    loads.push(load);
  }
  const { tripCount, palletDays, totalCents } = best[ready.length];
  return {
    limit, objective, tripCount, palletDays,
    freightCents: tripCount * input.tripCents,
    holdingCents: palletDays * input.holdingCents,
    totalCents,
    gramsCO2e: tripCount * input.roundTripKm * input.gramsCO2ePerKm,
    maxWait,
    loads: loads.reverse(),
  };
}

/** Compare both objectives over every calendar-day wait limit from 0 to 6. */
export function analyze(scenario) {
  const input = validateScenario(scenario);
  const ready = [];
  input.palletsByDay.forEach((pallets, index) => {
    for (let i = 0; i < pallets; i++) ready.push(index + 1);
  });
  const plans = [];
  for (let limit = 0; limit <= 6; limit++) {
    plans.push(plan(input, ready, limit, "cost"), plan(input, ready, limit, "trips"));
  }
  return { input, totalPallets: ready.length, plans };
}
