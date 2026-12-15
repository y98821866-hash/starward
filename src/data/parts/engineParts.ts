// ============================================================================
// 星途 (STARWARD) — 第一组零件库 (3/3)：推进系统全集（共 42 件）
//   E. 液体发动机 (ENG-01 ~ ENG-22，22 件) — 100% 对照 07 文档 2.4 节尺寸表
//   F. 吸气发动机与进气道 (AIR-01 ~ AIR-10，10 件) — 含狂飙双模闭式切换
//   G. 固体助推器 (SRB-01 ~ SRB-10，10 件) — 100% 对照 07 文档 2.5 节尺寸表
// ============================================================================

import {
  AttachNode,
  DrawModule,
  EngineSpec,
  PartDefinition,
  PartVariantConfig,
  ResolvedPartGeometry,
  SIZE_TIERS,
  SizeTier,
} from '../../types';
import {
  buildEngineGeometry,
  buildSrbGeometry,
  frustumPoly,
  makeStackNodes,
  rectPoly,
} from './geometryBuilder';

const BIPROP_RATIO = { liquidFuel: 0.45, oxidizer: 0.55 } as const;

// ============================================================================
// E. 液体发动机（ENG-01 ~ ENG-22，共 22 件）— uiCategory: 'liquidEngine'
// ============================================================================

const LIQUID_ENGINE_PARTS: PartDefinition[] = [
  {
    id: 'ENG-01',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“蚁”微型真空发动机',
    nameEn: 'LV-1 "Ant" Micro Vacuum Engine',
    manufacturerId: 'redflame',
    summaryZh: '仅重 25 kg 的袖珍卫星轨道微调发动机，推力虽小但真空比冲达 315s。',
    summaryEn: 'Tiny 25 kg satellite trim engine delivering delicate 2.5 kN thrust at 315 s vacuum Isp.',
    descriptionZh:
      '赤焰动力出品的最小号挤压循环双组元发动机。尺寸不比一台家用咖啡机大多少，在海平面大气压下几乎推不动自身，但在真空中能以极低干重驱动微型立方星与球形探测器完成数千 m/s 的深空精密变轨。',
    descriptionEn:
      'Redflame Dynamics’ smallest pressure-fed bipropellant thruster. Barely larger than an espresso machine and nearly useless at sea level, in vacuum it pushes micro-probes through thousands of m/s of Δv with negligible dry mass.',
    availableTiers: ['XS'],
    defaultVariant: { tier: 'XS' },
    maxTempK: 2000,
    crashToleranceMS: 8,
    dragCoeff: 0.20,
    techNodeId: 'precision_propulsion',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-01 蚁 | XS | 总高 0.45 | 安装板 0.06 | 机体宽 0.35 | 喷管出口 0.30 | 喷管长 0.22
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 0.55,
        thrustVacuumKN: 2.5,
        ispSeaLevel: 85,
        ispVacuum: 315,
        gimbalMaxDeg: 0,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 0.30,
        nozzleOffsetYM: -0.225,
      };
      return buildEngineGeometry({
        id: 'ENG-01',
        tier: 'XS',
        totalHeight: 0.45,
        mountHeight: 0.06,
        powerheadWidth: 0.35,
        nozzleExitWidth: 0.30,
        nozzleLength: 0.22,
        dryMassKg: 25,
        cost: 120,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-02',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“蛛”微型径向发动机',
    nameEn: 'LV-1R "Spider" Radial Micro-Engine',
    manufacturerId: 'redflame',
    summaryZh: '自带外倾 15° 喷管与 ±10° 大角度万向节的微型径向姿态兼主推进器。',
    summaryEn: 'Radial micro-engine with 15° outward cant and generous ±10° gimbal range for compact landers and skycranes.',
    descriptionZh:
      '将“蚁”式燃烧室装入白色气动防护整流罩并外倾 15° 布置的径向推进单元。高达 ±10° 的液压摆动行程使其非常适合成对或四联挂在空中吊车（Skycrane）与微型巡视器着陆架侧面，同时包办减速悬停与俯仰控制。',
    descriptionEn:
      'Packs the Ant’s combustion chamber into a 0.30×0.25 m radial fairing canted 15° outward. Its wide ±10° gimbal range makes it ideal in symmetric quads for skycrane Mars landers and tiny sample-return craft.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2000,
    crashToleranceMS: 10,
    dragCoeff: 0.20,
    techNodeId: 'precision_propulsion',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-02 蛛 | R | 外壳 0.30 × 0.25 | 出口 0.18 | 喷管长 0.15 | 向外倾斜 15° | 万向节 ±10°
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 1.8,
        thrustVacuumKN: 2.2,
        ispSeaLevel: 260,
        ispVacuum: 290,
        gimbalMaxDeg: 10,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 0.18,
        nozzleOffsetYM: -0.125,
      };
      return buildEngineGeometry({
        id: 'ENG-02',
        tier: 'R',
        totalHeight: 0.25,
        mountHeight: 0,
        powerheadWidth: 0.30,
        nozzleExitWidth: 0.18,
        nozzleLength: 0.15,
        radialBox: { width: 0.30, height: 0.25, tiltDeg: 15 },
        dryMassKg: 24,
        cost: 135,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-03',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“火花”小型真空发动机',
    nameEn: '48-7S "Spark" Compact Vacuum Engine',
    manufacturerId: 'redflame',
    summaryZh: '0.625m 高推重比小型真空上面级发动机，铜色长钟形喷管支持 ±3° 矢量摆动。',
    summaryEn: 'Punchy 0.625 m upper-stage vacuum engine pairing a long copper bell nozzle with ±3° thrust vectoring.',
    descriptionZh:
      '别被它小巧的 XS 口径骗了——“火花”拥有高达 22 kN 的真空推力与 325s 比冲，推重比在同级别小型上面级发动机中名列前茅！无论是驱动轻型登月探测器，还是作为探空火箭的高空第二级，表现都极其亮眼。',
    descriptionEn:
      'Don’t let its XS mounting ring fool you—the Spark punches far above its 130 kg weight with 22 kN of vacuum thrust and 325 s Isp. A favorite powerplant for light lunar landers and sounding-rocket upper stages.',
    availableTiers: ['XS'],
    defaultVariant: { tier: 'XS' },
    maxTempK: 2050,
    crashToleranceMS: 8,
    dragCoeff: 0.20,
    techNodeId: 'adv_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-03 火花 | XS | 总高 0.75 | 安装板 0.06 | 机体宽 0.30 | 喷管出口 0.50 | 喷管长 0.48
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 16.5,
        thrustVacuumKN: 22.0,
        ispSeaLevel: 265,
        ispVacuum: 325,
        gimbalMaxDeg: 3,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 0.50,
        nozzleOffsetYM: -0.375,
      };
      return buildEngineGeometry({
        id: 'ENG-03',
        tier: 'XS',
        totalHeight: 0.75,
        mountHeight: 0.06,
        powerheadWidth: 0.30,
        nozzleExitWidth: 0.50,
        nozzleLength: 0.48,
        dryMassKg: 130,
        cost: 260,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-04',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“雀”小型通用液体发动机',
    nameEn: 'LV-T45 "Finch" Swivel Engine',
    manufacturerId: 'redflame',
    summaryZh: '开局解锁的 1.25m 全能主发动机，涡轮泵外露并配有 ±3° 万向节矢量控制。',
    summaryEn: 'Starter 1.25 m all-rounder booster engine featuring exposed turbopump plumbing and reliable ±3° gimbal steering.',
    descriptionZh:
      '陪伴无数航天工程师迈出第一步的功勋燃气发生器循环发动机。海平面与高空性能均衡，其 ±3° 双向液压万向节可在起飞低速段无气动舵效时牢牢稳住箭体姿态，直到送第一颗卫星或单人舱顺利进入近地轨道。',
    descriptionEn:
      'The trusty gas-generator workhorse that launches every space program’s earliest orbital rockets. Balances respectable sea-level thrust with high-altitude Isp, while its ±3° gimbal keeps slender rockets flying straight off the pad.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2100,
    crashToleranceMS: 8,
    dragCoeff: 0.20,
    techNodeId: 'start',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-04 雀 | S | 总高 1.40 | 安装板 0.08 | 机体宽 0.70 | 喷管出口 0.85 | 喷管长 0.75
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 175,
        thrustVacuumKN: 215,
        ispSeaLevel: 268,
        ispVacuum: 315,
        gimbalMaxDeg: 3,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 0.85,
        nozzleOffsetYM: -0.70,
      };
      return buildEngineGeometry({
        id: 'ENG-04',
        tier: 'S',
        totalHeight: 1.40,
        mountHeight: 0.08,
        powerheadWidth: 0.70,
        nozzleExitWidth: 0.85,
        nozzleLength: 0.75,
        dryMassKg: 1250,
        cost: 1100,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-05',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“隼”小型大推力海平面发动机',
    nameEn: 'LV-T30 "Falcon" High-Thrust Booster',
    manufacturerId: 'redflame',
    summaryZh: '舍弃万向节换取更高海平面推重比与更轻干重的 1.25m 固定喷管助推发动机。',
    summaryEn: 'Trades gimbal actuators for raw 215 kN sea-level punch and lighter dry mass—ideal for strap-on liquid boosters.',
    descriptionZh:
      '“雀”式发动机的刚性强化衍生型：拆除了沉重的万向节摆动机构并缩短扩张段以适配海平面高背压，海平面起飞推力暴涨至 215 kN！非常适合作为侧面液体捆绑助推器，若用作单芯级主发请务必搭配可控尾翼或反作用轮。',
    descriptionEn:
      'Strips away the Finch’s heavy gimbal actuators and crops the nozzle bell for dense lower-atmosphere operation, boosting sea-level liftoff thrust to 215 kN. Perfect for strap-on liquid boosters; add aerodynamic fins if used on a single core.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2100,
    crashToleranceMS: 9,
    dragCoeff: 0.20,
    techNodeId: 'basic_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-05 隼 | S | 总高 1.20 | 安装板 0.08 | 机体宽 0.85 | 喷管出口 1.00 | 喷管长 0.55
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 215,
        thrustVacuumKN: 245,
        ispSeaLevel: 275,
        ispVacuum: 305,
        gimbalMaxDeg: 0,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 1.00,
        nozzleOffsetYM: -0.60,
      };
      return buildEngineGeometry({
        id: 'ENG-05',
        tier: 'S',
        totalHeight: 1.20,
        mountHeight: 0.08,
        powerheadWidth: 0.85,
        nozzleExitWidth: 1.00,
        nozzleLength: 0.55,
        dryMassKg: 1120,
        cost: 980,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-06',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“信天翁”真空高扩张比上面级发动机',
    nameEn: 'RL-10 "Albatross" Upper-Stage Engine',
    manufacturerId: 'redflame',
    summaryZh: '超长 1.6m 喷管带 0.6m 深灰铌合金辐射冷却延伸段，真空比冲高达 365s！',
    summaryEn: 'High-expansion vacuum engine sporting a 0.6 m dark niobium nozzle skirt and an impressive 365 s vacuum Isp.',
    descriptionZh:
      '专为地月转移（TLI）与行星际注射上面级打造的高膨胀比膨胀循环发动机。修长的 1.60m 钟形喷管下部接有一截 0.60m 高温铌合金辐射冷却裙，将真空比冲推升至惊人的 365 秒！注意：在海平面稠密大气中喷管会严重过膨胀分离，推力仅剩 18 kN，请仅在高空与太空点火。',
    descriptionEn:
      'High-expansion upper-stage engine purpose-built for trans-lunar and interplanetary injection burns. Its 1.60 m bell ends in a 0.60 m dark-gray niobium radiative extension delivering 365 s vacuum Isp. Severely over-expanded at sea level—ignite only in near-vacuum!',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2100,
    crashToleranceMS: 7,
    dragCoeff: 0.20,
    techNodeId: 'propulsion_systems',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-06 信天翁 | S | 总高 2.20 | 安装板 0.08 | 机体宽 0.55 | 喷管出口 1.25 | 喷管长 1.60 | 含 0.6 铌延伸段
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 18,
        thrustVacuumKN: 75,
        ispSeaLevel: 110,
        ispVacuum: 365,
        gimbalMaxDeg: 2,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 1.25,
        nozzleOffsetYM: -1.10,
      };
      return buildEngineGeometry({
        id: 'ENG-06',
        tier: 'S',
        totalHeight: 2.20,
        mountHeight: 0.08,
        powerheadWidth: 0.55,
        nozzleExitWidth: 1.25,
        nozzleLength: 1.60,
        niobiumRatio: 0.375, // 0.60 / 1.60 = 0.375
        dryMassKg: 650,
        cost: 1450,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-07',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“鹰”中型主发动机',
    nameEn: 'RE-M3 "Eagle" Medium Main Engine',
    manufacturerId: 'redflame',
    summaryZh: '2.5m 中型运载火箭的标准一子级心脏，双涡轮泵驱动，真空推力 720 kN。',
    summaryEn: 'Dependable 2.5 m first-stage workhorse with twin turbopumps delivering 620 kN at liftoff and 720 kN in vacuum.',
    descriptionZh:
      '解锁 M 档（2.5m）中型运载火箭时代的标志性一子级主发动机。宽大的铜合金再生冷却大钟形喷管配合大流量双涡轮泵，单发即可轻松托举数十吨的中型火箭拔地而起，兼具可靠的海平面推力与扎实的比冲表现。',
    descriptionEn:
      'Heralds the era of 2.5 m medium-lift launch vehicles. Driven by high-flow dual turbopumps feeding a large regeneratively cooled copper bell, a single Eagle lifts multi-ton orbital payloads cleanly from the pad.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2200,
    crashToleranceMS: 9,
    dragCoeff: 0.20,
    techNodeId: 'general_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-07 鹰 | M | 总高 2.60 | 安装板 0.12 | 机体宽 1.40 | 喷管出口 1.75 | 喷管长 1.40
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 620,
        thrustVacuumKN: 720,
        ispSeaLevel: 285,
        ispVacuum: 320,
        gimbalMaxDeg: 2,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 1.75,
        nozzleOffsetYM: -1.30,
      };
      return buildEngineGeometry({
        id: 'ENG-07',
        tier: 'M',
        totalHeight: 2.60,
        mountHeight: 0.12,
        powerheadWidth: 1.40,
        nozzleExitWidth: 1.75,
        nozzleLength: 1.40,
        dryMassKg: 3200,
        cost: 3200,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-08',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“鸮”中型真空发动机',
    nameEn: 'RE-L10 "Owl" Vacuum Upper-Stage Engine',
    manufacturerId: 'redflame',
    summaryZh: '2.5m 运载火箭黄金二子级与重型着陆发动机，矮机身配 2.30m 宽口铌延伸喷管，比冲 355s。',
    summaryEn: '2.5 m vacuum upper-stage and heavy lander engine featuring a compact powerhead, 2.30 m wide bell, and 355 s Isp.',
    descriptionZh:
      '如夜枭般静谧高效的 2.5m 真空上面级发动机。紧凑低矮的动力头压低了级间段高度，而宽达 2.30m 的巨型铌合金延伸喷管能在真空中榨取每一滴推进剂的能量（355s 比冲，260 kN 推力），同时 ±4° 灵敏矢量使其同样胜任重型月面货运着陆器主发。',
    descriptionEn:
      'Compact 2.5 m upper-stage engine pairing a low-profile powerhead with a wide 2.30 m niobium-skirted vacuum bell. Delivers 260 kN at 355 s Isp with crisp ±4° vectoring—ideal for second stages and heavy lunar cargo landers alike.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2150,
    crashToleranceMS: 8,
    dragCoeff: 0.20,
    techNodeId: 'adv_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-08 鸮 | M | 总高 2.20 | 安装板 0.12 | 机体宽 1.10 | 喷管出口 2.30 | 喷管长 1.50
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 70,
        thrustVacuumKN: 260,
        ispSeaLevel: 125,
        ispVacuum: 355,
        gimbalMaxDeg: 4,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 2.30,
        nozzleOffsetYM: -1.10,
      };
      return buildEngineGeometry({
        id: 'ENG-08',
        tier: 'M',
        totalHeight: 2.20,
        mountHeight: 0.12,
        powerheadWidth: 1.10,
        nozzleExitWidth: 2.30,
        nozzleLength: 1.50,
        niobiumRatio: 0.40,
        dryMassKg: 1750,
        cost: 2400,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-09',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“九星”八角九机集群发动机',
    nameEn: 'M9D "Ninestar" Octaweb Engine Cluster',
    manufacturerId: 'starward',
    summaryZh: '2.5m 八角防热推力架集成 9 台发动机，支持超深节流与 ±5° 矢量，一子级垂直回收神机！',
    summaryEn: 'Nine-nozzle 2.5 m Octaweb booster cluster with deep throttling and ±5° vectoring built for propulsive booster landings.',
    descriptionZh:
      '星途航天局可重复使用火箭工程的王牌动力模块！在 2.5m 宽的钛铝合金八角防热框架内按外八内一布局紧凑集成了 9 台高推重比发动机（侧视前排 3 喷管，后排错位压暗），海平面推力高达 880 kN，且支持低至 5% 的超深节流与 ±5° 敏捷矢量控制，助你完美上演一子级“自杀点火”（Hoverslam）精准回收着陆！',
    descriptionEn:
      'Starward’s signature reusable-booster propulsion block! Packs 9 high-TWR chambers into a 2.5 m Octaweb thrust frame (880 kN SL / 980 kN Vac). Deep throttling down to 5% and crisp ±5° gimbal authority make precision propulsive landings a breeze.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2400,
    crashToleranceMS: 12,
    dragCoeff: 0.20,
    techNodeId: 'clustered_engines',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-09 九星 | M | 总高 1.90 | 安装板 0.12 | 八角框架 2.5 宽 | 每个出口 0.72 | 喷管长 0.90
      // 前排 3 个喷管在 x = -0.85, 0, +0.85；后排 2 个在 ±0.42，压暗 25%
      const fronts = [-0.85, 0, 0.85];
      const backs = [-0.42, 0.42];
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 880,
        thrustVacuumKN: 980,
        ispSeaLevel: 288,
        ispVacuum: 318,
        gimbalMaxDeg: 5,
        throttleable: true,
        minThrottle: 0.05,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 0.72,
        nozzleOffsetYM: -0.95,
        nozzleOffsetsXM: fronts,
      };
      return buildEngineGeometry({
        id: 'ENG-09',
        tier: 'M',
        totalHeight: 1.90,
        mountHeight: 0.12,
        powerheadWidth: 2.50,
        nozzleExitWidth: 0.72,
        nozzleLength: 0.90,
        frontNozzleOffsetsX: fronts,
        backNozzleOffsetsX: backs,
        dryMassKg: 3800,
        cost: 5600,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-10',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“猛禽”全流量不锈钢发动机',
    nameEn: 'FFSC-2 "Raptor" Full-Flow Staged Engine',
    manufacturerId: 'starward',
    summaryZh: '巅峰室压全流量分级燃烧技术！镜面不锈钢喷管、±15° 狂暴矢量与耀眼蓝紫马赫钻石尾焰。',
    summaryEn: 'Cutting-edge full-flow staged combustion engine with stainless-steel bell, ±15° extreme gimbal, and violet shock-diamond plume.',
    descriptionZh:
      '人类液体火箭发动机的热力学圣杯——全流量分级燃烧循环！紧凑的 1.25m 不锈钢机体内爆发高达 340 kN 海平面推力与 308s/342s 卓越比冲，高达 ±15° 的超大角度万向节摆幅足以支撑星舰级飞行器在落地前最后一刻完成“神龙摆尾”（Flip & Burn）机动，尾焰呈现纯净耀眼的蓝紫激波马赫环！',
    descriptionEn:
      'Thermodynamic pinnacle of chemical rocketry—full-flow staged combustion in a compact 1.25 m stainless-steel package! Unleashes 340 kN SL thrust at 308 s / 342 s Isp with an extraordinary ±15° gimbal range for dramatic belly-flop flip-and-burn landings and a brilliant blue-violet shock-diamond plume.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2500,
    crashToleranceMS: 12,
    dragCoeff: 0.20,
    techNodeId: 'clustered_engines',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-10 猛禽 | S | 总高 2.00 | 安装板 0.08 | 机体宽 0.90 | 喷管出口 1.20 | 喷管长 0.90 | 不锈钢 | 万向节 ±15°
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 340,
        thrustVacuumKN: 385,
        ispSeaLevel: 308,
        ispVacuum: 342,
        gimbalMaxDeg: 15,
        throttleable: true,
        minThrottle: 0.05,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'methalox',
        nozzleExitDiameterM: 1.20,
        nozzleOffsetYM: -1.00,
      };
      return buildEngineGeometry({
        id: 'ENG-10',
        tier: 'S',
        totalHeight: 2.00,
        mountHeight: 0.08,
        powerheadWidth: 0.90,
        nozzleExitWidth: 1.20,
        nozzleLength: 0.90,
        nozzleMaterial: 'stainless',
        bodyMaterial: 'stainless',
        dryMassKg: 1600,
        cost: 4200,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-11',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“主宰”大型单室主发动机',
    nameEn: 'F-1X "Sovereign" Heavy Main Engine',
    manufacturerId: 'redflame',
    summaryZh: '3.75m 重型运载火箭巨型单燃烧室一子级主发，海平面推力高达 1,420 kN。',
    summaryEn: 'Monumental 3.75 m single-chamber heavy booster engine roaring off the pad with 1,420 kN of sea-level thrust.',
    descriptionZh:
      '赤焰动力重工暴力美学的代表作。直径达 2.60m 的巨型铜色钟形燃烧室两侧盘绕着成年人腰粗的高压涡轮排气总管，点火瞬间发出的低频轰鸣足以震颤整座赤道星港，单发即可作为 3.75m 重型火箭芯级主动力。',
    descriptionEn:
      'Redflame’s monument to brute-force single-chamber engineering. Massive turbine exhaust manifolds wrap a 2.60 m copper bell delivering 1,420 kN at liftoff and 1,600 kN in vacuum—the definitive core engine for 3.75 m heavy lifters.',
    availableTiers: ['L'],
    defaultVariant: { tier: 'L' },
    maxTempK: 2300,
    crashToleranceMS: 10,
    dragCoeff: 0.20,
    techNodeId: 'heavy_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-11 主宰 | L | 总高 3.60 | 安装板 0.16 | 机体宽 2.00 | 喷管出口 2.60 | 喷管长 1.90
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 2350,
        thrustVacuumKN: 2650,
        ispSeaLevel: 285,
        ispVacuum: 315,
        gimbalMaxDeg: 3,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 2.60,
        nozzleOffsetYM: -1.80,
      };
      return buildEngineGeometry({
        id: 'ENG-11',
        tier: 'L',
        totalHeight: 3.60,
        mountHeight: 0.16,
        powerheadWidth: 2.00,
        nozzleExitWidth: 2.60,
        nozzleLength: 1.90,
        dryMassKg: 6500,
        cost: 9200,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-12',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“犀牛”超宽喷管大型真空发动机',
    nameEn: 'KR-2L+ "Rhino" Heavy Vacuum Engine',
    manufacturerId: 'redflame',
    summaryZh: '喷管出口宽达 5.60m（1.5 倍 L 档宽）的重型高空/真空巨无霸，真空推力 2,000 kN、比冲 352s！',
    summaryEn: 'Colossal 3.75 m upper-stage engine whose 5.60 m bell flares beyond its mount diameter to deliver 2,000 kN at 352 s Isp!',
    descriptionZh:
      '全游戏最具视觉压迫感的单喷管真空发动机！其 3.0m 长的巨型铌合金延伸喷管出口直径高达 5.60m，直接超出 3.75m 箭体直径近两米。在太空中拥有 2,000 kN 排山倒海的真空推力与 352s 高比冲，可将上百吨的载人登月组合体或空间站核心舱一举推入行星转移轨道！',
    descriptionEn:
      'Most imposing single-bell vacuum engine in the fleet! Its 3.0 m niobium-skirted nozzle flares to an astonishing 5.60 m—wider than its 3.75 m tank mount—unleashing 2,000 kN of vacuum thrust at 352 s Isp for hundred-ton trans-planetary injections.',
    availableTiers: ['L'],
    defaultVariant: { tier: 'L' },
    maxTempK: 2250,
    crashToleranceMS: 9,
    dragCoeff: 0.22,
    techNodeId: 'very_heavy_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-12 犀牛 | L | 总高 4.40 | 安装板 0.16 | 机体宽 1.80 | 喷管出口 5.60 (超出档位宽!) | 喷管长 3.00
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 950,
        thrustVacuumKN: 2000,
        ispSeaLevel: 205,
        ispVacuum: 352,
        gimbalMaxDeg: 4,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 5.60,
        nozzleOffsetYM: -2.20,
      };
      return buildEngineGeometry({
        id: 'ENG-12',
        tier: 'L',
        totalHeight: 4.40,
        mountHeight: 0.16,
        powerheadWidth: 1.80,
        nozzleExitWidth: 5.60,
        nozzleLength: 3.00,
        niobiumRatio: 0.40,
        dryMassKg: 8200,
        cost: 16500,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-13',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“巨象”特大型四室主发动机',
    nameEn: 'KS-25x4 "Mammoth" Quad Booster Cluster',
    manufacturerId: 'bedrock',
    summaryZh: '5.0m (XL) 超重型火箭四喷管一子级发动机组，海平面起飞推力高达 3,750 kN。',
    summaryEn: '5.0 m (XL) quad-chamber heavy-lift first-stage propulsion block generating 3,750 kN at sea level and 4,100 kN in vacuum.',
    descriptionZh:
      '磐石重工与赤焰动力联合研制的 5.0m 登月火箭核心动力模块。四台高压补燃燃烧室按 2×2 矩阵固定在一体化重型隔热机架上（侧视前排两具 1.90m 喷管，后排错位压暗），起飞总推力突破 3,750 kN，是托举超重型有效载荷冲出地球引力井的钢铁脊梁。',
    descriptionEn:
      'Jointly engineered by Bedrock Heavy Industries and Redflame Dynamics for 5.0 m super-heavy moon rockets. Four staged-combustion chambers arranged in a 2×2 thrust block deliver 3,750 kN at liftoff and 4,100 kN in vacuum.',
    availableTiers: ['XL'],
    defaultVariant: { tier: 'XL' },
    maxTempK: 2400,
    crashToleranceMS: 12,
    dragCoeff: 0.20,
    techNodeId: 'very_heavy_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-13 巨象 | XL | 总高 3.80 | 安装板 0.16 | 机体宽 3.20 | 每个出口 1.90 | 喷管长 1.60
      // 前排 2 个在 ±1.25；后排 2 个在 ±0.45，压暗
      const fronts = [-1.25, 1.25];
      const backs = [-0.45, 0.45];
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 4950,
        thrustVacuumKN: 5450,
        ispSeaLevel: 295,
        ispVacuum: 322,
        gimbalMaxDeg: 3,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 1.90,
        nozzleOffsetYM: -1.90,
        nozzleOffsetsXM: fronts,
      };
      return buildEngineGeometry({
        id: 'ENG-13',
        tier: 'XL',
        totalHeight: 3.80,
        mountHeight: 0.16,
        powerheadWidth: 3.20,
        nozzleExitWidth: 1.90,
        nozzleLength: 1.60,
        frontNozzleOffsetsX: fronts,
        backNozzleOffsetsX: backs,
        dryMassKg: 14500,
        cost: 29000,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-14',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“群峰”33机超重型集群发动机',
    nameEn: 'SH-33 "Massif" Super-Heavy Cluster',
    manufacturerId: 'starward',
    summaryZh: '7.5m (XXL) 终极巨型助推器底座！33 台全流量不锈钢发动机齐射，爆发 8,800 kN 毁天灭地蓝紫烈焰！',
    summaryEn: '7.5 m (XXL) pinnacle booster base packing 33 full-flow stainless nozzles for an earth-shaking 8,800 kN sea-level roar!',
    descriptionZh:
      '《星途》化学推进工程的巅峰奇观！在直径 7.5m 的 XXL 巨型推力圆盘底部精密排布了整整 33 台全流量分级燃烧不锈钢喷管（侧视前排 7 具在 6.8m 跨度内一字排开，后排 6 具交错压暗）。全部点火时产生 8,800 kN 海平面推力与 9,600 kN 真空推力，整道蓝紫色马赫激波巨焰足以照亮半个发射场，亦可深度节流完成超重型助推器发射塔捕获回收！',
    descriptionEn:
      'Crowning marvel of Starward propulsion! Thirty-three full-flow stainless-steel nozzles span a 7.5 m XXL thrust puck (7 front-row bells across 6.8 m with 6 staggered behind), unleashing 8,800 kN at liftoff and 9,600 kN in vacuum with deep-throttle landing authority.',
    availableTiers: ['XXL'],
    defaultVariant: { tier: 'XXL' },
    maxTempK: 2600,
    crashToleranceMS: 14,
    dragCoeff: 0.20,
    techNodeId: 'colossal_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-14 群峰 | XXL | 总高 3.40 | 安装板 0.20 | 7.5 宽框架 | 每个出口 0.95 | 喷管长 1.00
      // 前排 7 个均匀分布在 6.8m 宽度内（中心在 ±2.925 之间，步距 0.975，总外宽 5.85 + 0.95 = 6.80m!）
      // 后排 6 个错开半格（±0.4875, ±1.4625, ±2.4375），压暗
      const fronts = [-2.925, -1.95, -0.975, 0, 0.975, 1.95, 2.925];
      const backs = [-2.4375, -1.4625, -0.4875, 0.4875, 1.4625, 2.4375];
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 13800,
        thrustVacuumKN: 15200,
        ispSeaLevel: 305,
        ispVacuum: 335,
        gimbalMaxDeg: 3,
        throttleable: true,
        minThrottle: 0.04,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'methalox',
        nozzleExitDiameterM: 0.95,
        nozzleOffsetYM: -1.70,
        nozzleOffsetsXM: fronts,
      };
      return buildEngineGeometry({
        id: 'ENG-14',
        tier: 'XXL',
        totalHeight: 3.40,
        mountHeight: 0.20,
        powerheadWidth: 7.50,
        nozzleExitWidth: 0.95,
        nozzleLength: 1.00,
        nozzleMaterial: 'stainless',
        bodyMaterial: 'stainless',
        frontNozzleOffsetsX: fronts,
        backNozzleOffsetsX: backs,
        dryMassKg: 32000,
        cost: 68000,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-15',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“飞镖”环形气动塞式发动机',
    nameEn: 'T-1 "Dart" Toroidal Aerospike Engine',
    manufacturerId: 'redflame',
    summaryZh: '无传统钟形喷管的气动高度补偿塞锥发动机，从稠密大气底层直至外太空全程维持 >312s 超高比冲！',
    summaryEn: 'Bell-less altitude-compensating aerospike maintaining >312 s Isp from crushing sea-level atmospheres all the way to vacuum!',
    descriptionZh:
      '利用环境大气压充当虚拟外壁的环形气动塞式发动机：高温燃气沿着顶宽 2.3m、底宽 0.9m 的铌合金中央截头锥塞表面贴附膨胀，彻底消除了传统喷管在低空过膨胀与高空欠膨胀的损失（海平面比冲 312s，真空 342s）！不仅是单级入轨火箭利器，更是从金星稠密高压地表突围入轨的救命神器。注意：塞锥固定无万向节。',
    descriptionEn:
      'Uses ambient air pressure as a virtual outer nozzle boundary along a 2.3→0.9 m niobium center plug, delivering 312 s Isp at sea level and 342 s in vacuum! Unbeatable for SSTO rockets and ascents from Venus’s crushing atmosphere. Fixed nozzle (no gimbal).',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2500,
    crashToleranceMS: 12,
    dragCoeff: 0.18,
    techNodeId: 'aerospike_tech',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-15 塞式 | M | 总高 1.80 | 安装板 0.12 | 截头锥塞，顶宽 2.3、底宽 0.9 | 万向节 无
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 380,
        thrustVacuumKN: 435,
        ispSeaLevel: 312,
        ispVacuum: 342,
        gimbalMaxDeg: 0,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'aerospike',
        nozzleExitDiameterM: 0.90,
        nozzleOffsetYM: -0.90,
      };
      return buildEngineGeometry({
        id: 'ENG-15',
        tier: 'M',
        totalHeight: 1.80,
        mountHeight: 0.12,
        powerheadWidth: 2.30,
        nozzleExitWidth: 0.90,
        nozzleLength: 1.68,
        isAerospike: true,
        dryMassKg: 2100,
        cost: 7800,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-16',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“原子”固态堆芯核热火箭发动机',
    nameEn: 'LV-N "Atomic" Nuclear Thermal Rocket',
    manufacturerId: 'farview',
    summaryZh: '真空比冲高达 800 秒的行星际航行王牌！仅消耗纯液体燃料，无需任何氧化剂。',
    summaryEn: 'Interplanetary kingpin boasting an 800 s vacuum Isp! Superheats pure Liquid Fuel through a fission core—no Oxidizer required!',
    descriptionZh:
      '远望科学院核动力研究所倾力打造的固态裂变堆芯核热推进器。它不依赖化学燃烧，而是将纯液体燃料泵入 2500K 高温石墨铀堆芯直接受热膨胀喷出淡粉白色超高速射流，真空比冲达到化学火箭两倍以上的 800 秒！请务必搭配 TNK-02 纯液体燃料箱使用（装双组元油箱会让氧化剂变成无用死重），并在深空母舰上配备散热器。',
    descriptionEn:
      'Solid-core fission thermal rocket by Farview Nuclear Lab. Pumps pure Liquid Fuel (no Oxidizer!) through a superheated reactor core to achieve a staggering 800 s vacuum Isp—more than double chemical rockets. Pair exclusively with TNK-02 Liquid-Fuel-only tanks!',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2500,
    crashToleranceMS: 10,
    dragCoeff: 0.20,
    techNodeId: 'nuclear_propulsion',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-16 原子 | S | 总高 4.20 | 安装板 0.08 | 机体宽 0.90 | 出口 0.90 | 喷管长 1.10
      // 机体圆柱长 2.4；安装板下方 1.25 宽屏蔽盘；万向节 ±1°
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 14,
        thrustVacuumKN: 65,
        ispSeaLevel: 185,
        ispVacuum: 800,
        gimbalMaxDeg: 1,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { liquidFuel: 1.0 },
        plumeType: 'nuclear',
        nozzleExitDiameterM: 0.90,
        nozzleOffsetYM: -2.10,
      };
      return buildEngineGeometry({
        id: 'ENG-16',
        tier: 'S',
        totalHeight: 4.20,
        mountHeight: 0.08,
        powerheadWidth: 0.90,
        nozzleExitWidth: 0.90,
        nozzleLength: 1.10,
        nozzleMaterial: 'graphiteNozzle',
        isNuclear: true,
        dryMassKg: 3000,
        cost: 10000,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-17',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“黎明”栅格离子电推进器',
    nameEn: 'IX-6315 "Dawn" Gridded Ion Thruster',
    manufacturerId: 'dome_elec',
    summaryZh: '真空比冲高达 4,200 秒的静电栅格离子发动机！消耗微量氙气与大量电力，喷出幽蓝离子光束。',
    summaryEn: 'Electrostatic gridded ion thruster achieving a staggering 4,200 s vacuum Isp on Xenon Gas and Electric Charge.',
    descriptionZh:
      '利用高压静电钼栅格将电离氙原子加速至每秒四十公里的深空电推进杰作！虽然最大真空推力仅有柔和的 2.0 kN（完全无法在地面起飞），但高达 4,200 秒的超高比冲能让一艘小巧的外太阳系探测器仅凭一罐氙气就飞遍小行星带与木星系。点火期间耗电高达 8.5 EC/s，请配备大型太阳翼或裂变电源！',
    descriptionEn:
      'Accelerates ionized xenon through high-voltage molybdenum grids to 40+ km/s for an astonishing 4,200 s vacuum Isp! Its gentle 2.0 kN thrust demands lightweight probes and abundant power (8.5 EC/s), unlocking 15+ km/s deep-space Δv budgets.',
    availableTiers: ['XS'],
    defaultVariant: { tier: 'XS' },
    maxTempK: 1800,
    crashToleranceMS: 8,
    dragCoeff: 0.20,
    techNodeId: 'ion_propulsion',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-17 离子 | XS | 总高 0.40 | 安装板 0.06 | 栅格盘 0.60 | 底面为栅格
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 0.05,
        thrustVacuumKN: 2.0,
        ispSeaLevel: 100,
        ispVacuum: 4200,
        gimbalMaxDeg: 0,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { xenon: 0.1, electric: 8.5 },
        plumeType: 'ion',
        nozzleExitDiameterM: 0.56,
        nozzleOffsetYM: -0.20,
      };
      return buildEngineGeometry({
        id: 'ENG-17',
        tier: 'XS',
        totalHeight: 0.40,
        mountHeight: 0.06,
        powerheadWidth: 0.60,
        nozzleExitWidth: 0.60,
        nozzleLength: 0.34,
        isIon: true,
        dryMassKg: 250,
        cost: 8000,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-18',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“星环”径向霍尔效应推进器',
    nameEn: 'HET-38 "Halo" Radial Hall Thruster',
    manufacturerId: 'dome_elec',
    summaryZh: '侧面径向安装的磁约束环形霍尔电推进器，推力高于离子推进器（3.8 kN），比冲 2,600s，紫蓝环形辉光。',
    summaryEn: 'Side-mounted Hall-effect thruster offering higher 3.8 kN thrust at 2,600 s Isp with a hypnotic violet-blue annular glow.',
    descriptionZh:
      '利用正交电磁场捕获电子电离氙气的霍尔推进器。0.35×0.35m 紧凑方块无需占用宝贵的尾部中心轴向节点，可成对或四联贴附在大型中继卫星与空间站核心舱侧面，在输出梦幻紫蓝环形尾焰的同时提供比栅格离子发动机缩短近半的变轨加速时间。',
    descriptionEn:
      'Magnetic-confinement Hall thruster in a compact 0.35×0.35 m radial pod, leaving your aft stack node free for docking ports. Trades some Isp (2,600 s) for nearly double the thrust (3.8 kN) of gridded ion drives with an unmistakable violet-blue annular glow.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 1850,
    crashToleranceMS: 9,
    dragCoeff: 0.20,
    techNodeId: 'ion_propulsion',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-18 霍尔 | R | 0.35 × 0.35 | 环形喷口 0.25
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 0.08,
        thrustVacuumKN: 3.8,
        ispSeaLevel: 120,
        ispVacuum: 2600,
        gimbalMaxDeg: 0,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { xenon: 0.18, electric: 11.0 },
        plumeType: 'hall',
        nozzleExitDiameterM: 0.25,
        nozzleOffsetYM: -0.175,
      };
      return buildEngineGeometry({
        id: 'ENG-18',
        tier: 'R',
        totalHeight: 0.35,
        mountHeight: 0,
        powerheadWidth: 0.35,
        nozzleExitWidth: 0.25,
        nozzleLength: 0.14,
        nozzleMaterial: 'graphiteNozzle',
        bodyMaterial: 'carbonBlack',
        radialBox: { width: 0.35, height: 0.35, tiltDeg: 0 },
        dryMassKg: 160,
        cost: 6400,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-19',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“吼猴”径向中推力发动机',
    nameEn: 'Mk-55 "Howler" Radial vernier Engine',
    manufacturerId: 'redflame',
    summaryZh: '流线外壳包覆的侧面径向主力液体发动机（125 kN），喷管外倾 8° 并具备 ±8° 宽幅矢量控制。',
    summaryEn: 'Shrouded 125 kN radial liquid engine with 8° cant and wide ±8° gimbal authority for asymmetric shuttles and heavy skycranes.',
    descriptionZh:
      '需要把底部留给货舱坡道、月球车挂钩或巨型对接口？“吼猴”将一台 125 kN 中型液体燃烧室包裹在 0.60×1.40m 白色流线吊舱内直接挂在燃料箱两侧！高达 ±8° 的大摆角矢量控制还能帮不对称构型的航天飞机轻松配平推力轴线。',
    descriptionEn:
      'Need to keep your rocket’s bottom node clear for rover ramps or docking ports? Mount a pair of Howlers radially on the flanks! Delivers 108 kN SL / 125 kN Vac thrust with wide ±8° gimbal trim ideal for asymmetric shuttle stacks.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2150,
    crashToleranceMS: 10,
    dragCoeff: 0.18,
    techNodeId: 'precision_propulsion',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-19 吼猴 | R | 外壳 0.60 × 1.40 | 出口 0.55 | 喷管长 0.45 | 喷管倾斜 8° | 万向节 ±8°
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 108,
        thrustVacuumKN: 125,
        ispSeaLevel: 275,
        ispVacuum: 305,
        gimbalMaxDeg: 8,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 0.55,
        nozzleOffsetYM: -0.70,
      };
      return buildEngineGeometry({
        id: 'ENG-19',
        tier: 'R',
        totalHeight: 1.40,
        mountHeight: 0,
        powerheadWidth: 0.60,
        nozzleExitWidth: 0.55,
        nozzleLength: 0.45,
        radialBox: { width: 0.60, height: 1.40, tiltDeg: 8 },
        dryMassKg: 850,
        cost: 920,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-20',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“游隼”高效真空深空发动机',
    nameEn: 'AJ-10 "Peregrine" High-Isp Vacuum Engine',
    manufacturerId: 'starward',
    summaryZh: '化学双组元发动机的比冲巅峰（378s）！1.25m 紧凑真空主发，喷管带有标志性加强散热环。',
    summaryEn: 'Pinnacle of chemical bipropellant efficiency (378 s vacuum Isp)! Features a ribbed radiative bell for orbital service modules.',
    descriptionZh:
      '专为“远征”综合服务舱与高价值深空轨道器研发的闭式膨胀循环精品。喷管外壁缠绕多道再生冷却与辐射加强箍，将双组元化学推进剂的真空比冲压榨至惊人的 378 秒，并具备 98 kN 充沛真空推力与 ±3° 精密矢量。',
    descriptionEn:
      'Closed-expander cycle marvel engineered for crewed service modules and interplanetary orbiters. Ribbed cooling bands along its 1.30 m bell push chemical bipropellant efficiency to an exceptional 378 s vacuum Isp at 98 kN thrust.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2150,
    crashToleranceMS: 8,
    dragCoeff: 0.20,
    techNodeId: 'propulsion_systems',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-20 游隼 | S | 总高 2.00 | 安装板 0.08 | 机体宽 0.60 | 出口 1.10 | 喷管长 1.30
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 24,
        thrustVacuumKN: 98,
        ispSeaLevel: 115,
        ispVacuum: 378,
        gimbalMaxDeg: 3,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 1.10,
        nozzleOffsetYM: -1.00,
      };
      return buildEngineGeometry({
        id: 'ENG-20',
        tier: 'S',
        totalHeight: 2.00,
        mountHeight: 0.08,
        powerheadWidth: 0.60,
        nozzleExitWidth: 1.10,
        nozzleLength: 1.30,
        niobiumRatio: 0.40,
        dryMassKg: 780,
        cost: 2100,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-21',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“双子座”一体化油箱双室助推器',
    nameEn: 'LFB KR-1x2 "Gemini" Integrated Twin Booster',
    manufacturerId: 'bedrock',
    summaryZh: '自带 2.5×5.0m 满载双组元贮箱与底部双联大推力喷管（1,280 kN），成对挂载即可组建液体重型火箭！',
    summaryEn: 'All-in-one 2.5×6.4 m liquid booster integrating a 5.0 m propellant tank above twin high-thrust nozzles (1,150 kN SL / 1,280 kN Vac).',
    descriptionZh:
      '磐石重工推崇的“即插即飞”模块化液体助推单元！上半部分直接集成了 5.0m 长的 M 档双组元贮箱（装载 4,400 单位推进剂），底部并排安装两台总推力达 1,150 kN（海平面）/ 1,280 kN（真空）的高推力燃烧室。既可单独作为中型火箭完整的一子级，也可成对挂在重型芯级两侧充当大推力可节流液体助推器！',
    descriptionEn:
      'Bedrock’s plug-and-fly liquid booster stage! Integrates a 2.5×5.0 m bipropellant tank (4,400 u capacity) directly above twin 1.0 m bells pumping out 1,150 kN at liftoff. Use solo as an instant first stage or strap a pair onto heavy cores!',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2250,
    crashToleranceMS: 10,
    dragCoeff: 0.20,
    techNodeId: 'precision_propulsion',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-21 双子座 | M | 总高 6.40 | 油箱段 2.5 × 5.0 | 每个出口 1.00 | 喷管长 1.00 | 两个喷管在 ±0.65
      const fronts = [-0.65, 0.65];
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 1150,
        thrustVacuumKN: 1280,
        ispSeaLevel: 282,
        ispVacuum: 310,
        gimbalMaxDeg: 2,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 1.00,
        nozzleOffsetYM: -3.20,
        nozzleOffsetsXM: fronts,
      };
      return buildEngineGeometry({
        id: 'ENG-21',
        tier: 'M',
        totalHeight: 6.40,
        mountHeight: 0.12,
        powerheadWidth: 2.50,
        nozzleExitWidth: 1.00,
        nozzleLength: 1.00,
        hasIntegratedTankHeight: 5.0,
        integratedResources: {
          liquidFuel: 1980,
          oxidizer: 2420,
        },
        frontNozzleOffsetsX: fronts,
        dryMassKg: 6200,
        cost: 12800,
        engineSpec,
      });
    },
  },
  {
    id: 'ENG-22',
    family: 'ENG',
    uiCategory: 'liquidEngine',
    nameZh: '“旋风”紧凑型多次点火上面级发动机',
    nameEn: 'LV-909 "Cyclone" Lander & Upper-Stage Engine',
    manufacturerId: 'redflame',
    summaryZh: '高度仅 1.20m 的低矮 1.25m 真空发动机（345s 比冲，±4° 矢量），登月着陆器底部的国民神机！',
    summaryEn: 'Squat 1.20 m tall vacuum engine (60 kN, 345 s Isp, ±4° gimbal) short enough to fit neatly between landing legs!',
    descriptionZh:
      '相比修长高挑的“信天翁”，“旋风”最大的优势在于仅 1.20m 的超紧凑高度与 500kg 轻盈干重——装在登月着陆器底部时，普通中型着陆腿就能轻松越过喷口触地！同时具备 60 kN 顺滑可控的真空推力、345s 高比冲与 ±4° 灵敏摆角，是首次载人登月最值得信赖的伙伴。',
    descriptionEn:
      'Where tall vacuum bells scrape the lunar regolith, the squat 1.20 m Cyclone tucks comfortably between standard landing legs! Lightweight (500 kg) with 60 kN vacuum thrust, 345 s Isp, and crisp ±4° vectoring—the beloved go-to engine for Mun and lunar landers.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2100,
    crashToleranceMS: 9,
    dragCoeff: 0.20,
    techNodeId: 'adv_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.4：ENG-22 旋风 | S | 总高 1.20 | 安装板 0.08 | 机体宽 0.50 | 出口 0.90 | 喷管长 0.80 | 万向节 ±4°
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 15,
        thrustVacuumKN: 60,
        ispSeaLevel: 95,
        ispVacuum: 345,
        gimbalMaxDeg: 4,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'kerolox',
        nozzleExitDiameterM: 0.90,
        nozzleOffsetYM: -0.60,
      };
      return buildEngineGeometry({
        id: 'ENG-22',
        tier: 'S',
        totalHeight: 1.20,
        mountHeight: 0.08,
        powerheadWidth: 0.50,
        nozzleExitWidth: 0.90,
        nozzleLength: 0.80,
        niobiumRatio: 0.35,
        dryMassKg: 500,
        cost: 550,
        engineSpec,
      });
    },
  },
];

// ============================================================================
// F. 吸气发动机与进气道（AIR-01 ~ AIR-10，共 10 件）— uiCategory: 'airEngine'
// ============================================================================

function buildJetTailEngineGeometry(opts: {
  id: string;
  tier: SizeTier;
  height: number;
  exitWidth: number;
  bodyMaterial: 'aluminum' | 'stainless' | 'carbonBlack' | 'titaniumGrid';
  nozzleMaterial: 'graphiteNozzle' | 'stainless' | 'copperNozzle';
  dryMassKg: number;
  cost: number;
  engineSpec: EngineSpec;
  hasFanCowl?: boolean;
}): ResolvedPartGeometry {
  const D = SIZE_TIERS[opts.tier].diameter;
  const h = opts.height;
  const hh = h / 2;
  const rH = SIZE_TIERS[opts.tier].ringHeight;
  const yCowlBot = -hh + h * 0.34;

  // 顶部连接机身尾部（宽度精确等于 D），底部收缩为喷口 exitWidth，无底部堆叠节点
  const outlinePolygon: [number, number][] = [
    [-opts.exitWidth / 2, -hh],
    [opts.exitWidth / 2, -hh],
    [D / 2, yCowlBot],
    [D / 2, hh],
    [-D / 2, hh],
    [-D / 2, yCowlBot],
  ];

  const collisionPolygons: [number, number][][] = [
    rectPoly(0, (yCowlBot + hh) / 2, D, hh - yCowlBot),
    frustumPoly(-hh, yCowlBot, opts.exitWidth, D),
  ];

  const drawModules: DrawModule[] = [
    {
      kind: 'cylinder',
      yBottom: yCowlBot,
      yTop: hh,
      width: D,
      material: opts.bodyMaterial,
      weldEveryM: 0.8,
      stringers: !opts.hasFanCowl,
    },
    {
      kind: 'interfaceRing',
      yCenter: hh - rH / 2,
      height: rH,
      width: D,
    },
    {
      kind: 'nozzle',
      xOffset: 0,
      yTop: yCowlBot,
      yBottom: -hh,
      throatWidth: opts.exitWidth * 0.86,
      exitWidth: opts.exitWidth,
      material: opts.nozzleMaterial,
      gimbalable: opts.engineSpec.gimbalMaxDeg > 0,
    },
    {
      kind: 'stencil',
      x: 0,
      y: hh * 0.35,
      text: opts.id,
      sizeM: 0.08 * D,
    },
  ];

  if (opts.hasFanCowl) {
    drawModules.push({
      kind: 'cylinder',
      yBottom: hh - 0.30,
      yTop: hh - rH,
      width: D,
      material: 'carbonBlack',
    });
  }

  const nodes: AttachNode[] = [
    {
      id: 'top',
      type: 'stack',
      x: 0,
      y: hh,
      nx: 0,
      ny: 1,
      tier: opts.tier,
      diameter: D,
    },
    {
      id: 'radial',
      type: 'radial',
      x: -D / 2,
      y: 0.1 * h,
      nx: -1,
      ny: 0,
      tier: 'R',
      diameter: 0,
    },
  ];

  return {
    width: D,
    height: h,
    dryMassKg: opts.dryMassKg,
    cost: opts.cost,
    comX: 0,
    comY: 0.1 * hh,
    outlinePolygon,
    collisionPolygons,
    nodes,
    drawModules,
    resources: {},
    engine: opts.engineSpec,
  };
}

const AIR_ENGINE_AND_INTAKE_PARTS: PartDefinition[] = [
  {
    id: 'AIR-01',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '“微风”小型涡喷发动机',
    nameEn: 'J-33 "Breeze" Basic Turbojet',
    manufacturerId: 'redflame',
    summaryZh: '轻巧省油的 1.25m 亚音速与跨音速喷气发动机，需搭配进气道与液体燃料箱工作。',
    summaryEn: 'Fuel-sipping 1.25 m subsonic/transonic turbojet requiring an air intake and Liquid Fuel.',
    descriptionZh:
      '早期大气层内科学勘测机与教练机的标准动力。直接从进气道吸入富含氧气的大气与微量液体燃料混合燃烧，有效燃油经济性远超任何化学火箭几十倍！在海拔 12 km 以下中低空效率最佳，无法在无氧真空中工作。',
    descriptionEn:
      'Dependable early aviation powerplant burning ambient Intake Air with small amounts of Liquid Fuel for massive atmospheric range. Excels below 12 km altitude; flames out in thin upper air or vacuum.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2000,
    crashToleranceMS: 10,
    dragCoeff: 0.18,
    techNodeId: 'aviation',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry =>
      buildJetTailEngineGeometry({
        id: 'AIR-01',
        tier: 'S',
        height: 1.30,
        exitWidth: 0.86,
        bodyMaterial: 'aluminum',
        nozzleMaterial: 'graphiteNozzle',
        dryMassKg: 950,
        cost: 1200,
        engineSpec: {
          thrustSeaLevelKN: 95,
          thrustVacuumKN: 0,
          ispSeaLevel: 6400,
          ispVacuum: 100,
          gimbalMaxDeg: 2,
          throttleable: true,
          minThrottle: 0.0,
          propellants: { liquidFuel: 1, intakeAir: 15 },
          plumeType: 'jetDry',
          nozzleExitDiameterM: 0.86,
          nozzleOffsetYM: -0.65,
        },
      }),
  },
  {
    id: 'AIR-02',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '“飓风”高涵道比大涡扇发动机',
    nameEn: 'J-90 "Hurricane" High-Bypass Turbofan',
    manufacturerId: 'galaxy_tour',
    summaryZh: '2.5m 宽体客机级巨型高涵道比涡扇短舱（320 kN），自带辅助唇口进气，巡航油耗低至极致！',
    summaryEn: '2.5 m widebody airliner high-bypass turbofan nacelle (320 kN) delivering unmatched subsonic fuel economy.',
    descriptionZh:
      '银河观光远程客机与空射运载母机的巨型涡扇动力短舱，既可轴向装在机身尾部，也可成对翼吊在重型机翼下方。内置 1.0 m² 前缘风扇进气面积，单发静推力高达 320 kN，能轻松推着上百吨的亚音速巡航大飞机环绕赤道飞行！',
    descriptionEn:
      'Massive 2.5 m high-bypass turbofan nacelle built for heavy transports and air-launch carrier aircraft. Mount inline or sling under heavy wings for 320 kN of quiet, ultra-efficient subsonic thrust (includes a built-in 1.0 m² fan intake).',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 1950,
    crashToleranceMS: 10,
    dragCoeff: 0.20,
    techNodeId: 'ground_vehicles',
    capabilities: {
      intakeAreaM2: 1.0,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      const geo = buildJetTailEngineGeometry({
        id: 'AIR-02',
        tier: 'M',
        height: 2.10,
        exitWidth: 1.75,
        bodyMaterial: 'thermalWhite' as 'aluminum',
        nozzleMaterial: 'stainless',
        dryMassKg: 2850,
        cost: 3400,
        hasFanCowl: true,
        engineSpec: {
          thrustSeaLevelKN: 320,
          thrustVacuumKN: 0,
          ispSeaLevel: 10500,
          ispVacuum: 100,
          gimbalMaxDeg: 0,
          throttleable: true,
          minThrottle: 0.0,
          propellants: { liquidFuel: 1, intakeAir: 22 },
          plumeType: 'jetDry',
          nozzleExitDiameterM: 1.75,
          nozzleOffsetYM: -1.05,
        },
      });
      geo.resources = { intakeAir: 3.0 };
      return geo;
    },
  },
  {
    id: 'AIR-03',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '“猎豹”加力超音速涡喷发动机',
    nameEn: 'J-404 "Cheetah" Afterburning Turbofan',
    manufacturerId: 'redflame',
    summaryZh: '配备可调收敛扩张花瓣喷口与 ±8° 三维矢量的高推重比加力涡喷，喷射炽烈马赫环尾焰！',
    summaryEn: 'High-TWR supersonic fighter engine sporting variable petal nozzles, ±8° thrust vectoring, and blazing shock-diamond afterburner!',
    descriptionZh:
      '为突破音障与挑战 3 马赫高空极速而生的高性能军用级加力涡喷发动机。钛黑收敛扩张花瓣尾喷口支持高达 ±8° 的超机动矢量偏转，点燃加力燃烧室后尾焰会拉出一串凌厉的橙蓝色马赫激波环，赋予战斗机与超声速验证机无与伦比的爬升率！',
    descriptionEn:
      'Built to shatter the sound barrier up to Mach 3+. Variable titanium petal nozzles vector through ±8° for extreme agility while lighting the afterburner unleashes a chain of glowing Mach shock diamonds.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2300,
    crashToleranceMS: 12,
    dragCoeff: 0.16,
    techNodeId: 'supersonic_flight',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry =>
      buildJetTailEngineGeometry({
        id: 'AIR-03',
        tier: 'S',
        height: 1.65,
        exitWidth: 0.92,
        bodyMaterial: 'stainless',
        nozzleMaterial: 'graphiteNozzle',
        dryMassKg: 1350,
        cost: 2400,
        engineSpec: {
          thrustSeaLevelKN: 145,
          thrustVacuumKN: 0,
          ispSeaLevel: 4500,
          ispVacuum: 100,
          gimbalMaxDeg: 8,
          throttleable: true,
          minThrottle: 0.0,
          propellants: { liquidFuel: 1, intakeAir: 12 },
          plumeType: 'jetAfterburn',
          nozzleExitDiameterM: 0.92,
          nozzleOffsetYM: -0.825,
        },
      }),
  },
  {
    id: 'AIR-04',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '“狂飙”协同吸气/火箭双模发动机',
    nameEn: 'CR-7 "Tempest" SABRE Dual-Mode Engine',
    manufacturerId: 'redflame',
    summaryZh: 'SSTO 空天飞机终极神机！支持飞行中一键在“吸气高超音速模式”与“闭式双组元火箭循环”间无缝切换！',
    summaryEn: 'Ultimate SSTO spaceplane powerplant! Seamlessly switches mid-flight between air-breathing hypersonic ramjet and closed-cycle rocket!',
    descriptionZh:
      '单级入轨（SSTO）空天飞机皇冠上的明珠！在海拔 26 km 以下使用吸气模式，以 3,400s 超高有效比冲将飞机加速至 5 马赫高超音速；当高空氧气稀薄进气不足时，一键切换至闭式火箭循环（`dualModeClosed`），直接燃烧机内双组元液体燃料与氧化剂（185 kN 推力、308s 真空比冲），一鼓作气冲入地球轨道！强烈推荐串联在 AIR-10 预冷器后方。',
    descriptionEn:
      'Crown jewel of Single-Stage-To-Orbit aerospaceplanes! Accelerates past Mach 5 in air-breathing mode at 3,400 s Isp, then switches seamlessly at the edge of space to closed-cycle bipropellant rocket mode (185 kN, 308 s vacuum Isp) to circularize in orbit! Pair inline behind an AIR-10 Precooler.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S', dualMode: 'airBreathing' },
    maxTempK: 2600,
    crashToleranceMS: 14,
    dragCoeff: 0.16,
    techNodeId: 'hypersonic_flight',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const closedSpec = {
        thrustSeaLevelKN: 155,
        thrustVacuumKN: 185,
        ispSeaLevel: 275,
        ispVacuum: 308,
        propellants: { ...BIPROP_RATIO },
        plumeType: 'methalox' as const,
      };
      const isClosed = variant.dualMode === 'closedCycle';
      const engineSpec: EngineSpec = isClosed
        ? {
            thrustSeaLevelKN: closedSpec.thrustSeaLevelKN,
            thrustVacuumKN: closedSpec.thrustVacuumKN,
            ispSeaLevel: closedSpec.ispSeaLevel,
            ispVacuum: closedSpec.ispVacuum,
            gimbalMaxDeg: 4,
            throttleable: true,
            minThrottle: 0.0,
            propellants: closedSpec.propellants,
            plumeType: closedSpec.plumeType,
            nozzleExitDiameterM: 0.96,
            nozzleOffsetYM: -0.975,
            dualModeClosed: closedSpec,
          }
        : {
            thrustSeaLevelKN: 135,
            thrustVacuumKN: 0,
            ispSeaLevel: 3400,
            ispVacuum: 100,
            gimbalMaxDeg: 4,
            throttleable: true,
            minThrottle: 0.0,
            propellants: { liquidFuel: 1, intakeAir: 8 },
            plumeType: 'jetAfterburn',
            nozzleExitDiameterM: 0.96,
            nozzleOffsetYM: -0.975,
            dualModeClosed: closedSpec,
          };

      return buildJetTailEngineGeometry({
        id: 'AIR-04',
        tier: 'S',
        height: 1.95,
        exitWidth: 0.96,
        bodyMaterial: 'carbonBlack',
        nozzleMaterial: 'stainless',
        dryMassKg: 1950,
        cost: 6000,
        engineSpec,
      });
    },
  },
  {
    id: 'AIR-05',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '“清风”无刷电动螺旋桨',
    nameEn: 'EP-50 "Zephyr" Electric Propeller',
    manufacturerId: 'farview',
    summaryZh: '仅消耗电力驱动的异星大气电动螺旋桨（支持 S 机头轴装与 R 翼吊），可在无氧的火星、金星与泰坦无限续航巡飞！',
    summaryEn: 'Pure-electric atmospheric propeller (S nose-mount or R wing-pod) capable of solar-powered flight on Mars, Venus, and Titan!',
    descriptionZh:
      '传统涡喷发动机在缺氧的火星二氧化碳大气或泰坦氮气大气中完全无法点火，而“清风”高扭矩无刷直驱螺旋桨只需太阳翼或 RTG 供电，只要存在大气介质即可产生强劲拉力（内置微进气传感器检测大气密度，真空中推力归零）！支持 S 档机头安装或 R 档双发翼吊。',
    descriptionEn:
      'Jet engines suffocate in oxygen-free alien skies, but the Zephyr brushless electric prop thrives anywhere an atmosphere exists! Powered by solar arrays or RTGs, it unlocks endless aerial exploration over Mars canyons, Venus clouds, and Titan lakes.',
    availableTiers: ['S', 'R'],
    defaultVariant: { tier: 'S' },
    maxTempK: 1700,
    crashToleranceMS: 10,
    dragCoeff: 0.16,
    techNodeId: 'ground_vehicles',
    capabilities: {
      intakeAreaM2: 0.4,
    },
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const isRadial = variant.tier === 'R';
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: isRadial ? 22 : 42,
        thrustVacuumKN: 0,
        ispSeaLevel: 12000,
        ispVacuum: 1,
        gimbalMaxDeg: 0,
        throttleable: true,
        minThrottle: 0.0,
        propellants: { electric: isRadial ? 3.5 : 6.5, intakeAir: 0.4 },
        plumeType: 'propeller',
        nozzleExitDiameterM: isRadial ? 1.1 : 1.8,
        nozzleOffsetYM: 0.15,
      };

      if (isRadial) {
        const w = 0.45;
        const h = 0.75;
        const outline = rectPoly(0, 0, w, h);
        return {
          width: w,
          height: h,
          dryMassKg: 140,
          cost: 850,
          comX: 0,
          comY: 0,
          outlinePolygon: outline,
          collisionPolygons: [outline],
          nodes: [
            {
              id: 'radial',
              type: 'radial',
              x: -w / 2,
              y: -0.05,
              nx: -1,
              ny: 0,
              tier: 'R',
              diameter: 0,
            },
          ],
          drawModules: [
            {
              kind: 'cylinder',
              yBottom: -h / 2,
              yTop: h * 0.15,
              width: w,
              material: 'thermalWhite',
            },
            {
              kind: 'nosecone',
              yBottom: h * 0.15,
              yTop: h / 2,
              baseWidth: w * 0.7,
              profile: 'blunt',
              material: 'brandRed',
            },
            // 左右碳纤维螺旋桨叶
            {
              kind: 'box',
              cx: 0,
              cy: h * 0.18,
              width: 1.25,
              height: 0.07,
              radius: 0.02,
              material: 'carbonBlack',
            },
          ],
          resources: { intakeAir: 1.0 },
          engine: engineSpec,
        };
      }

      // S 档机头安装（底部 S 堆叠节点精确宽 1.25m）
      const D = SIZE_TIERS.S.diameter; // 1.25
      const h = 0.65;
      const hh = h / 2;
      const rH = SIZE_TIERS.S.ringHeight;
      const outline = frustumPoly(-hh, hh, D, 0.32);

      return {
        width: D,
        height: h,
        dryMassKg: 260,
        cost: 1450,
        comX: 0,
        comY: -0.08,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({ height: h, topTier: null, bottomTier: 'S' }),
        drawModules: [
          {
            kind: 'frustum',
            yBottom: -hh,
            yTop: 0.05,
            bottomWidth: D,
            topWidth: 0.56,
            material: 'thermalWhite',
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + rH / 2,
            height: rH,
            width: D,
          },
          {
            kind: 'nosecone',
            yBottom: 0.05,
            yTop: hh,
            baseWidth: 0.52,
            profile: 'blunt',
            material: 'brandRed',
          },
          {
            kind: 'box',
            cx: 0,
            cy: 0.08,
            width: 1.95,
            height: 0.09,
            radius: 0.03,
            material: 'carbonBlack',
          },
        ],
        resources: { intakeAir: 1.5 },
        engine: engineSpec,
      };
    },
  },

  // --- 5 款进气道 (AIR-06 ~ AIR-10) ---
  {
    id: 'AIR-06',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '圆形亚音速进气道',
    nameEn: 'Circular Subsonic Pitot Intake',
    manufacturerId: 'galaxy_tour',
    summaryZh: '装在机身或发动机短舱前端的 1.25m 圆形皮托进气口，低速跑道起飞吸气量充沛。',
    summaryEn: '1.25 m circular pitot intake providing generous static airflow during low-speed runway takeoffs.',
    descriptionZh:
      '配有抛光铝合金圆润唇口与防异物钛合金护网的亚音速进气道。在低速滑跑与亚音速巡航段进气效率极高，底部为标准 S 档堆叠接口。',
    descriptionEn:
      'Features a rounded aluminum intake lip and titanium FOD mesh screen. Delivers high static airflow during runway acceleration and subsonic flight via a standard S-tier aft mount.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 1950,
    crashToleranceMS: 10,
    dragCoeff: 0.16,
    techNodeId: 'aviation',
    capabilities: {
      intakeAreaM2: 0.95,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      const D = SIZE_TIERS.S.diameter; // 1.25
      const h = 0.45;
      const hh = h / 2;
      const rH = SIZE_TIERS.S.ringHeight;
      const outline = frustumPoly(-hh, hh, D, D * 0.88);
      return {
        width: D,
        height: h,
        dryMassKg: 105,
        cost: 380,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({ height: h, topTier: null, bottomTier: 'S' }),
        drawModules: [
          {
            kind: 'frustum',
            yBottom: -hh,
            yTop: hh,
            bottomWidth: D,
            topWidth: D * 0.88,
            material: 'thermalWhite',
          },
          {
            kind: 'cylinder',
            yBottom: hh - 0.10,
            yTop: hh,
            width: D * 0.88,
            material: 'titaniumGrid',
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + rH / 2,
            height: rH,
            width: D,
          },
        ],
        resources: { intakeAir: 2.0 },
      };
    },
  },
  {
    id: 'AIR-07',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '激波锥高超音速进气道',
    nameEn: 'Shock-Cone Ram Air Intake',
    manufacturerId: 'redflame',
    summaryZh: '带中心斜激波压缩尖锥的 1.25m 耐高温进气道，专为 2~6 马赫高超音速与 SSTO 空天飞机设计！',
    summaryEn: '1.25 m high-temp shock-cone intake engineered for Mach 2–6 supersonic jets and SSTO orbital climbs!',
    descriptionZh:
      '利用伸出唇口前方的钛合金尖锥产生附体斜激波，将高超音速来流高效减速增压后送入压气机！耐温高达 2600K 且高速波阻极低，是搭配“猎豹”加力涡喷与“狂飙”双模发动机冲击轨道速度的必备机头/短舱进气道。',
    descriptionEn:
      'Projects a sharp titanium center spike ahead of a carbon-lip cowl to compress supersonic airflow via oblique shockwaves. Rated to 2600 K with minimal wave drag—essential for Mach 5 SSTO ascents.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2600,
    crashToleranceMS: 12,
    dragCoeff: 0.11,
    techNodeId: 'supersonic_flight',
    capabilities: {
      intakeAreaM2: 1.45,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      const D = SIZE_TIERS.S.diameter; // 1.25
      const h = 1.35;
      const hh = h / 2;
      const yLip = 0.05;
      const rH = SIZE_TIERS.S.ringHeight;
      const outline: [number, number][] = [
        [-D / 2, -hh],
        [D / 2, -hh],
        [D * 0.44, yLip],
        [0.04, hh],
        [-0.04, hh],
        [-D * 0.44, yLip],
      ];
      return {
        width: D,
        height: h,
        dryMassKg: 185,
        cost: 980,
        comX: 0,
        comY: -0.22,
        outlinePolygon: outline,
        collisionPolygons: [
          frustumPoly(-hh, yLip, D, D * 0.88),
          frustumPoly(yLip, hh, D * 0.45, 0.08),
        ],
        nodes: makeStackNodes({ height: h, topTier: null, bottomTier: 'S' }),
        drawModules: [
          {
            kind: 'frustum',
            yBottom: -hh,
            yTop: yLip,
            bottomWidth: D,
            topWidth: D * 0.88,
            material: 'thermalWhite',
          },
          {
            kind: 'cylinder',
            yBottom: yLip - 0.10,
            yTop: yLip,
            width: D * 0.88,
            material: 'carbonBlack',
          },
          {
            kind: 'nosecone',
            yBottom: yLip - 0.06,
            yTop: hh,
            baseWidth: D * 0.52,
            profile: 'ogive',
            material: 'titaniumGrid',
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + rH / 2,
            height: rH,
            width: D,
          },
        ],
        resources: { intakeAir: 3.5 },
      };
    },
  },
  {
    id: 'AIR-08',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '侧置斜切斗形进气口',
    nameEn: 'XM-G50 Radial Scoop Air Intake',
    manufacturerId: 'redflame',
    summaryZh: '贴附在机身或座舱两侧的径向超音速斜切进气斗，不占用机头与机尾堆叠节点。',
    summaryEn: 'Side-mounted radial diverterless scoop intake that frees up nose and tail stack nodes for cockpits and radars.',
    descriptionZh:
      '当你的机头已经安装了“雷鸟”或“苍鹰”驾驶座舱时，在机身两侧对称贴上一对侧置斜切斗形进气口即可为尾部涡喷发动机输送充足气流！流线修长的白黑导流罩风阻极低。',
    descriptionEn:
      'When your aircraft’s nose is occupied by a crew cockpit, mount a symmetric pair of radial scoop intakes along the fuselage flanks for low-drag supersonic airflow.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2400,
    crashToleranceMS: 12,
    dragCoeff: 0.12,
    techNodeId: 'supersonic_flight',
    capabilities: {
      intakeAreaM2: 0.75,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      const w = 0.34;
      const h = 1.35;
      const hh = h / 2;
      const outline: [number, number][] = [
        [-w / 2, -hh],
        [w * 0.22, -hh],
        [w / 2, hh * 0.46],
        [-w / 2, hh],
      ];
      return {
        width: w,
        height: h,
        dryMassKg: 80,
        cost: 460,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: [
          {
            id: 'radial',
            type: 'radial',
            x: -w / 2,
            y: 0,
            nx: -1,
            ny: 0,
            tier: 'R',
            diameter: 0,
          },
        ],
        drawModules: [
          {
            kind: 'polygon',
            points: outline,
            material: 'thermalWhite',
          },
          // 朝向机头 (+y) 斜切张开的深碳黑超音速激波进气唇口
          {
            kind: 'polygon',
            points: [
              [-w * 0.46, hh * 0.36],
              [w * 0.46, hh * 0.44],
              [-w * 0.46, hh * 0.94],
            ],
            material: 'carbonBlack',
            flatShade: true,
          },
        ],
        resources: { intakeAir: 1.6 },
      };
    },
  },
  {
    id: 'AIR-09',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '空天机身双侧进气道（P2）',
    nameEn: 'AeroFlow P2 Inline Diverter Intake',
    manufacturerId: 'starward',
    summaryZh: '串联在 P2 扁平机身中段的双侧嵌入式超音速进气模块，外观与空天客舱及 P2 油箱浑然一体。',
    summaryEn: 'Inline P2 lifting-body dual-ramp intake module blending seamlessly between P2 cabins and spaceplane tanks.',
    descriptionZh:
      '专为 P2 扁平升力体空天飞机打造的机身中段串联式双进气道。两侧内嵌附面层隔道与碳纤维压缩斜板，腹部延续耐高温黑色防热瓦折线，单件即可喂饱两台“猎豹”或“狂飙”发动机！',
    descriptionEn:
      'Inline dual-ramp supersonic intake sculpted to match P2 spaceplane fuselages. Dual carbon-black inlet ducts and belly heat-tile trim supply enough airflow to feed twin high-performance jets.',
    availableTiers: ['P2'],
    defaultVariant: { tier: 'P2' },
    maxTempK: 2600,
    crashToleranceMS: 16,
    dragCoeff: 0.14,
    techNodeId: 'supersonic_flight',
    capabilities: {
      intakeAreaM2: 1.60,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      const D = SIZE_TIERS.P2.diameter; // 1.5
      const h = 1.60;
      const hh = h / 2;
      const rH = SIZE_TIERS.P2.ringHeight;
      const outline = rectPoly(0, 0, D, h);
      return {
        width: D,
        height: h,
        dryMassKg: 260,
        cost: 1200,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier: 'P2',
          bottomTier: 'P2',
          includeRadialSurface: true,
          radialHalfWidth: D / 2,
        }),
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: hh,
            width: D,
            material: 'thermalWhite',
          },
          // +x 机腹连续黑色防热瓦折线（与 CMD-06 / CRW-08 / TNK-10 严丝合缝贯通）
          {
            kind: 'box',
            cx: 0.58,
            cy: 0,
            width: 0.32,
            height: h - 0.14,
            material: 'heatTile',
            panelLines: true,
          },
          // 侧面中上部斜切超音速进气压缩斜板与深色喉道
          {
            kind: 'polygon',
            points: [
              [-0.44, -0.48],
              [0.08, -0.48],
              [0.08, 0.32],
              [-0.44, 0.56],
            ],
            material: 'titaniumGrid',
          },
          {
            kind: 'polygon',
            points: [
              [-0.4, 0.18],
              [0.04, 0.12],
              [0.04, 0.32],
              [-0.4, 0.52],
            ],
            material: 'carbonBlack',
            flatShade: true,
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - rH / 2,
            height: rH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + rH / 2,
            height: rH,
            width: D,
          },
        ],
        resources: { intakeAir: 4.0 },
      };
    },
  },
  {
    id: 'AIR-10',
    family: 'AIR',
    uiCategory: 'airEngine',
    nameZh: '“寒霜”高超音速发动机预冷器',
    nameEn: 'CryoCore Hypersonic Engine Precooler',
    manufacturerId: 'redflame',
    summaryZh: '串联在“狂飙”双模发动机前方的 1.25m 微通道换热段，兼具辅助进气、120 kW 主动散热与少量液燃储备！',
    summaryEn: '1.25 m micro-channel heat-exchanger inline duct combining auxiliary air intake, 120 kW engine cooling, and 45 u Liquid Fuel!',
    descriptionZh:
      '突破 5 马赫热障的黑科技！利用数千根极细微通道管路中的低温液体燃料，在 0.01 秒内将上千摄氏度的冲压灼热空气骤冷至常温后送入发动机，防止高超音速飞行时发动机过热爆炸。兼具 1.2 m² 侧向辅助百叶进气、120 kW 主动散热能力与 45 单位液体燃料缓冲容积。',
    descriptionEn:
      'Micro-channel cryogenic heat exchanger designed to mount directly ahead of AIR-04 Tempest dual-mode engines. Quenches Mach 5 ram-heated air in milliseconds while providing 1.2 m² auxiliary intake area, 120 kW active cooling, and 45 u of Liquid Fuel.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2650,
    crashToleranceMS: 14,
    dragCoeff: 0.14,
    techNodeId: 'hypersonic_flight',
    capabilities: {
      intakeAreaM2: 1.20,
      radiatorCoolingKW: 120,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      const D = SIZE_TIERS.S.diameter; // 1.25
      const h = 1.50;
      const hh = h / 2;
      const rH = SIZE_TIERS.S.ringHeight;
      const outline = rectPoly(0, 0, D, h);
      return {
        width: D,
        height: h,
        dryMassKg: 220,
        cost: 1650,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier: 'S',
          bottomTier: 'S',
          includeRadialSurface: true,
          radialHalfWidth: D / 2,
        }),
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: hh,
            width: D,
            material: 'aluminum',
          },
          {
            kind: 'box',
            cx: 0,
            cy: 0,
            width: D * 0.78,
            height: h * 0.62,
            material: 'titaniumGrid',
            panelLines: true,
          },
          {
            kind: 'propellantBand',
            yCenter: hh - rH - 0.06,
            height: 0.08,
            width: D,
            propellantStyle: 'lfOnly',
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - rH / 2,
            height: rH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + rH / 2,
            height: rH,
            width: D,
          },
        ],
        resources: {
          intakeAir: 5.0,
          liquidFuel: 45,
        },
      };
    },
  },
];

// ============================================================================
// G. 固体助推器（SRB-01 ~ SRB-10，共 10 件）— uiCategory: 'solid'
// ============================================================================

const SOLID_BOOSTER_PARTS: PartDefinition[] = [
  {
    id: 'SRB-01',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '“跳蚤”微型固体助推器',
    nameEn: 'RT-5 "Flea" Micro Solid Booster',
    manufacturerId: 'bedrock',
    summaryZh: '0.625m×1.5m 短粗平顶固体火箭，点火后狂暴喷射约 9 秒，一飞冲天的廉价亚轨道起步神器！',
    summaryEn: 'Stubby 0.625×1.5 m solid propellant keg delivering a fierce 9-second kick off the launchpad for pennies.',
    descriptionZh:
      '许多传奇航天工程的第一声轰鸣都来自这只装满高氯酸铵复合推进剂的小铁桶！造价极其低廉，推力高达 192 kN。注意所有固体助推器的铁律：一旦点火即全功率燃烧直至燃料耗尽，中途无法节流或关车——请提前检查你的降落伞分级顺序！',
    descriptionEn:
      'Countless space programs owe their very first launch to this stubby steel drum packed with composite solid propellant! Dirt-cheap and punchy (162 kN SL / 192 kN Vac for ~9 s). Once lit, solid boosters cannot be throttled or shut down!',
    availableTiers: ['XS'],
    defaultVariant: { tier: 'XS' },
    maxTempK: 2000,
    crashToleranceMS: 10,
    dragCoeff: 0.24,
    techNodeId: 'basic_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-01 跳蚤 | XS | 总长 1.5 | 平顶节点 | 喷管出口/长 0.40 / 0.30 | 分段环 1
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 162,
        thrustVacuumKN: 192,
        ispSeaLevel: 140,
        ispVacuum: 165,
        gimbalMaxDeg: 0,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: 0.40,
        nozzleOffsetYM: -0.75,
      };
      return buildSrbGeometry({
        id: 'SRB-01',
        tier: 'XS',
        bodyLength: 1.20, // 1.20 + 0.30 = 1.50m 精确总长
        nozzleExitWidth: 0.40,
        nozzleLength: 0.30,
        segmentCount: 1,
        dryMassKg: 420,
        solidFuelUnits: 140,
        cost: 200,
        engineSpec,
      });
    },
  },
  {
    id: 'SRB-02',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '“铁锤”短型固体助推器',
    nameEn: 'RT-10 "Hammer" Short Solid Booster',
    manufacturerId: 'bedrock',
    summaryZh: '开局解锁的 1.25m×3.0m 标准固体助推器，约 24 秒持续推力，兼顾探空主级与侧面捆绑助推。',
    summaryEn: 'Starter 1.25×3.0 m solid rocket motor delivering ~24 seconds of punchy liftoff thrust.',
    descriptionZh:
      '磐石重工最畅销的入门级 1.25m 固体火箭发动机。3.0m 紧凑筒身装填 375 单位高能固体药柱，既可直接顶着 CMD-01“雨燕”指令舱直冲高层大气采集科学点，也可成对挂在液体芯级两侧提供经济实惠的起飞推重比补偿。',
    descriptionEn:
      'Bedrock’s bestselling 1.25 m starter SRB. At 3.0 m tall with 375 u of solid grain, it excels both as a solo suborbital sounding booster beneath a Swift capsule and as twin strap-on liftoff helpers.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2050,
    crashToleranceMS: 10,
    dragCoeff: 0.22,
    techNodeId: 'start',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-02 锤 | S | 总长 3.0 | 平顶节点 | 0.80 / 0.50 | 分段环 1
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 198,
        thrustVacuumKN: 228,
        ispSeaLevel: 170,
        ispVacuum: 195,
        gimbalMaxDeg: 0,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: 0.80,
        nozzleOffsetYM: -1.50,
      };
      return buildSrbGeometry({
        id: 'SRB-02',
        tier: 'S',
        bodyLength: 2.50, // 2.50 + 0.50 = 3.00m 精确总长
        nozzleExitWidth: 0.80,
        nozzleLength: 0.50,
        segmentCount: 1,
        dryMassKg: 750,
        solidFuelUnits: 375,
        cost: 400,
        engineSpec,
      });
    },
  },
  {
    id: 'SRB-03',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '“雷鸣”加长三段固体助推器',
    nameEn: 'BACC "Thunder" Extended Solid Booster',
    manufacturerId: 'bedrock',
    summaryZh: '1.25m×7.0m 修长三段式固体助推器，燃烧时间超 41 秒，早期液体运载火箭最强侧面外挂拍档！',
    summaryEn: '7.0 m tall three-segment 1.25 m strap-on SRB delivering over 41 seconds of sustained 305 kN boost.',
    descriptionZh:
      '在“铁锤”基础上串联扩充至三段药柱、全长 7.0m 的正规运载火箭助推器。超过 41 秒的长效工作时间与 210s 真空比冲能够一路护送芯级冲出稠密对流层，别忘了在顶部扣上一枚气动鼻锥并在侧面加装 SRB-07 分离推进器以确保安全抛离！',
    descriptionEn:
      'Stretches the 1.25 m SRB casing to 7.0 m across three propellant segments, burning for over 41 seconds to carry orbital rockets high through the troposphere. Cap the flat top node with an aerodynamic nosecone!',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2100,
    crashToleranceMS: 10,
    dragCoeff: 0.22,
    techNodeId: 'start',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-03 雷鸣 | S | 总长 7.0 | 平顶节点 | 0.85 / 0.60 | 分段环 3
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 265,
        thrustVacuumKN: 305,
        ispSeaLevel: 175,
        ispVacuum: 210,
        gimbalMaxDeg: 0,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: 0.85,
        nozzleOffsetYM: -3.50,
      };
      return buildSrbGeometry({
        id: 'SRB-03',
        tier: 'S',
        bodyLength: 6.40, // 6.40 + 0.60 = 7.00m 精确总长
        nozzleExitWidth: 0.85,
        nozzleLength: 0.60,
        segmentCount: 3,
        dryMassKg: 1500,
        solidFuelUnits: 820,
        cost: 850,
        engineSpec,
      });
    },
  },
  {
    id: 'SRB-04',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '“袋鼠”中型棋盘格固体助推器',
    nameEn: 'S2-17 "Wallaby" Medium Solid Booster',
    manufacturerId: 'bedrock',
    summaryZh: '2.5m×11.0m 黑白滚转棋盘格涂装中型助推器，配备 ±2° 柔性摆动喷管与 685 kN 浑厚推力！',
    summaryEn: '2.5×11.0 m roll-checkerboard medium SRB equipped with ±2° flexible-bearing gimbal and 685 kN thrust.',
    descriptionZh:
      '外观极具试验场复古魅力的 2.5m×11.0m 大容量固体助推器，筒身每 2.75m 喷涂黑白交替光学滚转跟踪棋盘纹。首次在固体喷管上引入 ±2° 柔性橡胶轴承矢量控制，即使单发作为中型固体运载火箭一子级也能稳健控姿！',
    descriptionEn:
      'Dressed in iconic black-and-white optical roll-tracking checkerboard bands every 2.75 m, this 2.5×11.0 m powerhouse introduces ±2° flex-seal nozzle vectoring and 60+ seconds of 610–685 kN boost.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2150,
    crashToleranceMS: 12,
    dragCoeff: 0.22,
    techNodeId: 'general_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-04 袋鼠 | M | 总长 11.0 | 平顶节点 | 1.60 / 1.00 | 每 2.75m 一圈，黑白交替
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 610,
        thrustVacuumKN: 685,
        ispSeaLevel: 195,
        ispVacuum: 225,
        gimbalMaxDeg: 2,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: 1.60,
        nozzleOffsetYM: -5.50,
      };
      return buildSrbGeometry({
        id: 'SRB-04',
        tier: 'M',
        bodyLength: 10.00, // 10.00 + 1.00 = 11.00m 精确总长
        nozzleExitWidth: 1.60,
        nozzleLength: 1.00,
        segmentCount: 4,
        checkerSegments: true,
        dryMassKg: 4200,
        solidFuelUnits: 2600,
        cost: 2400,
        engineSpec,
      });
    },
  },
  {
    id: 'SRB-05',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '“重锤”大型平顶固体助推器',
    nameEn: 'S3-14 "Sledgehammer" Heavy Solid Booster',
    manufacturerId: 'bedrock',
    summaryZh: '3.75m×14.0m 巨型平顶四段固体芯级/助推器，爆发 1,660 kN 推力并支持顶部继续堆叠上面级！',
    summaryEn: 'Colossal 3.75×14.0 m flat-top heavy solid motor (1,480 kN SL / 1,660 kN Vac) ready to stack upper stages directly atop.',
    descriptionZh:
      '直径 3.75m、全长 14.0m 的重型平顶四段式固体火箭第一级。与自带封闭鼻锥的“撼地”不同，“重锤”保留了标准 L 档顶部接口环，允许你直接在它头顶串联液体第二级与重型载荷整流罩，打造响应神速的全固液混合重型运载火箭！自带 ±3° 矢量摆角。',
    descriptionEn:
      'Massive 3.75×14.0 m four-segment heavy solid motor featuring an open L-tier top ring. Stack a liquid second stage directly on top for rapid-response heavy-lift launches backed by 1,480 kN liftoff thrust and ±3° gimbal control.',
    availableTiers: ['L'],
    defaultVariant: { tier: 'L' },
    maxTempK: 2200,
    crashToleranceMS: 14,
    dragCoeff: 0.22,
    techNodeId: 'heavy_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-05 重锤 | L | 总长 14.0 | 平顶节点 | 2.40 / 1.40 | 分段环 4
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 1480,
        thrustVacuumKN: 1660,
        ispSeaLevel: 202,
        ispVacuum: 232,
        gimbalMaxDeg: 3,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: 2.40,
        nozzleOffsetYM: -7.00,
      };
      return buildSrbGeometry({
        id: 'SRB-05',
        tier: 'L',
        bodyLength: 12.60, // 12.60 + 1.40 = 14.00m 精确总长
        nozzleExitWidth: 2.40,
        nozzleLength: 1.40,
        segmentCount: 4,
        dryMassKg: 9500,
        solidFuelUnits: 6400,
        cost: 6200,
        engineSpec,
      });
    },
  },
  {
    id: 'SRB-06',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '“撼地”四段拼接超重型助推器',
    nameEn: 'RSRM-4 "Earthshaker" Segmented Booster',
    manufacturerId: 'bedrock',
    summaryZh: '自带一体化气动鼻锥与 1.15D 外扩锥形尾裙的航天飞机级四段巨型助推器（支持 M / L 双档，最高 3,580 kN）！',
    summaryEn: 'Shuttle-heritage four-segment monster SRB with built-in nosecone and 1.15D flared aft skirt (M & L tiers, up to 3,580 kN)!',
    descriptionZh:
      '致敬经典航天飞机与 SLS 重型捆绑固体助推器！由四节超长高强钢药柱通过三条明显工厂销钉接缝环拼接而成，顶部自带 1.5D 正切尖拱鼻锥，底部配有外扩至 1.15D 的标志性白色热防护锥形尾裙与 ±4° 液压万向节。成对挂在低温橙色泡沫主油箱两侧，点火瞬间白烟滚滚、地动山摇！',
    descriptionEn:
      'Iconic four-segment strap-on mega-booster complete with three pinned field joints, an integrated 1.5D ogive nosecap, a 1.15D flared aft thermal skirt, and ±4° hydraulic gimbal. Mount a pair flanking an orange-foam core tank for thunderous heavy-lift ascents!',
    availableTiers: ['M', 'L'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2300,
    crashToleranceMS: 15,
    dragCoeff: 0.18,
    techNodeId: 'very_heavy_rocketry',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-06 撼地 | M / L | 4 段 × 4.5 (M=18.0m) 或 6.0 (L=24.0m)，加鼻锥 1.5D | 顶部鼻锥 | 尾裙外扩到 1.15D | 3 条接缝环
      const tier: SizeTier = variant.tier === 'L' ? 'L' : 'M';
      const isL = tier === 'L';
      const D = SIZE_TIERS[tier].diameter;
      const bodyLen = isL ? 24.0 : 18.0; // 4 * 6.0 or 4 * 4.5
      const nozzleLen = isL ? 1.80 : 1.25;
      const nozzleExit = Number((0.78 * D).toFixed(3));
      const noseH = 1.5 * D;
      const totalH = bodyLen + noseH + nozzleLen;

      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: isL ? 3150 : 1180,
        thrustVacuumKN: isL ? 3580 : 1340,
        ispSeaLevel: isL ? 212 : 208,
        ispVacuum: isL ? 242 : 238,
        gimbalMaxDeg: 4,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: nozzleExit,
        nozzleOffsetYM: -totalH / 2,
      };

      const geo = buildSrbGeometry({
        id: 'SRB-06',
        tier,
        bodyLength: bodyLen,
        hasBuiltInNosecone: true,
        nozzleExitWidth: nozzleExit,
        nozzleLength: nozzleLen,
        segmentCount: 4, // 4 段拼接 -> 3 条中间接缝环
        dryMassKg: isL ? 21000 : 7800,
        solidFuelUnits: isL ? 14800 : 5200,
        cost: isL ? 15800 : 5600,
        engineSpec,
      });

      // 追加 07 文档 2.5 节特征：尾裙外扩到 1.15 D
      const yBodyBot = -totalH / 2 + nozzleLen;
      geo.drawModules.push({
        kind: 'frustum',
        yBottom: yBodyBot - nozzleLen * 0.48,
        yTop: yBodyBot + 0.25,
        bottomWidth: Number((1.15 * D).toFixed(4)),
        topWidth: D,
        material: 'thermalWhite',
      });
      return geo;
    },
  },
  {
    id: 'SRB-07',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '微型径向分离推进器',
    nameEn: 'SepMotor-1 Radial Separation Thruster',
    manufacturerId: 'northstar',
    summaryZh: '0.25×0.60m 圆头径向微型固体反推小罐，喷口外斜 30°，干净利落地将耗尽的侧面助推器推离芯级！',
    summaryEn: 'Tiny 0.25×0.60 m radial solid kick motor with a 30° canted nozzle to push spent strap-on boosters safely clear of your core.',
    descriptionZh:
      '重型侧面捆绑助推器在高速气流中分离时极易向内拍击砸毁脆弱的芯级发动机！在每枚侧面助推器的外侧上下各贴一枚分离推进器，并将其与径向分离器编入同一分级：按下空格键瞬间爆发 5 秒侧向推力，助推器便会优雅地向外绽放成壮观的“科罗廖夫十字”！',
    descriptionEn:
      'Prevents spent strap-on boosters from colliding into your core stage! Mount onto booster flanks and stage together with radial decouplers for a crisp 5-second outward kick—perfect for textbook Korolev Cross separations!',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2000,
    crashToleranceMS: 12,
    dragCoeff: 0.15,
    techNodeId: 'propulsion_systems',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-07 分离推进器 | R | 长 0.6 | 圆头 | 直径 0.25 的小罐，喷口斜 30°
      const rw = 0.25;
      const rh = 0.60;
      const outline = rectPoly(0, 0, rw, rh);
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 16,
        thrustVacuumKN: 18,
        ispSeaLevel: 135,
        ispVacuum: 155,
        gimbalMaxDeg: 0,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: 0.12,
        nozzleOffsetYM: -0.30,
      };
      return {
        width: rw,
        height: rh,
        dryMassKg: 15,
        cost: 75,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: [
          {
            id: 'radial',
            type: 'radial',
            x: -rw / 2,
            y: 0,
            nx: -1,
            ny: 0,
            tier: 'R',
            diameter: 0,
          },
        ],
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -0.18,
            yTop: 0.18,
            width: rw,
            material: 'thermalWhite',
          },
          {
            kind: 'nosecone',
            yBottom: 0.18,
            yTop: 0.30,
            baseWidth: rw,
            profile: 'hemisphere',
            material: 'brandRed',
          },
          {
            kind: 'warningBand',
            yCenter: 0,
            height: 0.06,
            width: rw,
          },
          {
            kind: 'nozzle',
            xOffset: 0.02,
            yTop: -0.18,
            yBottom: -0.30,
            throatWidth: 0.05,
            exitWidth: 0.12,
            material: 'graphiteNozzle',
            tiltDeg: 30,
          },
        ],
        resources: { solidFuel: 8 },
        engine: engineSpec,
      };
    },
  },
  {
    id: 'SRB-08',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '“守护神”发射逃逸塔',
    nameEn: 'LES-2 "Guardian" Launch Escape System',
    manufacturerId: 'northstar',
    summaryZh: '安装在载人指令舱顶端的红白桁架固体逃逸塔（支持 S 4.5m / M 7.0m），危急关头以 >10G 过载将宇航员拽离爆炸火球！',
    summaryEn: 'Red-and-white tractor launch escape tower (S 4.5 m / M 7.0 m) pulling crew capsules clear of pad or ascent explosions at >10 G!',
    descriptionZh:
      '北辰救援守护宇航员生命的最后防线！S 档由 2.5m 镂空牵引桁架、1.5m 高冲量固体药室（底部四个下倾防烧蚀斜喷口）与 0.5m 带气动鸭翼的尖顶组成（总高 4.5m；M 档总高 7.0m）。直接扣在指令舱顶部：若火箭在发射台或穿音速段失控解体，触发中止瞬间爆发数百千牛拉力将座舱拽向高空安全开伞；正常入轨前单独点火抛离即可。',
    descriptionEn:
      'Northstar Rescue’s ultimate crew lifesaver! Combines an open tractor truss, a high-impulse solid motor with four downward-canted nozzles, and aerodynamic tip canards (4.5 m in S tier, 7.0 m in M tier). Yanks crew pods safely clear of exploding boosters in 2.2 seconds, or jettisons cleanly once above the atmosphere.',
    availableTiers: ['S', 'M'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2400,
    crashToleranceMS: 15,
    dragCoeff: 0.16,
    techNodeId: 'heavy_rocketry',
    capabilities: {
      decoupleForceKN: 15,
    },
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-08 逃逸塔 | S / M | 4.5 / 7.0 | 尖顶 | 4 个斜置喷口 | 桁架 2.5 + 发动机 1.5 + 尖顶 0.5（S）
      const tier: SizeTier = variant.tier === 'M' ? 'M' : 'S';
      const isM = tier === 'M';
      const D = SIZE_TIERS[tier].diameter;
      const totalH = isM ? 7.0 : 4.5;
      const hh = totalH / 2;
      const scale = totalH / 4.5;
      const yBot = -hh;
      const yTrussTop = yBot + 2.5 * scale;
      const yMotorTop = yTrussTop + 1.5 * scale;
      const yTop = hh;
      const rH = SIZE_TIERS[tier].ringHeight;

      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: isM ? 920 : 420,
        thrustVacuumKN: isM ? 1020 : 460,
        ispSeaLevel: isM ? 170 : 165,
        ispVacuum: isM ? 190 : 185,
        gimbalMaxDeg: 0,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: isM ? 0.36 : 0.22,
        nozzleOffsetYM: yTrussTop,
        nozzleOffsetsXM: [-D * 0.28, D * 0.28],
      };

      const outline = frustumPoly(yBot, yTop, D, D * 0.08);
      const motorW = D * 0.42;

      const drawModules: DrawModule[] = [
        {
          kind: 'truss',
          yBottom: yBot,
          yTop: yTrussTop,
          width: D * 0.68,
          bays: 4,
          material: 'brandRed',
        },
        {
          kind: 'interfaceRing',
          yCenter: yBot + rH / 2,
          height: rH,
          width: D,
        },
        // 四个斜置牵引喷口（侧视左右对称外倾）
        {
          kind: 'nozzle',
          xOffset: -motorW * 0.52,
          yTop: yTrussTop + 0.18 * scale,
          yBottom: yTrussTop - 0.12 * scale,
          throatWidth: 0.08 * scale,
          exitWidth: 0.20 * scale,
          material: 'graphiteNozzle',
          tiltDeg: -28,
        },
        {
          kind: 'nozzle',
          xOffset: motorW * 0.52,
          yTop: yTrussTop + 0.18 * scale,
          yBottom: yTrussTop - 0.12 * scale,
          throatWidth: 0.08 * scale,
          exitWidth: 0.20 * scale,
          material: 'graphiteNozzle',
          tiltDeg: 28,
        },
        {
          kind: 'cylinder',
          yBottom: yTrussTop,
          yTop: yMotorTop,
          width: motorW,
          material: 'thermalWhite',
        },
        // 顶部稳定小鸭翼
        {
          kind: 'polygon',
          points: [
            [-motorW / 2, yMotorTop - 0.25 * scale],
            [-motorW * 0.95, yMotorTop - 0.32 * scale],
            [-motorW / 2, yMotorTop - 0.05 * scale],
          ],
          material: 'brandRed',
        },
        {
          kind: 'polygon',
          points: [
            [motorW / 2, yMotorTop - 0.25 * scale],
            [motorW * 0.95, yMotorTop - 0.32 * scale],
            [motorW / 2, yMotorTop - 0.05 * scale],
          ],
          material: 'brandRed',
        },
        {
          kind: 'nosecone',
          yBottom: yMotorTop,
          yTop,
          baseWidth: motorW,
          profile: 'ogive',
          material: 'brandRed',
        },
      ];

      return {
        width: D,
        height: totalH,
        dryMassKg: isM ? 980 : 420,
        cost: isM ? 1600 : 950,
        comX: 0,
        comY: 0.15 * totalH,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({ height: totalH, topTier: null, bottomTier: tier }),
        drawModules,
        resources: { solidFuel: isM ? 160 : 75 },
        engine: engineSpec,
      };
    },
  },
  {
    id: 'SRB-09',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '三联装固体离轨制动火箭包',
    nameEn: 'RetroPack-3 Solid Deorbit Cluster',
    manufacturerId: 'northstar',
    summaryZh: '0.65×0.55m 三罐捆扎式径向固体反推火箭组，专为早期无服务舱飞船离轨制动与重型一子级反推分离设计！',
    summaryEn: 'Strapped cluster of three 0.20×0.50 m solid retro-motors (48 kN) for early capsule deorbit burns and heavy stage separation.',
    descriptionZh:
      '将三具 0.20×0.50m 紧凑固体药筒并排固定在铝合金卡箍支架上的制动火箭包（总宽 0.65m，高 0.55m）。既可倒置安装作为巨型火箭一二子级分离时的强力减速反推包，也可绑在早期载人返回舱隔热罩外侧完成一次性精准离轨点火（再入前抛离）。',
    descriptionEn:
      'Binds three 0.20×0.50 m solid canisters side-by-side in a 0.65×0.55 m radial strap mount. Ideal either inverted as heavy first-stage retro-rockets or strapped onto early capsules for a crisp one-shot deorbit burn.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2050,
    crashToleranceMS: 12,
    dragCoeff: 0.20,
    techNodeId: 'precision_propulsion',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-09 制动火箭组 | R | 高 0.55 | 3 个小罐 (0.2 × 0.5)，整体 0.65 宽
      const w = 0.65;
      const h = 0.55;
      const outline = rectPoly(0, 0, w, h);
      const offsets = [-0.215, 0, 0.215];

      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 42,
        thrustVacuumKN: 48,
        ispSeaLevel: 150,
        ispVacuum: 178,
        gimbalMaxDeg: 0,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: 0.13,
        nozzleOffsetYM: -0.275,
        nozzleOffsetsXM: offsets,
      };

      const drawModules: DrawModule[] = [
        // 横向金属捆扎架
        {
          kind: 'box',
          cx: 0,
          cy: 0.04,
          width: w,
          height: 0.12,
          radius: 0.02,
          material: 'decouplerGray',
        },
      ];

      for (const ox of offsets) {
        drawModules.push(
          {
            kind: 'cylinder',
            yBottom: -0.17,
            yTop: 0.25,
            width: 0.20,
            xOffset: ox,
            material: 'creamTank',
          },
          {
            kind: 'nozzle',
            xOffset: ox,
            yTop: -0.17,
            yBottom: -0.275,
            throatWidth: 0.05,
            exitWidth: 0.13,
            material: 'graphiteNozzle',
          }
        );
      }

      drawModules.push({
        kind: 'warningBand',
        yCenter: 0.04,
        height: 0.06,
        width: w,
      });

      return {
        width: w,
        height: h,
        dryMassKg: 45,
        cost: 210,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: [
          {
            id: 'radial',
            type: 'radial',
            x: -w / 2,
            y: 0,
            nx: -1,
            ny: 0,
            tier: 'R',
            diameter: 0,
          },
        ],
        drawModules,
        resources: { solidFuel: 24 },
        engine: engineSpec,
      };
    },
  },
  {
    id: 'SRB-10',
    family: 'SRB',
    uiCategory: 'solid',
    nameZh: '“长矛”高空固体探空火箭',
    nameEn: 'SR-50 "Javelin" Sounding Rocket',
    manufacturerId: 'farview',
    summaryZh: '0.625m×5.0m 超高长细比探空火箭，自带尖拱头锥与每侧伸出 0.4m 的三片稳定尾翼，单级轻松刺穿卡门线！',
    summaryEn: 'Slender 0.625×5.0 m sounding rocket with built-in ogive nose and 0.4 m stabilizing tail fins—punches straight past the Kármán line!',
    descriptionZh:
      '远望科学院高空大气物理探测的标准运载工具。8:1 的修长箭身气动阻力极低，顶部自带红白尖拱整流鼻锥，尾部自带每侧向外伸出 0.40m 的后掠梯形稳定翼以维持被动风标稳定。只需在侧面贴上气压计、温度计与微型探测核心，单级点火燃烧 41 秒即可轻松射达 150 km 以上近太空！',
    descriptionEn:
      'Farview Academy’s slender 8:1 fineness-ratio atmospheric sounding rocket. Integrates a sharp ogive nosecone and three swept stabilizing fins extending 0.40 m laterally. Attach micro science sensors and a probe core for effortless single-stage shots above 150 km!',
    availableTiers: ['XS'],
    defaultVariant: { tier: 'XS' },
    maxTempK: 2200,
    crashToleranceMS: 10,
    dragCoeff: 0.12,
    techNodeId: 'general_rocketry',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.5：SRB-10 长矛 | XS | 总长 5.0 | 顶部尖拱 | 喷管 0.40 / 0.30 | 尾翼每侧伸出 0.4
      // XS D = 0.625 => noseH = 1.5 * 0.625 = 0.9375, nozzleLength = 0.30 => bodyLength = 5.0 - 0.9375 - 0.30 = 3.7625 (totalH = 5.00m 精确!)
      const D = SIZE_TIERS.XS.diameter; // 0.625
      const nozzleLen = 0.30;
      const noseH = 1.5 * D; // 0.9375
      const bodyLen = 5.0 - noseH - nozzleLen; // 3.7625
      const engineSpec: EngineSpec = {
        thrustSeaLevelKN: 92,
        thrustVacuumKN: 108,
        ispSeaLevel: 185,
        ispVacuum: 218,
        gimbalMaxDeg: 0,
        throttleable: false,
        minThrottle: 1.0,
        propellants: { solidFuel: 1.0 },
        plumeType: 'solid',
        nozzleExitDiameterM: 0.40,
        nozzleOffsetYM: -2.50,
      };

      const geo = buildSrbGeometry({
        id: 'SRB-10',
        tier: 'XS',
        bodyLength: bodyLen,
        hasBuiltInNosecone: true,
        nozzleExitWidth: 0.40,
        nozzleLength: nozzleLen,
        segmentCount: 3,
        dryMassKg: 360,
        solidFuelUnits: 280,
        cost: 520,
        engineSpec,
      });

      // 追加 07 文档 2.5 节特征：尾部三片小翼（侧视左右各伸出 0.40m，加中央腹鳍）
      const yFinBot = -2.50 + nozzleLen + 0.04; // -2.16
      const yFinTop = yFinBot + 0.72; // -1.44
      const halfD = D / 2; // 0.3125
      geo.drawModules.push(
        {
          kind: 'polygon',
          points: [
            [-halfD, yFinBot],
            [-halfD - 0.40, yFinBot - 0.08],
            [-halfD - 0.32, yFinBot + 0.24],
            [-halfD, yFinTop],
          ],
          material: 'brandRed',
        },
        {
          kind: 'polygon',
          points: [
            [halfD, yFinBot],
            [halfD + 0.40, yFinBot - 0.08],
            [halfD + 0.32, yFinBot + 0.24],
            [halfD, yFinTop],
          ],
          material: 'brandRed',
        },
        {
          kind: 'box',
          cx: 0,
          cy: (yFinBot + yFinTop) / 2,
          width: 0.05,
          height: 0.68,
          material: 'brandRed',
        }
      );
      return geo;
    },
  },
];

export const ENGINE_PARTS: PartDefinition[] = [
  ...LIQUID_ENGINE_PARTS,
  ...AIR_ENGINE_AND_INTAKE_PARTS,
  ...SOLID_BOOSTER_PARTS,
];
