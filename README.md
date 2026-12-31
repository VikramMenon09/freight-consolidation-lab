# Freight Consolidation Lab

**Should a shipper wait for tomorrow’s pallets?** Explore how a departure
deadline changes the bill, the number of trucks and modeled CO₂e on one
route. The browser and command line use the same planner. Every trip can
be traced to the days its pallets became available.

## A week in the lab

The [hypothetical example](examples/week.json) has 30 pallets ready in
daily batches of 6, 4, 5, 0, 5, 9 and 1. A truck holds 10 pallets. It costs
$200 to send it and $22 to hold a pallet for a day. Each trip covers
120 km including the return, at an assumed 850 g CO₂e per vehicle km.

| Dispatch rule | Trips | Pallet-days held | Freight | Holding | Total | kg CO₂e |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Leave on the ready day | 6 | 0 | $1,200 | $0 | $1,200 | 612 |
| Allow two days, lowest cost | 4 | 13 | $800 | $286 | $1,086 | 408 |
| Allow two days, fewest trips | 3 | 25 | $600 | $550 | $1,150 | 306 |

Moving from four trips to three saves $200 in freight but adds $264 in
holding costs. The three-trip plan costs $64 more and produces 102 kg less
modeled CO₂e. All prices, distances, quantities and rates are invented for
this exercise. Actual emissions and delivery times depend on conditions
outside this model.

**Try a sensitivity check.** Keep the two-day limit and choose **Lowest
cost**. Set the holding cost to $16.66, then to $16.67. One cent changes
which plan wins. [Work through the calculation](docs/METHOD.md#when-does-the-choice-change).

## Open the app

Use Node.js 22 or later from this folder. No packages, keys or accounts
are needed to run it.

```sh
npm start
```

Open [the local preview](http://127.0.0.1:4173/). To work offline without
a running server, run `npm run standalone` and open the generated
`freight-consolidation-lab.html`. The builder leaves an existing copy
untouched. Move that file before building again.

1. Enter the daily quantities, including zeroes. On small screens, expand
   **Truck, cost and emissions assumptions** to edit prices or distances.
2. Pick a wait limit from zero to six days and a goal. Changes are measured
   against same-day dispatch. The limit applies to departure, before transit.
3. Open **Trip manifest** to audit the loads or **Daily pallet counts** to
   reconcile the backlog. **Compare all wait limits** lets you jump to
   either plan for any limit.
4. Download all 14 plans as a JSON report or CSV trip ledger. Choose
   **Inputs only** to save a scenario you can run through the command line.

Calculations stay in the browser. Inputs are held in memory until reset or
reload. Keep confidential profiles out of public issues and commits.

## Run the same analysis in a script

```sh
node cli.js examples/week.json > plans.json
node cli.js --csv examples/week.json > trips.csv
node cli.js - < examples/week.json
```

The command also accepts a saved inputs file. Use the CSV columns
`limitDays` and `objective` to select a single plan before summing any
`load` columns. Plan totals repeat on each row. See the
[input limits and report formats](docs/FORMAT.md).

## Verify or contribute

```sh
npm run check
npm test
```

The tests include independent enumeration of possible departure days,
exact cent arithmetic, deadline and capacity checks, tie cases,
zero demand, invalid files, CSV reconciliation and offline build checks.
See the [method and evidence boundary](docs/METHOD.md),
[contributor notes](AGENTS.md), [roadmap](docs/ROADMAP.md) and
[MIT license](LICENSE).
