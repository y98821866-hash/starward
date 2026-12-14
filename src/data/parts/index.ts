import { PartDefinition, PartUiCategory, SizeTier } from '../../types';
import { CMD_CREW_PROBE_PARTS } from './cmdCrewProbeParts';
import { TANK_PARTS } from './tankParts';
import { ENGINE_PARTS } from './engineParts';
import { STRUCT_AERO_DEC_PARTS } from './structAeroDecParts';
import { UTILITY_SCI_POWER_PARTS } from './utilitySciPowerParts';

export const ALL_PARTS: PartDefinition[] = [
  ...CMD_CREW_PROBE_PARTS,
  ...TANK_PARTS,
  ...ENGINE_PARTS,
  ...STRUCT_AERO_DEC_PARTS,
  ...UTILITY_SCI_POWER_PARTS,
];

export const PART_CATALOG: Record<string, PartDefinition> = Object.fromEntries(
  ALL_PARTS.map((p) => [p.id, p])
);

export const PART_UI_CATEGORIES: {
  id: PartUiCategory;
  nameZh: string;
  nameEn: string;
}[] = [
  { id: 'command', nameZh: '指令舱', nameEn: 'Command' },
  { id: 'probe', nameZh: '探测核心', nameEn: 'Probe Cores' },
  { id: 'crew', nameZh: '乘员居住', nameEn: 'Crew & Hab' },
  { id: 'fuel', nameZh: '燃料箱', nameEn: 'Fuel Tanks' },
  { id: 'liquidEngine', nameZh: '液体引擎', nameEn: 'Liquid Engines' },
  { id: 'airEngine', nameZh: '吸气引擎', nameEn: 'Jet & Intakes' },
  { id: 'solid', nameZh: '固体助推', nameEn: 'Solid Boosters' },
  { id: 'decoupler', nameZh: '分离对接', nameEn: 'Decouplers & Docking' },
  { id: 'structural', nameZh: '结构桁架', nameEn: 'Structural' },
  { id: 'adapter', nameZh: '转接鼻锥', nameEn: 'Adapters & Cones' },
  { id: 'aero', nameZh: '气动隔热', nameEn: 'Aerodynamics' },
  { id: 'landing', nameZh: '着陆回收', nameEn: 'Landing & Chutes' },
  { id: 'control', nameZh: '姿态控制', nameEn: 'Attitude & RCS' },
  { id: 'power', nameZh: '电力能源', nameEn: 'Electrical' },
  { id: 'comm', nameZh: '深空通信', nameEn: 'Communications' },
  { id: 'science', nameZh: '科学仪器', nameEn: 'Science' },
  { id: 'resource', nameZh: '资源热控', nameEn: 'ISRU & Thermal' },
  { id: 'utility', nameZh: '照明工具', nameEn: 'Utility & EVA' },
];

export function getPartById(id: string): PartDefinition | undefined {
  return PART_CATALOG[id];
}

export function filterParts(opts: {
  category?: PartUiCategory | 'all';
  searchQuery?: string;
  tierFilter?: SizeTier | 'all';
}): PartDefinition[] {
  const q = (opts.searchQuery ?? '').trim().toLowerCase();
  return ALL_PARTS.filter((p) => {
    if (opts.category && opts.category !== 'all' && p.uiCategory !== opts.category) {
      return false;
    }
    if (opts.tierFilter && opts.tierFilter !== 'all' && !p.availableTiers.includes(opts.tierFilter)) {
      return false;
    }
    if (q) {
      const hay = `${p.id} ${p.nameZh} ${p.nameEn} ${p.summaryZh} ${p.summaryEn}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
