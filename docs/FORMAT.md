# Scenario and report formats

The [example file](../examples/week.json) is the input contract. Each
scenario is a hypothetical, complete sequence of consecutive calendar
days. Use UTF-8 JSON up to 65,536 bytes. Each required key appears once.
The command rejects extra keys, duplicate keys including escaped forms,
missing values, decimal or exponent tokens, and out-of-range integers.
An error goes to standard error with a nonzero exit and no partial report.

| Field | Accepted values | Meaning |
| --- | --- | --- |
| `schemaVersion` | 1 | Input format version |
| `palletsByDay` | 1–28 integers, each 0–100 | Pallets ready on each day from day 1. Include every zero. |
| `capacity` | 1–100 | Pallets per truck |
| `tripCents` | 0–10,000,000 | USD cents per round trip |
| `holdingCents` | 0–1,000,000 | USD cents per pallet per day of waiting |
| `roundTripKm` | 1–10,000 | Vehicle kilometers per round trip |
| `gramsCO2ePerKm` | 0–10,000 | Grams CO₂e per vehicle kilometer |

The browser accepts USD with up to two decimal places. It converts
dollars to integer cents before computing. **Inputs only** downloads the
seven fields above. The CLI accepts a path or `-` for standard input.
Use a path such as `./-sample.json` if the filename starts with a dash.

## JSON report

Reports include tool and format versions, the hypothetical data label,
units, normalized `input`, `totalPallets` and `plans`. Extract `input` to
repeat a report. A complete report is rejected as an input file. No wall
clock, selected tab or user-specific path enters the calculation.

For each wait `limit` from 0 through 6, the `cost` plan precedes `trips`.
Each has trip count, pallet-days, freight, holding and total cents,
grams CO₂e, longest wait and the ordered `loads`. A load has its departure
`day`, `pallets`, `palletDays`, `maxWait` and `sources`. Each source records
its ready `day` and pallet count. Days start at one. Empty plans have an
empty load list and zero totals. [See the equations](METHOD.md).

## CSV ledger

Rows end in CRLF. Read the file with a CSV parser before decoding
`palletsByDay` and `sources` as JSON arrays. Columns include the scenario,
version, units in names, and hypothetical origin. One `trip` row represents
one dispatch. Trip numbers restart at one for each alternative.

Filter to a single `limitDays` and `objective`. Sum `loadTotalCents` and
`loadGramsCO2e` across its rows. Each sum should equal the corresponding
`plan` total, which is repeated on **every** row of that alternative.
Count only `rowType=trip`. For zero demand each alternative has one
`empty_plan` row with trip number and departure day zero as placeholders,
zero charges and an empty source list.
