import { MaterialId, ResourceType, SizeTier, TankSkinId } from './constants';

// 02 文档 17 个编号大类
export type PartFamilyCode =
  | 'CMD'
  | 'PRB'
  | 'CRW'
  | 'TNK'
  | 'ENG'
  | 'AIR'
  | 'SRB'
  | 'DEC'
  | 'STR'
  | 'AER'
  | 'LND'
  | 'CTL'
  | 'PWR'
  | 'COM'
  | 'SCI'
  | 'RES'
  | 'UTL';

// 01 文档 4 节 18 个 UI 分类图标
export type PartUiCategory =
  | 'command'      // 指令舱
  | 'probe'        // 探测核心
  | 'crew'         // 乘员与居住
  | 'fuel'         // 燃料箱
  | 'liquidEngine' // 液体发动机
  | 'airEngine'    // 吸气发动机与进气道
  | 'solid'        // 固体助推器
  | 'decoupler'    // 分离与对接
  | 'structural'   // 结构
  | 'adapter'      // 转接与鼻锥
  | 'aero'         // 空气动力与隔热
  | 'landing'      // 着陆与回收
  | 'control'      // 姿态控制
  | 'power'        // 电力
  | 'comm'         // 通信
  | 'science'      // 科学仪器
  | 'resource'     // 资源与热控
  | 'utility';     // 工具与照明

export type NodeType = 'stack' | 'radial' | 'surface' | 'internal';

export interface AttachNode {
  id: string;
  type: NodeType;
  /** 局部坐标 (m)，原点为零件几何中心，+y 朝上（鼻锥方向），+x 朝右 */
  x: number;
  y: number;
  /** 朝外单位法向量 */
  nx: number;
  ny: number;
  /** 尺寸档位 */
  tier: SizeTier;
  /** 堆叠节点处的精确几何直径 (m)，铁律：必须精确等于 SIZE_TIERS[tier].diameter */
  diameter: number;
}

export type PlumeType =
  | 'kerolox'     // 液体燃料 + 氧化剂
  | 'methalox'    // 全流量猛禽蓝紫焰
  | 'aerospike'   // 气动塞式
  | 'solid'       // 固体助推器
  | 'nuclear'     // 核热淡粉白
  | 'ion'         // 离子电蓝光柱
  | 'hall'        // 霍尔环形紫蓝
  | 'jetDry'      // 普通涡喷热浪
  | 'jetAfterburn'// 加力涡喷马赫环
  | 'propeller'   // 电动螺旋桨
  | 'rcs';        // RCS 白气团

// 部件语法模块（02 文档 1.9 节 + 07 文档 1 节）
export type DrawModule =
  | {
      kind: 'cylinder';
      yBottom: number;
      yTop: number;
      width: number;
      xOffset?: number;
      material: MaterialId;
      skin?: TankSkinId;
      weldEveryM?: number;
      stringers?: boolean;
      heatTintBottom?: boolean;
    }
  | {
      kind: 'frustum';
      yBottom: number;
      yTop: number;
      bottomWidth: number;
      topWidth: number;
      xOffset?: number;
      curve?: 'straight' | 'smooth';
      material: MaterialId;
      skin?: TankSkinId;
      stringers?: boolean;
    }
  | {
      kind: 'nosecone';
      yBottom: number;
      yTop: number;
      baseWidth: number;
      xOffset?: number;
      profile: 'ogive' | 'blunt' | 'hemisphere';
      material: MaterialId;
      heatTileBelly?: boolean;
    }
  | {
      kind: 'interfaceRing';
      yCenter: number;
      height: number;
      width: number;
      xOffset?: number;
    }
  | {
      kind: 'propellantBand';
      yCenter: number;
      height: number;
      width: number;
      propellantStyle: 'biprop' | 'lfOnly' | 'monoprop' | 'xenon' | 'ore';
    }
  | {
      kind: 'warningBand';
      yCenter: number;
      height: number;
      width: number;
      bolts?: boolean;
    }
  | {
      kind: 'sphere';
      cx: number;
      cy: number;
      radius: number;
      material: MaterialId;
      equatorSeam?: boolean;
    }
  | {
      kind: 'torus';
      cy: number;
      outerWidth: number;
      tubeHeight: number;
      material: MaterialId;
    }
  | {
      kind: 'box';
      cx: number;
      cy: number;
      width: number;
      height: number;
      radius?: number;
      material: MaterialId;
      panelLines?: boolean;
    }
  | {
      kind: 'polygon';
      points: [number, number][];
      material: MaterialId;
      flatShade?: boolean;
    }
  | {
      kind: 'nozzle';
      xOffset: number;
      yTop: number;
      yBottom: number;
      throatWidth: number;
      exitWidth: number;
      material: 'copperNozzle' | 'graphiteNozzle' | 'stainless';
      niobiumRatio?: number;
      backRowDim?: boolean;
      gimbalable?: boolean;
      tiltDeg?: number;
    }
  | {
      kind: 'turbopump';
      xOffset: number;
      yCenter: number;
      width: number;
      height: number;
      exhaustRight?: boolean;
    }
  | {
      kind: 'pipe';
      points: [number, number][];
      thickness: number;
      material?: MaterialId;
    }
  | {
      kind: 'window';
      cx: number;
      cy: number;
      width: number;
      height: number;
      shape: 'circle' | 'triangle' | 'trapezoid' | 'canopy' | 'cupola';
    }
  | {
      kind: 'hatch';
      cx: number;
      cy: number;
      width: number;
      height: number;
      round?: boolean;
    }
  | {
      kind: 'truss';
      yBottom: number;
      yTop: number;
      width: number;
      bays: number;
      material?: MaterialId;
    }
  | {
      kind: 'heatShield';
      yBottom: number;
      yTop: number;
      width: number;
      inflatable?: boolean;
    }
  | {
      kind: 'solarArray';
      anchorX: number;
      anchorY: number;
      stowedWidth: number;
      stowedHeight: number;
      deployedSpan: number;
      deployedHeight: number;
      panels: number;
      style: 'patch' | 'accordion' | 'dualWing' | 'blanket' | 'fan';
    }
  | {
      kind: 'landingLeg';
      anchorX: number;
      anchorY: number;
      stowedWidth: number;
      stowedHeight: number;
      reachX: number;
      reachY: number;
      footWidth: number;
      style: 'telescopic' | 'foldingA' | 'skid' | 'gearFixed' | 'gearRetract' | 'wheel' | 'airbag';
    }
  | {
      kind: 'antenna';
      anchorX: number;
      anchorY: number;
      lengthOrDiam: number;
      style: 'whip' | 'telescopic' | 'dish' | 'relayDish' | 'phasedArray' | 'umbrellaMesh';
    }
  | {
      kind: 'chuteCanister';
      cx: number;
      cy: number;
      width: number;
      height: number;
      canopyDiameter: number;
      clusterCount?: number;
      isDrogue?: boolean;
      isSupersonic?: boolean;
    }
  | {
      kind: 'stencil';
      x: number;
      y: number;
      text: string;
      sizeM: number;
      vertical?: boolean;
      logo?: boolean;
    }
  | {
      kind: 'indicatorLight';
      x: number;
      y: number;
      radius: number;
      lightRole: 'probeStatus' | 'reactionWheel' | 'battery' | 'navLight' | 'rtgGlow' | 'science';
    }
  | {
      kind: 'sideCockpit';
      yBottom: number;
      yTop: number;
      baseWidth: number;
      style: 'fighter' | 'shuttle' | 'uav';
      material: MaterialId;
    }
  | {
      kind: 'sideWing';
      chord: number;
      thickness: number;
      style: 'plank' | 'delta' | 'swept' | 'canard' | 'elevon';
      material: MaterialId;
    };

export interface PartVariantConfig {
  tier: SizeTier;
  /** 可调燃料箱 / 转接器支持的顶部独立档位 */
  topTier?: SizeTier;
  /** 可调燃料箱 / 转接器支持的底部独立档位 */
  bottomTier?: SizeTier;
  /** 可变长零件的长度 (m)，步进 0.25m */
  length?: number;
  /** 锥形或鼻锥轮廓 */
  coneProfile?: 'straight' | 'smooth' | 'ogive' | 'blunt' | 'hemisphere';
  /** 材质皮肤 */
  skin?: TankSkinId;
  /** 初始推进剂装载比例 0 ~ 1 */
  fuelFillRatio?: number;
  /** 程序化整流罩宽度与高度 (m) */
  fairingRadius?: number;
  fairingHeight?: number;
  /** 航行灯/照明灯色温或颜色 */
  lightColor?: 'white' | 'red' | 'green' | 'warm';
  /** 双模发动机当前模式 */
  dualMode?: 'airBreathing' | 'closedCycle';
}

export interface EngineSpec {
  thrustSeaLevelKN: number;
  thrustVacuumKN: number;
  ispSeaLevel: number;
  ispVacuum: number;
  gimbalMaxDeg: number;
  throttleable: boolean;
  minThrottle: number; // 0 ~ 1 (SRB 通常不可关车 throttleable=false)
  propellants: Partial<Record<ResourceType, number>>; // 消耗比例
  plumeType: PlumeType;
  nozzleExitDiameterM: number;
  nozzleOffsetYM: number; // 喷口局部 y 坐标
  nozzleOffsetsXM?: number[]; // 多喷管前排局部 x 坐标列表
  dualModeClosed?: {
    thrustSeaLevelKN: number;
    thrustVacuumKN: number;
    ispSeaLevel: number;
    ispVacuum: number;
    propellants: Partial<Record<ResourceType, number>>;
    plumeType: PlumeType;
  };
}

export interface ResolvedPartGeometry {
  width: number;
  height: number;
  dryMassKg: number;
  cost: number;
  /** 局部重心 (默认 0,0) */
  comX: number;
  comY: number;
  /** 可见外边界点集（逆时针，单位 m），用于命中测试和验证 */
  outlinePolygon: [number, number][];
  /** 碰撞凸多边形列表（每个 <= 16 顶点，与可见轮廓偏差 < 2 cm） */
  collisionPolygons: [number, number][][];
  /** 精确挂载节点列表 */
  nodes: AttachNode[];
  /** 部件语法绘制指令列表 */
  drawModules: DrawModule[];
  /** 资源最大容量 */
  resources: Partial<Record<ResourceType, number>>;
  /** 发动机性能（按档位缩放后） */
  engine?: EngineSpec;
}

export interface PartCapabilities {
  isCommand?: boolean;
  isProbe?: boolean;
  crewCapacity?: number;
  hasSAS?: boolean;
  reactionWheelTorqueKNm?: number;
  reactionWheelEcPerSec?: number;
  rcsThrustKN?: number;
  rcsIsp?: number;
  rcsUseBiprop?: boolean;
  solarPeakEcPerSec?: number;
  solarSunTracking?: boolean;
  generatorEcPerSec?: number; // RTG / 反应堆 / 燃料电池
  fuelCellConsumesBiprop?: boolean;
  decoupleForceKN?: number;
  isSplitRingDecoupler?: boolean;
  isRadialDecoupler?: boolean;
  isFairing?: boolean;
  isLaunchClamp?: boolean;
  isDockingPort?: boolean;
  dockingTier?: SizeTier;
  isGrabber?: boolean;
  isStrutOrFuelLine?: 'strut' | 'fuelLine';
  wingAreaM2?: number;
  controlSurfaceDeflectionDeg?: number;
  isAirbrake?: boolean;
  isHeatShield?: boolean;
  isDeployable?: boolean;
  deployAnimDurationSec?: number;
  deployLabelZh?: string;
  deployLabelEn?: string;
  parachute?: {
    semiDeployPressureAtm: number;
    fullDeployAltitudeM: number;
    canopyDiameterM: number;
    safeSpeedMS: number;
    isDrogue?: boolean;
  };
  landingGear?: {
    suspensionTravelM: number;
    maxSafeImpactMS: number;
    isDrivenWheel?: boolean;
    wheelMaxSpeedMS?: number;
  };
  antenna?: {
    rangeMeters: number;
    isRelay: boolean;
    dataPerSecMits: number;
    ecPerMit: number;
  };
  science?: {
    experimentId: string;
    experimentNameZh: string;
    experimentNameEn: string;
    baseScienceValue: number;
    transmitEfficiency: number; // 0 ~ 1
    requiresSurface?: boolean;
    requiresAtmosphere?: boolean;
    requiresSpace?: boolean;
    isSurfaceDeployable?: boolean;
  };
  isru?: {
    drillOrePerSec?: number;
    converterOrePerSec?: number;
    ecPerSec: number;
  };
  radiatorCoolingKW?: number;
  intakeAreaM2?: number;
  spotlightRangeM?: number;
  isEvaClimbable?: boolean;
  isEvaFlag?: boolean;
}

export interface PartDefinition {
  /** 唯一编号，严格对应 02 文档 CMD-01 ~ UTL-07 */
  id: string;
  family: PartFamilyCode;
  uiCategory: PartUiCategory;
  nameZh: string;
  nameEn: string;
  manufacturerId: string; // 对应 7 家虚构机构之一
  summaryZh: string;
  summaryEn: string;
  /** SFS / KSP 风格详尽工程介绍与使用提示 */
  descriptionZh: string;
  descriptionEn: string;
  /** 支持的尺寸档位列表 */
  availableTiers: SizeTier[];
  defaultVariant: PartVariantConfig;
  /** 是否允许自由调节长度 */
  adjustableLength?: { min: number; max: number; step: number };
  /** 是否允许独立调节顶部和底部尺寸档位（SFS 式可调锥形油箱/转接器） */
  adjustableTopBottomTiers?: SizeTier[];
  /** 可选轮廓列表 */
  availableProfiles?: ('straight' | 'smooth' | 'ogive' | 'blunt' | 'hemisphere')[];
  /** 可选皮肤列表 */
  availableSkins?: TankSkinId[];
  /** 是否为正面贴附层零件（不改变宿主外轮廓） */
  isSurfaceOverlay?: boolean;
  /** 基础物理耐受指标 */
  maxTempK: number;
  crashToleranceMS: number;
  dragCoeff: number;
  /** 科技树解锁节点 ID（严格对应 06 文档 4.3 节 46 节点） */
  techNodeId: string;
  capabilities: PartCapabilities;
  /** 单一数据源构建函数：给定变体配置，输出 100% 一致的几何、节点、碰撞、渲染与资源参数 */
  resolve: (variant: PartVariantConfig) => ResolvedPartGeometry;
}
