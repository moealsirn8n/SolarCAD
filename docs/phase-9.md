# Phase 9 · 3D, shading and analysis

## Inspect the site

Open **3D** in the designer or **3D site and shading** in Project Engineering. Drag to orbit, right-drag to pan and use the wheel to zoom. Switch between perspective and orthographic views. **Fit site** restores the camera. WebGL 2 is required for the 3D component, which loads when opened.

Select a panel on the plan and open **3D** to inspect its original ID, normal, height and four corners. A click in the scene also selects it for the plan. Use the object list to reach obscured objects. Edit a mounting frame's tilt or azimuth, a roof face's slope or the height of an obstacle in the inspector. These are live drawing changes with undo, redo and the existing save controls. Draw and remove site features in 2D Layout.

The model converts drawing centimetres to metres, with positive X right, Y toward the top of the plan and Z upward. The deck is the elevation datum. Roof height is the low edge elevation. The highest face at the panel center supplies the support surface. Frame tilt and facing direction take precedence over the face. Physical module lengths are preserved under rotation about the plan center. Consequently projected corners on a slope can differ from the 2D placement envelope. The framing is illustrative. Assumed clearance is 0.15 m, 0.7 m for ground mounts and 2.4 m for carports.

## Study shadows

Check the project coordinates and IANA time zone. The designer uses example coordinates near Dubai if the drawing has no geolocated site. Adjust the date and local time, choose **Play day**, and use **Shade map** to inspect individual modules. The teal arrow shows north. The 3D controls and Analysis share the obstacle toggle. Switching off obstacles also excludes parapets. Rows and roof faces continue to cast shadows.

The [NOAA fractional-year approximation](https://www.gml.noaa.gov/grad/solcalc/solareqns.PDF) supplies sun direction with the local civil offset for the selected date. Direct-beam visibility uses projected polygon tests and forward ray-plane intersections. Each module uses 25 sample points in the inspector and nine in the annual calculation. The rendered shadow map is a visual aid and can differ at edges. A 3 m vertical object under a 45° sun due east casts a 3 m westward shadow in the analytic test.

## Compare production

1. Save the drawing. Go to **Analysis**. Confirm the year, coordinates, time zone, AC capacity, conversion efficiency, other losses, power coefficient and ground reflectance. The AC limit starts from the inverter count and profile where available. The fallback is an editable 10 kW example.
2. Replace the synthetic weather before interpreting a real site. **CSV template** exports the current table. Enter January through December in order, with the month number, daily global horizontal irradiation in kWh/m²/day, diffuse percentage and representative daytime cell temperature in °C. Import the file and identify its source. Monthly values can be edited individually.
3. Name the case and choose **Run simulation**. Review production, clipping, specific yield, performance ratio and direct shading losses. Run again with **Include obstacles and parapets** off to isolate the effect of those features. The chart compares monthly AC production. Choose a saved case to see its assumptions or reuse the inputs. Rename, archive or restore the case without changing its computed data. JSON and CSV exports are available.
4. In the layout planner generate options A and B, then click **Compare annual yield**. Both alternatives include existing modules and use the same current study profile. The annual kWh comparison does not install either layout.

## Scope and validation

SC-Y1 samples hourly midpoints on the 15th of each month and multiplies by days in that month. It distributes daily horizontal energy in proportion to positive solar elevation sine. Direct shading reduces only the beam component. Sky diffuse and reflected irradiance use [isotropic transposition](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.irradiance.get_total_irradiance.html). A [PVWatts-style DC temperature correction](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.pvsystem.pvwatts_dc.html) uses entered cell temperature, then applies lumped losses and constant inverter efficiency. The summed output is capped at the specified whole-array AC limit. Performance ratio uses unshaded, capacity-weighted plane-of-array irradiation. All placed panels are included regardless of wiring status.

This is a preliminary comparison with no measured site weather feed, terrain horizon, string mismatch, bypass-diode response, bifacial gain, per-inverter dispatch or storage simulation. A representative-day model cannot resolve short weather events or provide a bankable forecast.

Run `npm test` for the analytic cases. The independent unshaded calculation in `tests/reference-yield.py` uses pvlib 0.13.1 with SPA sun positions on the synthetic Dubai fixture, one 500 W panel at 25° facing south and a 350 W AC limit. The comparison thresholds were 2.5% monthly and 1% annual. Reference AC was 870.69358 kWh, SolarCAD AC was 870.66071 kWh and maximum monthly relative difference was 0.403%. An additional 200 W case checks conservation of clipped energy. These checks cover this fixture only.

## Stored results

The drawing routes end in `/3d` and `/analysis`. Authenticated analysis requests use `/api/v1/drawings/{id}/analysis`. PUT a UUID run ID with the saved version, name and profile. The server calculates against the saved drawing and checks the version again before publication. Retrying the same ID and inputs returns the published result. The run stores the method, timestamps, inputs, source drawing snapshot and outputs under PostgreSQL tenant policies. GET lists the latest 100 runs or retrieves a specific run and its snapshot. The manage endpoint updates only the name and archive flag. Failed computations do not publish a result. Active computation uses bounded in-process concurrency and requires retry after an interrupted request.
