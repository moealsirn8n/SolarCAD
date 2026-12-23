# SolarCAD Engineering Reliability · Release 1

This release covers the PV input side of the design. It preserves the Classic and Advanced workspaces and the Home, Site, Panels, Structures, Electrical, Annotate, View and Output ribbon tabs. Existing drawings open without rewiring. Preview changes and use Undo or Redo before saving a drawing.

For circuit checks, manufacturer profiles and inverter comparisons, see [Release 2 · Intelligent electrical validation](electrical-validation.md).

## Working in the designer

Open Help and search for the following illustrated guides. Each step has an expandable screenshot taken in a disposable project. These links point to the local testing site.

- [Add a hybrid inverter with 2 / 2 / 1 inputs](http://127.0.0.1:4194/help#pv-inputs) covers Equipment, the PV architecture, independent tracker limits, physical connector order and separate battery fields.
- [Connect remaining panels without losing manual wiring](http://127.0.0.1:4194/help#connections) shows how to select disconnected panels, compare Automatic and Assisted, review changed targets and check the result.
- [Resolve unequal parallel strings manually](http://127.0.0.1:4194/help#manual-mppt) covers Quick connect and reassignment of an existing string.
- [Check inverter inputs and voltage limits](http://127.0.0.1:4194/help#voltage-review) covers manual equipment, the bill of materials and an independent STC check with a missing coefficient.

### Choosing a workflow

| Goal | Control | What changes |
| --- | --- | --- |
| Wire a new layout | Electrical → Strings & MPPTs → Automatic | A preview groups matching modules by orientation. Review the targets and warnings before applying. |
| Keep existing work | Automatic with existing wiring | Connected strings keep their assignments. Unconnected strings retain their membership. |
| Try a different arrangement | Assisted | Set a maximum length or target inverter. To move existing direct assignments, explicitly enable the reassignment preview for all inverters. Routed and combiner connections stay locked. |
| Make one connection | Manual or Electrical engineering → Strings & MPPT | Choose a free port on a compatible tracker. If a conventional parallel string has a different length, use another independent MPPT or rebuild the string. |
| Investigate a shortfall | Select a disconnected or unassigned count in the status bar | The drawing highlights the affected modules. The preview lists limiting factors. Check library alternatives screens candidates before any equipment change. |
| Inspect or correct a rating | Validation → Electrical engineering | Enter missing manual information from a source. Update a pinned model through a reviewed equipment revision. Check the impact before replacing equipment. |

A tracker with two sockets still has a single set of aggregate current limits. A profile of 2 / 2 / 1 has three trackers and five sockets in A1, A2, B1, B2, C1 order. One common connector rating must apply to all ports. A slash-separated list can hold individual values and a question mark for an unknown. Keep the battery, AC charger and PV sections separate when reviewing extracted fields. Confirm every uncertain reading against the document for the exact revision.

### Reading the numbers

- Installed DC is the sum of the nameplate watts of all panels, including model variants. Connected DC counts panels on strings assigned to inverter PV inputs. Disconnected DC counts panels in strings without an inverter. Unassigned DC counts panels outside strings. The last three quantities sum to installed DC.
- Completion is connected watts divided by installed watts. Connected AC sums each inverter with at least one assigned, nonempty string once. The installed and connected ratios each use their corresponding DC and AC totals. A missing denominator leaves the ratio undefined.
- A full connection count does not establish an AC path, electrical suitability or energy production. Treat the SC-Y1 whole-array result as preliminary potential. Check the wiring scope and rerun the SC-Y2 study after changes. Saved studies retain their original basis.
- A conventional string uses summed module Voc and Vmp. Each available thermal correction uses the corresponding coefficient in %/°C and cell temperature relative to 25 °C. A missing Vmp coefficient stays unknown. The program does not substitute the Pmax coefficient.
- Critical and Error findings require correction. Approval, sharing a revision and handover check electrical limits on the server. Save incomplete work as a draft. Warnings identify conditions such as operating-current clipping and mismatched orientation. Recommendations suggest improvements. Passed refers only to checks with sufficient data. Not verified identifies missing evidence.

## Audit regression evidence

The inputs in `tests/fixtures/sc-4475108.json.gz` are the ten synthetic audit drawings from commit `4475108`. The regression suite checks the unpacked SHA-256 digest before using them. The test compares a new plan and an explicitly authorized direct-string reassignment against independent counts, power totals, port occupancy, per-tracker current sums, parallel lengths and voltage calculations. It also checks preservation of the source and reserved circuits.

| Project | Installed panels | Previously connected | Connected after reviewed reassignment | Installed kWp |
| --- | ---: | ---: | ---: | ---: |
| SC-01 | 15 | 15 | 15 | 9.75 |
| SC-02 | 50 | 34 | 50 | 29.75 |
| SC-03 | 79 | 79 | 79 | 49.77 |
| SC-04 | 77 | 77 | 77 | 50.05 |
| SC-05 | 168 | 168 | 168 | 99.96 |
| SC-06 | 159 | 108 | 159 | 100.17 |
| SC-07 | 385 | 385 | 385 | 250.25 |
| SC-08 | 840 | 738 | 840 | 499.80 |
| SC-09 | 1,270 | 1,270 | 1,270 | 800.10 |
| SC-10 | 1,538 | 1,368 | 1,538 | 999.70 |

SC-01 uses 15 × 50.28 V = 754.20 V at STC. A 600 V device is exceeded by 154.20 V with or without temperature data. In the complete fixture the cold Voc is 791.91 V, STC Vmp is 623.70 V, hot Vmp is 533.8872 V and cold Vmp is 663.6168 V. The boundary cases exercise 5, 6, 20 and 21 modules. SC-10 originally had 889.20 kWp connected and 110.50 kWp disconnected. The browser tests compare the original SC-10 and all ten repaired drawings in 11 PDF and 11 Excel downloads.

### Wali Villa, Al Mamzar

Use the four local plan files in a disposable test workspace. The villa case uses coordinates 25.303695, 55.339864 and a calibrated 17-panel main roof plus 37-panel upper roof. For the wiring test a fresh copy has an illustrative three-tracker, five-input profile, 650 W panels and an 18-panel cap. The expected distribution is 17, 13 and a matched pair of 12, giving 54 × 650 W = 35.10 kWp. These are test inputs. Verify the actual inverter, temperatures, module ratings and protection before applying any design. The original villa project and files are outside the fixtures.

### Repeating the checks

Run `npm test` from the repository root. For the Chromium tests use an isolated, running test stack with its own registration and export services. Set `SOLARCAD_WEB_URL` and the matching test mail and API endpoints for that stack. Set `SOLARCAD_VILLA_DIR` to the folder containing the villa PDF and three DWGs. Confirm the villa cases are listed in the log because local file checks are conditional. The browser tests create accounts and drawings, so use a disposable database.

```powershell
npx playwright test corrections\.spec\.ts editor\.spec\.ts optimizer\.spec\.ts outputs\.spec\.ts project-equipment\.spec\.ts projects\.spec\.ts reports\.spec\.ts ribbon\.spec\.ts scan-import\.spec\.ts sizing\.spec\.ts sld\.spec\.ts wiring\.spec\.ts workflows\.spec\.ts reliability\.spec\.ts learn\.spec\.ts --workers=2
npx playwright test studio7.spec.ts -g 'rotate building|move a building|wall|37 of 54|villa|turn one building' --workers=1
```

The baseline OCR test also checks detection of the off-grid label. The catalog browser example explicitly enters two trackers with one socket each. The villa browser example adds the independent wiring, undo, redo, save and reopen sequence.

## Limits of this release

- Assignment is a bounded search. A partial result means no complete arrangement was found within the tested choices. It does not prove that no other solution exists. Distance uses panel and inverter geometry. Shade comparison uses a selected sun position, not annual loss.
- A drawing still has a primary inverter model, with tracker-specific information. Legacy layouts with undocumented counts have provisional positions until verified. Confirm physical inputs, per-port limits and manufacturer restrictions before engineering issue.
- Optimizer profiles can record documented series length, string power and unequal-length permissions. Regulated output and vendor-specific combinations require separate verification. Automatic assignment is withheld for these systems. For examples of model-specific documentation, see [SMA input requirements](https://manuals.sma.de/STPxx3SE40/en-US/14468852619.html) and the [SolarEdge installation guide](https://knowledge-center.solaredge.com/sites/kc/files/se_hd_wave_inverter_installation_guide.pdf#page=18).
- A connected combiner is checked on its actual strings. DC schedule items without an explicit circuit path are conservatively checked against all connected conventional strings. Confirm the actual circuit before acting on a schedule warning. Full device path tracing and authority compliance are outside this release.
