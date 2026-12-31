import { analyze } from "./model.js";
import { EXAMPLE, formValues, readInputs } from "./inputs.js";
import { reportCSV, reportJSON } from "./report.js";
import { VERSION } from "./version.js";

const byId = id => document.getElementById(id);
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usd = cents => currency.format(cents / 100).replace(/\.00$/, "");
const kg = grams => (grams / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });
const count = (n, unit) => `${n.toLocaleString("en-US")} ${unit}${n === 1 ? "" : "s"}`;
const fields = Object.keys(formValues(EXAMPLE));
const selected = name => document.querySelector(`input[name="${name}"]:checked`).value;
const radio = (name, value) => document.querySelector(`input[name="${name}"][value="${value}"]`);

function metric(label, value, original, format) {
  const difference = Math.abs(value - original);
  const change = value < original ? "less" : "more";
  const note = difference ? `${format(difference)} ${label === "Trips" && value < original ? "fewer" : change}` : "No change";
  return `<div><h3>${label}</h3><strong>${format(value)}</strong>
    <span class="${value < original ? "less" : value > original ? "more" : ""}">${note}</span></div>`;
}

function drawChart(ready, loads) {
  const sent = ready.map(() => 0);
  const trips = ready.map(() => 0);
  for (const load of loads) {
    sent[load.day - 1] += load.pallets;
    trips[load.day - 1]++;
  }
  let waiting = 0;
  byId("daily").innerHTML = ready.map((n, i) => {
    waiting += n - sent[i];
    return `<tr><th scope="row">${i + 1}</th><td>${n}</td><td>${sent[i]}</td>
      <td>${waiting}</td><td>${trips[i]}</td></tr>`;
  }).join("");
  const peak = Math.max(1, ...ready, ...sent);
  const graph = byId("chart");
  graph.classList.toggle("dense", ready.length > 10);
  graph.classList.toggle("compact", ready.length > 16);
  graph.classList.toggle("many", peak >= 100 || ready.length > 8);
  // A common scale for all days. The accessible text also describes zero-height bars.
  graph.innerHTML = ready.map((n, i) => {
    const description = `Day ${i + 1}, ${n} ready, ${sent[i]} shipped`;
    const bars = [n, sent[i]].map(v =>
      `<i style="height:${100 * v / peak}%"><span>${v || ""}</span></i>`).join("");
    return `<div class="day" title="${description}">
      <span class="sr">${description}</span><div aria-hidden="true">${bars}</div>
      <span aria-hidden="true">${i + 1}</span></div>`;
  }).join("");
}

function explain(cost, trips, total) {
  if (!total) return "No pallets are ready. All plans have zero trips, cost and emissions.";
  if (cost.limit === 0) return "Every pallet ships on its ready day. Increase the wait limit to try combining loads.";
  if (trips.tripCount === cost.tripCount) {
    return "Both goals give the same plan at this wait limit.";
  }
  const saved = cost.tripCount - trips.tripCount;
  const emissions = cost.gramsCO2e - trips.gramsCO2e;
  const effect = emissions ? `cuts ${kg(emissions)} kg CO₂e` : "leaves emissions unchanged";
  const reduction = saved === 1 ? "one fewer trip" : `${saved} fewer trips`;
  return `Combining loads for ${reduction} adds ${usd(trips.totalCents - cost.totalCents)} to the lowest cost and ${effect}.`;
}

function showTrips(plan, input, total) {
  byId("manifest-info").textContent = `${count(plan.tripCount, "trip")} · ${count(total, "pallet")}`;
  byId("manifest").innerHTML = plan.loads.map((load, i) => {
    const sources = load.sources.map(s => `Day ${s.day} × ${s.pallets}`).join(", ");
    const price = input.tripCents + load.palletDays * input.holdingCents;
    return `<tr><th scope="row">${i + 1}</th><td>Day ${load.day}</td><td>${load.pallets}</td>
      <td>${sources}</td><td>${count(load.maxWait, "day")}</td><td>${load.palletDays}</td>
      <td>${usd(price)}</td><td>${kg(input.roundTripKm * input.gramsCO2ePerKm)}</td></tr>`;
  }).join("") || '<tr><td colspan="8">No trips needed.</td></tr>';
}

function showChoices(plans, active) {
  function link(plan, text) {
    const goal = plan.objective === "cost" ? "lowest cost" : "fewest trips";
    return `<button type="button" class="link" data-limit="${plan.limit}" data-goal="${plan.objective}"
      aria-label="View ${goal} at ${count(plan.limit, "day")}, ${text}" aria-pressed="${plan === active}">${text}</button>`;
  }
  byId("compare").innerHTML = plans.filter(p => p.objective === "cost").map(cost => {
    const trips = plans.find(p => p.objective === "trips" && p.limit === cost.limit);
    return `<tr><th scope="row">${count(cost.limit, "day")}</th>
      <td>${link(cost, usd(cost.totalCents))}</td><td>${cost.tripCount}</td>
      <td>${link(trips, String(trips.tripCount))}</td><td>${usd(trips.totalCents)}</td>
      <td>${usd(trips.totalCents - cost.totalCents)}</td></tr>`;
  }).join("");
}

// Render only model numbers, controlled labels and formatters as markup.
// Input strings never enter a markup sink or a download without validation.
function render({ plans, input, totalPallets }) {
  const [cost, trips] = plans.filter(p => p.limit === Number(selected("limit")));
  const plan = selected("goal") === "cost" ? cost : trips;
  const base = plans[0];
  byId("metrics").innerHTML =
    metric("Total cost", plan.totalCents, base.totalCents, usd) +
    metric("Trips", plan.tripCount, base.tripCount, n => n.toLocaleString("en-US")) +
    metric("kg CO₂e", plan.gramsCO2e, base.gramsCO2e, kg);
  const longest = Math.max(usd(plan.totalCents).length, kg(plan.gramsCO2e).length,
    usd(Math.abs(base.totalCents - plan.totalCents)).length, kg(base.gramsCO2e - plan.gramsCO2e).length);
  byId("metrics").classList.toggle("long", longest > 6);
  byId("metrics").classList.toggle("very-long", longest > 10);
  drawChart(input.palletsByDay, plan.loads);
  byId("trade").textContent = explain(cost, trips, totalPallets);
  byId("parts").textContent = `${usd(plan.freightCents)} freight + ${usd(plan.holdingCents)} holding · ${count(plan.palletDays, "pallet-day")} of waiting · Longest wait of ${count(plan.maxWait, "day")}`;
  showTrips(plan, input, totalPallets);
  showChoices(plans, plan);
  return plan;
}

// Paint the results immediately, but wait for a pause in typing before
// announcing a new result. Never announce a previously valid draft.
let announcementTimer;
function refresh() {
  clearTimeout(announcementTimer);
  for (const field of fields) byId(field).removeAttribute("aria-invalid");
  const values = Object.fromEntries(fields.map(field => [field, byId(field).value]));
  let input;
  try {
    input = readInputs(values);
  } catch (error) {
    if (!fields.includes(error.field)) throw error;
    if (error.field !== "palletsByDay") byId("assumptions").open = true;
    byId(error.field).setAttribute("aria-invalid", "true");
    byId("announcement").textContent = "";
    byId("error").textContent = error.message;
    byId("invalid").hidden = false;
    byId("output").hidden = byId("audit").hidden = true;
    return;
  }
  byId("error").textContent = "";
  byId("invalid").hidden = true;
  byId("output").hidden = byId("audit").hidden = false;
  const plan = render(analyze(input));
  const summary = `${usd(plan.totalCents)} total, ${count(plan.tripCount, "trip")}, ${kg(plan.gramsCO2e)} kg CO₂e.`;
  announcementTimer = setTimeout(() => {
    if (byId("announcement").textContent !== summary) byId("announcement").textContent = summary;
  }, 500);
  return input;
}

function reset() {
  for (const [id, value] of Object.entries(formValues(EXAMPLE))) byId(id).value = value;
  radio("limit", "2").checked = radio("goal", "cost").checked = true;
  refresh();
}

function download(kind) {
  const input = refresh();
  if (!input) return;
  const csv = kind === "csv";
  const contents = csv ? reportCSV(input) : kind === "json" ? reportJSON(input) : JSON.stringify(input, null, 2) + "\n";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([contents], { type: csv ? "text/csv;charset=utf-8" : "application/json" }));
  link.download = `hypothetical-${kind === "scenario" ? "inputs" : "freight-plans"}.${csv ? "csv" : "json"}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

byId("limits").innerHTML = Array.from({ length: 7 }, (_, i) =>
  `<label><input type="radio" name="limit" value="${i}"><span>${i}</span></label>`).join("");
byId("version").textContent = "v" + VERSION;
for (const field of fields) byId(field).setAttribute("aria-errormessage", "error");
const narrow = matchMedia("(max-width: 850px)");
byId("assumptions").open = !narrow.matches;
narrow.addEventListener("change", () => {
  if (!narrow.matches) byId("assumptions").open = true;
});
byId("reset").addEventListener("click", reset);
byId("lab").addEventListener("input", refresh);
byId("compare").addEventListener("click", event => {
  const target = event.target.closest("button");
  if (!target) return;
  const goal = radio("goal", target.dataset.goal);
  goal.checked = radio("limit", target.dataset.limit).checked = true;
  refresh();
  goal.focus({ preventScroll: true });
  byId("limits").scrollIntoView({ block: "center" });
});
for (const kind of ["csv", "json", "scenario"]) byId(kind).addEventListener("click", () => download(kind));
reset();
byId("lab").hidden = false;
