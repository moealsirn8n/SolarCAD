// Read-only plan sheet. All module positions and rotations come from the SolarCAD fixture.
export function roofSheet(layout) {
  const plan = layout.roofLayout;
  const xs = plan.boundary.map(p => p.x);
  const ys = plan.boundary.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  const inset = plan.setbackMm / plan.mmPerUnit;
  const metres = length => (length * plan.mmPerUnit / 1000).toFixed(2) + ' m';
  const panels = layout.panels.map(panel => {
    const { x, y, w, h, rotation } = panel;
    return `<g transform="rotate(${rotation} ${x + w / 2} ${y + h / 2})">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#356961" stroke="#193f39" stroke-width="4"/>
      <svg x="${x + 4}" y="${y + 4}" width="${w - 8}" height="${h - 8}" viewBox="0 0 100 200" preserveAspectRatio="none">
        <rect width="100" height="200" fill="url(#cells)" stroke="#85ada2" stroke-width="2"/>
      </svg></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-185 -110 1400 1000" width="1400" height="1000" font-family="monospace">
  <title>Reference rooftop module layout</title><desc>${layout.panels.length} portrait modules on a ${metres(w)} by ${metres(h)} roof, with a ${plan.setbackMm} mm edge setback.</desc>
  <defs>
    <pattern id="cells" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#93b5a9" stroke-width="1.6"/></pattern>
    <pattern id="parapet" width="12" height="12" patternUnits="userSpaceOnUse"><path d="m-3 3 6-6m-3 15 12-12m-3 15 6-6" stroke="#b8c6bc" stroke-width="2"/></pattern>
  </defs>
  <rect x="${x - 10}" y="${y - 10}" width="${w + 20}" height="${h + 20}" fill="url(#parapet)" stroke="#53645d" stroke-width="3"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#eff1e7" stroke="#53645d" stroke-width="2"/>
  <rect x="${x + inset}" y="${y + inset}" width="${w - 2 * inset}" height="${h - 2 * inset}" fill="none" stroke="#b88342" stroke-width="3" stroke-dasharray="11 8"/>
  ${panels}
  <g fill="none" stroke="#596c60" stroke-width="2"><path d="M0 -25v-55m${w} 55v-55M0 -58H${w}M-28 0h-72m72 ${h}h-72M-72 0V${h}"/>
  <path d="m-7 -51 14 -14m${w - 14} 14 14 -14M-79 7l14 -14m-14 ${h + 14} 14 -14"/></g>
  <g fill="#4b6052" font-size="26" text-anchor="middle"><text x="${w / 2}" y="-68">${metres(w)}</text><text transform="translate(-87 ${h / 2}) rotate(-90)">${metres(h)}</text></g>
  <g transform="translate(1135 48)" fill="#3a5146"><text text-anchor="middle" y="-12" font-size="22">N</text><path d="m0 0 -12 48 12-9 12 9z"/></g>
  </svg>\n`;
}
