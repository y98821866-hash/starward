// ============================================================================
// 星途 (STARWARD) — 第一组零件库 (2/3)：燃料箱 (TNK-01 ~ TNK-14，共 14 件)
// 包含 SFS/KSP 融合式全可调长、独立顶底档位、平滑/直锥轮廓与 8 款皮肤燃料箱系统
// 严格遵循 docs/art-spec/02、06、07 规范与堆叠节点直径零误差铁律
// ============================================================================

import {
  DrawModule,
  MaterialId,
  PartDefinition,
  PartVariantConfig,
  ResolvedPartGeometry,
  SIZE_TIERS,
  SizeTier,
  TankSkinId,
} from '../../types';
import {
  buildAdjustableTankGeometry,
  makeStackNodes,
  rectPoly,
} from './geometryBuilder';

const ALL_TANK_SKINS: TankSkinId[] = [
  'thermalWhite',
  'aluminum',
  'orangeFoam',
  'rollPattern',
  'stainless',
  'carbonBlack',
  'goldFoil',
  'silverFoil',
];

const SKIN_TO_MATERIAL: Record<TankSkinId, MaterialId> = {
  thermalWhite: 'thermalWhite',
  aluminum: 'aluminum',
  orangeFoam: 'orangeFoam',
  rollPattern: 'thermalWhite',
  stainless: 'stainless',
  carbonBlack: 'carbonBlack',
  goldFoil: 'goldFoil',
  silverFoil: 'silverFoil',
};

function stepDownTier(tier: SizeTier): SizeTier {
  switch (tier) {
    case 'XXL':
      return 'XL';
    case 'XL':
      return 'L';
    case 'L':
      return 'M';
    case 'M':
      return 'S';
    case 'S':
      return 'XS';
    case 'P2':
      return 'S';
    default:
      return 'S';
  }
}

export const TANK_PARTS: PartDefinition[] = [
  // --------------------------------------------------------------------------
  // TNK-01：双组元可变长主力燃料箱（XS ~ XXL，0.5 ~ 24m，支持独立顶底档位与 8 款皮肤）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-01',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '模块化双组元燃料箱（可变长）',
    nameEn: 'Modular Bipropellant Tank',
    manufacturerId: 'starward',
    summaryZh: '支持 0.5~24m 无级调节长度、任意顶底档位变径、直锥/平滑弧线与 8 款航天涂装的主力贮箱。',
    summaryEn: 'Procedural 0.5–24 m bipropellant tank supporting independent top/bottom diameters, straight/smooth tapers, and 8 aerospace skins.',
    descriptionZh:
      '星途运载火箭工程体系的基石贮箱。内部按 0.45 : 0.55 化学计量比共底贮存液体燃料与液氧，外部每 1m 设一道环向搅拌摩擦焊缝与 5 条等角投影纵向加强筋。你可以在组装车间自由拖拽或微调其长度（0.5m 至 24m，步进 0.25m），独立指定顶部与底部尺寸档位使其实时化身为圆台级间贮箱，并在热控白漆、铝合金银、低温橙色泡沫（台上结霜冒白雾）、黑白滚转棋盘格、镜面不锈钢（底部带受热彩虹氧化纹）、碳纤维黑、多层金箔与银箔共 8 款皮肤间一键切换！',
    descriptionEn:
      'Cornerstone propellant tank of the Starward launch architecture. Stores Liquid Fuel and Oxidizer in an exact 0.45:0.55 stoichiometric ratio with circumferential friction-stir welds every 1 m and 5 cylindrical stringers. Freely adjust length from 0.5 m to 24 m (0.25 m steps), set independent top/bottom tiers for seamless conical stages, and choose from 8 skins including frost-forming Cryo Orange Foam and heat-tinted Stainless Steel.',
    availableTiers: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    defaultVariant: {
      tier: 'S',
      topTier: 'S',
      bottomTier: 'S',
      length: 2.0,
      coneProfile: 'straight',
      skin: 'thermalWhite',
      fuelFillRatio: 1,
    },
    adjustableLength: { min: 0.5, max: 24.0, step: 0.25 },
    adjustableTopBottomTiers: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    availableProfiles: ['straight', 'smooth'],
    availableSkins: ALL_TANK_SKINS,
    maxTempK: 2000,
    crashToleranceMS: 8,
    dragCoeff: 0.20,
    techNodeId: 'start',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const topTier = variant.topTier ?? variant.tier;
      const bottomTier = variant.bottomTier ?? variant.tier;
      return buildAdjustableTankGeometry({
        topTier,
        bottomTier,
        length: variant.length ?? 2.0,
        propellantMode: 'biprop',
        skin: variant.skin ?? 'thermalWhite',
        curve: variant.coneProfile === 'smooth' ? 'smooth' : 'straight',
        fuelFillRatio: variant.fuelFillRatio,
        stencilText: 'STARWARD',
      });
    },
  },

  // --------------------------------------------------------------------------
  // TNK-02：纯液体燃料箱（可变长 XS ~ L，专供航空涡喷发动机与“原子”核热火箭）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-02',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '模块化纯液体燃料箱（可变长）',
    nameEn: 'Modular Liquid-Fuel-Only Tank',
    manufacturerId: 'starward',
    summaryZh: '不装氧化剂的纯液体燃料可变长贮箱，顶部带有纯橙色标识带，专供吸气喷气机与核热飞船。',
    summaryEn: 'Oxidizer-free variable-length Liquid Fuel tank with solid orange ID band—ideal for jet aircraft and nuclear thermal tugs.',
    descriptionZh:
      '移除了氧化剂隔舱的纯液体燃料贮箱，顶部环绕实心亮橙色推进剂标识带。无论是为吸气式涡喷/涡扇飞机提供长航程航空煤油，还是为“原子”核热火箭发动机（ENG-16）装载纯工质推进剂而避免携带无用的死重氧化剂，它都是不可或缺的核心贮箱。支持 0.5~24m 长度调节、独立顶底变径与全部 8 种蒙皮涂装。',
    descriptionEn:
      'Dedicated single-compartment Liquid Fuel tank marked with a solid orange propellant band. Essential both for long-range jet aircraft and for ENG-16 Atomic nuclear thermal tugs where carrying oxidizer would only add dead weight. Supports 0.5–24 m procedural length, top/bottom tier tapering, and all 8 skins.',
    availableTiers: ['XS', 'S', 'M', 'L'],
    defaultVariant: {
      tier: 'S',
      topTier: 'S',
      bottomTier: 'S',
      length: 2.0,
      coneProfile: 'straight',
      skin: 'thermalWhite',
      fuelFillRatio: 1,
    },
    adjustableLength: { min: 0.5, max: 24.0, step: 0.25 },
    adjustableTopBottomTiers: ['XS', 'S', 'M', 'L'],
    availableProfiles: ['straight', 'smooth'],
    availableSkins: ALL_TANK_SKINS,
    maxTempK: 2100,
    crashToleranceMS: 8,
    dragCoeff: 0.20,
    techNodeId: 'aviation',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const topTier = variant.topTier ?? variant.tier;
      const bottomTier = variant.bottomTier ?? variant.tier;
      return buildAdjustableTankGeometry({
        topTier,
        bottomTier,
        length: variant.length ?? 2.0,
        propellantMode: 'lfOnly',
        skin: variant.skin ?? 'thermalWhite',
        curve: variant.coneProfile === 'smooth' ? 'smooth' : 'straight',
        fuelFillRatio: variant.fuelFillRatio,
        stencilText: 'LF-CRYO',
      });
    },
  },

  // --------------------------------------------------------------------------
  // TNK-03：球形高压双组元燃料箱（XS、S）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-03',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '“天球”球形低温燃料箱',
    nameEn: 'CryoSphere Bipropellant Tank',
    manufacturerId: 'redflame',
    summaryZh: '超轻薄壁球形上面级贮箱，带赤道环焊缝与多层金箔隔热皮肤，干湿比优于常规圆柱箱。',
    summaryEn: 'Lightweight spherical upper-stage tank with an equatorial weld seam and superior mass ratio for deep-space stages.',
    descriptionZh:
      '基于球体在相同体积下表面积最小的几何原理，赤焰动力用两片旋压钛铝合金半球沿赤道对焊制成了这款高干湿比上面级贮箱。默认包裹抗辐射多层隔热金箔以抑制长期在轨低温蒸发，上下配有标准同档位法兰接口环，非常适合行星探测器与高比冲真空上面级。',
    descriptionEn:
      'Exploiting a sphere’s minimal surface-to-volume ratio, Redflame Dynamics spin-formed two titanium-aluminum hemispheres welded at the equator to achieve an exceptional dry-mass fraction. Clad in gold MLI foil by default with standard top and bottom stack rings.',
    availableTiers: ['XS', 'S'],
    defaultVariant: { tier: 'S', skin: 'goldFoil', fuelFillRatio: 1 },
    availableSkins: ['goldFoil', 'silverFoil', 'thermalWhite', 'aluminum', 'stainless'],
    maxTempK: 1900,
    crashToleranceMS: 7,
    dragCoeff: 0.24,
    techNodeId: 'basic_rocketry',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const tier: SizeTier = variant.tier === 'XS' ? 'XS' : 'S';
      const D = SIZE_TIERS[tier].diameter;
      const h = Number((1.20 * D).toFixed(4)); // XS: 0.75m, S: 1.50m
      const hh = h / 2;
      const rH = SIZE_TIERS[tier].ringHeight;
      const sphereR = 0.62 * D;
      const skin = variant.skin ?? 'goldFoil';
      const mat = SKIN_TO_MATERIAL[skin];

      // 凸八边形轮廓：在 y = ±hh 处水平宽度精确等于 D！
      const outlinePolygon: [number, number][] = [
        [-D / 2, -hh],
        [D / 2, -hh],
        [sphereR, -hh * 0.42],
        [sphereR, hh * 0.42],
        [D / 2, hh],
        [-D / 2, hh],
        [-sphereR, hh * 0.42],
        [-sphereR, -hh * 0.42],
      ];

      const volM3 = (4 / 3) * Math.PI * Math.pow(sphereR, 3) * 0.92;
      const totalUnits = Math.round(volM3 * 190);
      const lf = Math.round(totalUnits * 0.45);
      const ox = totalUnits - lf;
      const dryMassKg = Math.max(12, Math.round(volM3 * 98));
      const cost = Math.max(70, Math.round(volM3 * 175));

      const drawModules: DrawModule[] = [
        {
          kind: 'sphere',
          cx: 0,
          cy: 0,
          radius: sphereR,
          material: mat,
          equatorSeam: true,
        },
        {
          kind: 'cylinder',
          yBottom: hh - rH * 1.6,
          yTop: hh,
          width: D,
          material: 'aluminum',
        },
        {
          kind: 'cylinder',
          yBottom: -hh,
          yTop: -hh + rH * 1.6,
          width: D,
          material: 'aluminum',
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
        {
          kind: 'propellantBand',
          yCenter: hh - rH - 0.04,
          height: 0.08,
          width: D,
          propellantStyle: 'biprop',
        },
      ];

      return {
        width: sphereR * 2,
        height: h,
        dryMassKg,
        cost,
        comX: 0,
        comY: 0,
        outlinePolygon,
        collisionPolygons: [outlinePolygon],
        nodes: makeStackNodes({
          height: h,
          topTier: tier,
          bottomTier: tier,
          includeRadialSurface: true,
          radialHalfWidth: sphereR,
        }),
        drawModules,
        resources: { liquidFuel: lf, oxidizer: ox },
      };
    },
  },

  // --------------------------------------------------------------------------
  // TNK-04：环形双组元燃料箱（S、M）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-04',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '“甜甜圈”环形低重心燃料箱',
    nameEn: 'Torus Low-Profile Bipropellant Tank',
    manufacturerId: 'bedrock',
    summaryZh: '扁平圆环面双组元贮箱，高度极低，能显著压低月球与火星着陆器的整船重心以防侧翻。',
    summaryEn: 'Ultra-low-profile toroidal propellant tank that lowers your lander’s center of mass for rock-steady slope touchdowns.',
    descriptionZh:
      '磐石重工专为矮胖型天体着陆器与紧凑探测器设计的圆环面燃料箱。相比细高圆柱油箱，它将推进剂质量分布在扁平的水平环带内，大幅降低了不平坡面着陆时的倾覆风险。上下均配有标准堆叠接口环。',
    descriptionEn:
      'Engineered by Bedrock Heavy Industries for squat planetary landers and compact probes. Concentrates propellant mass in a wide, shallow torus to keep the center of gravity low on steep crater slopes.',
    availableTiers: ['S', 'M'],
    defaultVariant: { tier: 'S', skin: 'goldFoil', fuelFillRatio: 1 },
    availableSkins: ['goldFoil', 'thermalWhite', 'aluminum', 'orangeFoam'],
    maxTempK: 2000,
    crashToleranceMS: 10,
    dragCoeff: 0.25,
    techNodeId: 'adv_rocketry',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const tier: SizeTier = variant.tier === 'M' ? 'M' : 'S';
      const D = SIZE_TIERS[tier].diameter;
      const h = tier === 'M' ? 0.72 : 0.40;
      const hh = h / 2;
      const rH = SIZE_TIERS[tier].ringHeight;
      const outerW = Number((D * 1.18).toFixed(4));
      const mat = SKIN_TO_MATERIAL[variant.skin ?? 'goldFoil'];

      // 凸八边形：在 y = ±hh 处水平宽度精确等于 D！
      const outlinePolygon: [number, number][] = [
        [-D / 2, -hh],
        [D / 2, -hh],
        [outerW / 2, -hh * 0.45],
        [outerW / 2, hh * 0.45],
        [D / 2, hh],
        [-D / 2, hh],
        [-outerW / 2, hh * 0.45],
        [-outerW / 2, -hh * 0.45],
      ];

      const totalUnits = tier === 'M' ? 320 : 60;
      const lf = Math.round(totalUnits * 0.45);
      const ox = totalUnits - lf;
      const dryMassKg = tier === 'M' ? 210 : 42;
      const cost = tier === 'M' ? 520 : 175;

      const drawModules: DrawModule[] = [
        {
          kind: 'torus',
          cy: 0,
          outerWidth: outerW,
          tubeHeight: h * 0.86,
          material: mat,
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
        {
          kind: 'propellantBand',
          yCenter: 0,
          height: 0.08,
          width: outerW * 0.94,
          propellantStyle: 'biprop',
        },
      ];

      return {
        width: outerW,
        height: h,
        dryMassKg,
        cost,
        comX: 0,
        comY: 0,
        outlinePolygon,
        collisionPolygons: [outlinePolygon],
        nodes: makeStackNodes({
          height: h,
          topTier: tier,
          bottomTier: tier,
          includeRadialSurface: true,
          radialHalfWidth: outerW / 2,
        }),
        drawModules,
        resources: { liquidFuel: lf, oxidizer: ox },
      };
    },
  },

  // --------------------------------------------------------------------------
  // TNK-05：流线型径向副油箱（XS、S 两种规格，自带上下气动鼻锥与尾锥）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-05',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '流线型径向可抛副油箱',
    nameEn: 'Streamlined Radial Drop Tank',
    manufacturerId: 'bedrock',
    summaryZh: '自带气动头锥与尾锥的侧面外挂双组元副油箱，配合径向分离器与输油管可轻松实现竹笋分级。',
    summaryEn: 'Aerodynamic side-mounted drop tank with integrated nose and tail cones—pair with radial decouplers for asparagus staging.',
    descriptionZh:
      '两端集成尖拱头锥与流线收尾锥的径向辅助贮箱，提供微型（0.625m 粗）与小型（1.25m 粗）两种规格。可直接贴附在芯级火箭或径向分离器（DEC-03）外侧，并在抽干燃料后及时抛离死重，是早期低成本提升入轨 Δv 的经典工程手段。',
    descriptionEn:
      'Side-mounted auxiliary bipropellant pod capped with low-drag nose and tail cones, offered in XS (0.625 m) and S (1.25 m) calibers. Mount onto DEC-03 radial decouplers with fuel lines to jettison empty tankage mid-ascent.',
    availableTiers: ['XS', 'S'],
    defaultVariant: { tier: 'XS', skin: 'thermalWhite', fuelFillRatio: 1 },
    availableSkins: ALL_TANK_SKINS,
    maxTempK: 2000,
    crashToleranceMS: 8,
    dragCoeff: 0.14,
    techNodeId: 'engineering_101',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const tier: SizeTier = variant.tier === 'S' ? 'S' : 'XS';
      const D = SIZE_TIERS[tier].diameter;
      const cylH = tier === 'S' ? 2.0 : 1.1;
      const coneH = 0.65 * D;
      const totalH = Number((cylH + 2 * coneH).toFixed(4));
      const hh = totalH / 2;
      const yCylTop = cylH / 2;
      const yCylBot = -cylH / 2;
      const skin = variant.skin ?? 'thermalWhite';
      const mat = SKIN_TO_MATERIAL[skin];

      const outlinePolygon: [number, number][] = [
        [-0.06 * D, -hh],
        [0.06 * D, -hh],
        [D / 2, yCylBot],
        [D / 2, yCylTop],
        [0.06 * D, hh],
        [-0.06 * D, hh],
        [-D / 2, yCylTop],
        [-D / 2, yCylBot],
      ];

      const volM3 = Math.PI * Math.pow(D / 2, 2) * (cylH + 0.8 * coneH);
      const totalUnits = Math.round(volM3 * 175);
      const lf = Math.round(totalUnits * 0.45);
      const ox = totalUnits - lf;
      const dryMassKg = Math.max(15, Math.round(volM3 * 115));
      const cost = Math.max(90, Math.round(volM3 * 165));

      const drawModules: DrawModule[] = [
        {
          kind: 'cylinder',
          yBottom: yCylBot,
          yTop: yCylTop,
          width: D,
          material: mat,
          skin,
          weldEveryM: 0.9,
          stringers: true,
        },
        {
          kind: 'nosecone',
          yBottom: yCylTop,
          yTop: hh,
          baseWidth: D,
          profile: 'ogive',
          material: mat,
        },
        {
          kind: 'nosecone',
          yBottom: yCylBot,
          yTop: -hh,
          baseWidth: D,
          profile: 'blunt',
          material: mat,
        },
        {
          kind: 'propellantBand',
          yCenter: yCylTop - 0.10,
          height: 0.09,
          width: D,
          propellantStyle: 'biprop',
        },
      ];

      return {
        width: D,
        height: totalH,
        dryMassKg,
        cost,
        comX: 0,
        comY: 0,
        outlinePolygon,
        collisionPolygons: [outlinePolygon],
        nodes: [
          {
            id: 'radial',
            type: 'radial',
            x: -D / 2,
            y: 0,
            nx: -1,
            ny: 0,
            tier: 'R',
            diameter: 0,
          },
        ],
        drawModules,
        resources: { liquidFuel: lf, oxidizer: ox },
      };
    },
  },

  // --------------------------------------------------------------------------
  // TNK-06：单组元径向球罐（R）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-06',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '单组元径向高压球罐',
    nameEn: 'Stratus-V Radial Monopropellant Sphere',
    manufacturerId: 'northstar',
    summaryZh: '经典奶白色径向单组元推进剂球罐，配黄黑斜纹警示带，为 RCS 姿态与对接推进器供液。',
    summaryEn: 'Classic cream-white radial hydrazine sphere with yellow-black hazard band to feed RCS docking thrusters.',
    descriptionZh:
      '北辰救援标配的外挂式高纯肼类单组元推进剂贮球。直径 0.55m 的奶白色复合材料球壳中央环绕鲜明黄黑警示标识带，可成对贴附在服务舱、货运飞船或空间站舱段侧面，为 RCS 推进块提供充足的平移交会对接燃料。',
    descriptionEn:
      'Standard radial monopropellant sphere produced by Northstar Rescue. Its 0.55 m cream-coated pressure vessel wears a yellow-and-black hazard stripe and mounts cleanly onto service modules or orbital tugs to supply RCS thrusters.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R', fuelFillRatio: 1 },
    maxTempK: 1900,
    crashToleranceMS: 12,
    dragCoeff: 0.22,
    techNodeId: 'monoprop_propulsion',
    capabilities: {},
    resolve: (_variant: PartVariantConfig): ResolvedPartGeometry => {
      const d = 0.55;
      const r = d / 2;
      const outline = rectPoly(0, 0, d, d);
      return {
        width: d,
        height: d,
        dryMassKg: 28,
        cost: 180,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: [
          {
            id: 'radial',
            type: 'radial',
            x: -r,
            y: 0,
            nx: -1,
            ny: 0,
            tier: 'R',
            diameter: 0,
          },
        ],
        drawModules: [
          {
            kind: 'sphere',
            cx: 0,
            cy: 0,
            radius: r,
            material: 'creamTank',
            equatorSeam: true,
          },
          {
            kind: 'propellantBand',
            yCenter: 0,
            height: 0.08,
            width: d * 0.96,
            propellantStyle: 'monoprop',
          },
        ],
        resources: { monoprop: 45 },
      };
    },
  },

  // --------------------------------------------------------------------------
  // TNK-07：单组元圆柱贮箱（可变长 0.5 ~ 4.0m，S / M，支持皮肤）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-07',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '单组元圆柱贮箱（可变长）',
    nameEn: 'Stratus Inline Monopropellant Tank',
    manufacturerId: 'northstar',
    summaryZh: '支持 0.5~4.0m 长度自由调节的串联式单组元推进剂贮箱，默认奶白涂装并支持全系皮肤。',
    summaryEn: 'Inline 0.5–4.0 m adjustable monopropellant tank in signature cream finish with full skin customization.',
    descriptionZh:
      '用于轨道拖船、大型货运飞船与空间站推进剂补给核心舱的大容量串联单组元贮箱。支持 S（1.25m）与 M（2.5m）档位及 0.5m 至 4.0m 自由长度调节，默认采用高辨识度奶白防腐蚀涂层与黄黑斜纹推进剂标识带，也可切换为与箭体浑然一体的 8 款标准皮肤。',
    descriptionEn:
      'High-capacity inline monopropellant tank built for orbital tugs, cargo ferries, and station refueling depots. Adjustable from 0.5 m to 4.0 m in S and M tiers; defaults to cream corrosion-resistant paint with a yellow-black hazard band, or switch to any of 8 skins.',
    availableTiers: ['S', 'M'],
    defaultVariant: {
      tier: 'S',
      topTier: 'S',
      bottomTier: 'S',
      length: 0.75,
      coneProfile: 'straight',
      fuelFillRatio: 1,
    },
    adjustableLength: { min: 0.5, max: 4.0, step: 0.25 },
    adjustableTopBottomTiers: ['S', 'M'],
    availableProfiles: ['straight', 'smooth'],
    availableSkins: ALL_TANK_SKINS,
    maxTempK: 2000,
    crashToleranceMS: 10,
    dragCoeff: 0.20,
    techNodeId: 'monoprop_propulsion',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const topTier = variant.topTier ?? variant.tier;
      const bottomTier = variant.bottomTier ?? variant.tier;
      return buildAdjustableTankGeometry({
        topTier,
        bottomTier,
        length: variant.length ?? 0.75,
        propellantMode: 'monoprop',
        skin: variant.skin,
        curve: variant.coneProfile === 'smooth' ? 'smooth' : 'straight',
        fuelFillRatio: variant.fuelFillRatio,
        stencilText: 'MONOPROP',
      });
    },
  },

  // --------------------------------------------------------------------------
  // TNK-08：单组元薄型环形罐（S、M）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-08',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '“光环”单组元薄型环罐',
    nameEn: 'Halo Wafer Monopropellant Ring',
    manufacturerId: 'northstar',
    summaryZh: '超薄圆饼形串联单组元贮箱，夹在对接口或指令舱下方几乎不占用轴向高度。',
    summaryEn: 'Wafer-thin inline monopropellant ring designed to tuck neatly beneath docking ports or command pods.',
    descriptionZh:
      '仅 0.25m（S 档）/ 0.35m（M 档）厚的超薄环形单组元储罐。非常适合直接垫在对接口（DEC-06）或指令舱底部，在不破坏飞船流线外轮廓的前提下补充宝贵的交会对接燃料。',
    descriptionEn:
      'At just 0.25 m (S) or 0.35 m (M) thick, this wafer ring slips unobtrusively beneath docking ports or capsules to add extra docking monopropellant without protruding radially into the airstream.',
    availableTiers: ['S', 'M'],
    defaultVariant: { tier: 'S', fuelFillRatio: 1 },
    maxTempK: 2000,
    crashToleranceMS: 10,
    dragCoeff: 0.20,
    techNodeId: 'adv_attitude',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const tier: SizeTier = variant.tier === 'M' ? 'M' : 'S';
      const D = SIZE_TIERS[tier].diameter;
      const h = tier === 'M' ? 0.35 : 0.25;
      const hh = h / 2;
      const rH = SIZE_TIERS[tier].ringHeight;
      const outline = rectPoly(0, 0, D, h);

      return {
        width: D,
        height: h,
        dryMassKg: tier === 'M' ? 180 : 40,
        cost: tier === 'M' ? 680 : 220,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier: tier,
          bottomTier: tier,
          includeRadialSurface: true,
          radialHalfWidth: D / 2,
        }),
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: hh,
            width: D,
            material: 'creamTank',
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
          {
            kind: 'propellantBand',
            yCenter: 0,
            height: 0.08,
            width: D,
            propellantStyle: 'monoprop',
          },
        ],
        resources: { monoprop: tier === 'M' ? 320 : 65 },
      };
    },
  },

  // --------------------------------------------------------------------------
  // TNK-09：高压碳纤维氙气罐（XS 径向球罐、S 堆叠圆柱罐）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-09',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '“幽蓝”碳纤维高压氙气罐',
    nameEn: 'DeepBlue Composite Xenon Tank',
    manufacturerId: 'dome_elec',
    summaryZh: '斜向碳纤维缠绕超高压氙气贮箱（XS 为径向球罐，S 为串联圆柱罐），专供离子与霍尔电推进。',
    summaryEn: 'Carbon-overwrapped high-pressure xenon vessel (XS radial sphere or S inline cylinder) for ion and Hall thrusters.',
    descriptionZh:
      '穹顶电子采用高模量碳纤维斜向缠绕钛内胆制成的超高压惰性气体贮箱，表面带有醒目的青色氙气标识带。切换至 XS 档时为轻巧的侧面径向球罐（储量 480u），切换至 S 档时为深空电推进母舰级串联圆柱大罐（储量 3200u），配合离子推进器可轻松跑出上万 m/s 的惊人 Δv！',
    descriptionEn:
      'Filament-wound carbon-composite pressure vessel lined with titanium and marked by a cyan xenon band. Select XS for a compact side-mounted radial sphere (480 u) or S for a high-capacity 1.25 m inline cylinder (3,200 u) delivering >10 km/s Δv with electric propulsion.',
    availableTiers: ['XS', 'S'],
    defaultVariant: { tier: 'XS', fuelFillRatio: 1 },
    maxTempK: 1900,
    crashToleranceMS: 10,
    dragCoeff: 0.20,
    techNodeId: 'ion_propulsion',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      if (variant.tier === 'S') {
        const D = SIZE_TIERS.S.diameter;
        const h = 0.85;
        const hh = h / 2;
        const rH = SIZE_TIERS.S.ringHeight;
        const outline = rectPoly(0, 0, D, h);
        return {
          width: D,
          height: h,
          dryMassKg: 190,
          cost: 3600,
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
              material: 'carbonBlack',
              skin: 'carbonBlack',
              weldEveryM: 0.45,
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
            {
              kind: 'propellantBand',
              yCenter: 0,
              height: 0.10,
              width: D,
              propellantStyle: 'xenon',
            },
          ],
          resources: { xenon: 3200 },
        };
      }

      // XS 径向碳纤维球罐
      const d = 0.50;
      const r = d / 2;
      const outline = rectPoly(0, 0, d, d);
      return {
        width: d,
        height: d,
        dryMassKg: 35,
        cost: 950,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: [
          {
            id: 'radial',
            type: 'radial',
            x: -r,
            y: 0,
            nx: -1,
            ny: 0,
            tier: 'R',
            diameter: 0,
          },
        ],
        drawModules: [
          {
            kind: 'sphere',
            cx: 0,
            cy: 0,
            radius: r,
            material: 'carbonBlack',
            equatorSeam: true,
          },
          {
            kind: 'propellantBand',
            yCenter: 0,
            height: 0.07,
            width: d * 0.96,
            propellantStyle: 'xenon',
          },
        ],
        resources: { xenon: 480 },
      };
    },
  },

  // --------------------------------------------------------------------------
  // TNK-10：P2 扁平空天机身油箱（可变长 1.0 ~ 8.0m，带机腹防热瓦与皮肤支持）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-10',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '空天机身油箱（P2 扁平机身·可变长）',
    nameEn: 'AeroCell P2 Spaceplane Fuselage Tank',
    manufacturerId: 'starward',
    summaryZh: '1.0~8.0m 可调长度的 P2 扁平升力体机身油箱，上白下黑防热瓦涂装，兼容双模单级入轨。',
    summaryEn: 'Adjustable 1.0–8.0 m P2 lifting-body fuselage tank featuring upper white blankets and black belly heat tiles for SSTO spaceplanes.',
    descriptionZh:
      '专为 P2 扁平剖面高超音速飞机与单级入轨空天飞机（SSTO）打造的升力体机身贮箱，耐温高达 2600K。背部为高反射热控涂层，机腹侧缘铺设黑色二氧化硅烧蚀防热瓦，内部装载双组元燃料（大气段供喷气/双模吸气燃烧，高空入轨段供闭式火箭循环燃烧），支持 1.0~8.0m 长度自由伸缩及与 S/M 圆截面的变径衔接。',
    descriptionEn:
      'High-temp (2600 K) P2 lifting-body tank built for hypersonic jets and SSTO spaceplanes. Combines white upper thermal skin with black silica belly heat tiles, carrying bipropellant for seamless transition from air-breathing climb to closed-cycle orbital insertion. Adjustable from 1.0 m to 8.0 m.',
    availableTiers: ['P2'],
    defaultVariant: {
      tier: 'P2',
      topTier: 'P2',
      bottomTier: 'P2',
      length: 2.5,
      coneProfile: 'straight',
      skin: 'thermalWhite',
      fuelFillRatio: 1,
    },
    adjustableLength: { min: 1.0, max: 8.0, step: 0.25 },
    adjustableTopBottomTiers: ['P2', 'S', 'M'],
    availableProfiles: ['straight', 'smooth'],
    availableSkins: ALL_TANK_SKINS,
    maxTempK: 2600,
    crashToleranceMS: 16,
    dragCoeff: 0.14,
    techNodeId: 'supersonic_flight',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const topTier = variant.topTier ?? variant.tier;
      const bottomTier = variant.bottomTier ?? variant.tier;
      const len = variant.length ?? 2.5;
      const base = buildAdjustableTankGeometry({
        topTier,
        bottomTier,
        length: len,
        propellantMode: 'biprop',
        skin: variant.skin ?? 'thermalWhite',
        curve: variant.coneProfile === 'smooth' ? 'smooth' : 'straight',
        fuelFillRatio: variant.fuelFillRatio,
        isSpaceplaneBelly: true,
        stencilText: 'SSTO-P2',
      });
      if (topTier === 'P2' && bottomTier === 'P2') {
        base.drawModules.push({
          kind: 'box',
          cx: 0.58,
          cy: 0,
          width: 0.30,
          height: Math.max(0.4, len - 0.22),
          material: 'heatTile',
          panelLines: true,
        });
      }
      return base;
    },
  },

  // --------------------------------------------------------------------------
  // TNK-11：大型空天飞机重型机身油箱（L 档，可变长 2.0 ~ 12.0m）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-11',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '重型航天飞机机身油箱（L·可变长）',
    nameEn: 'Stratoliner L Heavy Spaceplane Tank',
    manufacturerId: 'starward',
    summaryZh: '3.75m 大型重型空天往返机机身贮箱，支持 2~12m 调节与腹部黑色防热瓦护甲。',
    summaryEn: '3.75 m heavy orbiter fuselage tank adjustable from 2 m to 12 m with reinforced black thermal-tile belly armor.',
    descriptionZh:
      '与重型空天货舱及大型座舱配套的 3.75m 级加强型耐热机身贮箱。腹部黑色防热瓦带赋予整机卓越的高攻角再入气动加热承受力（耐温 2700K），长度可在 2.0m 至 12.0m 间自由调整，并支持向 M 或 XL 档位平滑变径。',
    descriptionEn:
      'Reinforced 3.75 m heavy spaceplane propellant fuselage rated to 2700 K for high-angle-of-attack orbital reentries. Features signature black belly thermal tiles, 2.0–12.0 m length adjustment, and M/L/XL adapter tapering.',
    availableTiers: ['L'],
    defaultVariant: {
      tier: 'L',
      topTier: 'L',
      bottomTier: 'L',
      length: 4.0,
      coneProfile: 'straight',
      skin: 'thermalWhite',
      fuelFillRatio: 1,
    },
    adjustableLength: { min: 2.0, max: 12.0, step: 0.25 },
    adjustableTopBottomTiers: ['M', 'L', 'XL'],
    availableProfiles: ['straight', 'smooth'],
    availableSkins: ALL_TANK_SKINS,
    maxTempK: 2700,
    crashToleranceMS: 18,
    dragCoeff: 0.16,
    techNodeId: 'hypersonic_flight',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const topTier = variant.topTier ?? variant.tier;
      const bottomTier = variant.bottomTier ?? variant.tier;
      const len = variant.length ?? 4.0;
      const base = buildAdjustableTankGeometry({
        topTier,
        bottomTier,
        length: len,
        propellantMode: 'biprop',
        skin: variant.skin ?? 'thermalWhite',
        curve: variant.coneProfile === 'smooth' ? 'smooth' : 'straight',
        fuelFillRatio: variant.fuelFillRatio,
        isSpaceplaneBelly: true,
        stencilText: 'ORBITER',
      });
      if (topTier === 'L' && bottomTier === 'L') {
        base.drawModules.push({
          kind: 'box',
          cx: 1.52,
          cy: 0,
          width: 0.64,
          height: Math.max(0.6, len - 0.34),
          material: 'heatTile',
          panelLines: true,
        });
      }
      return base;
    },
  },

  // --------------------------------------------------------------------------
  // TNK-12：金箔八角着陆下降级（M）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-12',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '“天鹰”金箔八角着陆下降级',
    nameEn: 'Altair Gold-Foil Lunar Descent Stage',
    manufacturerId: 'bedrock',
    summaryZh: '多层金箔包裹的 2.5m 八角形登月下降级一体化平台，内置双组元、单组元贮箱与着陆腿强化挂座。',
    summaryEn: 'Gold-foil octagonal 2.5 m lunar descent platform integrating bipropellant, monopropellant, batteries, and landing leg hardpoints.',
    descriptionZh:
      '专为两级式载人登月与无大气天体定点着陆打造的综合下降级底盘！2.5m 宽、1.4m 高的八角桁架箱体外裹璀璨的多层隔热金箔，四周设有四个加固着陆腿安装凸台，内部对称布置四组贮箱与大容量蓄电池。在顶部放置分离器与 CMD-04“嫦娥”上升级，底部挂载“旋风”真空发动机，即可复刻教科书级的月面起降分离流程！',
    descriptionEn:
      'Purpose-built octagonal 2.5×1.4 m descent chassis swathed in shimmering MLI gold foil. Integrates four-quadrant bipropellant tanks, monopropellant, batteries, and four reinforced outrigger hardpoints for landing legs. Stack CMD-04 Chang’e on top with a decoupler and an ENG-22 Cyclone below for textbook lunar landings!',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M', skin: 'goldFoil', fuelFillRatio: 1 },
    availableSkins: ['goldFoil', 'silverFoil', 'thermalWhite'],
    maxTempK: 1850,
    crashToleranceMS: 16,
    dragCoeff: 0.30,
    techNodeId: 'lunar_landing',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const D = SIZE_TIERS.M.diameter; // 2.5
      const h = 1.4;
      const hh = h / 2;
      const rH = SIZE_TIERS.M.ringHeight;
      const mat = SKIN_TO_MATERIAL[variant.skin ?? 'goldFoil'];
      const outline = rectPoly(0, 0, D, h);

      const drawModules: DrawModule[] = [
        {
          kind: 'cylinder',
          yBottom: -hh,
          yTop: hh,
          width: D,
          material: mat,
          weldEveryM: 0.7,
        },
        // 八角面折棱与着陆腿侧面安装强化框
        {
          kind: 'box',
          cx: -0.92,
          cy: 0,
          width: 0.34,
          height: 1.04,
          radius: 0.03,
          material: 'aluminum',
          panelLines: true,
        },
        {
          kind: 'box',
          cx: 0.92,
          cy: 0,
          width: 0.34,
          height: 1.04,
          radius: 0.03,
          material: 'aluminum',
          panelLines: true,
        },
        // 底部中央发动机隔热凹槽护板
        {
          kind: 'box',
          cx: 0,
          cy: -hh + 0.24,
          width: 1.05,
          height: 0.28,
          material: 'titaniumGrid',
          panelLines: true,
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
        {
          kind: 'propellantBand',
          yCenter: hh - rH - 0.06,
          height: 0.09,
          width: D,
          propellantStyle: 'biprop',
        },
      ];

      return {
        width: D,
        height: h,
        dryMassKg: 720,
        cost: 2100,
        comX: 0,
        comY: -0.05,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier: 'M',
          bottomTier: 'M',
          includeRadialSurface: true,
          radialHalfWidth: D / 2,
        }),
        drawModules,
        resources: {
          liquidFuel: 360,
          oxidizer: 440,
          monoprop: 45,
          electric: 160,
        },
      };
    },
  },

  // --------------------------------------------------------------------------
  // TNK-13：综合服务舱（M、L，自带双组元、单组元、蓄电池、散热条纹与内置燃料电池）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-13',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '“远征”飞船综合服务舱',
    nameEn: 'Expedition Integrated Service Module',
    manufacturerId: 'starward',
    summaryZh: '银白相间散热蒙皮的一体化载人飞船服务舱，集主推进剂、RCS 单组元、大容量电池与燃料电池于一身。',
    summaryEn: 'All-in-one spacecraft service module combining main bipropellant, RCS monopropellant, radiator panels, batteries, and a fuel cell.',
    descriptionZh:
      '专为 CMD-02“启明”三人舱（M 档）与 CMD-03“穹宇”四人舱（L 档）量身定制的一体化飞船后勤舱段。拉丝银色铝合金筒壁镶嵌白色回路散热片面板，内部不仅装有充沛的轨道机动双组元燃料与单组元推进剂，还内置了一套小型氢氧燃料电池，即使在行星阴影区也能为载人指令舱稳定供电！',
    descriptionEn:
      'Purpose-matched service module for the CMD-02 Dawn (M) and CMD-03 Firmament (L) capsules. Brushed silver hull panels with white radiator strips enclose main orbital propellant, RCS monopropellant, batteries, and an auxiliary fuel cell for eclipse power.',
    availableTiers: ['M', 'L'],
    defaultVariant: { tier: 'M', skin: 'silverFoil', fuelFillRatio: 1 },
    availableSkins: ['silverFoil', 'aluminum', 'thermalWhite', 'goldFoil'],
    maxTempK: 2100,
    crashToleranceMS: 12,
    dragCoeff: 0.20,
    techNodeId: 'space_stations',
    capabilities: {
      generatorEcPerSec: 1.5,
      fuelCellConsumesBiprop: true,
      radiatorCoolingKW: 50,
    },
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const tier: SizeTier = variant.tier === 'L' ? 'L' : 'M';
      const D = SIZE_TIERS[tier].diameter;
      const h = tier === 'L' ? 3.2 : 2.4;
      const hh = h / 2;
      const rH = SIZE_TIERS[tier].ringHeight;
      const mat = SKIN_TO_MATERIAL[variant.skin ?? 'silverFoil'];
      const outline = rectPoly(0, 0, D, h);

      const isL = tier === 'L';
      const lf = isL ? 1440 : 540;
      const ox = isL ? 1760 : 660;
      const mono = isL ? 120 : 60;
      const ec = isL ? 500 : 250;
      const dryMassKg = isL ? 2450 : 1050;
      const cost = isL ? 5400 : 2600;

      const drawModules: DrawModule[] = [
        {
          kind: 'cylinder',
          yBottom: -hh,
          yTop: hh,
          width: D,
          material: mat,
          weldEveryM: 1.2,
          stringers: true,
        },
        // 白色嵌入式回路散热片条纹面板
        {
          kind: 'box',
          cx: -D * 0.24,
          cy: 0.12,
          width: D * 0.24,
          height: h * 0.58,
          material: 'thermalWhite',
          panelLines: true,
        },
        {
          kind: 'box',
          cx: D * 0.24,
          cy: 0.12,
          width: D * 0.24,
          height: h * 0.58,
          material: 'thermalWhite',
          panelLines: true,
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
        {
          kind: 'propellantBand',
          yCenter: hh - rH - 0.06,
          height: 0.09,
          width: D,
          propellantStyle: 'biprop',
        },
        {
          kind: 'propellantBand',
          yCenter: -hh + rH + 0.06,
          height: 0.07,
          width: D,
          propellantStyle: 'monoprop',
        },
        {
          kind: 'stencil',
          x: 0,
          y: -hh * 0.52,
          text: 'TNK-13',
          sizeM: 0.09,
        },
      ];

      return {
        width: D,
        height: h,
        dryMassKg,
        cost,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier: tier,
          bottomTier: tier,
          includeRadialSurface: true,
          radialHalfWidth: D / 2,
        }),
        drawModules,
        resources: {
          liquidFuel: lf,
          oxidizer: ox,
          monoprop: mono,
          electric: ec,
        },
      };
    },
  },

  // --------------------------------------------------------------------------
  // TNK-14：变径转接燃料箱（默认顶 S 底 M，任意顶底档位 + 0.75 ~ 8.0m + 直锥/弧形 + 8 皮肤）
  // --------------------------------------------------------------------------
  {
    id: 'TNK-14',
    family: 'TNK',
    uiCategory: 'fuel',
    nameZh: '可调变径转接燃料箱',
    nameEn: 'Procedural Conical Adapter Tank',
    manufacturerId: 'bedrock',
    summaryZh: '默认顶 S 底 M 的带燃料变径转接贮箱，可自由组合任意顶底尺寸档位、0.75~8m 长度、直锥/平滑弧线与 8 款皮肤！',
    summaryEn: 'Fuel-filled conical adapter tank (default S-top to M-bottom) with arbitrary top/bottom tiers, 0.75–8 m length, straight/smooth curves, and 8 skins.',
    descriptionZh:
      '绝不浪费任何一寸箭体级间体积！相比空心的结构转接锥，这款转接燃料箱充分利用变径圆台内部容积装载双组元推进剂，并按照真实圆台积分自动重算重心偏移与推进剂容量。你可以在直锥（硬朗工业风）与三次平滑 S 曲线（如土星五号/猎鹰重型般优雅过渡）两种轮廓之间随时切换，任意组合 XS 至 XXL 及 P2 顶底口径！',
    descriptionEn:
      'Never waste interstage volume on hollow adapters again! Packs full bipropellant capacity into a tapered frustum with exact geometric center-of-mass calculation. Freely combine any top and bottom size tiers from XS to XXL and P2, adjust length from 0.75 m to 8.0 m, and toggle between crisp straight cones and smooth S-curve fairings.',
    availableTiers: ['S', 'M', 'L', 'XL', 'XXL', 'P2'],
    defaultVariant: {
      tier: 'M',
      topTier: 'S',
      bottomTier: 'M',
      length: 1.5,
      coneProfile: 'straight',
      skin: 'thermalWhite',
      fuelFillRatio: 1,
    },
    adjustableLength: { min: 0.75, max: 8.0, step: 0.25 },
    adjustableTopBottomTiers: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'P2'],
    availableProfiles: ['straight', 'smooth'],
    availableSkins: ALL_TANK_SKINS,
    maxTempK: 2050,
    crashToleranceMS: 10,
    dragCoeff: 0.18,
    techNodeId: 'space_stations',
    capabilities: {},
    resolve: (variant: PartVariantConfig): ResolvedPartGeometry => {
      const bottomTier = variant.bottomTier ?? variant.tier;
      const topTier = variant.topTier ?? stepDownTier(bottomTier);
      return buildAdjustableTankGeometry({
        topTier,
        bottomTier,
        length: variant.length ?? 1.5,
        propellantMode: 'biprop',
        skin: variant.skin ?? 'thermalWhite',
        curve: variant.coneProfile === 'smooth' ? 'smooth' : 'straight',
        fuelFillRatio: variant.fuelFillRatio,
      });
    },
  },
];
