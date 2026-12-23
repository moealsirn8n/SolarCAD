# Release 2 · Intelligent electrical validation

Open **Electrical → Validation center** from the Classic or Advanced ribbon. The existing **Validation** tab opens the same view. Use **Checks** to review layout and electrical findings together, filter by severity and see the calculation, source or suggested correction. Use **Highlight** to select the affected modules. Saving an incomplete draft is still possible. A blocking finding prevents engineering issue.

## Two illustrated workflows

- [Trace a string to its AC destination](http://127.0.0.1:4194/help#trace-circuits) covers selecting a destination, following a circuit, assigning an isolator and locating a violation.
- [Compare inverters before changing equipment](http://127.0.0.1:4194/help#find-inverter) covers comparing revisions, checking limits and previewing a replacement.

The same guides are available through Help in the designer. Both use disposable training drawings. Use **Undo** or **Redo** for edits and **Save drawing** to retain the result.

## Trace circuits

Choose **Electrical → Trace circuits**. Select a string, expand **Module order** to locate individual modules, then follow the DC input, any combiner output, physical connector, inverter and actual AC board links. A combined bus carries the participating strings together. Separate combiner outputs remain independent. **Show on drawing** selects the string. **Edit connection** opens the engineering controls for that string. Change board links in **Electrical Design**.

| Display | Meaning |
| --- | --- |
| At PV inputs | DC nameplate watts of the strings assigned to inverter inputs, in kWp. |
| Traced to the selected board | DC nameplate watts whose recorded connections reach the target board, in kWp. The count includes each string once. |
| Linked | The path reaches the selected board. Check each component rating separately. |
| Open | The path stops before the selected destination. Use **Open paths only** to narrow the list. |
| Review to Main DB | The default review checks for missing links without changing old drawings. |
| Solar DB, Meter DB or Main DB | Explicitly require that board role as the design destination. Incomplete strings, unassigned panels and missing paths to that role block issue. |

For example, 15 modules at 650 W give 9.75 kWp at the inverter. If the meter link is missing, the same drawing can show 0 kWp traced to Main DB. Energy simulation and installed capacity remain separate. The trace ends at the recorded boards and cannot establish utility connection, continuity on site or authority approval.

### Devices and limits

Use **Devices on circuits** to assign a scheduled device to its actual circuit. Use a separate row per branch. For general protection equipment, set its AC or DC circuit type in **Electrical engineering**. Select a device in the path to edit its schedule entry. Unassigned DC devices retain the conservative plant screening. If rewiring removes a circuit, explicitly repair the broken link. The app preserves the schedule entry.

- Compare each applicable STC and cold open-circuit voltage separately. A 600 V isolator on 15 modules at 50.28 V has a 154.20 V STC excess, even before the cold check.
- DC circuit Isc sums the participating parallel branches. AC branch demand uses the connected inverter count, project voltage, power factor and balanced phase basis. Check the project assumptions and equipment sources. This is preliminary screening. Protection coordination, derating and jurisdictional compliance require separate engineering review.
- The Excel **Circuit paths** sheet lists each string once with its ordered route and device assignments. **Summary** and the PDF footer show the DC nameplate capacity reaching the selected destination.

## Find inverter

**Electrical → Find inverter** compares active equipment revisions with the selected drawing. The planner tests compatible placements of the available modules while retaining existing connections. It ranks candidates by blocking checks, connectable DC watts, missing information and quantity. Open **Checks and limits** for details. **Preview** opens the selected revision in Project Equipment. **Apply equipment** changes the primary profile only. Use **Strings & MPPTs** to preview wiring separately.

The simulation keeps the existing inverter count. On a drawing with none, it checks the minimum count by permitted PV power and DC/AC ratio and up to three additional units, capped at 50. These are estimates. It does not place equipment. One primary inverter profile applies to the drawing. Search is bounded and a partial match does not prove a complete solution impossible. Check battery compatibility independently.

## Manufacturer and optimizer evidence

In the equipment library, open the inverter's **Manufacturer restrictions and optimizer rules**. Use the exact revision and design document. Optional fields include the parallel string limit, kWp per tracker, total inverter PV Isc, matching orientation requirement, AC phase and voltage range. Keep unpublished values blank. For examples of model-specific evidence see [SMA input requirements](https://manuals.sma.de/STPxx3SE40/en-US/14468852619.html) and the [SolarEdge installation guide](https://knowledge-center.solaredge.com/sites/kc/files/se_hd_wave_inverter_installation_guide.pdf#page=18). Their specifications do not apply universally.

For a documented optimizer system choose **Optimizer** as the PV architecture. Record the approved optimizer manufacturer and model, the document, module input limits and string limits. Enter an exact number of modules per optimizer only if fixed by the documented configuration. The grouping check keeps each device within one string. On **Trace circuits**, compare required and scheduled quantities. **Add to schedule** opens an optimizer entry. Choose the matching library revision, confirm quantity and save the device. A missing document or an unknown grouping remains unverified.

The schedule records equipment quantities. It does not assign physical optimizer serial numbers to modules. Use Manual for these designs. Raw module sums cannot verify regulated string outputs. Confirm actual connections, regulated output and model-specific combinations in the manufacturer’s design process. No automatic string assignment or inverter recommendation is made for these systems.

## Regression reference

Run `npm test` for the baseline, Release 1 and circuit checks. The browser suites in `tests/browser/reliability.spec.ts`, `scan-import.spec.ts`, `ribbon.spec.ts` and `learn.spec.ts` exercise the designer and exports on an isolated test stack. See [Release 1](engineering-reliability.md) for fixture setup.

The Al Mamzar villa exercise uses a disposable drawing with 17 main-roof and 37 upper-roof panels. At 650 W each this is 35.10 kWp. The conventional 33 kW training profile uses 17, 13, 12 and 12 modules. A separate test adds example meter and main boards. Another copy uses an explicitly synthetic optimizer profile to exercise inventory, undo, redo and saved connections. None of those examples specifies the as-built inverter, optimizer grouping, stringing or AC board arrangement.
