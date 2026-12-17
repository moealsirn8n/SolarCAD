# 15C · Engineering verification record

**Preliminary engineering only.** A workflow approval identifies a saved drawing. It does not authorize procurement, construction or grid connection. Independent professional sign-off is outstanding.

## Reproduction

Run `npm test -- --exclude ".local/**"` and `npm run test:foundation` from a configured checkout. The numerical checks in [phase15c.mjs](../tests/unit/phase15c.mjs) use fixed hand calculations independent of the application functions. The signed download check in [exports.mjs](../tests/integration/exports.mjs) opens the generated workbook inside the disposable exporter. No real project is needed.

## Synthetic reference A

Twenty 400 W modules form two equal ten-module strings on separate physical inputs of MPPT 1. Assume 50 V Voc, 40 V Vmp, 10 A Imp and 11 A Isc. The reference cell temperature is 25 °C. Use an absolute numerical tolerance of 0.000001 in each stated unit before presentation rounding. Identifiers, status, counts, wire endpoints and order must match exactly.

| Check | Independently calculated reference | Recorded result |
| --- | --- | --- |
| Cold voltage at −5 °C | 500 V × 1.075 = 537.5 V Voc and 400 V × 1.09 = 436 V Vmp | Pass |
| Hot voltage at 65 °C | 400 V × 0.88 = 352 V Vmp. Removing the coefficient must produce an unknown value | Pass |
| Parallel input | 8 kWp, 20 A Imp and 22 A Isc. Equal limits pass. Reducing the Isc limit to 21.99 A raises a finding | Pass |
| Corrected conductor | 30 A × 0.8 = 24 A. At 70 °C use 4 Ω/km × 1.2 × 0.050 km × 10 A = 2.4 V per loop, 0.6% of 400 V | Pass |
| Schedule | Two 25 m routes with equal returns give 100 m of DC conductor | Pass |
| Balanced AC | 8,000 W divided by 400 V and √3 at unity power factor gives 11.547005 A | Pass |
| SLD and report | Two feeds terminate at INV-1 on MPPT 1 ports 1 and 2. The string report and cable schedule must agree | Pass |
| Annual simulation | Flat, diffuse only, 4 kWh/m² daily in 2026. 8 × 1,460 × 0.96 × 0.9 = 10,091.52 kWh DC. At 95% efficiency expect 9,586.944 kWh AC | Pass in both models, including monthly totals and zero-load export |

The simulation assumes 35 °C cells, −0.4%/°C power coefficient, 10% other losses, no clipping, storage or wiring loss. The temperature factor uses the [PVPMC reference convention](https://pvpmc.sandia.gov/modeling-guide/2-dc-module-iv/point-value-models/pvwatts/). This idealized test checks energy accounting. The separate [pvlib reference case](../tests/unit/solar-cases.mjs) recorded 870.661 kWh against 870.694 kWh with 0.403% maximum monthly deviation. Acceptance limits are 1% annually and 2.5% monthly.

## Synthetic reference B

Save a 24-module layout with four six-module strings, two combiner modes and column numbering starting at QA-010. The first circuit must list QA-010, QA-013, QA-016, QA-019, QA-022 and QA-025 in connection order. With reference ratings of 49 V and 500 W per module expect 294 V Voc and 3 kWp per string. Inspect the saved v1 workbook, vector sheet and DXF after saving v2. Earlier schedules and DXF regenerated labels from array order. The fix uses the saved drawing labels. Preliminary output markings remain separate from the workflow status.

## Independent review still required

Supply the reviewer with the frozen design, input sources, exported package and these checks. Record reviewer, qualification, date, design revision, applicable jurisdiction, deviations, resolved findings and decision before relying on results. No field measurements, construction tolerances, equipment certification, protection coordination or structural validation are inferred from the tests.
