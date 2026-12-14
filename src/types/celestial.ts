import { BiomeCategory, EarthSurfaceTheme } from './constants';

export type ReliefType =
  | 'plains'
  | 'grassland'
  | 'rainforest'
  | 'dunes'
  | 'rockDesert'
  | 'plateau'
  | 'mountains'
  | 'canyon'
  | 'karstHills'
  | 'pillarForest'
  | 'iceSheet'
  | 'iceShelf'
  | 'stratovolcano'
  | 'shieldVolcano'
  | 'seabed'
  | 'maria'
  | 'crateredHighlands'
  | 'europaIce'
  | 'chaosTerrain';

export interface BiomeRegion {
  id: string;
  nameZh: string;
  nameEn: string;
  category: BiomeCategory;
  /** 起始角度 (0 ~ 360 deg)，0=东赤道，90=北极，180=西赤道，270=南极 */
  startDeg: number;
  /** 结束角度 (0 ~ 360 deg) */
  endDeg: number;
  /** 真实海拔下限与上限 (m)，实际渲染与碰撞乘以天体高度系数 k */
  minElevationM: number;
  maxElevationM: number;
  relief: ReliefType;
  surfacePalette: {
    base: string;
    lit: string;
    shade: string;
    rock?: string;
    strata?: string[];
  };
  earthTheme?: EarthSurfaceTheme;
  /** 是否在夜面显示城市灯光 */
  hasCityLights?: boolean;
  /** 云量权重 0 ~ 1 */
  cloudDensity?: number;
  /** 科学实验倍率 */
  scienceMultiplier?: number;
}

export interface LandmarkSilhouettePoint {
  /** 归一化横向位置 0.0 ~ 1.0 */
  t: number;
  /** 真实海拔 (m) */
  elevationM: number;
}

export type LandmarkDecoration =
  | 'spaceport'
  | 'pyramids'
  | 'naturalArch'
  | 'waterfallRainbow'
  | 'everestYellowBandAndBannerCloud'
  | 'observatoryDomes'
  | 'lavaGlow'
  | 'geyserPlume'
  | 'sulfurVolcanoPlume'
  | 'apolloLanderBase'
  | 'change4Yutu'
  | 'change3Base'
  | 'marsRover'
  | 'polarIceCrystal'
  | 'brightSpot'
  | 'mirrorReflection';

export interface Landmark {
  id: string;
  bodyId: string;
  nameZh: string;
  nameEn: string;
  category: BiomeCategory;
  /** 中心或范围角度 (deg) */
  startDeg: number;
  endDeg: number;
  /** 不超过 28 字的 T4 知名地标卡简介，例如 "地球最高峰 · 海拔 8,848 m" */
  taglineZh: string;
  taglineEn: string;
  /** 图鉴详细介绍 */
  loreZh: string;
  loreEn: string;
  /** 特殊触发高度阈值 (m)，未指定则使用天体默认地名显示高度 */
  customTriggerAltitudeM?: number;
  /** 定制剪影关键点（见 08 文档第 5 节） */
  silhouettePoints?: LandmarkSilhouettePoint[];
  /** 科罗拉多大峡谷等定制海拔岩层色带 */
  customStrata?: { minM: number; maxM: number; color: string }[];
  decoration?: LandmarkDecoration;
  /** 是否允许超过 35 度坡度（08 文档 2.1 节指定悬崖） */
  allowSteepCliff?: boolean;
}

export interface EasterEgg {
  id: string;
  nameZh: string;
  nameEn: string;
  /** 所在天体（轨道漂浮彩蛋则为母天体，如 'sun'） */
  bodyId: string;
  /** 地表彩蛋的角度 (deg)，若在太空轨道中则通过 orbit 定义 */
  surfaceDeg?: number;
  orbitRadiusM?: number;
  orbitAngleDeg?: number;
  discoverRadiusM: number;
  taglineZh: string;
  taglineEn: string;
  secretStoryZh: string;
  secretStoryEn: string;
  visualKind:
    | 'yutuRover'
    | 'tranquilityPlaque'
    | 'europaMonolith'
    | 'starmanRoadster'
    | 'voyagerGoldenRecord'
    | 'southPoleStation'
    | 'cydoniaFace'
    | 'ancientBeacon';
  bonusScience: number;
}

export interface AtmosphereSpec {
  heightM: number; // 缩放后大气顶高度 (m)，如地球 70,000 m
  seaLevelPressureAtm: number; // 地球 1.0, 金星 90, 火星 0.012, 泰坦 1.45
  scaleHeightM: number; // 气压标高
  skyStops: {
    pressureRatio: number; // 1.0 (地面) -> 0.0 (太空)
    horizonColor: string;
    zenithColor: string;
  }[];
  sunsetHorizonWarm?: [string, string];
  sunsetBlueHalo?: string; // 火星蓝色落日
  limbGlowColor: string;
  hasWeatherDustOrHaze?: 'earthClouds' | 'marsDust' | 'venusSulfuric' | 'titanHazeRain' | 'plutoBlueHaze' | 'gasBands';
}

export interface CelestialRingSpec {
  innerRadiusRatio: number;
  outerRadiusRatio: number;
  cassiniDivisionRatio: [number, number];
  tiltDeg: number; // 土星 15 deg
  colors: [string, string, string]; // A, B, C 环颜色
}

export interface CelestialBody {
  id: string;
  nameZh: string;
  nameEn: string;
  priority: 'A' | 'B';
  kind: 'star' | 'terrestrial' | 'gasGiant' | 'moon' | 'dwarf' | 'irregular';
  parentId: string | null;
  themeColor: string;
  /** 1:10 缩放后的星球平均半径 (m)，地球 637,000 m */
  radiusM: number;
  /** 08 文档高度系数 k = min(1, max(0.1, radiusKm / 150)) */
  heightScaleK: number;
  /** 表面重力加速度 (m/s^2)，保持真实体感（地球 9.81，月球 1.62，火星 3.71），由此导出引力参数 mu = g * R^2 */
  surfaceGravityMS2: number;
  /** 标准引力参数 GM (m^3/s^2) */
  mu: number;
  /** 引力作用范围半径 SOI (m)，太阳为 Infinity */
  soiRadiusM: number;
  /** 自转周期 (秒)，0 表示潮汐锁定或不转 */
  rotationPeriodSec: number;
  /** 海平面高度（地球、泰坦为 0，其余无液态海天体为 null） */
  seaLevelM: number | null;
  oceanColor?: { surface: string; shallow: string; mid: string; deep: string };
  /** 绕母天体的轨道参数（太阳无） */
  orbit: {
    semiMajorAxisM: number;
    eccentricity: number;
    argOfPeriapsisRad: number;
    meanAnomalyAtEpochRad: number;
  } | null;
  /** 地名标题卡触发高度阈值 (m)，见 08 文档第 1 节 */
  titleDisplayAltitudeM: number;
  /** 高太空科学分界高度 (m) */
  highSpaceAltitudeM: number;
  /** 同步轨道高度（若在 SOI 内） */
  synchronousAltitudeM?: number;
  atmosphere: AtmosphereSpec | null;
  rings?: CelestialRingSpec;
  /** 不规则小天体的径向形状谐波系数（火卫一、火卫二、灶神星） */
  irregularHarmonics?: { order: number; ampRatio: number; phaseRad: number }[];
  /** 撞击坑密度档位（对应 08 文档 4.2 节） */
  craterProfile: 'saturated' | 'maria' | 'marsHigh' | 'marsLow' | 'icyMoon' | 'none';
  biomes: BiomeRegion[];
  landmarks: Landmark[];
  descriptionZh: string;
  descriptionEn: string;
}
