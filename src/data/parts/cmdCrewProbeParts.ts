// ============================================================================
// 星途 (STARWARD) — 第一组零件库 (1/3)：指令舱 (CMD)、探测核心 (PRB)、乘员与居住 (CRW)
// 严格遵循 docs/art-spec/02、06、07 规范尺寸、节点直径铁律与科技树映射（共 24 件）
// ============================================================================

import {
  DrawModule,
  PartDefinition,
  PartVariantConfig,
  ResolvedPartGeometry,
  SIZE_TIERS,
} from '../../types';
import {
  buildCapsuleOrPodGeometry,
  buildRadialOrStackUtilityGeometry,
  frustumPoly,
  makeStackNodes,
  rectPoly,
} from './geometryBuilder';

// ============================================================================
// A. 指令舱（CMD-01 ~ CMD-08，共 8 件）— uiCategory: 'command'
// ============================================================================

const CMD_PARTS: PartDefinition[] = [
  {
    id: 'CMD-01',
    family: 'CMD',
    uiCategory: 'command',
    nameZh: '“雨燕”单人指令舱',
    nameEn: 'Swift Mk1 Command Pod',
    manufacturerId: 'starward',
    summaryZh: '紧凑可靠的钟形单人载人返回舱，内置基础姿态飞轮与单组元缓冲罐。',
    summaryEn: 'Compact bell-shaped single-seat reentry capsule with built-in reaction wheel and monopropellant reserve.',
    descriptionZh:
      '星途航天局早期的功勋载人飞船座舱。采用经典的 1.1m 截锥钟形增压壳体搭配顶部 0.5m 圆柱伞舱颈段，底沿敷设一圈高耐热防热瓦，正面设有一扇 0.24m 双层石英圆形观察舷窗。适合亚轨道试飞与近地轨道单人任务；从高轨返回时建议在底部加装 S 档独立烧蚀隔热罩。',
    descriptionEn:
      'Starward Space Agency’s iconic early crewed spacecraft capsule. Combines a 1.1 m truncated-cone pressure hull with a 0.5 m cylindrical parachute neck, lined with thermal tiles along its base rim and a 0.24 m quartz porthole. Ideal for suborbital hops and LEO missions; pair with an S-tier heat shield for high-energy reentries.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2400,
    crashToleranceMS: 14,
    dragCoeff: 0.22,
    techNodeId: 'start',
    capabilities: {
      isCommand: true,
      crewCapacity: 1,
      hasSAS: true,
      reactionWheelTorqueKNm: 5.0,
      reactionWheelEcPerSec: 0.25,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.1：底部 S (1.25m)，顶部 XS (0.625m)，总高 1.6m
      // 截锥 1.1m (y: -0.8 -> +0.3) + 顶部伞舱颈圆柱 0.5m (y: +0.3 -> +0.8, 宽 0.625m)
      // 圆窗直径 0.24m，中心在截锥 45% 高度 (-0.8 + 1.1 * 0.45 = -0.305m)
      const dBot = SIZE_TIERS.S.diameter; // 1.25
      const dTop = SIZE_TIERS.XS.diameter; // 0.625
      const h = 1.6;
      const hh = 0.8;
      const yNeck = 0.3;
      const rBotH = SIZE_TIERS.S.ringHeight;
      const rTopH = SIZE_TIERS.XS.ringHeight;

      const outlinePolygon: [number, number][] = [
        [-dBot / 2, -hh],
        [dBot / 2, -hh],
        [dTop / 2, yNeck],
        [dTop / 2, hh],
        [-dTop / 2, hh],
        [-dTop / 2, yNeck],
      ];

      const collisionPolygons: [number, number][][] = [
        frustumPoly(-hh, yNeck, dBot, dTop),
        rectPoly(0, (yNeck + hh) / 2, dTop, hh - yNeck),
      ];

      const drawModules: DrawModule[] = [
        {
          kind: 'frustum',
          yBottom: -hh,
          yTop: yNeck,
          bottomWidth: dBot,
          topWidth: dTop,
          material: 'thermalWhite',
        },
        {
          kind: 'cylinder',
          yBottom: -hh,
          yTop: -hh + 0.16,
          width: dBot,
          material: 'heatTile',
        },
        {
          kind: 'cylinder',
          yBottom: yNeck,
          yTop: hh,
          width: dTop,
          material: 'carbonBlack',
        },
        {
          kind: 'interfaceRing',
          yCenter: hh - rTopH / 2,
          height: rTopH,
          width: dTop,
        },
        {
          kind: 'interfaceRing',
          yCenter: -hh + rBotH / 2,
          height: rBotH,
          width: dBot,
        },
        {
          kind: 'window',
          cx: 0,
          cy: -0.305,
          width: 0.24,
          height: 0.24,
          shape: 'circle',
        },
        {
          kind: 'hatch',
          cx: 0.26,
          cy: -0.34,
          width: 0.34,
          height: 0.44,
        },
        {
          kind: 'stencil',
          x: -0.28,
          y: -0.32,
          text: 'CMD-01',
          sizeM: 0.09,
          logo: true,
        },
      ];

      return {
        width: dBot,
        height: h,
        dryMassKg: 820,
        cost: 600,
        comX: 0,
        comY: -0.18,
        outlinePolygon,
        collisionPolygons,
        nodes: makeStackNodes({
          height: h,
          topTier: 'XS',
          bottomTier: 'S',
          includeRadialSurface: true,
          radialHalfWidth: (dBot + dTop) / 4,
        }),
        drawModules,
        resources: {
          electric: 50,
          monoprop: 10,
        },
      };
    },
  },
  {
    id: 'CMD-02',
    family: 'CMD',
    uiCategory: 'command',
    nameZh: '“启明”三人指令舱',
    nameEn: 'Dawn Mk1-3 Command Pod',
    manufacturerId: 'starward',
    summaryZh: '中型三人深空返回舱，配备双三角视野窗与一体化应急烧蚀底层。',
    summaryEn: 'Medium three-crew command module featuring twin triangular windows and integrated backup ablative base.',
    descriptionZh:
      '专为空间站天地往返与登月绕飞设计的主力三人座舱。采用 33° 半锥角银白高强铝合金蒙皮，正面 40% 高度处布置两扇带防眩镀膜的三角形观察窗以便手动交会对接，中央设有 0.6×0.7m 快开侧舱门。底部内置轻度烧蚀隔热层，月球再入建议加装 M 档主隔热罩。',
    descriptionEn:
      'Workhorse three-person command module built for orbital ferry and lunar missions. Features a silver-white conical pressure vessel with twin anti-glare triangular docking windows at 40% height and a centered 0.6×0.7 m side hatch. Includes a light backup ablator base; add an M-tier heat shield for lunar return.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2600,
    crashToleranceMS: 18,
    dragCoeff: 0.24,
    techNodeId: 'heavy_rocketry',
    capabilities: {
      isCommand: true,
      crewCapacity: 3,
      hasSAS: true,
      reactionWheelTorqueKNm: 15.0,
      reactionWheelEcPerSec: 0.6,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.1：底部 M (2.5m)，顶部 S (1.25m)，总高 2.2m
      // 两扇三角窗 (0.3m) 在 40% 高度 (-1.1 + 2.2 * 0.40 = -0.22m)；舱门 0.6 × 0.7 居中
      return buildCapsuleOrPodGeometry({
        id: 'CMD-02',
        bottomTier: 'M',
        topTier: 'S',
        height: 2.2,
        shape: 'capsuleCone',
        material: 'silverFoil',
        bellyHeatShield: true,
        windows: [
          { cx: -0.52, cy: -0.22, w: 0.30, h: 0.30, shape: 'triangle' },
          { cx: 0.52, cy: -0.22, w: 0.30, h: 0.30, shape: 'triangle' },
        ],
        hatch: { cx: 0, cy: -0.25, w: 0.60, h: 0.70 },
        dryMassKg: 2600,
        cost: 3800,
        resources: {
          electric: 150,
          monoprop: 30,
          ablator: 100,
        },
      });
    },
  },
  {
    id: 'CMD-03',
    family: 'CMD',
    uiCategory: 'command',
    nameZh: '“穹宇”四人深空指令舱',
    nameEn: 'Firmament Mk4 Deep-Space Pod',
    manufacturerId: 'starward',
    summaryZh: '大型四人行星际返回舱，具备高容量航电电源、重型飞轮与全景四联梯形舷窗。',
    summaryEn: 'Large four-crew interplanetary capsule with heavy reaction wheels, ample avionics battery, and four trapezoid windows.',
    descriptionZh:
      '面向火星与小行星载人远征的新一代 3.75m 大型指令舱。外壳覆盖哑光铝灰陶瓷防热瓦，环向排布四扇宽视野梯形观察窗，内部搭载冗余生命维持系统与大扭矩三轴反作用飞轮。即使脱离服务舱独立飞行，仍具备充裕的姿态机动与高速再入耐受裕度。',
    descriptionEn:
      'Next-generation 3.75 m heavy capsule engineered for Mars and deep-space expeditions. Protected by matte aluminum-ceramic thermal blankets with four panoramic trapezoidal windows, redundant life support, and high-torque reaction wheels for authoritative reentry attitude control.',
    availableTiers: ['L'],
    defaultVariant: { tier: 'L' },
    maxTempK: 2800,
    crashToleranceMS: 20,
    dragCoeff: 0.25,
    techNodeId: 'very_heavy_rocketry',
    capabilities: {
      isCommand: true,
      crewCapacity: 4,
      hasSAS: true,
      reactionWheelTorqueKNm: 28.0,
      reactionWheelEcPerSec: 1.0,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.1：底部 L (3.75m)，顶部 S (1.25m)，总高 3.0m
      // 四扇梯形窗，侧视可见正面 2 扇完整、两边各半扇（压窄 50%）
      return buildCapsuleOrPodGeometry({
        id: 'CMD-03',
        bottomTier: 'L',
        topTier: 'S',
        height: 3.0,
        shape: 'capsuleCone',
        material: 'aluminum',
        bellyHeatShield: true,
        windows: [
          { cx: -0.98, cy: 0.08, w: 0.20, h: 0.32, shape: 'trapezoid' },
          { cx: -0.38, cy: 0.08, w: 0.40, h: 0.34, shape: 'trapezoid' },
          { cx: 0.38, cy: 0.08, w: 0.40, h: 0.34, shape: 'trapezoid' },
          { cx: 0.98, cy: 0.08, w: 0.20, h: 0.32, shape: 'trapezoid' },
        ],
        hatch: { cx: 0, cy: -0.62, w: 0.72, h: 0.82 },
        dryMassKg: 4800,
        cost: 7200,
        resources: {
          electric: 320,
          monoprop: 60,
          ablator: 220,
        },
      });
    },
  },
  {
    id: 'CMD-04',
    family: 'CMD',
    uiCategory: 'command',
    nameZh: '“嫦娥”双人着陆舱（上升级）',
    nameEn: "Chang'e Lunar Ascent Cabin",
    manufacturerId: 'starward',
    summaryZh: '超轻量化多面体真空着陆驾驶舱，采用金银隔热箔包覆与下视三角着陆窗。',
    summaryEn: 'Ultra-lightweight faceted vacuum lander cabin wrapped in gold and silver MLI foil with downward-angled landing windows.',
    descriptionZh:
      '专为无大气天体表面着陆与起飞上升级研发的超轻双人增压舱。舍弃了沉重的气动防热外壳，采用棱角分明的多面体薄壁铝合金结构，外部包覆金箔与银箔多层隔热毯以抵御月昼剧烈温差。下倾的 0.35m 双三角窗为驾驶员提供绝佳的着陆点视野。严禁在无保护状态下直接高速再入稠密大气！',
    descriptionEn:
      'Ultra-light two-crew pressurized ascent cabin engineered exclusively for airless body landings. Replaces heavy aerodynamic heat shields with a faceted thin-wall hull wrapped in gold and silver MLI blankets. Downward-canted 0.35 m triangular windows offer superior touchdown visibility. Do not reenter an atmosphere unprotected!',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 1750,
    crashToleranceMS: 12,
    dragCoeff: 0.35,
    techNodeId: 'lunar_landing',
    capabilities: {
      isCommand: true,
      crewCapacity: 2,
      hasSAS: true,
      reactionWheelTorqueKNm: 10.0,
      reactionWheelEcPerSec: 0.4,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.1：底部 M (2.5m)，顶部 S (1.25m)，总高 2.6m ([-1.3, +1.3])
      // 多面体轮廓：底宽 2.5，中部向外保持/折角 2.5，上部收到 1.6，顶端接口精确收敛到 S (1.25)
      // 正面两扇三角窗 (0.35)
      const dBot = SIZE_TIERS.M.diameter; // 2.5
      const dTop = SIZE_TIERS.S.diameter; // 1.25
      const h = 2.6;
      const hh = 1.3;
      const yMid = 0.05;
      const yShoulder = 0.98;
      const rBotH = SIZE_TIERS.M.ringHeight;
      const rTopH = SIZE_TIERS.S.ringHeight;

      const outlinePolygon: [number, number][] = [
        [-dBot / 2, -hh],
        [dBot / 2, -hh],
        [1.25, yMid],
        [0.80, yShoulder],
        [dTop / 2, hh],
        [-dTop / 2, hh],
        [-0.80, yShoulder],
        [-1.25, yMid],
      ];

      const collisionPolygons: [number, number][][] = [
        rectPoly(0, (-hh + yMid) / 2, dBot, yMid + hh),
        frustumPoly(yMid, yShoulder, 2.5, 1.6),
        frustumPoly(yShoulder, hh, 1.6, dTop),
      ];

      const drawModules: DrawModule[] = [
        {
          kind: 'frustum',
          yBottom: -hh,
          yTop: yMid,
          bottomWidth: dBot,
          topWidth: 2.5,
          material: 'goldFoil',
        },
        {
          kind: 'frustum',
          yBottom: yMid,
          yTop: yShoulder,
          bottomWidth: 2.5,
          topWidth: 1.6,
          material: 'silverFoil',
        },
        {
          kind: 'frustum',
          yBottom: yShoulder,
          yTop: hh,
          bottomWidth: 1.6,
          topWidth: dTop,
          material: 'aluminum',
        },
        {
          kind: 'interfaceRing',
          yCenter: hh - rTopH / 2,
          height: rTopH,
          width: dTop,
        },
        {
          kind: 'interfaceRing',
          yCenter: -hh + rBotH / 2,
          height: rBotH,
          width: dBot,
        },
        {
          kind: 'window',
          cx: -0.46,
          cy: 0.36,
          width: 0.35,
          height: 0.35,
          shape: 'triangle',
        },
        {
          kind: 'window',
          cx: 0.46,
          cy: 0.36,
          width: 0.35,
          height: 0.35,
          shape: 'triangle',
        },
        {
          kind: 'hatch',
          cx: 0,
          cy: -0.52,
          width: 0.64,
          height: 0.74,
        },
        {
          kind: 'stencil',
          x: -0.75,
          y: -0.55,
          text: 'CMD-04',
          sizeM: 0.1,
          logo: true,
        },
      ];

      return {
        width: dBot,
        height: h,
        dryMassKg: 1450,
        cost: 3200,
        comX: 0,
        comY: -0.15,
        outlinePolygon,
        collisionPolygons,
        nodes: makeStackNodes({
          height: h,
          topTier: 'S',
          bottomTier: 'M',
          includeRadialSurface: true,
          radialHalfWidth: 1.15,
        }),
        drawModules,
        resources: {
          electric: 200,
          monoprop: 45,
        },
      };
    },
  },
  {
    id: 'CMD-05',
    family: 'CMD',
    uiCategory: 'command',
    nameZh: '“雷鸟”单人机头座舱',
    nameEn: 'Thunderbird Mk1 Inline Cockpit',
    manufacturerId: 'galaxy_tour',
    summaryZh: '流线型尖鼻高机动飞机座舱，配备全视野气泡座舱盖，无顶部节点。',
    summaryEn: 'Sleek pointed aircraft cockpit with a 360-degree bubble canopy and low supersonic wave drag.',
    descriptionZh:
      '银河观光航空事业部出品的高速喷气机与轻型空天试验机头段。2.8m 修长正切尖拱机头大幅降低了跨音速波阻，高耸的 1.2×0.35m 聚碳酸酯镀金气泡座舱盖赋予试飞员一览无余的跑道对准视野。尾部采用标准 S 档接口连接机身。',
    descriptionEn:
      'High-speed jet and experimental aerospaceplane nose cockpit built by Galaxy Tour Aviation. Its 2.8 m tangent-ogive nose slashes transonic wave drag, while the 1.2×0.35 m bubble canopy grants unmatched runway visibility. Connects aft via an S-tier stack ring.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2200,
    crashToleranceMS: 20,
    dragCoeff: 0.12,
    techNodeId: 'aviation',
    capabilities: {
      isCommand: true,
      crewCapacity: 1,
      hasSAS: true,
      reactionWheelTorqueKNm: 8.0,
      reactionWheelEcPerSec: 0.3,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.1：底部 S (后部连接机身)，顶部 无，总高 2.8m；气泡座舱盖长 1.2、高 0.35
      return buildCapsuleOrPodGeometry({
        id: 'CMD-05',
        bottomTier: 'S',
        topTier: null,
        height: 2.8,
        shape: 'cockpitInline',
        material: 'thermalWhite',
        bellyHeatShield: false,
        windows: [
          { cx: 0, cy: -0.18, w: 0.35, h: 1.20, shape: 'canopy' },
        ],
        dryMassKg: 950,
        cost: 1800,
        resources: {
          electric: 75,
          monoprop: 12,
        },
      });
    },
  },
  {
    id: 'CMD-06',
    family: 'CMD',
    uiCategory: 'command',
    nameZh: '“苍鹰”双人航天飞机座舱',
    nameEn: 'Goshawk Orbiter Crew Cockpit',
    manufacturerId: 'starward',
    summaryZh: '重型空天飞机双人驾驶舱，腹部铺设黑色二氧化硅防热瓦，正面六扇耐热风挡。',
    summaryEn: 'Heavy spaceplane two-seat orbiter cockpit with black silica belly heat tiles and six reinforced forward windshields.',
    descriptionZh:
      '重型可重复使用空天往返机与单级入轨（SSTO）飞行器的标志性机头。上部涂覆高反射热控白漆，下部 40% 迎风腹部密布耐 2700K 高温的黑色防热瓦，驾驶台前方排列六扇多层石英防热风挡，内置大容量电池组、RCS 单组元推进剂与强力姿态飞轮。',
    descriptionEn:
      'Signature nose section for reusable orbital spaceplanes and SSTO vehicles. Combines reflective white upper blankets with black 2700 K silica heat tiles covering the lower 40% belly, six reinforced forward windshields, generous battery storage, and powerful reaction wheels.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2700,
    crashToleranceMS: 25,
    dragCoeff: 0.14,
    techNodeId: 'supersonic_flight',
    capabilities: {
      isCommand: true,
      crewCapacity: 2,
      hasSAS: true,
      reactionWheelTorqueKNm: 20.0,
      reactionWheelEcPerSec: 0.75,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.1：底部 M (后部)，顶部 无，总高 4.5m；六扇前窗；腹部防热瓦占下部 40%
      return buildCapsuleOrPodGeometry({
        id: 'CMD-06',
        bottomTier: 'M',
        topTier: null,
        height: 4.5,
        shape: 'cockpitInline',
        material: 'thermalWhite',
        bellyHeatShield: true,
        windows: [
          { cx: -0.72, cy: -0.42, w: 0.22, h: 0.34, shape: 'trapezoid' },
          { cx: -0.44, cy: -0.35, w: 0.25, h: 0.38, shape: 'trapezoid' },
          { cx: -0.15, cy: -0.30, w: 0.26, h: 0.40, shape: 'trapezoid' },
          { cx: 0.15, cy: -0.30, w: 0.26, h: 0.40, shape: 'trapezoid' },
          { cx: 0.44, cy: -0.35, w: 0.25, h: 0.38, shape: 'trapezoid' },
          { cx: 0.72, cy: -0.42, w: 0.22, h: 0.34, shape: 'trapezoid' },
        ],
        dryMassKg: 3400,
        cost: 5600,
        resources: {
          electric: 250,
          monoprop: 50,
        },
      });
    },
  },
  {
    id: 'CMD-07',
    family: 'CMD',
    uiCategory: 'command',
    nameZh: '“观星”全景穹顶舱',
    nameEn: 'Stargazer Panoramic Cupola',
    manufacturerId: 'farview',
    summaryZh: '空间站与行星基地末端的多面体全景玻璃观察指挥舱，六根银色铝合金窗框。',
    summaryEn: 'Multi-pane panoramic observation cupola for orbital stations and surface bases, framed by six silver alloy ribs.',
    descriptionZh:
      '远望科学院主持设计的空间站终端观测与机械臂操作指挥舱。六根精密锻造铝合金窗框支撑起大面积防微陨石钢化视窗，宇航员坐在其中可俯瞰壮丽的行星弧线与极光。结构较脆弱且无顶部节点，发射时建议置于整流罩保护之下。',
    descriptionEn:
      'Designed by Farview Academy of Sciences as an orbital observation deck and docking control station. Six forged aluminum ribs frame wide micrometeoroid-resistant panes offering breathtaking planetary views. Fragile glass structure without a top node—launch inside a fairing.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 1600,
    crashToleranceMS: 10,
    dragCoeff: 0.30,
    techNodeId: 'adv_habitation',
    capabilities: {
      isCommand: true,
      crewCapacity: 1,
      hasSAS: true,
      reactionWheelTorqueKNm: 9.0,
      reactionWheelEcPerSec: 0.35,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.1：底部 M (2.5m)，顶部 无，总高 1.6m；多边形玻璃穹顶，六根银色窗框
      return buildCapsuleOrPodGeometry({
        id: 'CMD-07',
        bottomTier: 'M',
        topTier: null,
        height: 1.6,
        shape: 'cupola',
        material: 'aluminum',
        windows: [
          { cx: 0, cy: 0.16, w: 1.65, h: 0.86, shape: 'cupola' },
        ],
        dryMassKg: 1750,
        cost: 3400,
        resources: {
          electric: 120,
          monoprop: 15,
        },
      });
    },
  },
  {
    id: 'CMD-08',
    family: 'CMD',
    uiCategory: 'command',
    nameZh: '外置指令椅',
    nameEn: 'EAS-1 External Command Seat',
    manufacturerId: 'northstar',
    summaryZh: '仅重 55 kg 的极简开敞式宇航员驾驶座椅，适用于月球车与极限轻量化载具。',
    summaryEn: 'Featherweight 55 kg open-frame astronaut control chair for surface rovers and minimalist ultralight craft.',
    descriptionZh:
      '北辰救援开发的折叠管架式舱外驾驶座椅，配备五点式锁定安全带与扶手操纵杆。自身不包含增压舱、电池或姿态飞轮，宇航员必须身穿舱外航天服入座操控。是打造折叠月球车与极限减重救援载具的不二之选，但切勿让坐在上面的乘员直接暴露在再入等离子流中！',
    descriptionEn:
      'Minimalist tubular駕駛 seat with a five-point harness and armrest joysticks by Northstar Rescue. Contains no pressure hull, battery, or reaction wheel—astronauts operate it in full EVA suits. Perfect for lightweight lunar rovers, though ill-advised for atmospheric reentry!',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 1400,
    crashToleranceMS: 8,
    dragCoeff: 0.35,
    techNodeId: 'crewed_spaceflight',
    capabilities: {
      isCommand: true,
      crewCapacity: 1,
      hasSAS: false,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.1：径向 R，0.8 × 1.0m 座椅侧影
      return buildRadialOrStackUtilityGeometry({
        tier: 'R',
        width: 0.8,
        height: 1.0,
        dryMassKg: 55,
        cost: 250,
        hasTopBottomStack: false,
        drawModules: [
          // 靠背与支架
          {
            kind: 'box',
            cx: -0.26,
            cy: 0.05,
            width: 0.14,
            height: 0.86,
            radius: 0.03,
            material: 'aluminum',
            panelLines: true,
          },
          // 坐垫底座
          {
            kind: 'box',
            cx: 0.02,
            cy: -0.26,
            width: 0.62,
            height: 0.14,
            radius: 0.03,
            material: 'carbonBlack',
          },
          // 头枕与救援橙色标识护垫
          {
            kind: 'box',
            cx: -0.22,
            cy: 0.36,
            width: 0.18,
            height: 0.18,
            radius: 0.04,
            material: 'chuteOrange',
          },
          // 扶手与脚踏支撑管
          {
            kind: 'pipe',
            points: [
              [-0.22, 0.0],
              [0.18, 0.0],
              [0.24, -0.08],
            ],
            thickness: 0.035,
            material: 'stainless',
          },
          {
            kind: 'pipe',
            points: [
              [0.22, -0.28],
              [0.34, -0.44],
            ],
            thickness: 0.035,
            material: 'aluminum',
          },
        ],
      });
    },
  },
];

// ============================================================================
// B. 探测核心（PRB-01 ~ PRB-08，共 8 件）— uiCategory: 'probe'
// ============================================================================

const PRB_PARTS: PartDefinition[] = [
  {
    id: 'PRB-01',
    family: 'PRB',
    uiCategory: 'probe',
    nameZh: '“萤火”微型探测核心',
    nameEn: 'Firefly XS Octagonal Probe Core',
    manufacturerId: 'dome_elec',
    summaryZh: '超薄八角形微型卫星核心，包覆多层隔热金箔并内置基础 SAS 与微飞轮。',
    summaryEn: 'Featherweight octagonal micro-probe core clad in gold MLI foil with basic SAS and micro reaction wheel.',
    descriptionZh:
      '穹顶电子专为小型科学探测器与轻型火箭上面级打造的 0.625m 扁八角核心，厚度仅 0.25m、质量 40kg。表面包裹金色聚酰亚胺隔热膜以保护高密度星载计算机，正面嵌有一枚 2 秒周期呼吸闪烁的翠绿状态指示灯。内置电量有限，别忘了为它配备太阳能贴片或电池！',
    descriptionEn:
      'Ultra-compact 0.625 m octagonal avionics bus (0.25 m tall, 40 kg) by Dome Electronics. Wrapped in gold polyimide MLI foil with a breathing green status LED. Features built-in SAS and a micro reaction wheel—remember to attach solar panels before heading into deep space.',
    availableTiers: ['XS'],
    defaultVariant: { tier: 'XS' },
    maxTempK: 1600,
    crashToleranceMS: 10,
    dragCoeff: 0.20,
    techNodeId: 'flight_control',
    capabilities: {
      isCommand: true,
      isProbe: true,
      hasSAS: true,
      reactionWheelTorqueKNm: 0.35,
      reactionWheelEcPerSec: 0.03,
      antenna: {
        rangeMeters: 500_000,
        isRelay: false,
        dataPerSecMits: 2.0,
        ecPerMit: 4.0,
      },
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.2：PRB-01 萤火 XS，高 0.25m
      return buildCapsuleOrPodGeometry({
        id: 'PRB-01',
        bottomTier: 'XS',
        topTier: 'XS',
        height: 0.25,
        shape: 'cylinder',
        material: 'goldFoil',
        isProbeLight: true,
        dryMassKg: 40,
        cost: 350,
        resources: { electric: 15 },
      });
    },
  },
  {
    id: 'PRB-02',
    family: 'PRB',
    uiCategory: 'probe',
    nameZh: '“星眸”小型探测核心',
    nameEn: 'Stareye Small Probe Bus',
    manufacturerId: 'dome_elec',
    summaryZh: '1.25m 标准通用无人控制核心，带四向遥测小天线凸起与三轴姿态稳定系统。',
    summaryEn: 'Standard 1.25 m inline unmanned avionics bus with four telemetry stubs and 3-axis SAS stabilization.',
    descriptionZh:
      '高度 0.30m 的小型火箭标准无人制导舱段，可直接无缝串联在 S 档燃料箱与载荷之间。银色热控外壳周围对称布置四个 0.06m 贴片遥测天线凸起，内置高精度光纤陀螺仪与反作用轮，是部署近地通信星座与月球环绕器的主力平台。',
    descriptionEn:
      'A 0.30 m tall inline avionics cylinder designed to slot cleanly into any 1.25 m rocket stack. Features four 0.06 m telemetry antenna stubs around a silver thermal shell, fiber-optic gyros, and a dependable reaction wheel for orbital satellites and lunar orbiters.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 1700,
    crashToleranceMS: 12,
    dragCoeff: 0.20,
    techNodeId: 'flight_control',
    capabilities: {
      isCommand: true,
      isProbe: true,
      hasSAS: true,
      reactionWheelTorqueKNm: 1.2,
      reactionWheelEcPerSec: 0.06,
      antenna: {
        rangeMeters: 1_500_000,
        isRelay: false,
        dataPerSecMits: 4.0,
        ecPerMit: 3.5,
      },
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.2：PRB-02 星眸 S，高 0.30m，四个小天线凸起，各 0.06m
      const base = buildCapsuleOrPodGeometry({
        id: 'PRB-02',
        bottomTier: 'S',
        topTier: 'S',
        height: 0.30,
        shape: 'cylinder',
        material: 'silverFoil',
        isProbeLight: true,
        dryMassKg: 95,
        cost: 650,
        resources: { electric: 45 },
      });
      base.drawModules.push(
        {
          kind: 'box',
          cx: -0.56,
          cy: 0,
          width: 0.06,
          height: 0.12,
          radius: 0.015,
          material: 'titaniumGrid',
        },
        {
          kind: 'box',
          cx: 0.56,
          cy: 0,
          width: 0.06,
          height: 0.12,
          radius: 0.015,
          material: 'titaniumGrid',
        },
        {
          kind: 'box',
          cx: -0.22,
          cy: 0,
          width: 0.06,
          height: 0.12,
          radius: 0.015,
          material: 'titaniumGrid',
        }
      );
      return base;
    },
  },
  {
    id: 'PRB-03',
    family: 'PRB',
    uiCategory: 'probe',
    nameZh: '“环星”中型环形核心',
    nameEn: 'Ringstar Medium Instrument Unit',
    manufacturerId: 'dome_elec',
    summaryZh: '2.5m 运载火箭上面级智能仪器环，薄至 0.25m，赋予整枚火箭自主入轨与离轨回收能力。',
    summaryEn: '2.5 m rocket upper-stage instrument ring (0.25 m thin) enabling autonomous orbital insertion and booster deorbit.',
    descriptionZh:
      '专为中型运载火箭一子级回收与上面级精确变轨研制的环形航电舱。仅 0.25m 的超薄厚度几乎不增加箭体长细比，碳黑电子舱格栅内集成了飞行控制计算机、姿态飞轮与大容量固态电容，可在分离主载荷后自主操控残余箭体受控离轨。',
    descriptionEn:
      'Ultra-thin 0.25 m instrument ring tailored for 2.5 m launch vehicles and reusable boosters. Houses flight computers, reaction wheels, and avionics grilles without adding stack height, allowing upper stages to deorbit cleanly after payload deployment.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 1800,
    crashToleranceMS: 14,
    dragCoeff: 0.20,
    techNodeId: 'relay_network',
    capabilities: {
      isCommand: true,
      isProbe: true,
      hasSAS: true,
      reactionWheelTorqueKNm: 3.5,
      reactionWheelEcPerSec: 0.14,
      antenna: {
        rangeMeters: 5_000_000,
        isRelay: false,
        dataPerSecMits: 6.0,
        ecPerMit: 3.0,
      },
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.2：PRB-03 环星 M，高 0.25m
      const base = buildCapsuleOrPodGeometry({
        id: 'PRB-03',
        bottomTier: 'M',
        topTier: 'M',
        height: 0.25,
        shape: 'cylinder',
        material: 'carbonBlack',
        isProbeLight: true,
        dryMassKg: 210,
        cost: 1650,
        resources: { electric: 120 },
      });
      base.drawModules.push({
        kind: 'box',
        cx: -0.35,
        cy: 0,
        width: 0.9,
        height: 0.12,
        material: 'titaniumGrid',
        panelLines: true,
      });
      return base;
    },
  },
  {
    id: 'PRB-04',
    family: 'PRB',
    uiCategory: 'probe',
    nameZh: '“立方”立方星核心',
    nameEn: 'CubeSat Modular Micro-Core',
    manufacturerId: 'farview',
    summaryZh: '0.625m 正方体标准化立方星平台，四面内置太阳能电池片，阳光下永不彻底断电。',
    summaryEn: 'Standard 0.625 m cubic micro-satellite bus with four integrated body-mounted solar panels for self-sustained power.',
    descriptionZh:
      '远望科学院高校联合项目孵化的标准化立方星总线。0.625×0.625m 铝合金框架四壁直接铺满高效砷化镓太阳能电池片，只要处于光照区即可持续产生 0.35 EC/s 的维持电力，彻底告别因忘记展开太阳翼而失联的尴尬，是一箭多星组网的性价比之王。',
    descriptionEn:
      'Standardized 0.625 m cubic nanosatellite platform developed by Farview Academy. All four side faces are clad in GaAs solar cells generating 0.35 EC/s in sunlight, preventing dead-battery loss of mission on multi-satellite rideshare launches.',
    availableTiers: ['XS'],
    defaultVariant: { tier: 'XS' },
    maxTempK: 1600,
    crashToleranceMS: 12,
    dragCoeff: 0.28,
    techNodeId: 'basic_comm',
    capabilities: {
      isCommand: true,
      isProbe: true,
      hasSAS: true,
      reactionWheelTorqueKNm: 0.5,
      reactionWheelEcPerSec: 0.04,
      solarPeakEcPerSec: 0.35,
      antenna: {
        rangeMeters: 2_000_000,
        isRelay: false,
        dataPerSecMits: 4.0,
        ecPerMit: 3.0,
      },
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.2：PRB-04 立方 XS，高 0.625m 正方体，四面贴太阳能片
      const base = buildCapsuleOrPodGeometry({
        id: 'PRB-04',
        bottomTier: 'XS',
        topTier: 'XS',
        height: 0.625,
        shape: 'boxProbe',
        material: 'aluminum',
        isProbeLight: true,
        dryMassKg: 55,
        cost: 520,
        resources: { electric: 40 },
      });
      base.drawModules.push({
        kind: 'box',
        cx: 0,
        cy: 0,
        width: 0.48,
        height: 0.40,
        radius: 0.02,
        material: 'solarCell',
        panelLines: true,
      });
      return base;
    },
  },
  {
    id: 'PRB-05',
    family: 'PRB',
    uiCategory: 'probe',
    nameZh: '“伴侣”球形探测核心',
    nameEn: 'Companion-1 Spherical Satellite Core',
    manufacturerId: 'farview',
    summaryZh: '致敬人类第一颗人造地球卫星的抛光铝合金银球，带有四根 1.8m 后掠鞭状天线。',
    summaryEn: 'Polished aluminum sphere with four 1.8 m swept-back whip antennas paying homage to humanity’s very first artificial satellite.',
    descriptionZh:
      '向航天黎明时代致敬的经典球形卫星核心！0.58m 镜面抛光铝合金氮气增压球体上下配有标准 XS 接口环，四周向后下方 30° 伸出四根 1.8m 长的弹性鞭状无线电天线，在太空中不断发出清脆的“嘀—嘀—”遥测脉冲。为还原早期工程设计，本核心未内置反作用飞轮——如需主动姿态机动，请加装微型反作用轮或 RCS。',
    descriptionEn:
      'A gleaming 0.58 m polished-aluminum pressurized sphere with top and bottom XS interface rings and four 1.8 m whip antennas swept back at 30°, honoring the dawn of the Space Age. True to its pioneering heritage, it lacks internal reaction wheels—pair with external attitude control if active pointing is needed.',
    availableTiers: ['XS'],
    defaultVariant: { tier: 'XS' },
    maxTempK: 1700,
    crashToleranceMS: 12,
    dragCoeff: 0.22,
    techNodeId: 'flight_control',
    capabilities: {
      isCommand: true,
      isProbe: true,
      hasSAS: false,
      reactionWheelTorqueKNm: 0,
      antenna: {
        rangeMeters: 1_000_000,
        isRelay: false,
        dataPerSecMits: 2.5,
        ecPerMit: 3.5,
      },
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.2：PRB-05 伴侣 XS，高 0.60m；球直径 0.58，上下各一圈 XS 接口环；四根鞭状天线长 1.8，向下后掠 30°
      return buildCapsuleOrPodGeometry({
        id: 'PRB-05',
        bottomTier: 'XS',
        topTier: 'XS',
        height: 0.60,
        shape: 'sphereProbe',
        material: 'aluminum',
        isProbeLight: true,
        dryMassKg: 50,
        cost: 300,
        resources: { electric: 30 },
      });
    },
  },
  {
    id: 'PRB-06',
    family: 'PRB',
    uiCategory: 'probe',
    nameZh: '“导航者”大型制导核心',
    nameEn: 'Navigator Heavy Guidance Ring',
    manufacturerId: 'dome_elec',
    summaryZh: '3.75m 重型运载火箭智能航电环，内置大扭矩飞轮阵列、散热百叶与高容量电池。',
    summaryEn: '3.75 m heavy launch vehicle guidance ring packing high-torque reaction wheels, radiator louvers, and large battery banks.',
    descriptionZh:
      '专为大型运载火箭、空间站无人货运飞船与重型轨道燃料库设计的 3.75m 级自动制导舱段。厚达 0.50m 的强化铝合金环形舱体内集成了多冗余星敏感器、12 kN·m 大扭矩飞轮与主动散热百叶窗，无需乘员即可平稳操控百吨级星舰完成在轨自动交会。',
    descriptionEn:
      'Engineered for 3.75 m heavy lifters, automated cargo tugs, and orbital propellant depots. Its 0.50 m reinforced ring houses redundant star trackers, radiator louvers, and a 12 kN·m reaction wheel suite capable of steering hundred-ton vessels into automated docking.',
    availableTiers: ['L'],
    defaultVariant: { tier: 'L' },
    maxTempK: 1900,
    crashToleranceMS: 15,
    dragCoeff: 0.20,
    techNodeId: 'relay_network',
    capabilities: {
      isCommand: true,
      isProbe: true,
      hasSAS: true,
      reactionWheelTorqueKNm: 12.0,
      reactionWheelEcPerSec: 0.40,
      antenna: {
        rangeMeters: 10_000_000,
        isRelay: false,
        dataPerSecMits: 8.0,
        ecPerMit: 2.8,
      },
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.2：PRB-06 导航者 L，高 0.50m
      const base = buildCapsuleOrPodGeometry({
        id: 'PRB-06',
        bottomTier: 'L',
        topTier: 'L',
        height: 0.50,
        shape: 'cylinder',
        material: 'carbonBlack',
        isProbeLight: true,
        dryMassKg: 520,
        cost: 3400,
        resources: { electric: 260 },
      });
      base.drawModules.push(
        {
          kind: 'box',
          cx: -0.75,
          cy: 0,
          width: 0.85,
          height: 0.26,
          material: 'titaniumGrid',
          panelLines: true,
        },
        {
          kind: 'box',
          cx: 0.75,
          cy: 0,
          width: 0.85,
          height: 0.26,
          material: 'aluminum',
          panelLines: true,
        }
      );
      return base;
    },
  },
  {
    id: 'PRB-07',
    family: 'PRB',
    uiCategory: 'probe',
    nameZh: '“猎隼”无人机核心',
    nameEn: 'Falconet UAV Nose Guidance Core',
    manufacturerId: 'dome_elec',
    summaryZh: '流线型鼻锥式高机动无人飞机与大气巡飞器机头核心，带光电转塔视窗。',
    summaryEn: 'Aerodynamic nosecone avionics core for high-agility UAVs and planetary atmospheric flyers, complete with EO sensor window.',
    descriptionZh:
      '将正切尖拱气动鼻锥、大气数据计算机与光电地形跟踪传感器融为一体的 1.25m 无人机机头。不仅适合地球高超音速无人试验机，更是探索火星稀薄大气与泰坦浓密氮气云层的无人螺旋桨巡飞器首选核心。底部为 S 档接口，顶部无堆叠节点。',
    descriptionEn:
      'Integrates a low-drag ogive nosecone, air-data computer, and electro-optical terrain sensor into a single 1.25 m unmanned nose unit. Equally at home spearheading supersonic test drones on Earth or electric propeller flyers through Mars and Titan atmospheres.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2300,
    crashToleranceMS: 16,
    dragCoeff: 0.10,
    techNodeId: 'ground_vehicles',
    capabilities: {
      isCommand: true,
      isProbe: true,
      hasSAS: true,
      reactionWheelTorqueKNm: 4.0,
      reactionWheelEcPerSec: 0.15,
      antenna: {
        rangeMeters: 5_000_000,
        isRelay: false,
        dataPerSecMits: 6.0,
        ecPerMit: 3.0,
      },
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.2：PRB-07 无人机核心 S，高 1.60m，鼻锥形
      const base = buildCapsuleOrPodGeometry({
        id: 'PRB-07',
        bottomTier: 'S',
        topTier: null,
        height: 1.60,
        shape: 'cockpitInline',
        material: 'thermalWhite',
        bellyHeatShield: true,
        windows: [
          { cx: 0, cy: -0.15, w: 0.22, h: 0.36, shape: 'canopy' },
        ],
        dryMassKg: 180,
        cost: 1400,
        resources: { electric: 140 },
      });
      base.drawModules.push({
        kind: 'indicatorLight',
        x: 0.26,
        y: -0.45,
        radius: 0.035,
        lightRole: 'probeStatus',
      });
      return base;
    },
  },
  {
    id: 'PRB-08',
    family: 'PRB',
    uiCategory: 'probe',
    nameZh: '“远航者”深空探测总线',
    nameEn: 'Voyager Deep-Space Spacecraft Bus',
    manufacturerId: 'farview',
    summaryZh: '2.5m 金箔十边形外太阳系旗舰探测总线，自带大容量蓄电池与单组元推进剂。',
    summaryEn: 'Flagship 2.5 m gold-foil decagonal deep-space bus equipped with high-capacity batteries and integrated hydrazine tank.',
    descriptionZh:
      '远望科学院为木星、土星及太阳系边际飞掠探测任务打造的旗舰级十边形卫星平台。0.90m 高的舱体通体包裹多层隔热金箔以抵御深空极寒，内部集成抗辐射三模冗余主控电脑、400 EC 高能蓄电池组与 25 单位单组元推进剂。强烈推荐在其顶部直接安装 COM-05 大型深空高增益碟形天线，两侧悬挂 RTG 同位素温差发电机！',
    descriptionEn:
      'Farview Academy’s flagship decagonal bus built for outer-planet tours and interstellar boundary missions. Swathed in gold MLI blankets against deep-space cold, housing radiation-hardened computers, 400 EC batteries, and 25 u of monopropellant. Top it with a COM-05 deep-space dish and flank with RTGs!',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 1850,
    crashToleranceMS: 14,
    dragCoeff: 0.24,
    techNodeId: 'relay_network',
    capabilities: {
      isCommand: true,
      isProbe: true,
      hasSAS: true,
      reactionWheelTorqueKNm: 6.0,
      reactionWheelEcPerSec: 0.20,
      antenna: {
        rangeMeters: 50_000_000,
        isRelay: false,
        dataPerSecMits: 10.0,
        ecPerMit: 2.5,
      },
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.2：PRB-08 远航者 M，高 0.90m
      const base = buildCapsuleOrPodGeometry({
        id: 'PRB-08',
        bottomTier: 'M',
        topTier: 'M',
        height: 0.90,
        shape: 'cylinder',
        material: 'goldFoil',
        isProbeLight: true,
        dryMassKg: 380,
        cost: 4200,
        resources: {
          electric: 400,
          monoprop: 25,
        },
      });
      base.drawModules.push(
        {
          kind: 'box',
          cx: -0.58,
          cy: 0,
          width: 0.45,
          height: 0.52,
          material: 'carbonBlack',
          panelLines: true,
        },
        {
          kind: 'box',
          cx: 0.58,
          cy: 0,
          width: 0.45,
          height: 0.52,
          material: 'silverFoil',
          panelLines: true,
        }
      );
      return base;
    },
  },
];

// ============================================================================
// C. 乘员与居住（CRW-01 ~ CRW-08，共 8 件）— uiCategory: 'crew'
// ============================================================================

const CRW_PARTS: PartDefinition[] = [
  {
    id: 'CRW-01',
    family: 'CRW',
    uiCategory: 'crew',
    nameZh: '小型乘员舱（2人）',
    nameEn: 'Starliner S-2 Crew Cabin',
    manufacturerId: 'galaxy_tour',
    summaryZh: '1.25m 紧凑型双人增压客舱，配有上下两扇圆形观景舷窗，轨道旅游与救援首选。',
    summaryEn: 'Compact 1.25 m two-seat pressurized cabin with dual circular portholes—ideal for orbital tourism and rescue.',
    descriptionZh:
      '银河观光为商业亚轨道游览与近地轨道多人任务推出的轻便双人客舱。可串联在 CMD-01“雨燕”单人指令舱下方，以不到 1 吨的结构代价将飞船载客量提升至 3 人。夜间飞行时两扇圆窗会透出温馨的暖色阅读灯光。注意：本舱无独立飞行控制台，需配合指令舱或探测核心使用。',
    descriptionEn:
      'Lightweight 1.25 m two-passenger module built by Galaxy Tour for orbital sightseeing and rescue missions. Stack beneath a CMD-01 Swift pod to triple crew capacity for under a ton. Emits warm cabin lighting at night. Requires a command pod or probe core for vessel control.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2000,
    crashToleranceMS: 12,
    dragCoeff: 0.22,
    techNodeId: 'crewed_spaceflight',
    capabilities: {
      crewCapacity: 2,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.3：CRW-01 S，高 1.6m
      return buildCapsuleOrPodGeometry({
        id: 'CRW-01',
        bottomTier: 'S',
        topTier: 'S',
        height: 1.6,
        shape: 'cylinder',
        material: 'thermalWhite',
        windows: [
          { cx: 0, cy: 0.36, w: 0.24, h: 0.24, shape: 'circle' },
          { cx: 0, cy: -0.36, w: 0.24, h: 0.24, shape: 'circle' },
        ],
        dryMassKg: 900,
        cost: 850,
        resources: { electric: 40 },
      });
    },
  },
  {
    id: 'CRW-02',
    family: 'CRW',
    uiCategory: 'crew',
    nameZh: '中型乘员舱（4人）',
    nameEn: 'Wayfarer M-4 Crew Container',
    manufacturerId: 'galaxy_tour',
    summaryZh: '2.5m 标准四人轨道乘员舱，带一排四扇观景窗与宽敞侧出舱门。',
    summaryEn: 'Standard 2.5 m four-seat orbital crew module featuring four observation windows and an EVA side hatch.',
    descriptionZh:
      '兼具轨道班车客舱与初期空间站生活段功能的 2.5m 通用乘员模块。内部设有四个抗高过载折叠座椅、饮水加热器与储物柜，外壁排列四扇圆形观察窗与一扇标准舱外活动门，性价比极高。',
    descriptionEn:
      'Versatile 2.5 m four-astronaut cabin serving equally well as an orbital ferry passenger section or an early space-station living module. Equipped with four high-G seats, four observation portholes, and a standard side EVA hatch.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2000,
    crashToleranceMS: 12,
    dragCoeff: 0.24,
    techNodeId: 'crewed_spaceflight',
    capabilities: {
      crewCapacity: 4,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.3：CRW-02 M，高 2.4m
      return buildCapsuleOrPodGeometry({
        id: 'CRW-02',
        bottomTier: 'M',
        topTier: 'M',
        height: 2.4,
        shape: 'cylinder',
        material: 'thermalWhite',
        windows: [
          { cx: -0.82, cy: 0.42, w: 0.24, h: 0.24, shape: 'circle' },
          { cx: -0.28, cy: 0.42, w: 0.26, h: 0.26, shape: 'circle' },
          { cx: 0.28, cy: 0.42, w: 0.26, h: 0.26, shape: 'circle' },
          { cx: 0.82, cy: 0.42, w: 0.24, h: 0.24, shape: 'circle' },
        ],
        hatch: { cx: 0, cy: -0.45, w: 0.62, h: 0.76 },
        dryMassKg: 2200,
        cost: 2400,
        resources: { electric: 100, monoprop: 15 },
      });
    },
  },
  {
    id: 'CRW-03',
    family: 'CRW',
    uiCategory: 'crew',
    nameZh: '大型乘员舱（8人）',
    nameEn: 'Grand Tour L-8 Passenger Deck',
    manufacturerId: 'galaxy_tour',
    summaryZh: '3.75m 双层八人豪华太空客舱，适合商业太空旅馆、月球旅游专列与火星运兵船。',
    summaryEn: '3.75 m double-deck eight-passenger module tailored for orbital hotels, lunar tour liners, and Mars crew transports.',
    descriptionZh:
      '银河观光旗舰级 3.75m 双层增压客舱。上下两层共排布八扇防紫外线全景舷窗，内部配备独立睡眠隔间与微重力餐吧，单舱即可承载 8 名游客或轮换宇航员，大幅缩减大规模商业载人合同的发射架次。',
    descriptionEn:
      'Galaxy Tour’s flagship 3.75 m double-deck passenger cabin. Two rows of UV-shielded portholes illuminate eight private berths and a zero-G galley, letting you fulfill high-volume tourist and crew rotation contracts in a single launch.',
    availableTiers: ['L'],
    defaultVariant: { tier: 'L' },
    maxTempK: 2100,
    crashToleranceMS: 14,
    dragCoeff: 0.25,
    techNodeId: 'space_stations',
    capabilities: {
      crewCapacity: 8,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.3：CRW-03 L，高 3.6m，两排窗
      return buildCapsuleOrPodGeometry({
        id: 'CRW-03',
        bottomTier: 'L',
        topTier: 'L',
        height: 3.6,
        shape: 'cylinder',
        material: 'thermalWhite',
        windows: [
          { cx: -1.10, cy: 0.85, w: 0.26, h: 0.26, shape: 'circle' },
          { cx: -0.38, cy: 0.85, w: 0.28, h: 0.28, shape: 'circle' },
          { cx: 0.38, cy: 0.85, w: 0.28, h: 0.28, shape: 'circle' },
          { cx: 1.10, cy: 0.85, w: 0.26, h: 0.26, shape: 'circle' },
          { cx: -1.10, cy: 0.05, w: 0.26, h: 0.26, shape: 'circle' },
          { cx: -0.38, cy: 0.05, w: 0.28, h: 0.28, shape: 'circle' },
          { cx: 0.38, cy: 0.05, w: 0.28, h: 0.28, shape: 'circle' },
          { cx: 1.10, cy: 0.05, w: 0.26, h: 0.26, shape: 'circle' },
        ],
        hatch: { cx: 0, cy: -0.95, w: 0.72, h: 0.88 },
        dryMassKg: 5200,
        cost: 5800,
        resources: { electric: 240, monoprop: 30 },
      });
    },
  },
  {
    id: 'CRW-04',
    family: 'CRW',
    uiCategory: 'crew',
    nameZh: '“家园”空间站居住舱',
    nameEn: 'Homestead Orbital Habitat Module',
    manufacturerId: 'galaxy_tour',
    summaryZh: '3.0m 加长型空间站与地表基地核心生活舱，配宽幅观景窗与微陨石防护板。',
    summaryEn: '3.0 m long-duration orbital and surface habitat featuring wide observation windows and Whipple micrometeoroid shielding.',
    descriptionZh:
      '专为长期驻留空间站与异星地表前哨基地设计的舒适型四人居住核心。外壁采用双层威布尔微陨石防护铝板拼装，正面设有宽大的圆角观景长窗与标准气密门，内部集成闭式空气再生与健身跑步机。',
    descriptionEn:
      'Engineered for long-duration orbital stations and planetary outposts. Dual-wall Whipple aluminum armor shields four crew quarters, regenerative life-support racks, and wide panoramic windows radiating warm interior light during orbital night.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2000,
    crashToleranceMS: 14,
    dragCoeff: 0.25,
    techNodeId: 'space_stations',
    capabilities: {
      crewCapacity: 4,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.3：CRW-04 M，高 3.0m
      const base = buildCapsuleOrPodGeometry({
        id: 'CRW-04',
        bottomTier: 'M',
        topTier: 'M',
        height: 3.0,
        shape: 'cylinder',
        material: 'aluminum',
        windows: [
          { cx: -0.45, cy: 0.55, w: 0.46, h: 0.65, shape: 'trapezoid' },
          { cx: 0.45, cy: 0.55, w: 0.46, h: 0.65, shape: 'trapezoid' },
        ],
        hatch: { cx: 0, cy: -0.60, w: 0.66, h: 0.80 },
        dryMassKg: 2800,
        cost: 3600,
        resources: { electric: 200, monoprop: 20 },
      });
      base.drawModules.push({
        kind: 'cylinder',
        yBottom: 1.12,
        yTop: 1.24,
        width: 2.5,
        material: 'brandBlue',
      });
      return base;
    },
  },
  {
    id: 'CRW-05',
    family: 'CRW',
    uiCategory: 'crew',
    nameZh: '“天工”轨道科学实验室',
    nameEn: 'Horizon Mobile Processing Lab',
    manufacturerId: 'farview',
    summaryZh: '4.2m 大型载人科研实验舱，可在太空中开展高价值微重力综合科学实验。',
    summaryEn: '4.2 m pressurized research laboratory capable of conducting high-yield microgravity science experiments in space.',
    descriptionZh:
      '远望科学院的空间科研重器。4.2m 长圆柱增压舱内整齐排列着手套箱、流体物理实验柜、生物培养架与质谱分析仪，夜间透过两侧大窗能清晰看到实验机柜剪影。入轨后可开展高回报微重力综合科研实验，是大型空间站与深空母舰的核心科学舱段。',
    descriptionEn:
      'Farview Academy’s premier 4.2 m orbital research facility. Packed with gloveboxes, fluid-physics racks, bio-incubators, and mass spectrometers visible as silhouettes through its tall windows at night. Unlocks high-value microgravity research aboard space stations and deep-space motherships.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 1950,
    crashToleranceMS: 12,
    dragCoeff: 0.25,
    techNodeId: 'adv_habitation',
    capabilities: {
      crewCapacity: 2,
      science: {
        experimentId: 'orbital_lab_research',
        experimentNameZh: '微重力综合实验室研究',
        experimentNameEn: 'Microgravity Laboratory Study',
        baseScienceValue: 45,
        transmitEfficiency: 0.8,
        requiresSpace: true,
      },
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.3：CRW-05 M，高 4.2m
      const base = buildCapsuleOrPodGeometry({
        id: 'CRW-05',
        bottomTier: 'M',
        topTier: 'M',
        height: 4.2,
        shape: 'cylinder',
        material: 'thermalWhite',
        windows: [
          { cx: -0.48, cy: 0.85, w: 0.42, h: 0.90, shape: 'trapezoid' },
          { cx: 0.48, cy: 0.85, w: 0.42, h: 0.90, shape: 'trapezoid' },
          { cx: -0.48, cy: -0.65, w: 0.34, h: 0.55, shape: 'trapezoid' },
        ],
        hatch: { cx: 0.42, cy: -0.75, w: 0.62, h: 0.78 },
        dryMassKg: 3500,
        cost: 4800,
        resources: { electric: 350 },
      });
      base.drawModules.push(
        {
          kind: 'cylinder',
          yBottom: 1.65,
          yTop: 1.80,
          width: 2.5,
          material: 'brandBlue',
        },
        {
          kind: 'indicatorLight',
          x: 0.85,
          y: 0.05,
          radius: 0.04,
          lightRole: 'science',
        }
      );
      return base;
    },
  },
  {
    id: 'CRW-06',
    family: 'CRW',
    uiCategory: 'crew',
    nameZh: '“云巢”可展开充气居住舱',
    nameEn: 'Cloud-9 Expandable Inflatable Habitat',
    manufacturerId: 'starward',
    summaryZh: '发射收起时为 2.0m 紧凑 M 档圆柱；入轨充气 3 秒后膨胀为 3.75m 宽的六人柔性太空居所！',
    summaryEn: 'Launches stowed as a 2.0 m M-tier cylinder; inflates in 3 seconds on orbit into a spacious 3.75 m wide six-crew fabric habitat.',
    descriptionZh:
      '采用多层芳纶防弹织物、闭孔泡沫微陨石缓冲层与气密气囊复合而成的革命性柔性膨胀舱。发射阶段折叠收拢为高 2.0m、直径 2.5m 的紧凑筒段以装入中型整流罩；入轨后耗时 3 秒充气展开至长 3.4m、中段鼓出至 3.75m 宽的巨型生活空间，以极低发射质量容纳多达 6 名宇航员！',
    descriptionEn:
      'Revolutionary soft-goods habitat woven from multi-layer aramid straps, closed-cell micrometeoroid foam, and redundant bladders. Launches folded inside a 2.5×2.0 m cylinder, then inflates over 3 seconds into a 3.75 m wide, 3.4 m tall six-astronaut living volume!',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 1750,
    crashToleranceMS: 10,
    dragCoeff: 0.28,
    techNodeId: 'adv_habitation',
    capabilities: {
      crewCapacity: 6,
      isDeployable: true,
      deployAnimDurationSec: 3,
      deployLabelZh: '充气展开居住舱',
      deployLabelEn: 'Inflate Habitat',
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.3 & 3.8：CRW-06 充气舱 M，收起高 2.0（充气 3.4，中段鼓到 3.75 宽，两端节点仍为 M）
      // 几何与缩略图以收起态 2.0m × 2.5m 基准定义，带柔性织物束带纹与两端金属刚性端框
      const d = SIZE_TIERS.M.diameter; // 2.5
      const h = 2.0;
      const hh = 1.0;
      const rH = SIZE_TIERS.M.ringHeight;
      const outline = rectPoly(0, 0, d, h);

      const drawModules: DrawModule[] = [
        // 刚性上下金属过渡端盖
        {
          kind: 'cylinder',
          yBottom: -hh,
          yTop: -hh + 0.32,
          width: d,
          material: 'aluminum',
        },
        {
          kind: 'cylinder',
          yBottom: hh - 0.32,
          yTop: hh,
          width: d,
          material: 'aluminum',
        },
        // 中段折叠白色芳纶织物软壳 + 横向束带纹
        {
          kind: 'cylinder',
          yBottom: -hh + 0.32,
          yTop: hh - 0.32,
          width: d * 0.96,
          material: 'chuteWhite',
          weldEveryM: 0.34,
          stringers: true,
        },
        {
          kind: 'interfaceRing',
          yCenter: hh - rH / 2,
          height: rH,
          width: d,
        },
        {
          kind: 'interfaceRing',
          yCenter: -hh + rH / 2,
          height: rH,
          width: d,
        },
        {
          kind: 'window',
          cx: -0.45,
          cy: 0,
          width: 0.22,
          height: 0.22,
          shape: 'circle',
        },
        {
          kind: 'window',
          cx: 0.45,
          cy: 0,
          width: 0.22,
          height: 0.22,
          shape: 'circle',
        },
        {
          kind: 'stencil',
          x: 0,
          y: -hh + 0.20,
          text: 'CRW-06',
          sizeM: 0.09,
        },
      ];

      return {
        width: d,
        height: h,
        dryMassKg: 2400,
        cost: 5200,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier: 'M',
          bottomTier: 'M',
          includeRadialSurface: true,
          radialHalfWidth: d / 2,
        }),
        drawModules,
        resources: { electric: 180 },
      };
    },
  },
  {
    id: 'CRW-07',
    family: 'CRW',
    uiCategory: 'crew',
    nameZh: '“北极星”独立气闸舱',
    nameEn: 'Polaris EVA Airlock Module',
    manufacturerId: 'northstar',
    summaryZh: '1.25m×1.0m 紧凑型专用出舱气闸段，配大直径圆形外开气密门与舱外扶手。',
    summaryEn: 'Compact 1.25×1.0 m dedicated EVA airlock featuring an oversized circular hatch and integrated grab bars.',
    descriptionZh:
      '北辰救援为空间站与无舱门的组合载具设计的独立泄压气闸模块。仅 1.0m 长的小巧舱身正面设有一扇直径 0.64m 的大圆气密舱门与醒目黄色扶手，内部储有供舱外航天服补给的高纯单组元推进剂与备用电池，方便宇航员频繁执行舱外维修与太空行走。',
    descriptionEn:
      'Dedicated depressurization airlock built by Northstar Rescue for space stations and modular vehicles. Features a large 0.64 m round EVA hatch, grab handles, and extra monopropellant reserves to top off EVA jetpacks during spacewalks.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2000,
    crashToleranceMS: 14,
    dragCoeff: 0.22,
    techNodeId: 'crewed_spaceflight',
    capabilities: {
      crewCapacity: 1,
      isEvaClimbable: true,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.3：CRW-07 S，高 1.0m，短舱，大圆舱门
      return buildCapsuleOrPodGeometry({
        id: 'CRW-07',
        bottomTier: 'S',
        topTier: 'S',
        height: 1.0,
        shape: 'cylinder',
        material: 'thermalWhite',
        hatch: { cx: 0, cy: 0, w: 0.64, h: 0.64, round: true },
        dryMassKg: 620,
        cost: 1100,
        resources: { electric: 60, monoprop: 12 },
      });
    },
  },
  {
    id: 'CRW-08',
    family: 'CRW',
    uiCategory: 'crew',
    nameZh: '空天客舱（扁平机身）',
    nameEn: 'AeroLiner P2 Spaceplane Passenger Cabin',
    manufacturerId: 'galaxy_tour',
    summaryZh: 'P2 扁平机身剖面四人公务客舱，带流线防热腹部边条与四扇舷窗。',
    summaryEn: 'P2 lifting-body four-passenger spaceplane cabin with thermal-tiled chine trim and four side portholes.',
    descriptionZh:
      '专为 P2 扁平升力体空天飞机打造的 2.5m 长四人豪华客舱段。上表面采用热控白复合材料，下缘两侧延伸出黑色防热瓦折线以顺畅衔接 P2 机身油箱与机翼。搭乘可完全回收的空天班机执行轨道观光合同，燃料成本可降至传统火箭的十分之一！',
    descriptionEn:
      'A 2.5 m four-seat passenger fuselage section contoured to the P2 spaceplane lifting-body profile. White upper skin blends cleanly into black heat-tile chines, turning reusable SSTO spaceplanes into ultra-profitable orbital airliners.',
    availableTiers: ['P2'],
    defaultVariant: { tier: 'P2' },
    maxTempK: 2500,
    crashToleranceMS: 20,
    dragCoeff: 0.16,
    techNodeId: 'supersonic_flight',
    capabilities: {
      crewCapacity: 4,
    },
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      // 07 文档 2.3：CRW-08 P2，长 2.5m
      const base = buildCapsuleOrPodGeometry({
        id: 'CRW-08',
        bottomTier: 'P2',
        topTier: 'P2',
        height: 2.5,
        shape: 'cylinder',
        material: 'thermalWhite',
        windows: [
          { cx: 0.12, cy: 0.80, w: 0.22, h: 0.22, shape: 'circle' },
          { cx: 0.12, cy: 0.27, w: 0.22, h: 0.22, shape: 'circle' },
          { cx: 0.12, cy: -0.27, w: 0.22, h: 0.22, shape: 'circle' },
          { cx: 0.12, cy: -0.80, w: 0.22, h: 0.22, shape: 'circle' },
        ],
        hatch: { cx: -0.35, cy: 0, w: 0.42, h: 0.65 },
        dryMassKg: 1350,
        cost: 2200,
        resources: { electric: 80 },
      });
      // 侧视机腹防热瓦黑边（偏右侧/机腹侧，不遮挡左舷窗）
      base.drawModules.unshift({
        kind: 'box',
        cx: -0.63,
        cy: 0,
        width: 0.24,
        height: 2.26,
        material: 'heatTile',
      });
      return base;
    },
  },
];

export const CMD_CREW_PROBE_PARTS: PartDefinition[] = [
  ...CMD_PARTS,
  ...PRB_PARTS,
  ...CRW_PARTS,
];
