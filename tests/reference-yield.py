"""Independent numerical fixture. Python 3.12 with pvlib 0.13.1, numpy 2.2.6 and pandas 2.3.3.
Predeclared AC tolerance vs SC-Y1 using NOAA instead of SPA: 2.5% monthly, 1% annual.
Synthetic Dubai profile. One 500 W module, 25 degrees tilt, due south. No obstacles.
"""
import calendar
import pandas as pd
import pvlib as pv

assert pv.__version__ == '0.13.1'
daily = [4,4.8,5.6,6.2,6.8,7.1,6.7,6.5,6.1,5.4,4.6,3.9]
cell = [32,34,37,40,45,50,52,52,48,42,36,32]
production = []
for month, (energy, temp) in enumerate(zip(daily, cell), 1):
    times = pd.date_range(f'2026-{month:02d}-15 00:30', periods=24, freq='h', tz='Asia/Dubai')
    angles = pv.solarposition.get_solarposition(times, 25.2, 55.27)
    beam = pv.tools.cosd(angles.zenith).clip(lower=0)
    ghi = 1000 * energy * beam / beam.sum()
    dni = (0.75 * ghi / beam).fillna(0)
    poa = pv.irradiance.get_total_irradiance(25, 180, angles.zenith, angles.azimuth, dni,
                                             ghi, 0.25 * ghi, albedo=0.2, model='isotropic')
    watts = pv.pvsystem.pvwatts_dc(poa.poa_global, temp, 500, -0.0035)
    ac = (watts * 0.88 * 0.96).clip(upper=350)
    production.append(float(ac.sum()) * calendar.monthrange(2026, month)[1] / 1000)
print([round(n, 6) for n in production], sum(production))
print(pv.solarposition.get_solarposition(pd.DatetimeIndex(['2026-12-15 15:00'],tz='Asia/Dubai'),25.2,55.27)[['azimuth','elevation']])
