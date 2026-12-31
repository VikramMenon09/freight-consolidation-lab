import { validateScenario } from "./model.js";

export const EXAMPLE = {
  schemaVersion: 1,
  palletsByDay: [6, 4, 5, 0, 5, 9, 1],
  capacity: 10,
  tripCents: 20000,
  holdingCents: 2200,
  roundTripKm: 120,
  gramsCO2ePerKm: 850,
};

export function formValues(scenario) {
  const { palletsByDay, capacity, tripCents, holdingCents, roundTripKm, gramsCO2ePerKm } = validateScenario(scenario);
  return {
    palletsByDay: palletsByDay.join(", "),
    capacity: String(capacity),
    tripCents: (tripCents / 100).toFixed(2),
    holdingCents: (holdingCents / 100).toFixed(2),
    roundTripKm: String(roundTripKm),
    gramsCO2ePerKm: String(gramsCO2ePerKm),
  };
}

function invalid(field, message) {
  throw Object.assign(new TypeError(message), { field });
}

export function readInputs(values) {
  function whole(field, label, min, max, raw = values[field]) {
    const value = raw.trim();
    if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
      invalid(field, `${label} needs a whole number from ${min} to ${max}.`);
    }
    return Number(value);
  }

  function cents(field, label, maxUSD) {
    const value = values[field].trim();
    const [dollars, fraction = ""] = value.split(".");
    const result = Number(dollars) * 100 + Number(fraction.padEnd(2, "0"));
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value) || result > maxUSD * 100) {
      invalid(field, `${label} must be $0 to $${maxUSD}, with up to two decimal places.`);
    }
    return result;
  }

  const days = values.palletsByDay.split(",");
  if (days.length > 28) invalid("palletsByDay", "Enter at most 28 consecutive days.");
  return validateScenario({
    schemaVersion: 1,
    palletsByDay: days.map((value, i) => whole("palletsByDay", `Day ${i + 1}`, 0, 100, value)),
    capacity: whole("capacity", "Truck capacity", 1, 100),
    roundTripKm: whole("roundTripKm", "Round trip", 1, 10000),
    tripCents: cents("tripCents", "Trip cost", 100000),
    holdingCents: cents("holdingCents", "Holding cost", 10000),
    gramsCO2ePerKm: whole("gramsCO2ePerKm", "Truck emissions", 0, 10000),
  });
}
