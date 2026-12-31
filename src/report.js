import { analyze } from "./model.js";
import { VERSION } from "./version.js";

// Derive the ledger from the validated snapshot on every export. No displayed
// selections, previously calculated plans or rounded values enter the report.
function scenarioReport(input) {
  return {
    schemaVersion: 1,
    tool: "freight-consolidation-lab",
    version: VERSION,
    dataOrigin: "hypothetical",
    disclaimer: "Hypothetical scenario only. Costs and emissions are modeled estimates.",
    units: {
      currency: "USD",
      money: "USD cents",
      tripCents: "USD cents per round trip",
      holdingCents: "USD cents per pallet per calendar day of waiting",
      capacity: "pallets per trip",
      palletsByDay: "pallets ready on each consecutive calendar day starting at day 1",
      day: "calendar day starting at 1",
      limit: "calendar days",
      maxWait: "calendar days",
      palletDays: "pallet-days of waiting",
      roundTripKm: "kilometers per round trip",
      gramsCO2ePerKm: "grams CO2e per vehicle-kilometer",
      gramsCO2e: "grams CO2e",
    },
    ...analyze(input),
  };
}

export function reportJSON(input) {
  return JSON.stringify(scenarioReport(input), null, 2) + "\n";
}

function csvCell(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

export function reportCSV(input) {
  const report = scenarioReport(input);
  const scenario = report.input;
  const lines = [[
    "reportSchemaVersion", "tool", "version", "dataOrigin", "disclaimer", "currency",
    "schemaVersion", "palletsByDay", "capacityPallets", "tripCents", "holdingCentsPerPalletDay",
    "roundTripKm", "gramsCO2ePerKm", "totalPallets",
    "limitDays", "objective", "planTrips", "planPalletDays", "planFreightCents", "planHoldingCents",
    "planTotalCents", "planGramsCO2e", "planMaxWaitDays",
    "rowType", "tripNumber", "departureDay", "loadPallets", "loadPalletDays", "loadMaxWaitDays",
    "loadFreightCents", "loadHoldingCents", "loadTotalCents", "loadGramsCO2e", "sources",
  ].join(",")];
  const metadata = [
    report.schemaVersion, report.tool, report.version, report.dataOrigin, report.disclaimer, report.units.currency,
    scenario.schemaVersion, JSON.stringify(scenario.palletsByDay), scenario.capacity, scenario.tripCents,
    scenario.holdingCents, scenario.roundTripKm, scenario.gramsCO2ePerKm, report.totalPallets,
  ].map(csvCell).join(",");

  for (const plan of report.plans) {
    // Plan totals repeat across loads. Sum only the load columns within one
    // (limitDays, objective) pair. A sentinel preserves each empty alternative.
    const prefix = [
      metadata, plan.limit, plan.objective, plan.tripCount, plan.palletDays, plan.freightCents,
      plan.holdingCents, plan.totalCents, plan.gramsCO2e, plan.maxWait,
    ].join(",");
    if (!plan.loads.length) {
      lines.push([prefix, "empty_plan", 0, 0, 0, 0, 0, 0, 0, 0, 0, "[]"].join(","));
    }
    for (const [index, load] of plan.loads.entries()) {
      const holding = load.palletDays * scenario.holdingCents;
      lines.push([
        prefix, "trip", index + 1, load.day, load.pallets, load.palletDays, load.maxWait,
        scenario.tripCents, holding, scenario.tripCents + holding, scenario.roundTripKm * scenario.gramsCO2ePerKm,
        csvCell(JSON.stringify(load.sources)),
      ].join(","));
    }
  }
  return lines.join("\r\n") + "\r\n";
}
