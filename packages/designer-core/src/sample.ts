// Synthetic Phase 1 example. Distances in this plan are centimetres.
export function samplePanels(equipmentId: string, identifier: (index: number) => string) {
  return Array.from({ length: 24 }, (_, index) => ({
    id: identifier(index), equipmentId, x: 50 + (index % 8) * 110,
    y: 50 + Math.floor(index / 8) * 210, w: 100, h: 200, rotation: 0,
  }));
}

type Circuit = { mpptNo: number; panelIds: string[] };

export function sampleCircuitSheet(strings: Circuit[]) {
  const branches = strings.map((string, index) => {
    const y = 96 + index * 70;
    return `<g><rect x="30" y="${y-24}" width="165" height="44" rx="4" fill="#e7eee8"/>
      <text x="42" y="${y+3}">String ${index+1} · ${string.panelIds.length} modules</text>
      <path d="M195 ${y} H365" fill="none" stroke="#356961" stroke-width="2"/>
      <text x="375" y="${y+4}">MPPT ${Number(string.mpptNo)}</text></g>`;
  });
  const height = 90 + strings.length * 70;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 ${height}" width="540" height="${height}" font-family="sans-serif" fill="#193b32">
    <title>SolarCAD sample single-line diagram</title><rect width="100%" height="100%" fill="white"/>
    <text x="30" y="38" font-size="21">Single-line diagram</text>
    <rect x="365" y="64" width="145" height="${height-80}" fill="none" stroke="#356961"/>
    <text x="448" y="85" font-size="12">INV-01</text>${branches.join('')}</svg>`;
}
