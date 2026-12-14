import { BiomeCategory } from './constants';
import { Blueprint, SurfaceFlagOrDeployable, VesselData, AstronautEVA } from './vessel';

export type BuildingId =
  | 'vab'
  | 'sph'
  | 'launchpad'
  | 'runway'
  | 'rnd'
  | 'missionControl'
  | 'astronautComplex'
  | 'trackingStation'
  | 'archives';

export type BuildingLevel = 1 | 2 | 3;

export interface TechNodeSpec {
  id: string;
  tier: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  row: number;
  nameZh: string;
  nameEn: string;
  costScience: number;
  prerequisites: string[];
  partIds: string[];
  unlocksSizeTier?: 'M' | 'P2' | 'L' | 'XL' | 'XXL';
  iconPartId: string;
  descriptionZh: string;
  descriptionEn: string;
}

export interface AgencySpec {
  id: string;
  nameZh: string;
  nameEn: string;
  color: string;
  specialtyZh: string;
  specialtyEn: string;
}

export type ContractType =
  | 'milestone'
  | 'satellite'
  | 'partTest'
  | 'science'
  | 'landmarkSurvey'
  | 'tourist'
  | 'rescue'
  | 'stationBase';

export interface ContractObjective {
  id: string;
  textZh: string;
  textEn: string;
  completed: boolean;
  checkKind:
    | 'reachAltitude'
    | 'enterOrbit'
    | 'landOnBody'
    | 'visitLandmark'
    | 'collectScience'
    | 'activatePart'
    | 'orbitParams'
    | 'stationParts'
    | 'returnHome';
  targetBodyId?: string;
  targetLandmarkId?: string;
  targetBiomeId?: string;
  targetPartId?: string;
  minAltM?: number;
  maxAltM?: number;
  minPeriapsisM?: number;
  minApoapsisM?: number;
}

export interface Contract {
  id: string;
  agencyId: string;
  type: ContractType;
  titleZh: string;
  titleEn: string;
  briefingZh: string;
  briefingEn: string;
  objectives: ContractObjective[];
  advanceFunds: number;
  rewardFunds: number;
  rewardScience: number;
  rewardReputation: number;
  deadlineUtSec: number | null;
  status: 'offered' | 'active' | 'completed' | 'failed';
}

export interface AstronautProfile {
  id: string;
  name: string;
  role: 'pilot' | 'engineer' | 'scientist';
  level: 0 | 1 | 2 | 3 | 4 | 5;
  xp: number;
  status: 'available' | 'assigned' | 'eva' | 'missing' | 'kia';
  assignedVesselId?: string;
  courage: number; // 0 ~ 1
  stupidity: number; // 0 ~ 1
  appearance: {
    faceShape: 0 | 1 | 2 | 3;
    skinColor: string;
    hairStyle: number; // 0 ~ 11
    hairColor: string;
    glasses: boolean;
  };
}

export interface MilestoneMedal {
  id: string;
  nameZh: string;
  nameEn: string;
  bodyId: string;
  descriptionZh: string;
  descriptionEn: string;
  unlockedAtUtSec?: number;
}

export interface DiscoveryEntry {
  id: string; // `biome:${bodyId}:${biomeId}` | `landmark:${landmarkId}` | `egg:${eggId}`
  kind: 'biome' | 'landmark' | 'easterEgg';
  bodyId: string;
  nameZh: string;
  nameEn: string;
  category: BiomeCategory;
  discoveredAtUtSec: number;
  firstAltitudeM: number;
}

export type TitleCardTier = 'T1' | 'T2' | 'T3' | 'T4';

export interface TitleCardEvent {
  id: string;
  tier: TitleCardTier;
  key: string; // 用于 90s 冷却防重
  categoryTextZh: string;
  categoryTextEn: string;
  categoryColor: string;
  titleZh: string;
  titleEn: string;
  taglineZh?: string; // T4 地标卡或彩蛋简介
  taglineEn?: string;
  infoLineZh: string;
  infoLineEn: string;
  bodyId?: string;
  isFirstDiscovery?: boolean;
  isEasterEgg?: boolean;
  orbitStatusKind?: 'normal' | 'escape' | 'aerobrake' | 'impact' | 'milestone';
  durationSec: number;
}

export interface GameSettings {
  language: 'zh' | 'en';
  quality: 'low' | 'medium' | 'high';
  uiScalePercent: number; // 75 ~ 150
  titleCardsEnabled: boolean;
  titleCardDurationScale: number; // 0.5 ~ 2.0
  titleCardFontScale: number; // 0.8 ~ 1.4
  screenShakeScale: number; // 0 ~ 1.0
  masterVolume: number; // 0 ~ 1.0
  sfxVolume: number; // 0 ~ 1.0
  musicVolume: number; // 0 ~ 1.0
  vabBackgroundMode: 'blueprint' | 'hangar';
  astronautRespawn: boolean;
}

export interface GameSaveData {
  version: number;
  mode: 'career' | 'sandbox';
  saveName: string;
  utSec: number; // 宇宙总时间（从第 1 年第 1 天算起）
  funds: number;
  science: number;
  reputation: number;
  buildings: Record<BuildingId, BuildingLevel>;
  unlockedTechIds: string[];
  contracts: Contract[];
  astronauts: AstronautProfile[];
  completedScienceKeys: Record<string, number>; // key -> 已获取比例 0~1
  discoveries: Record<string, DiscoveryEntry>;
  unlockedMedals: Record<string, MilestoneMedal>;
  savedBlueprints: Blueprint[];
  lastPadBlueprintId: string | null;
  vessels: VesselData[];
  activeVesselId: string | null;
  evaAstronauts: AstronautEVA[];
  activeEvaId: string | null;
  surfaceObjects: SurfaceFlagOrDeployable[];
  tutorialCompleted: boolean;
  settings: GameSettings;
}
