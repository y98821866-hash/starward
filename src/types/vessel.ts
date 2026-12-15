import { PartVariantConfig } from './part';
import { ResourceType } from './constants';

export interface PlacedPart {
  instanceId: string;
  partId: string;
  variant: PartVariantConfig;
  /** 在蓝图画布中的中心坐标 (m)，+y 朝上 */
  x: number;
  y: number;
  /** 局部旋转弧度（0 为正朝上） */
  rotation: number;
  /** 是否为左右镜像生成件（用于保持左上五段光源不翻转） */
  mirrored: boolean;
  /** 镜像配对零件 instanceId */
  symmetryPartnerId?: string;
  /** 父零件连接关系 */
  parentInstanceId: string | null;
  parentNodeId?: string;
  attachedNodeId?: string;
  /** 对于燃料管路或支撑杆，连接的终点零件 instanceId */
  targetInstanceId?: string;
  /** 所属分级编号（0 为最先或最后？约定：stageIndex 从 N-1 倒数或 0 为最下级先触发！这里统一：数组索引 0 为最先点火/触发的底部第一级，UI 自下而上排列） */
  stageIndex: number;
  /** 绑定的动作组 (1~10) */
  actionGroups?: number[];
  /** 初始展开状态 */
  initialDeployed?: boolean;
}

export interface Blueprint {
  id: string;
  name: string;
  description?: string;
  facility: 'vab' | 'sph';
  rootInstanceId: string | null;
  parts: PlacedPart[];
  stages: string[][]; // 每个 stage 包含的 instanceId 列表，stages[0] 为第一步按下分级触发的级
  createdAt: number;
  updatedAt: number;
  isPreset?: boolean;
}

export interface StageStats {
  stageIndex: number;
  partIds: string[];
  deltaVVacuum: number;
  deltaVSeaLevel: number;
  twrSeaLevel: number;
  twrVacuum: number;
  burnTimeSec: number;
  thrustVacuumKN: number;
  startMassKg: number;
  endMassKg: number;
}

export interface BlueprintSummaryStats {
  totalMassKg: number;
  dryMassKg: number;
  totalCost: number;
  partCount: number;
  widthM: number;
  heightM: number;
  comX: number;
  comY: number;
  cotX: number;
  cotY: number;
  colX: number;
  colY: number;
  hasThrust: boolean;
  hasLift: boolean;
  twrSeaLevel: number;
  twrVacuum: number;
  totalDeltaVVacuum: number;
  totalDeltaVSeaLevel: number;
  stages: StageStats[];
}

export type SASMode =
  | 'off'
  | 'stability'
  | 'prograde'
  | 'retrograde'
  | 'radialOut'
  | 'radialIn'
  | 'target'
  | 'maneuver';

export interface OrbitElements {
  bodyId: string;
  /** 半长轴 a (m)，椭圆 > 0，双曲线 < 0 */
  semiMajorAxisM: number;
  /** 偏心率 e */
  eccentricity: number;
  /** 近拱点方位角 omega (rad) */
  argOfPeriapsisRad: number;
  /** 参考时刻 epochTimeSec 处的平近点角 M0 (rad) */
  meanAnomalyAtEpochRad: number;
  epochTimeSec: number;
  /** +1 逆时针（顺行），-1 顺时针（逆行） */
  direction: 1 | -1;
  periapsisAltM: number;
  apoapsisAltM: number; // 双曲线为 Infinity
  periodSec: number; // 双曲线为 Infinity
}

export interface ManeuverNode {
  id: string;
  /** 计划点火的宇宙时间 UT (s) */
  utSec: number;
  /** 顺行脉冲 (m/s)，负值为逆行 */
  progradeMS: number;
  /** 径向外脉冲 (m/s)，负值为径向内 */
  radialOutMS: number;
}

export interface FlightPartState {
  instanceId: string;
  partId: string;
  variant: PartVariantConfig;
  localX: number;
  localY: number;
  localRotation: number;
  mirrored: boolean;
  parentInstanceId: string | null;
  targetInstanceId?: string;
  stageIndex: number;
  actionGroups: number[];
  /** 当前剩余资源 */
  resources: Partial<Record<ResourceType, number>>;
  maxResources: Partial<Record<ResourceType, number>>;
  /** 当前温度 (K)，默认 290 K */
  tempK: number;
  maxTempK: number;
  /** 烧蚀度 / 烟熏焦痕 0 ~ 1 */
  charLevel: number;
  /** 低温结霜残余比例 0 ~ 1 */
  frostLevel: number;
  /** 发动机是否已激活 */
  engineActive: boolean;
  /** 当前实际推力比 0 ~ 1 */
  currentThrottle: number;
  /** 当前万向节偏转角 (rad) */
  gimbalAngleRad: number;
  /** 发动机停机余热发光 0 ~ 1 */
  afterglow: number;
  /** 可展开部件目标状态与当前进度 0 ~ 1 */
  deployed: boolean;
  deployProgress: number;
  /** 降落伞状态：stowed | armed | semi | full | cut */
  chuteState: 'stowed' | 'armed' | 'semi' | 'full' | 'cut';
  /** 整流罩是否已抛离 */
  fairingJettisoned: boolean;
  /** 是否损坏（如太阳翼高速气动折断） */
  broken: boolean;
  /** 舱内搭载的宇航员 ID 列表 */
  crewIds: string[];
  /** 已采集暂存的科学实验报告 ID 列表 */
  storedScience: CollectedScienceReport[];
}

export interface CollectedScienceReport {
  key: string; // `${experimentId}:${bodyId}:${situation}:${biomeId}`
  experimentId: string;
  experimentNameZh: string;
  experimentNameEn: string;
  bodyId: string;
  bodyNameZh: string;
  situation: ScienceSituation;
  biomeId: string;
  biomeNameZh: string;
  flavorTextZh: string;
  flavorTextEn: string;
  sciencePoints: number;
  transmitPoints: number;
}

export type ScienceSituation =
  | 'landed'
  | 'splashed'
  | 'flyingLow'
  | 'flyingHigh'
  | 'inSpaceLow'
  | 'inSpaceHigh';

export type VesselCategory =
  | 'probe'
  | 'ship'
  | 'station'
  | 'lander'
  | 'rover'
  | 'plane'
  | 'debris';

export type FlightSituation =
  | 'prelaunch'
  | 'flying'
  | 'subOrbital'
  | 'orbiting'
  | 'escaping'
  | 'landed'
  | 'splashed';

export interface Vessel {
  id: string;
  name: string;
  category: VesselCategory;
  /** 当前所在引力范围天体 ID */
  soiBodyId: string;
  /** 相对当前 SOI 天体中心的笛卡尔坐标 (m) 与速度 (m/s) */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 船头朝向世界角度 (rad)，0 指向 +x，pi/2 指向 +y */
  angle: number;
  angularVel: number;
  /** 着陆或待发时锁定在天体表面的角度与离地偏置，防止地形微滑 */
  landedAngleRad?: number;
  landedAltitudeM?: number;
  situation: FlightSituation;
  onRails: boolean;
  orbit: OrbitElements | null;
  maneuverNode: ManeuverNode | null;
  targetId: string | null; // 目标天体或目标载具 ID
  targetType: 'body' | 'vessel' | null;
  /** 操控状态 */
  throttle: number; // 0 ~ 1
  sasMode: SASMode;
  /** SAS stability 姿态保持目标锁定角 (rad) */
  sasTargetAngle?: number;
  /** 本艘载具任务途中曾进入过的所有天体 ID 集合（用于准确判定月球采样返回等跨天体往返里程碑） */
  visitedBodies?: string[];
  rcsEnabled: boolean;
  lightsEnabled: boolean;
  gearDeployed: boolean;
  brakesEnabled: boolean;
  currentStageCursor: number;
  stages: string[][];
  parts: FlightPartState[];
  /** 统计与遥测缓存 */
  missionTimeSec: number;
  totalMassKg: number;
  altitudeSeaLevelM: number;
  altitudeTerrainM: number;
  surfaceSpeedMS: number;
  orbitalSpeedMS: number;
  verticalSpeedMS: number;
  machNumber: number;
  dynamicPressurePa: number;
  gForce: number;
  heatingIntensity: number; // 0 ~ 1
  controllable: boolean;
}

export type VesselData = Vessel;

export interface AstronautEVA {
  id: string;
  astronautId: string;
  name: string;
  role: 'pilot' | 'engineer' | 'scientist';
  soiBodyId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  facingRight: boolean;
  jetpackEnabled: boolean;
  jetpackFuel: number; // 0 ~ 100
  grounded: boolean;
  landedAngleRad?: number;
  animState: 'float' | 'jetpack' | 'walk' | 'jump' | 'climb' | 'plantFlag' | 'deployExp' | 'ragdoll';
  animTime: number;
  flagsRemaining: number;
  hasSurfaceExpPack: boolean;
  carriedScience: CollectedScienceReport[];
}

export interface SurfaceFlagOrDeployable {
  id: string;
  kind: 'flag' | 'experimentStation';
  bodyId: string;
  angleRad: number;
  elevationM: number;
  title: string;
  plaqueText: string;
  plantedBy: string;
  plantedUtSec: number;
}
