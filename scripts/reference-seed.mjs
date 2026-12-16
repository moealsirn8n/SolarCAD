import { samplePanels } from '../packages/designer-core/src/sample.ts';
// Stable synthetic identifiers keep round trips comparable across operating systems.
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

export function buildSeed() {
  const module = {
    id: id(10), category: 'PV_MODULE', revision: 1,
    specifications: { manufacturer: 'Reference', model: 'P500', ratedPowerW: 500,
      widthMm: 1000, lengthMm: 2000, vocV: 49, vmpV: 41, iscA: 14, impA: 13 },
  };
  const inverter = {
    id: id(11), category: 'INVERTER', revision: 1,
    specifications: { manufacturer: 'Reference', model: 'I10', ratedPowerKw: 10,
      mpptCount: 2, pvInputsPerMppt: [1, 1], maxDcVoltageV: 1000 },
  };
  const siteId = id(20);
  const project = { id: id(21), workspaceId: id(3), name: 'Reference rooftop', siteId };
  const plan = {
    boundary: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 800 }, { x: 0, y: 800 }], obstacles: [], mmPerUnit: 10,
    setbackMm: 500, clearanceMm: 500, gapMm: 100, rowGapMm: 100, orientation: 'portrait', angleDeg: 0,
  };
  const layout = { roofLayout: plan, panels: samplePanels(module.id, index => id(100 + index)), inverters: [], strings: [] };
  const device = { id: id(30), equipmentId: inverter.id, name: 'INV-01', x: 1080, y: 250, w: 100, h: 150, rotation: 0 };
  const strings = [1, 2].map((mpptNo, index) => ({
    id: id(40 + index), name: 'String ' + mpptNo, inverterId: device.id, mpptNo, inputNo: 1,
    panelIds: layout.panels.slice(index * 12, (index + 1) * 12).map(panel => panel.id),
    positivePath: [], negativePath: [],
  }));
  const wired = { ...layout, inverters: [device], strings,
    branding: { company: 'SolarCAD', drawingNo: 'SC-001', preparedBy: 'Reference design' } };
  const equipment = [module, inverter];
  return {
    schemaVersion: 1, organizations: [{ id: id(1), name: 'Organization A' }, { id: id(2), name: 'Organization B' }],
    workspaces: [{ id: id(3), orgId: id(1), name: 'Workspace A1' }, { id: id(4), orgId: id(1), name: 'Workspace A2' },
      { id: id(5), orgId: id(2), name: 'Workspace B1' }],
    memberships: [{ userId: id(6), orgId: id(1), role: 'owner' }, { userId: id(7), orgId: id(1), workspaceId: id(3), role: 'designer' },
      { userId: id(8), orgId: id(2), role: 'viewer' }],
    project, equipment, design: { id: id(22), projectId: project.id,
      revisions: [{ id: id(23), number: 1, layout }, { id: id(24), number: 2, layout: wired }] },
  };
}
