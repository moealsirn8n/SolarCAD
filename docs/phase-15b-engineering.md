# SolarCAD 15B.7–15B.9

## Check equipment before editing

In **Equipment**, select **Compare** on up to four modules or four inverters. Choose **Check against drawing** and pick a saved layout. The table uses its saved revision and current roof. A dash indicates an unavailable value. Hiding blocked models filters out placement and connection errors and known limit violations. Check missing inputs even if the limit count is zero.

In **Designer → Project Equipment**, choose a replacement. Review roof fit, then expand **Engineering impact**. Compare capacities, MPPT inputs, strings, voltage window and DC drop. Expand the findings to see what changed. **Apply equipment** uses the previewed layout, preserves individual module assignments and can be undone. **Save** creates a new drawing revision. A model change does not update older snapshots.

## Compare saved results

Open **Project → Design alternatives**. Choose two to four designs and set the comparison baseline. Select a revision in each column, then choose a saved simulation. Changing the baseline keeps each selection with its design.

- Compare annual energy and losses, then switch the monthly table between energy, shade and clipping. Use **Download comparison** for all three tables and the source IDs.
- Numeric zero is a result. A dash indicates missing or inapplicable data. Archived runs and runs from other revisions are excluded. The simulation list covers the latest 100 records per drawing.
- Review differences in methods and inputs. Yield estimates with different weather or loss assumptions need separate interpretation. Wired losses may already contribute to other aggregates.
- **Open analysis** opens the working design. The report link opens the selected revision and simulation.

## Prepare customer documents

Open **Reports**, or use the link in **Designer → Revisions**. Select the saved drawing revision. Technical, materials, energy and commercial documents include its system overview and module ratings. The portfolio remains a current workspace summary. Estimates can be edited against the latest version. Historical estimates remain available on their own drawing revision.

1. Select **Customer proposal**. Optionally include an active estimate and an energy study. An estimate with an energy scenario requires its linked study. If that study is unavailable, select another estimate or omit the price.
2. Add a customer message, local logo and footer. Generate a preview and review the plan, assumptions, currency, units and available results.
3. Choose **Present proposal** and navigate with the arrow keys. Escape returns to the preview. Download Excel for the tables, HTML for the printable document with the plan, or choose Print / PDF.
4. Review all customer-facing text, equipment names and study inputs before sharing. Customer proposals exclude internal cost lines, supplier pricing, markup and estimate notes. Commercial estimates retain these details for internal use.

These workflows reuse SolarCAD's screening and simulation methods. Independent validation and pilot testing remain separate release steps.
