// ============================================================================
// 星途 (STARWARD) — 锁定全局视觉、尺寸档位、材质与地貌配色常量
// 严格遵循 docs/art-spec/01~11 全部规范色值与数值
// ============================================================================

export type SizeTier = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'P2' | 'R';

export interface SizeTierSpec {
  code: SizeTier;
  nameZh: string;
  nameEn: string;
  diameter: number; // 米 (m)，R 为 0
  badgeColor: string;
  ringHeight: number; // 接口环高 (m)
}

export const SIZE_TIERS: Record<SizeTier, SizeTierSpec> = {
  XS: { code: 'XS', nameZh: '微型', nameEn: 'Micro', diameter: 0.625, badgeColor: '#8C8C8C', ringHeight: 0.08 },
  S: { code: 'S', nameZh: '小型', nameEn: 'Small', diameter: 1.25, badgeColor: '#A6A6A6', ringHeight: 0.08 },
  M: { code: 'M', nameZh: '中型', nameEn: 'Medium', diameter: 2.5, badgeColor: '#BFBFBF', ringHeight: 0.12 },
  L: { code: 'L', nameZh: '大型', nameEn: 'Large', diameter: 3.75, badgeColor: '#D6D6D6', ringHeight: 0.16 },
  XL: { code: 'XL', nameZh: '特大', nameEn: 'Extra Large', diameter: 5.0, badgeColor: '#E8E8E8', ringHeight: 0.16 },
  XXL: { code: 'XXL', nameZh: '巨型', nameEn: 'Colossal', diameter: 7.5, badgeColor: '#FFFFFF', ringHeight: 0.16 },
  P2: { code: 'P2', nameZh: '扁平机身', nameEn: 'Spaceplane', diameter: 1.5, badgeColor: '#CFCFCF', ringHeight: 0.10 },
  R: { code: 'R', nameZh: '径向', nameEn: 'Radial', diameter: 0, badgeColor: '#C9D1DC', ringHeight: 0 },
};

export const STACKABLE_TIERS: SizeTier[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'P2'];

/** 黑白线稿主题：黑底、白线，灰阶仅用于层级区分 */
export const UI_COLORS = {
  bgBase: '#000000',
  panel: '#000000',
  panelRgba: 'rgba(0, 0, 0, 0.94)',
  panelSecondary: '#0A0A0A',
  panelInput: '#050505',
  partCellBg: '#050505',
  blueprintBg: '#000000',
  blueprintGridMinor: '#1C1C1C',
  blueprintGridMajor: '#3A3A3A',
  blueprintCenterLine: '#8A8A8A',
  border: '#CFCFCF',
  accentBlue: '#FFFFFF',
  accentBlueHover: '#FFFFFF',
  accentBlueActive: '#BDBDBD',
  accentAmber: '#E6E6E6',
  success: '#FFFFFF',
  successHover: '#FFFFFF',
  warning: '#BDBDBD',
  danger: '#FFFFFF',
  textPrimary: '#F2F2F2',
  textSecondary: '#A6A6A6',
  textDisabled: '#666666',
  milestoneGold: '#FFFFFF',
  scienceBlue: '#D9D9D9',
  reputationPurple: '#BDBDBD',
  orbitNextPatch: '#BDBDBD',
  orbitTarget: '#FFFFFF',
  attitudePrograde: '#FFFFFF',
  attitudeRadial: '#BDBDBD',
} as const;

export type ResourceType =
  | 'liquidFuel'
  | 'oxidizer'
  | 'monoprop'
  | 'electric'
  | 'xenon'
  | 'solidFuel'
  | 'ore'
  | 'intakeAir'
  | 'ablator';

export interface ResourceSpec {
  id: ResourceType;
  nameZh: string;
  nameEn: string;
  unit: string;
  color: string;
  densityKgPerUnit: number; // 每单位质量 (kg)
  costPerUnit: number; // 生涯每单位燃料费用
}

export const RESOURCES: Record<ResourceType, ResourceSpec> = {
  liquidFuel: { id: 'liquidFuel', nameZh: '液体燃料', nameEn: 'Liquid Fuel', unit: 'u', color: '#FFFFFF', densityKgPerUnit: 5.0, costPerUnit: 0.8 },
  oxidizer: { id: 'oxidizer', nameZh: '氧化剂', nameEn: 'Oxidizer', unit: 'u', color: '#BDBDBD', densityKgPerUnit: 5.0, costPerUnit: 0.18 },
  monoprop: { id: 'monoprop', nameZh: '单组元推进剂', nameEn: 'Monopropellant', unit: 'u', color: '#E0E0E0', densityKgPerUnit: 4.0, costPerUnit: 1.2 },
  electric: { id: 'electric', nameZh: '电力', nameEn: 'Electric Charge', unit: 'EC', color: '#FFFFFF', densityKgPerUnit: 0.0, costPerUnit: 0.0 },
  xenon: { id: 'xenon', nameZh: '氙气', nameEn: 'Xenon Gas', unit: 'u', color: '#D0D0D0', densityKgPerUnit: 0.1, costPerUnit: 4.0 },
  solidFuel: { id: 'solidFuel', nameZh: '固体燃料', nameEn: 'Solid Fuel', unit: 'u', color: '#C8C8C8', densityKgPerUnit: 7.5, costPerUnit: 0.6 },
  ore: { id: 'ore', nameZh: '矿石', nameEn: 'Ore', unit: 'u', color: '#9A9A9A', densityKgPerUnit: 10.0, costPerUnit: 0.02 },
  intakeAir: { id: 'intakeAir', nameZh: '进气', nameEn: 'Intake Air', unit: 'u', color: '#E8E8E8', densityKgPerUnit: 5.0, costPerUnit: 0.0 },
  ablator: { id: 'ablator', nameZh: '烧蚀防热剂', nameEn: 'Ablator', unit: 'u', color: '#7A7A7A', densityKgPerUnit: 1.0, costPerUnit: 0.5 },
};

export type MaterialId =
  | 'thermalWhite'
  | 'aluminum'
  | 'stainless'
  | 'orangeFoam'
  | 'carbonBlack'
  | 'goldFoil'
  | 'silverFoil'
  | 'copperNozzle'
  | 'nozzleInner'
  | 'niobium'
  | 'ablatorShield'
  | 'ablatorCharred'
  | 'heatTile'
  | 'solarCell'
  | 'windowGlass'
  | 'creamTank'
  | 'titaniumGrid'
  | 'graphiteNozzle'
  | 'decouplerGray'
  | 'brandRed'
  | 'brandBlue'
  | 'rubber'
  | 'chuteOrange'
  | 'chuteWhite';

export interface MaterialPalette {
  base: string;
  highlight: string;
  shadow: string;
  dark: string;
}

export const MATERIAL_PALETTES: Record<MaterialId, MaterialPalette> = {
  thermalWhite: { base: '#E6E9ED', highlight: '#FFFFFF', shadow: '#B9C1CB', dark: '#7E8896' },
  aluminum: { base: '#B7BFC8', highlight: '#E4E9EE', shadow: '#8B95A1', dark: '#5D6670' },
  stainless: { base: '#C9CDD1', highlight: '#F1F3F4', shadow: '#969CA3', dark: '#61676E' },
  orangeFoam: { base: '#D9762B', highlight: '#F0A15E', shadow: '#A9541A', dark: '#6E3510' },
  carbonBlack: { base: '#2A2E35', highlight: '#4A515B', shadow: '#1B1E23', dark: '#0F1114' },
  goldFoil: { base: '#D3A33A', highlight: '#F6D77A', shadow: '#9C7020', dark: '#5E420F' },
  silverFoil: { base: '#C8CCD2', highlight: '#F2F4F7', shadow: '#8D939C', dark: '#5F656E' },
  copperNozzle: { base: '#B5653A', highlight: '#E59A6A', shadow: '#7E3F1E', dark: '#4A2210' },
  nozzleInner: { base: '#2F333A', highlight: '#3B4048', shadow: '#202328', dark: '#15171B' },
  niobium: { base: '#4A4D52', highlight: '#6E7278', shadow: '#33363A', dark: '#1F2124' },
  ablatorShield: { base: '#5A4636', highlight: '#7A634F', shadow: '#3B2C21', dark: '#22180F' },
  ablatorCharred: { base: '#1C1612', highlight: '#2E2520', shadow: '#14100D', dark: '#0C0907' },
  heatTile: { base: '#1E2126', highlight: '#33373E', shadow: '#15171B', dark: '#0E1013' },
  solarCell: { base: '#1C3A78', highlight: '#3E6FCB', shadow: '#132A58', dark: '#0C1B3B' },
  windowGlass: { base: '#1A2B3F', highlight: '#8FB8E0', shadow: '#121E2E', dark: '#0B131E' },
  creamTank: { base: '#EADFC8', highlight: '#F7F1E3', shadow: '#C4B79C', dark: '#8C816B' },
  titaniumGrid: { base: '#8C8F93', highlight: '#B5B9BE', shadow: '#66696D', dark: '#45474A' },
  graphiteNozzle: { base: '#2B2B2B', highlight: '#454545', shadow: '#1D1D1D', dark: '#121212' },
  decouplerGray: { base: '#3A3F47', highlight: '#565D68', shadow: '#282C32', dark: '#191C20' },
  brandRed: { base: '#C8372D', highlight: '#E55B51', shadow: '#96261E', dark: '#631712' },
  brandBlue: { base: '#2C5FAE', highlight: '#4F84D6', shadow: '#1E437D', dark: '#132B52' },
  rubber: { base: '#26282C', highlight: '#3A3D42', shadow: '#1A1C1F', dark: '#101113' },
  chuteOrange: { base: '#FF7A1A', highlight: '#FFA15C', shadow: '#C95A0A', dark: '#8A3C04' },
  chuteWhite: { base: '#F5F5F2', highlight: '#FFFFFF', shadow: '#CFD3D8', dark: '#9AA0A8' },
};

export type TankSkinId =
  | 'thermalWhite'
  | 'aluminum'
  | 'orangeFoam'
  | 'rollPattern'
  | 'stainless'
  | 'carbonBlack'
  | 'goldFoil'
  | 'silverFoil';

export const TANK_SKINS: { id: TankSkinId; nameZh: string; nameEn: string; cryogenic: boolean }[] = [
  { id: 'thermalWhite', nameZh: '热控白漆', nameEn: 'Thermal White', cryogenic: false },
  { id: 'aluminum', nameZh: '铝合金银', nameEn: 'Aluminum Silver', cryogenic: false },
  { id: 'orangeFoam', nameZh: '低温橙色泡沫', nameEn: 'Cryo Orange Foam', cryogenic: true },
  { id: 'rollPattern', nameZh: '黑白滚转棋盘', nameEn: 'Roll Checkerboard', cryogenic: false },
  { id: 'stainless', nameZh: '镜面不锈钢', nameEn: 'Stainless Steel', cryogenic: true },
  { id: 'carbonBlack', nameZh: '碳纤维黑', nameEn: 'Carbon Composite', cryogenic: false },
  { id: 'goldFoil', nameZh: '多层隔热金箔', nameEn: 'MLI Gold Foil', cryogenic: false },
  { id: 'silverFoil', nameZh: '多层隔热银箔', nameEn: 'MLI Silver Foil', cryogenic: false },
];

export type BiomeCategory =
  | 'ocean'
  | 'ice'
  | 'mountain'
  | 'forest'
  | 'desert'
  | 'grassland'
  | 'volcano'
  | 'crater'
  | 'canyon'
  | 'plains'
  | 'lake'
  | 'saltFlat'
  | 'spaceport'
  | 'polarCap';

export const BIOME_CATEGORY_SPEC: Record<BiomeCategory, { nameZh: string; nameEn: string; color: string }> = {
  ocean: { nameZh: '海洋 / 海底', nameEn: 'Ocean', color: '#BFBFBF' },
  ice: { nameZh: '冰原 / 冰盖', nameEn: 'Ice Sheet', color: '#F2F2F2' },
  mountain: { nameZh: '山地 / 高原', nameEn: 'Mountains', color: '#D0D0D0' },
  forest: { nameZh: '森林 / 雨林', nameEn: 'Forest', color: '#B0B0B0' },
  desert: { nameZh: '沙漠 / 荒漠', nameEn: 'Desert', color: '#E4E4E4' },
  grassland: { nameZh: '草原', nameEn: 'Grassland', color: '#C6C6C6' },
  volcano: { nameZh: '火山', nameEn: 'Volcanic', color: '#FFFFFF' },
  crater: { nameZh: '撞击坑 / 盆地', nameEn: 'Impact Crater', color: '#A8A8A8' },
  canyon: { nameZh: '峡谷 / 裂谷', nameEn: 'Canyon', color: '#DADADA' },
  plains: { nameZh: '平原 / 月海', nameEn: 'Plains', color: '#9C9C9C' },
  lake: { nameZh: '湖泊 / 河谷', nameEn: 'River & Lake', color: '#CACACA' },
  saltFlat: { nameZh: '盐沼 / 盐湖', nameEn: 'Salt Flat', color: '#FAFAFA' },
  spaceport: { nameZh: '发射场 / 人造', nameEn: 'Spaceport', color: '#EDEDED' },
  polarCap: { nameZh: '极地冰冠', nameEn: 'Polar Cap', color: '#FFFFFF' },
};

export type EarthSurfaceTheme =
  | 'rainforest'
  | 'savanna'
  | 'duneDesert'
  | 'rockDesert'
  | 'temperateGrass'
  | 'temperateForest'
  | 'taiga'
  | 'tundra'
  | 'iceSheet'
  | 'alpineRock'
  | 'volcanicRock'
  | 'karst'
  | 'redSandstone'
  | 'saltFlat'
  | 'loess'
  | 'wetland'
  | 'beach'
  | 'coralReef'
  | 'seabed';

export const EARTH_SURFACE_PALETTES: Record<EarthSurfaceTheme, { base: string; lit: string; shade: string }> = {
  rainforest: { base: '#2F6B34', lit: '#4C8F3F', shade: '#1C4524' },
  savanna: { base: '#B8A64F', lit: '#D6C46C', shade: '#8C7A35' },
  duneDesert: { base: '#E3B56E', lit: '#F2D196', shade: '#B98A47' },
  rockDesert: { base: '#A8906E', lit: '#C4AD88', shade: '#7A6650' },
  temperateGrass: { base: '#9BBE5A', lit: '#B8D67A', shade: '#6E8F3C' },
  temperateForest: { base: '#3E7A3A', lit: '#5C9A4A', shade: '#275227' },
  taiga: { base: '#2C5A3E', lit: '#3F7352', shade: '#1A3A28' },
  tundra: { base: '#8E9A73', lit: '#A9B48D', shade: '#6A7556' },
  iceSheet: { base: '#EEF5FA', lit: '#FFFFFF', shade: '#BFD3E4' },
  alpineRock: { base: '#7D7468', lit: '#9C9284', shade: '#564F47' },
  volcanicRock: { base: '#3A3330', lit: '#57504B', shade: '#221E1C' },
  karst: { base: '#C9C2B0', lit: '#E2DCCB', shade: '#9A9282' },
  redSandstone: { base: '#B5562E', lit: '#D9784A', shade: '#823A1E' },
  saltFlat: { base: '#F4F2EC', lit: '#FFFFFF', shade: '#CFCBC0' },
  loess: { base: '#C9A66B', lit: '#DDBE86', shade: '#9A7A47' },
  wetland: { base: '#5E7A4A', lit: '#73945C', shade: '#3C6E8F' },
  beach: { base: '#E8D7A8', lit: '#F5E7BF', shade: '#BFA97A' },
  coralReef: { base: '#3FD0C9', lit: '#7FE6D8', shade: '#228B87' },
  seabed: { base: '#2E3D4F', lit: '#3F5269', shade: '#1C2633' },
};

export const G0 = 9.80665; // 标准重力加速度 m/s^2
export const GRAVITATIONAL_CONSTANT = 6.6743e-11;
