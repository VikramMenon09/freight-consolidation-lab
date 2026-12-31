# Dispatch method

## Question and evidence

For one route with known pallet availability, how does the latest allowed
departure change the minimum operating bill and the fewest feasible trips?

The US EPA SmartWay brief
[Less-than-Truckload Freight Consolidation for Logistics and Shipper Companies](https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=P1013TRY.TXT)
(EPA-420-F-21-045, December 2021, consulted December 30, 2026) describes
combining smaller shipments and calls attention to customer windows,
handling requirements and rates. It motivates the question. EPA's
[reuse notice](https://www.epa.gov/web-policies-and-procedures/epa-disclaimers)
allows for different conditions on individual documents. This project
links to the brief for context and redistributes no agency material.

All inputs in [week.json](../examples/week.json) and the tests are original
hypothetical assumptions. The example has seven relative days, no geographic
coverage, no observation timestamp and no missing days. A zero is a known
zero. No tariff, emissions factor, savings estimate, case study value or
operating record was imported. The program makes no network requests for data.

## Boundaries

- All pallets have the same size, route and wait limit. Each is ready
  before departures on its listed day. Quantities may split between
  trucks, but each pallet stays whole. The planner knows the full horizon.
- A pallet ready on day `r` can leave on any day from `r` through the
  earlier of `r + limit` and the final day. Empty days count. All pallets
  ship once. There are as many identical trucks as needed each day.
- One truck incurs one fixed round-trip fee regardless of payload. Each
  pallet held overnight incurs one daily holding charge. No discounts,
  late fees, returns revenue, lost sales or routing decisions are modeled.
- Each truck travels the same round-trip distance. The factor is grams
  of CO₂e per **vehicle** kilometer, including the return leg. The model
  ignores payload effects, warehouse energy and changes to other freight.
  Results are scenario comparisons, with no claim of measured or avoided
  emissions, life-cycle impact, transit time or on-time delivery.

## Exact calculation

For each trip, let its departure be `d`. A pallet ready on day `r` waits
`d - r` days. Sum these waits over all loaded pallets to get `W` pallet-days.
This is also the sum of the pallets still waiting at the end of each day.
For `T` trips the calculations are

```
freight cents = T × tripCents
holding cents = W × holdingCents
total cents   = freight cents + holding cents
CO₂e grams    = T × roundTripKm × gramsCO2ePerKm
```

**Lowest cost** minimizes total cents, then trips, then pallet-days.
**Fewest trips** minimizes trips, then pallet-days. A remaining tie favors
the fuller last truck, then the fuller next-to-last truck, continuing
backwards. The upper bounds of 2,800 pallets, 2,800 trips and 16,800
pallet-days keep the integer arithmetic safely within JavaScript's exact
range. The interface converts cents to dollars and grams to kilograms.

### Why the planner can group consecutive pallets

Order pallets by ready day. Suppose a later-ready pallet leaves before
an earlier-ready pallet. Exchange those two pallets. Both are ready for
their new departures. The earlier pallet leaves sooner, and the later
pallet inherits a departure that already met the earlier deadline. With
the same wait limit for every pallet, both remain feasible. Total waiting
and trip sizes stay unchanged. Repeating the exchange gives a plan in
first-in, first-out order.

For each group, moving the trip to the day its last pallet is ready
minimizes wait without adding trips. This works because daily truck
availability is unlimited. For each prefix of `i` pallets, the planner
tries every final group of up to `capacity` pallets whose first and last
ready days fit the wait limit. It adds that trip to the best solution
for the preceding prefix and keeps the best candidate under the selected
ordering. Starting with the empty prefix, these comparisons cover an
optimum for each objective. Saved group boundaries recover every load.

With `N` pallets and capacity `C`, each plan takes `O(N × C)` time and
`O(N)` storage. The test suite independently assigns small sets of pallets
to feasible days without the ordering restriction and checks the optima.

## When does the choice change?

For the two-day limit in the example, the lowest-cost plan ships 6, 9, 5
and 10 pallets on days 1, 3, 5 and 7. Four pallets wait from day 2 to day 3
and nine from day 6 to day 7. That is 13 pallet-days. Three full trucks
instead leave on days 2, 5 and 7, with waits of `6 × 1 + 5 × 2 + 9 × 1 = 25`
pallet-days. Each truck accounts for `120 × 850 = 102,000` g CO₂e.

The three-trip plan adds 12 pallet-days and saves one $200 trip. These
two plans tie at a holding rate of $200 / 12 per pallet-day. At $16.66,
the extra holding costs $199.92 and three trips win by $0.08. At $16.67,
it costs $200.04 and four trips win by $0.04. The planner checks all
feasible groupings again at each price. This threshold is specific to
the supplied schedule, capacity, trip fee and wait limit.
