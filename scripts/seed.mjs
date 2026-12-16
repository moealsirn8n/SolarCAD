import { mkdir, writeFile } from 'node:fs/promises';
import { buildSeed } from './reference-seed.mjs';
import { roofSheet } from './roof-sheet.mjs';
import { sampleCircuitSheet } from '../packages/designer-core/src/sample.ts';

const seed = buildSeed();
const revision = seed.design.revisions.at(-1);
const { layout } = revision;
const directory = new URL('../apps/web/public/reference/', import.meta.url);
const local = new URL('../.local/', import.meta.url);
await Promise.all([mkdir(directory, { recursive: true }), mkdir(local, { recursive: true })]);
const summary = {
  title: seed.project.name, revision: revision.number, drawing: layout.branding.drawingNo,
  panels: layout.panels.length, strings: layout.strings.length,
  dcKwp: layout.panels.reduce((total, panel) => total + seed.equipment.find(e => e.id === panel.equipmentId).specifications.ratedPowerW, 0) / 1000,
  setbackMm: layout.roofLayout.setbackMm,
};
await Promise.all([
  writeFile(new URL('phase-1.json', local), JSON.stringify(seed, null, 2) + '\n'),
  writeFile(new URL('reference-summary.json', local), JSON.stringify(summary, null, 2) + '\n'),
  writeFile(new URL('roof-layout.svg', directory), roofSheet(layout)),
  writeFile(new URL('single-line.svg', directory), sampleCircuitSheet(layout.strings)),
]);
console.log('Seeded .local/phase-1.json and generated the two SolarCAD reference sheets.');
