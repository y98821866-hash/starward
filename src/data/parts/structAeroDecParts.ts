// ============================================================================
// 星途 (STARWARD) — 零件库第二组（上）：分离与对接 (DEC)、结构与转接 (STR)、空气动力与隔热 (AER)
// 涵盖编号：DEC-01 ~ DEC-12 (12件) + STR-01 ~ STR-14 (14件) + AER-01 ~ AER-13 (13件) = 39 件
// 严格遵循 docs/art-spec/02、06、07 规范尺寸、科技树节点与堆叠节点零误差铁律
// ============================================================================

import {
  AttachNode,
  DrawModule,
  MaterialId,
  PartDefinition,
  PartVariantConfig,
  ResolvedPartGeometry,
  SIZE_TIERS,
  STACKABLE_TIERS,
  SizeTier,
  TankSkinId,
} from '../../types';
import {
  buildDecouplerGeometry,
  buildHeatShieldGeometry,
  buildMultiAdapterGeometry,
  buildNoseconeGeometry,
  buildRadialOrStackUtilityGeometry,
  frustumPoly,
  makeStackNodes,
  rectPoly,
} from './geometryBuilder';

const SKIN_MATERIAL_MAP: Record<TankSkinId, MaterialId> = {
  thermalWhite: 'thermalWhite',
  aluminum: 'aluminum',
  orangeFoam: 'orangeFoam',
  rollPattern: 'thermalWhite',
  stainless: 'stainless',
  carbonBlack: 'carbonBlack',
  goldFoil: 'goldFoil',
  silverFoil: 'silverFoil',
};

const STANDARD_SKINS: TankSkinId[] = [
  'thermalWhite',
  'aluminum',
  'orangeFoam',
  'rollPattern',
  'stainless',
  'carbonBlack',
];

/** 构建程序化整流罩几何（严格对齐 07 文档 1.8 节：底座环高 0.1D，支持锤头过渡与正切尖拱） */
function buildProceduralFairingGeometry(variant: PartVariantConfig): ResolvedPartGeometry {
  const tier: SizeTier = SIZE_TIERS[variant.tier]?.diameter > 0 ? variant.tier : 'S';
  const D = SIZE_TIERS[tier].diameter;
  const ringH = SIZE_TIERS[tier].ringHeight;
  const baseH = Math.max(ringH, Number((0.1 * D).toFixed(3)));

  // 允许锤头整流罩：外壳最宽允许比底座大一级（约 1.5D）
  const requestedDiameter = variant.fairingRadius ? variant.fairingRadius * 2 : D;
  const shellW = Number(Math.max(D, Math.min(D * 1.55, requestedDiameter)).toFixed(3));
  const isHammerhead = shellW - D > 1e-3;
  const transH = isHammerhead ? Number((0.6 * (shellW - D) + 0.2).toFixed(3)) : 0;

  const minTotalH = Number((baseH + transH + 1.2 * shellW + 0.3).toFixed(2));
  const totalH = Number(Math.max(minTotalH, Math.min(28.0, variant.fairingHeight ?? D * 2.6)).toFixed(2));
  const hh = totalH / 2;

  const yBot = -hh;
  const yBaseTop = yBot + baseH;
  const yCylBot = yBaseTop + transH;
  const coneLen = Math.min(1.2 * shellW, totalH - baseH - transH - 0.15);
  const yConeBot = hh - coneLen;
  const yTop = hh;

  const drawModules: DrawModule[] = [
    // 深灰底座环
    {
      kind: 'cylinder',
      yBottom: yBot,
      yTop: yBaseTop,
      width: D,
      material: 'decouplerGray',
    },
    {
      kind: 'interfaceRing',
      yCenter: yBot + ringH / 2,
      height: ringH,
      width: D,
    },
    {
      kind: 'warningBand',
      yCenter: yBaseTop - 0.04,
      height: Math.min(0.06, baseH * 0.4),
      width: D,
      bolts: true,
    },
  ];

  if (isHammerhead) {
    drawModules.push({
      kind: 'frustum',
      yBottom: yBaseTop,
      yTop: yCylBot,
      bottomWidth: D,
      topWidth: shellW,
      curve: 'smooth',
      material: 'thermalWhite',
    });
  }

  if (yConeBot - yCylBot > 0.02) {
    drawModules.push({
      kind: 'cylinder',
      yBottom: yCylBot,
      yTop: yConeBot,
      width: shellW,
      material: 'thermalWhite',
      weldEveryM: 1.5,
      stringers: false,
    });
  }

  drawModules.push({
    kind: 'nosecone',
    yBottom: yConeBot,
    yTop,
    baseWidth: shellW,
    profile: 'ogive',
    material: 'thermalWhite',
  });

  if (shellW >= 2.5 && totalH >= 4.0) {
    drawModules.push({
      kind: 'stencil',
      x: -shellW * 0.18,
      y: (yCylBot + yConeBot) / 2,
      text: 'STARWARD',
      sizeM: 0.1 * shellW,
      vertical: true,
      logo: true,
    });
  }

  // 构建 <= 14 顶点逆时针轮廓，底部 y = -hh 处精确宽 D
  const rightPts: [number, number][] = [[D / 2, yBot]];
  if (isHammerhead) {
    rightPts.push([D / 2, yBaseTop], [shellW / 2, yCylBot]);
  }
  rightPts.push([shellW / 2, yConeBot]);

  const tipHalfW = 0.02 * shellW;
  const midConeY = (yConeBot + yTop) / 2;
  const midConeHalfW = (shellW / 2) * 0.72;
  rightPts.push([midConeHalfW, midConeY], [tipHalfW, yTop]);

  const leftPts: [number, number][] = [...rightPts]
    .reverse()
    .map(([x, y]) => [-x, y] as [number, number]);
  const outlinePolygon: [number, number][] = [...rightPts, ...leftPts];

  const collisionPolygons: [number, number][][] = [];
  if (isHammerhead) {
    collisionPolygons.push(rectPoly(0, (yBot + yBaseTop) / 2, D, baseH));
    collisionPolygons.push(frustumPoly(yBaseTop, yCylBot, D, shellW));
  } else {
    collisionPolygons.push(rectPoly(0, (yBot + yConeBot) / 2, shellW, yConeBot - yBot));
  }
  if (isHammerhead && yConeBot - yCylBot > 0.02) {
    collisionPolygons.push(rectPoly(0, (yCylBot + yConeBot) / 2, shellW, yConeBot - yCylBot));
  }
  collisionPolygons.push(frustumPoly(yConeBot, midConeY, shellW, midConeHalfW * 2));
  collisionPolygons.push(frustumPoly(midConeY, yTop, midConeHalfW * 2, tipHalfW * 2));

  const nodes: AttachNode[] = [
    {
      id: 'bottom',
      type: 'stack',
      x: 0,
      y: yBot,
      nx: 0,
      ny: -1,
      tier,
      diameter: D,
    },
    {
      id: 'payload_internal',
      type: 'internal',
      x: 0,
      y: yBaseTop,
      nx: 0,
      ny: 1,
      tier,
      diameter: D,
    },
  ];

  const surfaceArea = Math.PI * shellW * (totalH * 0.78);
  const dryMassKg = Math.max(45, Math.round(D * D * 35 + surfaceArea * 14));
  const cost = Math.max(180, Math.round(D * 260 + surfaceArea * 38));

  return {
    width: shellW,
    height: totalH,
    dryMassKg,
    cost,
    comX: 0,
    comY: -hh * 0.22,
    outlinePolygon,
    collisionPolygons,
    nodes,
    drawModules,
    resources: {},
  };
}

/** 构建堆叠转接器几何（严格遵循 07 文档 1.2 节：L = 0.6 * |D1 - D2| + 0.3，支持直锥与弧形） */
function buildStackAdapterGeometry(variant: PartVariantConfig): ResolvedPartGeometry {
  const topTier: SizeTier =
    variant.topTier && variant.topTier !== 'R' ? variant.topTier : 'S';
  const bottomTier: SizeTier =
    variant.bottomTier && variant.bottomTier !== 'R' ? variant.bottomTier : 'M';
  const dTop = SIZE_TIERS[topTier].diameter;
  const dBot = SIZE_TIERS[bottomTier].diameter;
  const defaultLen = Number((0.6 * Math.abs(dTop - dBot) + 0.3).toFixed(2));
  const h = Number(Math.max(0.3, Math.min(6.0, variant.length ?? defaultLen)).toFixed(2));
  const hh = h / 2;

  const curve: 'straight' | 'smooth' =
    variant.coneProfile === 'smooth' ? 'smooth' : 'straight';
  const skin: TankSkinId = variant.skin ?? 'thermalWhite';
  const mat = SKIN_MATERIAL_MAP[skin];
  const rTop = SIZE_TIERS[topTier].ringHeight;
  const rBot = SIZE_TIERS[bottomTier].ringHeight;

  const isCylinder = Math.abs(dTop - dBot) < 1e-6;
  const drawModules: DrawModule[] = [
    isCylinder
      ? {
          kind: 'cylinder',
          yBottom: -hh,
          yTop: hh,
          width: dTop,
          material: mat,
          skin,
          stringers: true,
        }
      : {
          kind: 'frustum',
          yBottom: -hh,
          yTop: hh,
          bottomWidth: dBot,
          topWidth: dTop,
          curve,
          material: mat,
          skin,
          stringers: true,
        },
    {
      kind: 'interfaceRing',
      yCenter: hh - rTop / 2,
      height: rTop,
      width: dTop,
    },
    {
      kind: 'interfaceRing',
      yCenter: -hh + rBot / 2,
      height: rBot,
      width: dBot,
    },
  ];

  let outlinePolygon: [number, number][];
  let collisionPolygons: [number, number][][];
  if (isCylinder || curve === 'straight') {
    outlinePolygon = frustumPoly(-hh, hh, dBot, dTop);
    collisionPolygons = [outlinePolygon];
  } else {
    const steps = 5;
    const rightSide: [number, number][] = [];
    const leftSide: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const s = u * u * (3 - 2 * u);
      const y = -hh + u * h;
      const w = dBot + (dTop - dBot) * s;
      rightSide.push([w / 2, y]);
      leftSide.push([-w / 2, y]);
    }
    outlinePolygon = [...rightSide, ...leftSide.reverse()];
    collisionPolygons = [
      frustumPoly(-hh, 0, dBot, (dBot + dTop) / 2),
      frustumPoly(0, hh, (dBot + dTop) / 2, dTop),
    ];
  }

  const maxD = Math.max(dTop, dBot);
  const lateralArea = Math.PI * ((dTop + dBot) / 2) * Math.hypot(h, (dTop - dBot) / 2);
  const dryMassKg = Math.max(18, Math.round(lateralArea * 28));
  const cost = Math.max(70, Math.round(maxD * 160 + h * 90));

  return {
    width: maxD,
    height: h,
    dryMassKg,
    cost,
    comX: 0,
    comY: dBot >= dTop ? -hh * 0.15 : hh * 0.15,
    outlinePolygon,
    collisionPolygons,
    nodes: makeStackNodes({
      height: h,
      topTier,
      bottomTier,
      includeRadialSurface: true,
      radialHalfWidth: (dTop + dBot) / 4,
    }),
    drawModules,
    resources: {},
  };
}

/** 构建 2D 侧投影气动翼面与控制舵面（逆时针 4 顶点凸多边形，碰撞零偏差） */
function buildWingGeometry(opts: {
  span: number;
  rootChord: number;
  tipChord: number;
  tipOffsetY: number; // 翼尖中心相对根弦中心的 y 偏移（负值表示向后/向下后掠）
  material?: MaterialId;
  hasControlFlap?: boolean;
  leadingEdgeHeatTile?: boolean;
  accentStripe?: MaterialId;
  dryMassKg: number;
  cost: number;
}): ResolvedPartGeometry {
  const w = opts.span;
  const hRoot = opts.rootChord;
  const hTip = opts.tipChord;

  const yRootBot = -hRoot / 2;
  const yRootTop = hRoot / 2;
  const yTipBot = opts.tipOffsetY - hTip / 2;
  const yTipTop = opts.tipOffsetY + hTip / 2;

  const minY = Math.min(yRootBot, yTipBot);
  const maxY = Math.max(yRootTop, yTipTop);
  const totalH = Number((maxY - minY).toFixed(3));
  const yShift = -(minY + maxY) / 2;

  const rb = Number((yRootBot + yShift).toFixed(4));
  const rt = Number((yRootTop + yShift).toFixed(4));
  const tb = Number((yTipBot + yShift).toFixed(4));
  const tt = Number((yTipTop + yShift).toFixed(4));
  const hw = Number((w / 2).toFixed(4));

  // 严格逆时针：左下(根部后缘) -> 右下(翼尖后缘) -> 右上(翼尖前缘) -> 左上(根部前缘)
  const outline: [number, number][] =
    hTip <= 0.02
      ? [
          [-hw, rb],
          [hw, tb],
          [-hw, rt],
        ]
      : [
          [-hw, rb],
          [hw, tb],
          [hw, tt],
          [-hw, rt],
        ];

  const drawModules: DrawModule[] = [
    {
      kind: 'polygon',
      points: outline,
      material: opts.material ?? 'thermalWhite',
    },
  ];

  if (opts.leadingEdgeHeatTile && hTip > 0.02) {
    const leRootBot = rt - Math.min(0.18, hRoot * 0.14);
    const leTipBot = tt - Math.min(0.12, hTip * 0.22);
    drawModules.push({
      kind: 'polygon',
      points: [
        [-hw, leRootBot],
        [hw, leTipBot],
        [hw, tt],
        [-hw, rt],
      ],
      material: 'heatTile',
      flatShade: true,
    });
  }

  if (opts.hasControlFlap) {
    const flapRootTop = rb + Math.min(0.32, hRoot * 0.26);
    const flapTipTop = tb + Math.min(0.24, Math.max(0.08, hTip * 0.28));
    drawModules.push({
      kind: 'polygon',
      points: [
        [-hw * 0.92, rb],
        [hw * 0.96, tb],
        [hw * 0.96, flapTipTop],
        [-hw * 0.92, flapRootTop],
      ],
      material: 'aluminum',
    });
  }

  if (opts.accentStripe && hTip > 0.05) {
    const cyRoot = (rb + rt) / 2;
    const cyTip = (tb + tt) / 2;
    drawModules.push({
      kind: 'polygon',
      points: [
        [-hw * 0.85, cyRoot - 0.06],
        [hw * 0.85, cyTip - 0.04],
        [hw * 0.85, cyTip + 0.04],
        [-hw * 0.85, cyRoot + 0.06],
      ],
      material: opts.accentStripe,
      flatShade: true,
    });
  }

  return {
    width: w,
    height: totalH,
    dryMassKg: opts.dryMassKg,
    cost: opts.cost,
    comX: -hw * 0.25,
    comY: 0,
    outlinePolygon: outline,
    collisionPolygons: [outline],
    nodes: [
      {
        id: 'radial',
        type: 'radial',
        x: -hw,
        y: Number(((rb + rt) / 2).toFixed(4)),
        nx: -1,
        ny: 0,
        tier: 'R',
        diameter: 0,
      },
    ],
    drawModules,
    resources: {},
  };
}

/**
 * 构建 2D 正侧面水平机翼/鸭翼/升降副翼（贴附在机身侧面的超临界翼根整流包皮 + 微下反透视翼面与翼尖小翼，
 * 绝不向机背与机腹上下伸出巨型俯视板，碰撞包络紧凑不干涉起落架！）
 */
function buildSideProfileWingGeometry(opts: {
  chord: number;
  thickness: number;
  style: 'plank' | 'delta' | 'swept' | 'canard' | 'elevon';
  material?: MaterialId;
  dryMassKg: number;
  cost: number;
}): ResolvedPartGeometry {
  const w = Number(opts.thickness.toFixed(3));
  const h = Number(opts.chord.toFixed(3));
  const outline = rectPoly(0, 0, w, h);
  return {
    width: w,
    height: h,
    dryMassKg: opts.dryMassKg,
    cost: opts.cost,
    comX: 0,
    comY: 0,
    outlinePolygon: outline,
    collisionPolygons: [outline],
    nodes: [
      {
        id: 'surface',
        type: 'surface',
        x: 0,
        y: 0,
        nx: 0,
        ny: 0,
        tier: 'R',
        diameter: 0,
      },
    ],
    drawModules: [
      {
        kind: 'sideWing',
        chord: h,
        thickness: w,
        style: opts.style,
        material: opts.material ?? 'thermalWhite',
      },
    ],
    resources: {},
  };
}

export const STRUCT_AERO_DEC_PARTS: PartDefinition[] = [
  // ==========================================================================
  // H. 分离与对接 (DEC-01 ~ DEC-12，共 12 件)
  // ==========================================================================
  {
    id: 'DEC-01',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'TD-S 堆叠分离器',
    nameEn: 'TD-S Stack Decoupler',
    manufacturerId: 'redflame',
    summaryZh: '标准单向爆炸螺栓级间分离环，分离后留在下面级顶部。',
    summaryEn: 'Standard explosive-bolt stage decoupler that remains attached to the lower stage.',
    descriptionZh:
      '采用深灰色高强铝合金环体与周向排列的电爆剪切螺栓，外壁涂有醒目的黄黑警示斜纹与分离方向箭头。触发分级时爆炸螺栓瞬间解锁并通过内置蝶形弹簧将上面级平稳推开，分离器本体留在已耗尽的下面级顶部。提供从 XS (0.625 m) 到 XXL (7.5 m) 全尺寸档位。',
    descriptionEn:
      'Constructed from dark-anodized aerospace aluminum fitted with a ring of pyrotechnic shear bolts, hazard stripes, and separation arrows. Upon staging, spring pushers cleanly eject the upper stage while the collar stays with the spent booster across XS to XXL diameters.',
    availableTiers: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2000,
    crashToleranceMS: 9,
    dragCoeff: 0.2,
    techNodeId: 'start',
    capabilities: {
      decoupleForceKN: 25,
    },
    resolve: (v) => buildDecouplerGeometry({ tier: v.tier, isSplitRing: false }),
  },
  {
    id: 'DEC-02',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'TS-R 堆叠分离环',
    nameEn: 'TS-R Stack Separator',
    manufacturerId: 'redflame',
    summaryZh: '双向干净分离环，中央凹槽裂成两半，上下两级均不残留遮挡。',
    summaryEn: 'Clean dual-plane stack separator splitting along a central groove to release both ends.',
    descriptionZh:
      '在环体中央车削有一道 2 cm 深的精密预制凹槽导爆索。分级时环体沿赤道槽平整分裂并对上下两个连接面同时施加对称分离冲量，非常适合串联卫星一箭多星部署、阿波罗式登月舱提取以及不想让废弃分离器堵住上面级喷口的精密航天器。',
    descriptionEn:
      'Features a precision-machined 2 cm equatorial mild-detonating-fuse groove. At separation it splits cleanly into twin thin collars, imparting symmetric impulse to both stages—ideal for multi-satellite dispensers and interstage extractions.',
    availableTiers: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2000,
    crashToleranceMS: 9,
    dragCoeff: 0.2,
    techNodeId: 'fairings',
    capabilities: {
      decoupleForceKN: 22,
      isSplitRingDecoupler: true,
    },
    resolve: (v) => buildDecouplerGeometry({ tier: v.tier, isSplitRing: true }),
  },
  {
    id: 'DEC-03',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'TT-38K 径向分离器',
    nameEn: 'TT-38K Radial Decoupler',
    manufacturerId: 'redflame',
    summaryZh: '侧面捆绑固体助推器与副油箱专用的液压/火工弹射挂架。',
    summaryEn: 'Pyrotechnic radial pylon for strapping on side boosters and drop tanks.',
    descriptionZh:
      '专为并联捆绑助推器设计的侧置分离支座，集成上下双剪力销与高推力横向弹射活塞，可在大气层动压下把耗尽的助推器向外推离芯级尾焰区。支持调节支架高度以适配小型副油箱或重型巨型助推器；建议搭配分离推进器在重型捆绑火箭上获得更干净的科罗廖夫十字分离效果。',
    descriptionEn:
      'A low-profile radial mounting manifold with dual shear pins and transverse pneumatic pushers that kick spent strap-on boosters safely clear of the core stage. Length is adjustable for small drop tanks or heavy solid boosters.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R', length: 0.8 },
    adjustableLength: { min: 0.5, max: 1.75, step: 0.25 },
    maxTempK: 2000,
    crashToleranceMS: 12,
    dragCoeff: 0.15,
    techNodeId: 'engineering_101',
    capabilities: {
      decoupleForceKN: 32,
      isRadialDecoupler: true,
    },
    resolve: (v) => {
      const h = Number((v.length ?? 0.8).toFixed(2));
      const w = Number((0.18 + h * 0.06).toFixed(2));
      return buildRadialOrStackUtilityGeometry({
        tier: 'R',
        width: w,
        height: h,
        dryMassKg: Math.round(22 + h * 24),
        cost: Math.round(140 + h * 110),
        drawModules: [
          {
            kind: 'box',
            cx: 0,
            cy: 0,
            width: w,
            height: h,
            radius: 0.03,
            material: 'decouplerGray',
            panelLines: true,
          },
          {
            kind: 'warningBand',
            yCenter: 0,
            height: Math.min(0.22, h * 0.32),
            width: w,
            bolts: true,
          },
        ],
      });
    },
  },
  {
    id: 'DEC-04',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'PF-A 程序化整流罩',
    nameEn: 'PF-A Procedural Payload Fairing',
    manufacturerId: 'starward',
    summaryZh: '热控白复合蜂窝气动载荷整流罩，支持调节罩体半径与高度，两半蛤壳剥离。',
    summaryEn: 'Composite clamshell payload fairing with adjustable radius and height.',
    descriptionZh:
      '由高刚度铝合金底座环与两瓣碳纤维蜂窝夹层热控白外壳组成。可自由调节罩体包络半径（支持比底座宽一级的经典“锤头整流罩”构型）与总高度，顶部自动收束为低阻正切尖拱。组装车间内自动呈半透明显示内部载荷；穿过稠密大气层后触发分级，两瓣罩壳绕底边铰链外翻 15° 并向左右对称抛离。',
    descriptionEn:
      'Consists of an aluminum adapter base ring and twin carbon-honeycomb clamshell halves finished in thermal white. Supports hammerhead radius expansion and variable height with a tangent-ogive nose, rendering semi-transparent in the VAB and jettisoning cleanly once clear of atmospheric drag.',
    availableTiers: ['S', 'M', 'L', 'XL', 'XXL'],
    defaultVariant: { tier: 'S', fairingRadius: 0.625, fairingHeight: 3.2 },
    maxTempK: 2600,
    crashToleranceMS: 10,
    dragCoeff: 0.08,
    techNodeId: 'fairings',
    capabilities: {
      isFairing: true,
      decoupleForceKN: 18,
    },
    resolve: (v) => buildProceduralFairingGeometry(v),
  },
  {
    id: 'DEC-05',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'IS-F 级间整流段',
    nameEn: 'IS-F Interstage Fairing Adapter',
    manufacturerId: 'starward',
    summaryZh: '上下双端堆叠的中空级间壳体，完整包裹上面级大型真空发动机喷管。',
    summaryEn: 'Hollow dual-stack interstage cylinder enclosing upper-stage vacuum nozzles.',
    descriptionZh:
      '专为多级运载火箭设计的结构级间段，顶部与底部均配备标准堆叠接口环，内部留有宽敞的中空容置区用于容纳信天翁、鸮、犀牛或原子核热发动机等细长喷管。级间分离时可沿纵向锁扣剥离外壳或整段脱离，兼具高抗弯刚度与极低跨音速气动阻力。',
    descriptionEn:
      'A structural interstage barrel featuring top and bottom stack rings with an internal cavity that shields long upper-stage vacuum nozzles during ascent. Separates cleanly at staging while maintaining full bending stiffness.',
    availableTiers: ['S', 'M', 'L', 'XL', 'XXL'],
    defaultVariant: { tier: 'M', length: 2.0 },
    adjustableLength: { min: 0.75, max: 8.0, step: 0.25 },
    availableSkins: STANDARD_SKINS,
    maxTempK: 2400,
    crashToleranceMS: 12,
    dragCoeff: 0.12,
    techNodeId: 'fairings',
    capabilities: {
      isFairing: true,
      decoupleForceKN: 28,
    },
    resolve: (v) => {
      const tier: SizeTier = SIZE_TIERS[v.tier]?.diameter > 0 ? v.tier : 'M';
      const D = SIZE_TIERS[tier].diameter;
      const h = Number(Math.max(0.75, Math.min(8.0, v.length ?? 2.0)).toFixed(2));
      const hh = h / 2;
      const ringH = SIZE_TIERS[tier].ringHeight;
      const skin: TankSkinId = v.skin ?? 'thermalWhite';
      const mat = SKIN_MATERIAL_MAP[skin];
      const outline = rectPoly(0, 0, D, h);

      const nodes = makeStackNodes({
        height: h,
        topTier: tier,
        bottomTier: tier,
        includeRadialSurface: true,
        radialHalfWidth: D / 2,
      });
      nodes.push({
        id: 'interstage_internal',
        type: 'internal',
        x: 0,
        y: 0,
        nx: 0,
        ny: -1,
        tier,
        diameter: D,
      });

      const surfaceArea = Math.PI * D * h;
      return {
        width: D,
        height: h,
        dryMassKg: Math.max(30, Math.round(surfaceArea * 18 + D * 22)),
        cost: Math.max(150, Math.round(D * 220 + surfaceArea * 35)),
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes,
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: hh,
            width: D,
            material: mat,
            skin,
            weldEveryM: 1.5,
            stringers: true,
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'warningBand',
            yCenter: hh - ringH - 0.05,
            height: 0.08,
            width: D,
            bolts: true,
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'DEC-06',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'APAS-U 通用对接口',
    nameEn: 'APAS-U Androgynous Docking Port',
    manufacturerId: 'starward',
    summaryZh: '雌雄同体导向花瓣对接机构，支持同档位飞船在轨交会对接与推进剂传输。',
    summaryEn: 'Androgynous petal docking mechanism enabling orbital rendezvous, hard-mate, and fuel transfer.',
    descriptionZh:
      '采用国际通用异体同构周边式导向花瓣与电磁缓冲捕获锁钩。任意两个相同尺寸档位（XS 0.625 m 无人补给口、S 1.25 m 标准载人转移通道、M 2.5 m 空间站大型节点舱口）的对接口靠近对准后均可自动磁吸软捕获并拉紧硬密封，将两艘航天器刚性合并并贯通电力与推进剂管路。',
    descriptionEn:
      'Uses an androgynous peripheral petal guide ring with electromagnetic soft-capture latches and twelve structural hooks. Any two ports of matching tier (XS, S, or M) will align, soft-capture, and hard-mate to unify power, crew transfer, and propellant crossfeed.',
    availableTiers: ['XS', 'S', 'M'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2000,
    crashToleranceMS: 14,
    dragCoeff: 0.22,
    techNodeId: 'docking',
    capabilities: {
      isDockingPort: true,
      decoupleForceKN: 4,
    },
    resolve: (v) => {
      const tier: SizeTier = v.tier === 'XS' || v.tier === 'M' ? v.tier : 'S';
      const D = SIZE_TIERS[tier].diameter;
      // 严格遵循 07 文档 2.6 节：对接口 XS / S / M 高 0.20 / 0.30 / 0.40 m
      const h = tier === 'XS' ? 0.2 : tier === 'S' ? 0.3 : 0.4;
      const hh = h / 2;
      const ringH = Math.min(SIZE_TIERS[tier].ringHeight, h * 0.4);
      const outline = rectPoly(0, 0, D, h);

      return {
        width: D,
        height: h,
        dryMassKg: tier === 'XS' ? 25 : tier === 'S' ? 60 : 210,
        cost: tier === 'XS' ? 180 : tier === 'S' ? 320 : 780,
        comX: 0,
        comY: -hh * 0.1,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier: tier,
          bottomTier: tier,
        }),
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: hh * 0.35,
            width: D,
            material: 'aluminum',
          },
          {
            kind: 'cylinder',
            yBottom: hh * 0.35,
            yTop: hh,
            width: D * 0.88,
            material: 'decouplerGray',
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'hatch',
            cx: 0,
            cy: -hh * 0.1,
            width: D * 0.5,
            height: h * 0.55,
            round: true,
          },
          {
            kind: 'indicatorLight',
            x: D * 0.32,
            y: hh * 0.55,
            radius: 0.028,
            lightRole: 'probeStatus',
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'DEC-07',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'APAS-R 径向折叠对接口',
    nameEn: 'APAS-R Inline Radial Docking Port',
    manufacturerId: 'galaxy_tour',
    summaryZh: '带流线气动防热舱盖的侧置 S 档对接口，专为空天飞机与空间站侧向停靠设计。',
    summaryEn: 'Flush-mounted radial S-tier docking port beneath deployable aerodynamic doors.',
    descriptionZh:
      '将标准 S 档（1.25 m）雌雄同体对接环收纳在带防热密封门的流线型机身整流罩内。大气层高速飞行与再入期间关闭舱门可彻底消除突出物激波发热；入轨后翻开舱门并顶出伸缩对接颈，即可直接与任何 S 档标准对接口停靠。',
    descriptionEn:
      'Houses a standard S-tier (1.25 m) androgynous docking collar inside a streamlined aerodynamic blister with thermally sealed clamshell doors. Keeps drag low during spaceplane ascent and reentry, extending outward in orbit for side-on docking.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2500,
    crashToleranceMS: 15,
    dragCoeff: 0.12,
    techNodeId: 'docking',
    capabilities: {
      isDockingPort: true,
      dockingTier: 'S',
      decoupleForceKN: 4,
      isDeployable: true,
      deployAnimDurationSec: 1.4,
      deployLabelZh: '展开侧置对接口',
      deployLabelEn: 'Deploy Radial Docking Port',
    },
    resolve: () =>
      buildRadialOrStackUtilityGeometry({
        tier: 'R',
        width: 0.46,
        height: 1.45,
        dryMassKg: 95,
        cost: 520,
        drawModules: [
          {
            kind: 'box',
            cx: 0,
            cy: 0,
            width: 0.46,
            height: 1.45,
            radius: 0.1,
            material: 'thermalWhite',
            panelLines: true,
          },
          {
            kind: 'hatch',
            cx: 0.06,
            cy: 0,
            width: 0.28,
            height: 1.1,
            round: false,
          },
          {
            kind: 'indicatorLight',
            x: 0.12,
            y: 0.56,
            radius: 0.03,
            lightRole: 'probeStatus',
          },
        ],
      }),
  },
  {
    id: 'DEC-08',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'AGU-3 天钩重型抓取臂',
    nameEn: 'AGU-3 Skyhook Grappling Claw',
    manufacturerId: 'northstar',
    summaryZh: '重型三指液压捕获机械爪，无需对接口即可抓紧任意残骸、卫星或小行星表面。',
    summaryEn: 'Articulated three-jaw grappling claw capable of latching onto any hull or asteroid without a port.',
    descriptionZh:
      '北辰救援局研发的在轨应急救援与小天体捕获装置。平时收拢在 S 档（1.25 m）防尘锥罩内；张开三根高强钛合金锯齿抓爪后，只要以低速撞击目标表面即可死死咬合并自锁万向球铰，支持在通过重心校准后对失控航天器实施变轨拖曳或紧急充电补给。',
    descriptionEn:
      'Developed by Northstar Rescue for orbital salvage and asteroid capture. Once armed, its three articulated titanium jaws clamp onto any target hull upon gentle contact and feature a lockable ball-joint pivot to align thrust through the combined center of mass.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2000,
    crashToleranceMS: 22,
    dragCoeff: 0.25,
    techNodeId: 'docking',
    capabilities: {
      isGrabber: true,
      decoupleForceKN: 3,
      isDeployable: true,
      deployAnimDurationSec: 1.5,
      deployLabelZh: '张开捕获抓爪',
      deployLabelEn: 'Arm Grappling Claw',
    },
    resolve: () => {
      const D = SIZE_TIERS.S.diameter; // 1.25
      const h = 0.8;
      const hh = h / 2;
      const ringH = SIZE_TIERS.S.ringHeight;
      // 底边 y = -hh 精确宽 1.25m，上部收拢为三指爪包络
      const outline = frustumPoly(-hh, hh, D, 0.68);
      return {
        width: D,
        height: h,
        dryMassKg: 85,
        cost: 680,
        comX: 0,
        comY: -0.1,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier: null,
          bottomTier: 'S',
        }),
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: -0.08,
            width: D,
            material: 'decouplerGray',
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'frustum',
            yBottom: -0.08,
            yTop: hh * 0.45,
            bottomWidth: D * 0.88,
            topWidth: 0.55,
            material: 'aluminum',
          },
          // 侧视可见左右两根折叠机械爪指
          {
            kind: 'polygon',
            points: [
              [-0.44, -0.04],
              [-0.28, -0.04],
              [-0.14, hh],
              [-0.32, hh],
            ],
            material: 'titaniumGrid',
          },
          {
            kind: 'polygon',
            points: [
              [0.28, -0.04],
              [0.44, -0.04],
              [0.32, hh],
              [0.14, hh],
            ],
            material: 'titaniumGrid',
          },
          {
            kind: 'warningBand',
            yCenter: -0.12,
            height: 0.08,
            width: D,
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'DEC-09',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'TT18-A 发射固定夹钳',
    nameEn: 'TT18-A Launch Stability Enhancer',
    manufacturerId: 'bedrock',
    summaryZh: '红白钢桁架发射台支撑夹臂，塔柱高度自动延伸至地面并为停放火箭持续供电。',
    summaryEn: 'Red-and-white launchpad hold-down clamp tower that auto-extends to the ground and supplies umbilical power.',
    descriptionZh:
      '重型运载火箭在发射台上抗风防倒的必备地面脐带支撑装置。将夹钳头吸附于箭体第一级侧壁后，下方红白涂装重型钢桁架会自动垂直延伸锚固于发射台面，待机期间持续向全箭输送地面稳压电力，允许主发动机提前点火建立满推力后再触发分级瞬间松开夹臂。塔身留在地面，不计入飞行死重。',
    descriptionEn:
      'Anchors tall rockets firmly against launchpad winds while feeding continuous ground umbilical electric charge. Its red-and-white steel truss column automatically extends down to the pad deck; trigger staging after main engine spin-up to swing the jaws open and leave the tower behind.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2800,
    crashToleranceMS: 80,
    dragCoeff: 0.4,
    techNodeId: 'start',
    capabilities: {
      isLaunchClamp: true,
      decoupleForceKN: 0,
      generatorEcPerSec: 2.5,
    },
    resolve: () => {
      const w = 0.95;
      const h = 2.4;
      const outline = rectPoly(0, 0, w, h);
      return {
        width: w,
        height: h,
        dryMassKg: 150,
        cost: 200,
        comX: 0.15,
        comY: -0.3,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: [
          {
            id: 'radial',
            type: 'radial',
            x: -w / 2,
            y: h * 0.32,
            nx: -1,
            ny: 0,
            tier: 'R',
            diameter: 0,
          },
        ],
        drawModules: [
          {
            kind: 'box',
            cx: -0.1,
            cy: h * 0.32,
            width: 0.75,
            height: 0.42,
            radius: 0.04,
            material: 'brandRed',
            panelLines: true,
          },
          {
            kind: 'warningBand',
            yCenter: h * 0.32,
            height: 0.12,
            width: 0.72,
          },
          {
            kind: 'truss',
            yBottom: -h / 2,
            yTop: h * 0.12,
            width: 0.56,
            bays: 4,
            material: 'brandRed',
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'DEC-10',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'FTX-2 外置燃料交叉管路',
    nameEn: 'FTX-2 External Fuel Duct',
    manufacturerId: 'redflame',
    summaryZh: '连接两个零件的单向高压低温推进剂输送管，是实现“竹笋分级法”的核心神器。',
    summaryEn: 'Unidirectional high-flow propellant transfer line enabling asparagus booster staging.',
    descriptionZh:
      '带有不锈钢波纹补偿节、快速自封断路阀与流向指示箭头的外部推进剂跨接软管。依次点击“供油贮箱”与“受油贮箱”完成连接，飞行时发动机将优先抽空外侧助推器的燃料，使芯级在抛掉助推器那一刻依然保持 100% 满油状态；助推器分离时断路阀自动无泄漏脱开。',
    descriptionEn:
      'A braided cryo-insulated transfer conduit fitted with check valves, clamps, and directional flow chevrons. Pumps propellant from strap-on drop tanks into the core stage first—enabling classic asparagus staging so your core remains 100% topped off at booster separation.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2200,
    crashToleranceMS: 15,
    dragCoeff: 0.03,
    techNodeId: 'propulsion_systems',
    capabilities: {
      isStrutOrFuelLine: 'fuelLine',
    },
    resolve: () =>
      buildRadialOrStackUtilityGeometry({
        tier: 'R',
        width: 0.22,
        height: 0.75,
        dryMassKg: 15,
        cost: 150,
        drawModules: [
          {
            kind: 'box',
            cx: 0,
            cy: 0.26,
            width: 0.2,
            height: 0.16,
            radius: 0.03,
            material: 'decouplerGray',
          },
          {
            kind: 'box',
            cx: 0,
            cy: -0.26,
            width: 0.2,
            height: 0.16,
            radius: 0.03,
            material: 'decouplerGray',
          },
          {
            kind: 'pipe',
            points: [
              [0, 0.22],
              [0.05, 0],
              [0, -0.22],
            ],
            thickness: 0.08,
            material: 'goldFoil',
          },
        ],
      }),
  },
  {
    id: 'DEC-11',
    family: 'DEC',
    uiCategory: 'decoupler',
    nameZh: 'EAS-4 高刚度结构支撑杆',
    nameEn: 'EAS-4 Heavy Duty Strut Connector',
    manufacturerId: 'bedrock',
    summaryZh: '连接任意两个舱段的钛合金拉压斜撑杆，彻底消除修长火箭与并联助推器的摇晃弯曲。',
    summaryEn: 'Titanium tension-compression tie rod eliminating wobble between parallel boosters and tall stages.',
    descriptionZh:
      '正如星途老工程师的格言：“推力不够加助推，火箭发软加撑杆！”两端采用爆炸自动脱开球头耳座，中间为实心高模量钛合金连杆。只要跨接在并联助推器顶端与芯级之间，就能形成稳固的三角形受力体系，任一端所在级分离时撑杆瞬间自动解脱消隐。',
    descriptionEn:
      'Whenever a tall rocket noodles in max-Q wind shear or heavy strap-on boosters twist on their mounts, add more struts! Features pyrotechnic quick-release ball clevises at both ends that sever cleanly the instant either connected stage decouples.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2400,
    crashToleranceMS: 25,
    dragCoeff: 0.02,
    techNodeId: 'engineering_101',
    capabilities: {
      isStrutOrFuelLine: 'strut',
    },
    resolve: () =>
      buildRadialOrStackUtilityGeometry({
        tier: 'R',
        width: 0.18,
        height: 0.75,
        dryMassKg: 12,
        cost: 50,
        drawModules: [
          {
            kind: 'box',
            cx: 0,
            cy: 0.28,
            width: 0.18,
            height: 0.14,
            radius: 0.02,
            material: 'aluminum',
          },
          {
            kind: 'box',
            cx: 0,
            cy: -0.28,
            width: 0.18,
            height: 0.14,
            radius: 0.02,
            material: 'aluminum',
          },
          {
            kind: 'pipe',
            points: [
              [0, 0.24],
              [0, -0.24],
            ],
            thickness: 0.055,
            material: 'stainless',
          },
        ],
      }),
  },
  {
    id: 'DEC-12',
    family: 'DEC',
    uiCategory: 'adapter',
    nameZh: 'PAF-C 锥形载荷分离适配器',
    nameEn: 'PAF-C Conical Payload Attach Fitting',
    manufacturerId: 'dome_elec',
    summaryZh: '轻量化锥形碳铝桁架卫星支架（S→XS / M→S），内置低冲击弹簧分离环。',
    summaryEn: 'Lightweight conical truss payload adapter (S-to-XS or M-to-S) with low-shock spring release.',
    descriptionZh:
      '专为精密商业卫星与深空探测器设计的上面级载荷托架。采用镂空斜撑锥形桁架大幅减轻上面级死重，并在小端顶环内置非火工电磁解锁低冲击分离弹簧，确保脆弱的光学望远镜与高增益天线在入轨释放时不承受火工爆轰震动。S 档向上收束至 XS，M 档向上收束至 S。',
    descriptionEn:
      'An open-frame conical composite-aluminum payload attach fitting that steps an upper stage down one size tier (S-to-XS or M-to-S) while integrating a low-shock non-pyrotechnic spring release mechanism for delicate spacecraft.',
    availableTiers: ['S', 'M'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2000,
    crashToleranceMS: 12,
    dragCoeff: 0.16,
    techNodeId: 'docking',
    capabilities: {
      decoupleForceKN: 8,
    },
    resolve: (v) => {
      const botTier: SizeTier = v.tier === 'M' ? 'M' : 'S';
      const topTier: SizeTier = botTier === 'M' ? 'S' : 'XS';
      const dBot = SIZE_TIERS[botTier].diameter;
      const dTop = SIZE_TIERS[topTier].diameter;
      const h = botTier === 'M' ? 0.75 : 0.45;
      const hh = h / 2;
      const rBot = SIZE_TIERS[botTier].ringHeight;
      const rTop = SIZE_TIERS[topTier].ringHeight;
      const outline = frustumPoly(-hh, hh, dBot, dTop);

      return {
        width: dBot,
        height: h,
        dryMassKg: botTier === 'M' ? 68 : 24,
        cost: botTier === 'M' ? 360 : 180,
        comX: 0,
        comY: -hh * 0.2,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier,
          bottomTier: botTier,
        }),
        drawModules: [
          {
            kind: 'truss',
            yBottom: -hh + rBot,
            yTop: hh - rTop,
            width: (dBot + dTop) / 2,
            bays: 2,
            material: 'aluminum',
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + rBot / 2,
            height: rBot,
            width: dBot,
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - rTop / 2,
            height: rTop,
            width: dTop,
          },
          {
            kind: 'warningBand',
            yCenter: hh - rTop - 0.03,
            height: 0.05,
            width: dTop * 1.05,
            bolts: true,
          },
        ],
        resources: {},
      };
    },
  },

  // ==========================================================================
  // I. 结构与转接 (STR-01 ~ STR-14，共 14 件)
  // ==========================================================================
  {
    id: 'STR-01',
    family: 'STR',
    uiCategory: 'structural',
    nameZh: 'ST-T 可调圆柱桁架筒',
    nameEn: 'ST-T Modular Cylindrical Truss',
    manufacturerId: 'bedrock',
    summaryZh: '镂空铝合金空间斜撑桁架筒（XS~L，0.5~12 m 可变长），轻盈坚固且可透视星空背景。',
    summaryEn: 'Open-lattice cylindrical space truss (XS to L, 0.5–12 m length) combining high stiffness with low mass.',
    descriptionZh:
      '由高强 7075 铝合金纵梁与三角形交叉斜撑焊接而成的开放式圆形桁架。相比封闭蒙皮圆筒减重达 60%，适合建造空间站主桁架脊梁、核热反应堆隔离段、深空拖船货架以及热分离镂空级间段（允许上面级发动机在分离前提前点火排焰）。',
    descriptionEn:
      'Welded from 7075 aluminum longerons and diagonal cross-braces, shedding 60% of the mass of a closed hull skin. Ideal for space station backbones, nuclear reactor standoffs, deep-space cargo spines, and hot-staging open interstages.',
    availableTiers: ['XS', 'S', 'M', 'L'],
    defaultVariant: { tier: 'S', length: 2.0 },
    adjustableLength: { min: 0.5, max: 12.0, step: 0.25 },
    maxTempK: 2400,
    crashToleranceMS: 35,
    dragCoeff: 0.25,
    techNodeId: 'engineering_101',
    capabilities: {},
    resolve: (v) => {
      const tier: SizeTier =
        v.tier === 'XS' || v.tier === 'M' || v.tier === 'L' ? v.tier : 'S';
      const D = SIZE_TIERS[tier].diameter;
      const h = Number(Math.max(0.5, Math.min(12.0, v.length ?? 2.0)).toFixed(2));
      const hh = h / 2;
      const ringH = SIZE_TIERS[tier].ringHeight;
      const bays = Math.max(1, Math.round(h / Math.max(0.45, D * 0.55)));
      const outline = rectPoly(0, 0, D, h);

      return {
        width: D,
        height: h,
        dryMassKg: Math.max(10, Math.round(D * h * 26)),
        cost: Math.max(35, Math.round(D * h * 55 + 30)),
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
            kind: 'truss',
            yBottom: -hh + ringH,
            yTop: hh - ringH,
            width: D,
            bays,
            material: 'aluminum',
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'STR-02',
    family: 'STR',
    uiCategory: 'structural',
    nameZh: 'MG-B 模块化方形工字桁架',
    nameEn: 'MG-B Modular Box Girder Segment',
    manufacturerId: 'bedrock',
    summaryZh: '高耐撞铝银方形工字桁梁（1 m / 3 m / 5 m 三档长度），可端对端串联或径向悬臂外挂。',
    summaryEn: 'High-impact square aluminum box girder (1 / 3 / 5 m) supporting both end-stacking and radial mounting.',
    descriptionZh:
      '磐石重工出品的重载空间工程方桁架，两端集成 XS 档（0.625 m）精密法兰接盘，侧面亦提供平整的径向贴附边。无论是向外延伸大型太阳翼桅杆、搭建月球基地龙门架，还是制造硬抗粗暴落地的无弹簧着陆支脚都游刃有余。',
    descriptionEn:
      'Heavy-duty structural box girder engineered by Bedrock Heavy Industries. Fitted with XS (0.625 m) end flanges for serial truss assembly plus flat radial mounting faces—equally suited to station solar booms, surface gantries, and improvised impact skids.',
    availableTiers: ['XS'],
    defaultVariant: { tier: 'XS', length: 3.0 },
    adjustableLength: { min: 1.0, max: 5.0, step: 2.0 },
    maxTempK: 2500,
    crashToleranceMS: 75,
    dragCoeff: 0.3,
    techNodeId: 'engineering_101',
    capabilities: {},
    resolve: (v) => {
      const D = SIZE_TIERS.XS.diameter; // 0.625
      const h = Number(Math.max(1.0, Math.min(5.0, v.length ?? 3.0)).toFixed(2));
      const hh = h / 2;
      const ringH = SIZE_TIERS.XS.ringHeight;
      const bays = Math.max(2, Math.round(h / 0.55));
      const outline = rectPoly(0, 0, D, h);

      return {
        width: D,
        height: h,
        dryMassKg: Math.round(h * 38),
        cost: Math.round(45 + h * 35),
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: makeStackNodes({
          height: h,
          topTier: 'XS',
          bottomTier: 'XS',
          includeRadialSurface: true,
          radialHalfWidth: D / 2,
        }),
        drawModules: [
          {
            kind: 'truss',
            yBottom: -hh + ringH,
            yTop: hh - ringH,
            width: D,
            bays,
            material: 'stainless',
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'STR-03',
    family: 'STR',
    uiCategory: 'structural',
    nameZh: 'OCT-125 八角结构安装盘',
    nameEn: 'OCT-125 Octagonal Structural Strut',
    manufacturerId: 'bedrock',
    summaryZh: '超薄轻量化 S 档八角合金框架，适合做探测器仪器安装总线与空间站过渡垫环。',
    summaryEn: 'Ultra-light S-tier octagonal alloy frame serving as an equipment bus or structural spacer.',
    descriptionZh:
      '高仅 0.32 m 的 S 档（1.25 m）镂空八角结构短环，质量极轻但抗扭强度优异。八个外平面非常适合对称挂载单组元球罐、电池组、科学传感器或小型折叠太阳翼，是深空探测器平台化的经典骨架。',
    descriptionEn:
      'An ultra-light 0.32 m tall S-tier (1.25 m) octagonal structural ring. Its eight flat perimeter facets make an ideal symmetric equipment bus for mounting monopropellant spheres, batteries, science sensors, and folding solar panels.',
    availableTiers: ['S'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2400,
    crashToleranceMS: 45,
    dragCoeff: 0.2,
    techNodeId: 'space_stations',
    capabilities: {},
    resolve: () => {
      const D = SIZE_TIERS.S.diameter; // 1.25
      const h = 0.32;
      const hh = h / 2;
      const ringH = SIZE_TIERS.S.ringHeight;
      const outline = rectPoly(0, 0, D, h);

      return {
        width: D,
        height: h,
        dryMassKg: 18,
        cost: 65,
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
            kind: 'box',
            cx: 0,
            cy: 0,
            width: D,
            height: h,
            radius: 0.03,
            material: 'aluminum',
            panelLines: true,
          },
          {
            kind: 'truss',
            yBottom: -hh + ringH,
            yTop: hh - ringH,
            width: D * 0.94,
            bays: 1,
            material: 'decouplerGray',
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'STR-04',
    family: 'STR',
    uiCategory: 'structural',
    nameZh: 'M-SP 铆钉装甲结构板',
    nameEn: 'M-SP Riveted Structural Panel',
    manufacturerId: 'bedrock',
    summaryZh: '高耐冲击铝合金平板（支持 1×1 / 2×2 / 3×3 规格调节），用于拼装月球车底盘与基地平台。',
    summaryEn: 'High-impact riveted aluminum armor plate (1m / 2m / 3m) for rover chassis and surface platforms.',
    descriptionZh:
      '双层蜂窝铝芯外覆高强蒙皮与周边沉头铆钉，可承受高达 65 m/s 的剧烈碰撞。无论是横置做大型探测车承载底盘、空间站微陨石防护盾，还是自行围成定制机库外壳都非常趁手。',
    descriptionEn:
      'Dual-skin aluminum honeycomb armor plate bordered with flush rivets and rated for 65 m/s impacts. Perfect for custom rover chassis decks, orbital micrometeoroid Whipple shields, and surface base platforms.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R', length: 1.0 },
    adjustableLength: { min: 1.0, max: 3.0, step: 1.0 },
    maxTempK: 2400,
    crashToleranceMS: 65,
    dragCoeff: 0.25,
    techNodeId: 'space_stations',
    capabilities: {},
    resolve: (v) => {
      const h = Number(Math.max(1.0, Math.min(3.0, v.length ?? 1.0)).toFixed(2));
      const w = 0.14;
      return buildRadialOrStackUtilityGeometry({
        tier: 'R',
        width: w,
        height: h,
        dryMassKg: Math.round(h * 32),
        cost: Math.round(h * 45),
        drawModules: [
          {
            kind: 'box',
            cx: 0,
            cy: 0,
            width: w,
            height: h,
            radius: 0.02,
            material: 'aluminum',
            panelLines: true,
          },
        ],
      });
    },
  },
  {
    id: 'STR-05',
    family: 'STR',
    uiCategory: 'structural',
    nameZh: 'M-TP 三角与梯形斜撑结构板',
    nameEn: 'M-TP Gusset & Trapezoid Structural Plate',
    manufacturerId: 'bedrock',
    summaryZh: '带铆钉边缘的三角形/梯形转角加强板，适合火箭底部发动机架外扩与车体斜坡装甲。',
    summaryEn: 'Riveted triangular and trapezoidal gusset plate for structural fairings, engine skirts, and ramps.',
    descriptionZh:
      '专为连接正交桁架拐角、制作探测车上下车斜坡或加固外伸着陆支座而裁切的多边形铝合金厚板。调整长度可在紧凑直角三角肋板（1.0 m）与宽幅梯形承力翼板（2.0 m）之间自由切换。',
    descriptionEn:
      'Precision-cut polygonal aluminum gusset plate bordered with structural rivets. Adjust length to transition from a compact 1.0 m right-triangle corner brace to a 2.0 m trapezoidal structural outrigger or rover boarding ramp.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R', length: 1.5 },
    adjustableLength: { min: 1.0, max: 2.0, step: 0.5 },
    maxTempK: 2400,
    crashToleranceMS: 65,
    dragCoeff: 0.22,
    techNodeId: 'space_stations',
    capabilities: {},
    resolve: (v) => {
      const h = Number(Math.max(1.0, Math.min(2.0, v.length ?? 1.5)).toFixed(2));
      const w = Number((0.45 + h * 0.25).toFixed(2));
      const tipChord = h <= 1.05 ? 0.04 : Number((h * 0.38).toFixed(2));
      const hw = w / 2;
      const hh = h / 2;
      const outline: [number, number][] = [
        [-hw, -hh],
        [hw, -hh],
        [hw, -hh + tipChord],
        [-hw, hh],
      ];
      return {
        width: w,
        height: h,
        dryMassKg: Math.round(h * 26),
        cost: Math.round(h * 40),
        comX: -hw * 0.3,
        comY: -hh * 0.25,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: [
          {
            id: 'radial',
            type: 'radial',
            x: -hw,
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
            material: 'aluminum',
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'STR-06',
    family: 'STR',
    uiCategory: 'structural',
    nameZh: 'SB-C 蚌壳式通用设备舱',
    nameEn: 'SB-C Clamshell Service Bay',
    manufacturerId: 'starward',
    summaryZh: '可开合对开舱门的密封设备段（S / M），在再入高温与上升气流中保护内部脆弱仪器与电池。',
    summaryEn: 'Thermally shielded equipment bay (S / M) with operable clamshell doors and internal mounting node.',
    descriptionZh:
      '再也不用担心外挂的电池、探测核心、温度计和流体观察罐在高速再入时被等离子流烧毁了！蚌壳式隔热舱门关闭时将舱内零件的气动阻力与热流完全屏蔽；抵达目标轨道或着陆后一键敞开双门即可正常开展科学采样与散热。',
    descriptionEn:
      'Protects fragile batteries, probe cores, monopropellant spheres, and science sensors from aerodynamic drag and reentry plasma heating when closed. Features an internal equipment node and motorized clamshell doors.',
    availableTiers: ['S', 'M'],
    defaultVariant: { tier: 'S' },
    maxTempK: 2900,
    crashToleranceMS: 14,
    dragCoeff: 0.15,
    techNodeId: 'space_stations',
    capabilities: {
      isDeployable: true,
      deployAnimDurationSec: 1.4,
      deployLabelZh: '开关设备舱门',
      deployLabelEn: 'Toggle Service Bay Doors',
    },
    resolve: (v) => {
      const tier: SizeTier = v.tier === 'M' ? 'M' : 'S';
      const D = SIZE_TIERS[tier].diameter;
      const h = tier === 'M' ? 1.2 : 0.8;
      const hh = h / 2;
      const ringH = SIZE_TIERS[tier].ringHeight;
      const outline = rectPoly(0, 0, D, h);
      const nodes = makeStackNodes({
        height: h,
        topTier: tier,
        bottomTier: tier,
        includeRadialSurface: true,
        radialHalfWidth: D / 2,
      });
      nodes.push({
        id: 'bay_internal',
        type: 'internal',
        x: 0,
        y: 0,
        nx: 0,
        ny: 1,
        tier,
        diameter: D,
      });

      return {
        width: D,
        height: h,
        dryMassKg: tier === 'M' ? 280 : 95,
        cost: tier === 'M' ? 850 : 420,
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes,
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: hh,
            width: D,
            material: 'thermalWhite',
          },
          {
            kind: 'box',
            cx: 0,
            cy: 0,
            width: D * 0.88,
            height: h - ringH * 2.2,
            radius: 0.04,
            material: 'aluminum',
            panelLines: true,
          },
          {
            kind: 'hatch',
            cx: 0,
            cy: 0,
            width: D * 0.78,
            height: h - ringH * 2.5,
            round: false,
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'STR-07',
    family: 'STR',
    uiCategory: 'structural',
    nameZh: 'CB-P 航天飞机有效载荷货舱',
    nameEn: 'CB-P Spaceplane Payload Cargo Bay',
    manufacturerId: 'galaxy_tour',
    summaryZh: '上翻双门机身有效载荷舱（P2 扁平机身 / L 大型机身，短~长可调），腹部敷设黑色防热瓦。',
    summaryEn: 'Dorsal-opening spaceplane cargo bay (P2 / L, adjustable short-to-long) with black thermal tile belly.',
    descriptionZh:
      '与苍鹰座舱及空天飞机机身油箱完美平齐的模块化载荷舱段，上部为热控白背开式液压舱门，腹部下缘铺设高发射率黑色二氧化硅防热瓦。内置前后双内部载荷挂点，可装入整颗通信卫星、空间站舱段或巡视探测车并在轨打开背门释放回收。',
    descriptionEn:
      'Matches the fuselage cross-section and black heat-tile belly line of P2 and L spaceplanes. Twin dorsal bay doors swing upward in orbit to deploy or retrieve satellites, station modules, and surface rovers from dual internal payload mounts.',
    availableTiers: ['P2', 'L'],
    defaultVariant: { tier: 'P2', length: 3.0 },
    adjustableLength: { min: 2.0, max: 8.0, step: 1.0 },
    maxTempK: 2800,
    crashToleranceMS: 25,
    dragCoeff: 0.14,
    techNodeId: 'hypersonic_flight',
    capabilities: {
      isDeployable: true,
      deployAnimDurationSec: 2.2,
      deployLabelZh: '开关货舱背门',
      deployLabelEn: 'Toggle Cargo Bay Doors',
    },
    resolve: (v) => {
      const tier: SizeTier = v.tier === 'L' ? 'L' : 'P2';
      const D = SIZE_TIERS[tier].diameter;
      const h = Number(Math.max(2.0, Math.min(8.0, v.length ?? 3.0)).toFixed(2));
      const hh = h / 2;
      const ringH = SIZE_TIERS[tier].ringHeight;
      const outline = rectPoly(0, 0, D, h);

      const nodes = makeStackNodes({
        height: h,
        topTier: tier,
        bottomTier: tier,
        includeRadialSurface: true,
        radialHalfWidth: D / 2,
      });
      nodes.push(
        {
          id: 'cargo_fore',
          type: 'internal',
          x: 0,
          y: hh - ringH - 0.05,
          nx: 0,
          ny: -1,
          tier: tier === 'L' ? 'M' : 'S',
          diameter: tier === 'L' ? SIZE_TIERS.M.diameter : SIZE_TIERS.S.diameter,
        },
        {
          id: 'cargo_aft',
          type: 'internal',
          x: 0,
          y: -hh + ringH + 0.05,
          nx: 0,
          ny: 1,
          tier: tier === 'L' ? 'M' : 'S',
          diameter: tier === 'L' ? SIZE_TIERS.M.diameter : SIZE_TIERS.S.diameter,
        }
      );

      return {
        width: D,
        height: h,
        dryMassKg: Math.round(D * h * 85),
        cost: Math.round(D * h * 210 + 300),
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes,
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: hh,
            width: D,
            material: 'thermalWhite',
            weldEveryM: 2.0,
          },
          // 侧面腹部防热瓦视觉边带
          {
            kind: 'box',
            cx: D * 0.36,
            cy: 0,
            width: D * 0.24,
            height: h - ringH * 2,
            material: 'heatTile',
          },
          {
            kind: 'hatch',
            cx: -D * 0.06,
            cy: 0,
            width: D * 0.66,
            height: h - ringH * 2.4,
            round: false,
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'STR-08',
    family: 'STR',
    uiCategory: 'adapter',
    nameZh: 'SA-U 万能堆叠变径转接器',
    nameEn: 'SA-U Universal Stack Size Adapter',
    manufacturerId: 'starward',
    summaryZh: '支持 XS~XXL 及 P2 任意顶底档位互转，可选直锥或 S 形流线弧形轮廓与 6 种箭体涂装。',
    summaryEn: 'Universal structural size adapter bridging any XS–XXL or P2 stack tiers with straight or smooth S-curve profiles.',
    descriptionZh:
      '满足一切箭体变径过渡需求的轻量化无燃料结构转接壳。默认长度按空气动力最优锥角公式 L = 0.6 × |D₁ − D₂| + 0.3 m 自动计算，亦支持手动微调长度。提供硬朗工业感的“直锥”与两端竖直相切过渡丝滑的“S 形三次平滑弧面”两种几何轮廓，与全系火箭涂装无缝衔接。',
    descriptionEn:
      'Bridges any upper and lower stack diameter from XS (0.625 m) through XXL (7.5 m) and P2 (1.5 m). Defaults to the aerodynamic taper formula L = 0.6 × |D1 − D2| + 0.3 m with optional fine length adjustment, straight-frustum or tangent S-curve fairing profiles, and six matching hull skins.',
    availableTiers: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'P2'],
    defaultVariant: {
      tier: 'M',
      topTier: 'S',
      bottomTier: 'M',
      coneProfile: 'straight',
      skin: 'thermalWhite',
    },
    adjustableTopBottomTiers: STACKABLE_TIERS,
    adjustableLength: { min: 0.3, max: 6.0, step: 0.15 },
    availableProfiles: ['straight', 'smooth'],
    availableSkins: STANDARD_SKINS,
    maxTempK: 2300,
    crashToleranceMS: 14,
    dragCoeff: 0.12,
    techNodeId: 'basic_rocketry',
    capabilities: {},
    resolve: (v) => buildStackAdapterGeometry(v),
  },
  {
    id: 'STR-09',
    family: 'STR',
    uiCategory: 'adapter',
    nameZh: 'MA-C 多联发动机集群转接座',
    nameEn: 'MA-C Multi-Engine Cluster Coupler',
    manufacturerId: 'starward',
    summaryZh: '一转多并联推力分配基座（S→2×XS、M→2×S、L→3×S、XL→4×S、XXL→3×M），子接口严格不超宽。',
    summaryEn: 'Multi-mount thrust coupler splitting one parent stack into 2, 3, or 4 evenly spaced child stacks.',
    descriptionZh:
      '当科技尚未解锁更大口径单室主发动机时，将多台成熟高可靠发动机并联集群是通往重型运载火箭的捷径！内部内置推进剂分流歧管与整体推力承载梁，严格遵循“子档位直径 × 数量 ≤ 母档位直径”几何铁律：S 档分出双联 XS，M 档分出双联 S，L 档分出三联 S，XL 档分出四联 S，XXL 巨型档分出三联 M。',
    descriptionEn:
      'Distributes structural thrust loads and propellant feed across multiple smaller engines or sub-stages while strictly guaranteeing childDiameter × count <= parentDiameter: S->2×XS, M->2×S, L->3×S, XL->4×S, and XXL->3×M.',
    availableTiers: ['S', 'M', 'L', 'XL', 'XXL'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2300,
    crashToleranceMS: 16,
    dragCoeff: 0.16,
    techNodeId: 'adv_rocketry',
    capabilities: {},
    resolve: (v) => {
      const mapping: Record<
        string,
        { parent: SizeTier; child: SizeTier; count: 2 | 3 | 4 }
      > = {
        S: { parent: 'S', child: 'XS', count: 2 },
        M: { parent: 'M', child: 'S', count: 2 },
        L: { parent: 'L', child: 'S', count: 3 },
        XL: { parent: 'XL', child: 'S', count: 4 },
        XXL: { parent: 'XXL', child: 'M', count: 3 },
      };
      const spec = mapping[v.tier] ?? mapping.M;
      return buildMultiAdapterGeometry({
        parentTier: spec.parent,
        childTier: spec.child,
        count: spec.count,
      });
    },
  },
  {
    id: 'STR-10',
    family: 'STR',
    uiCategory: 'adapter',
    nameZh: 'NC-A 空气动力标准鼻锥',
    nameEn: 'NC-A Aerodynamic Nose Cone',
    manufacturerId: 'starward',
    summaryZh: '降低跨音速与超音速波阻的箭体整流头锥（XS~XXL），支持尖拱(2.0D)、钝锥(1.2D)、半球(0.5D)三轮廓。',
    summaryEn: 'Low-drag aerodynamic nose cap (XS–XXL) switchable between Tangent Ogive (2.0D), Blunt Cone (1.2D), and Hemisphere (0.5D).',
    descriptionZh:
      '裸露平顶贮箱迎风冲刺会浪费大量推力在激波阻力上。本系列标准气动头锥提供三种工程经典外形：超音速波阻最低的“正切尖拱（2.0 D）”、兼顾高超音速驻点防热与长度紧凑的“球冠钝锥（1.2 D）”、以及适合亚音速助推器顶盖与压力容器封头的“标准半球（0.5 D）”。',
    descriptionEn:
      'dramatically cuts transonic and supersonic wave drag on exposed tank stacks. Switch freely among three wind-tunnel profiles: Tangent Ogive (2.0D) for minimum supersonic drag, Sphere-Blunted Cone (1.2D) for high-Mach thermal relief, and Hemisphere (0.5D) for compact tank end-caps.',
    availableTiers: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    defaultVariant: { tier: 'S', coneProfile: 'ogive', skin: 'thermalWhite' },
    availableProfiles: ['ogive', 'blunt', 'hemisphere'],
    availableSkins: STANDARD_SKINS,
    maxTempK: 2600,
    crashToleranceMS: 12,
    dragCoeff: 0.05,
    techNodeId: 'start',
    capabilities: {},
    resolve: (v) => {
      const tier: SizeTier =
        SIZE_TIERS[v.tier]?.diameter > 0 && v.tier !== 'P2' ? v.tier : 'S';
      const profile: 'ogive' | 'blunt' | 'hemisphere' =
        v.coneProfile === 'blunt' || v.coneProfile === 'hemisphere'
          ? v.coneProfile
          : 'ogive';
      const mat = SKIN_MATERIAL_MAP[v.skin ?? 'thermalWhite'];
      return buildNoseconeGeometry({
        tier,
        profile,
        material: mat,
      });
    },
  },
  {
    id: 'STR-11',
    family: 'STR',
    uiCategory: 'adapter',
    nameZh: 'TC-B 流线收尾船尾锥',
    nameEn: 'TC-B Boat-Tail Aerodynamic Cone',
    manufacturerId: 'galaxy_tour',
    summaryZh: '飞机机尾与机身副油箱专用的倒置收窄尾锥（S~XL），显著削减尾部涡流低压阻力。',
    summaryEn: 'Inverted aerodynamic tailcone (S–XL) smoothing fuselage wake flow and reducing base drag.',
    descriptionZh:
      '安装在航空机身末端、巡航导弹级尾段或大型外挂油箱后端的流线收束尾锥，通过平缓收缩附面层气流消除平截尾部的低压分离涡，在亚音速与超音速巡航中可有效提升升阻比。',
    descriptionEn:
      'Mounts aft of aircraft fuselages and large drop pods to gradually converge boundary-layer airflow, eliminating blunt-base wake vortices and improving cruise lift-to-drag efficiency.',
    availableTiers: ['S', 'M', 'L', 'XL'],
    defaultVariant: { tier: 'S', coneProfile: 'ogive' },
    availableProfiles: ['ogive', 'blunt'],
    maxTempK: 2400,
    crashToleranceMS: 12,
    dragCoeff: 0.06,
    techNodeId: 'propulsion_systems',
    capabilities: {},
    resolve: (v) => {
      const tier: SizeTier =
        v.tier === 'M' || v.tier === 'L' || v.tier === 'XL' ? v.tier : 'S';
      const profile: 'ogive' | 'blunt' =
        v.coneProfile === 'blunt' ? 'blunt' : 'ogive';
      return buildNoseconeGeometry({
        tier,
        profile,
        material: 'thermalWhite',
        invertedTailCone: true,
      });
    },
  },
  {
    id: 'STR-12',
    family: 'STR',
    uiCategory: 'adapter',
    nameZh: 'RNC-50 径向偏向小鼻锥',
    nameEn: 'RNC-50 Asymmetric Booster Nose Cap',
    manufacturerId: 'redflame',
    summaryZh: '专为侧面捆绑助推器设计的偏心气动小头锥，利用侧滑气动力辅助分离外推。',
    summaryEn: 'Canted aerodynamic nose cap for strap-on boosters that channels airflow to push separated cores outward.',
    descriptionZh:
      '尖端略微偏向芯级一侧的非对称气动小鼻锥，不但降低了侧挂液体副油箱或固体助推器的迎风激波，还能在助推器解锁分离瞬间借助迎面高速气流产生自然向外的气动偏航力矩，防止助推器内倾擦碰芯级。',
    descriptionEn:
      'Features an inward-canted ogive apex tailored for radial strap-on boosters. Cuts transonic shock interference with the core stage during ascent and generates an outward aerodynamic yaw moment upon jettison.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2500,
    crashToleranceMS: 12,
    dragCoeff: 0.05,
    techNodeId: 'engineering_101',
    capabilities: {},
    resolve: () => {
      const w = 0.55;
      const h = 0.95;
      const hw = w / 2;
      const hh = h / 2;
      const outline: [number, number][] = [
        [-hw, -hh],
        [hw, -hh],
        [hw * 0.45, 0],
        [-hw * 0.75, hh],
        [-hw, hh],
      ];
      return {
        width: w,
        height: h,
        dryMassKg: 16,
        cost: 90,
        comX: -hw * 0.25,
        comY: -hh * 0.25,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes: [
          {
            id: 'radial',
            type: 'radial',
            x: -hw,
            y: -hh * 0.2,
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
          {
            kind: 'warningBand',
            yCenter: -hh + 0.06,
            height: 0.06,
            width: w,
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'STR-13',
    family: 'STR',
    uiCategory: 'adapter',
    nameZh: 'ES-S 发动机热防护整流裙',
    nameEn: 'ES-S Engine Thermal Boattail Shroud',
    manufacturerId: 'starward',
    summaryZh: '全档位（XS~XXL）发动机级间整流护裙与底部防回流隔热裙套，支持长度微调。',
    summaryEn: 'Full-tier (XS–XXL) engine interstage shroud and base recirculation heat skirt.',
    descriptionZh:
      '除编辑器在发动机挂接下级分离器时自动生成的薄壳护裙外，本独立加固型整流裙可套在多发动机第一级底部做防燃气回流热护盾，或在可重复使用运载器尾部保护脆弱的涡轮泵管路免受再入高热侵袭。',
    descriptionEn:
      'In addition to automatic interstage engine shrouds, this reinforced standalone boattail skirt shields vulnerable turbopumps and gimbal actuators from base exhaust recirculation and booster reentry heating.',
    availableTiers: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    defaultVariant: { tier: 'M', length: 1.5 },
    adjustableLength: { min: 0.5, max: 5.0, step: 0.25 },
    availableSkins: STANDARD_SKINS,
    maxTempK: 2700,
    crashToleranceMS: 16,
    dragCoeff: 0.1,
    techNodeId: 'propulsion_systems',
    capabilities: {},
    resolve: (v) => {
      const tier: SizeTier =
        SIZE_TIERS[v.tier]?.diameter > 0 && v.tier !== 'P2' ? v.tier : 'M';
      const D = SIZE_TIERS[tier].diameter;
      const h = Number(Math.max(0.5, Math.min(5.0, v.length ?? 1.5)).toFixed(2));
      const hh = h / 2;
      const ringH = SIZE_TIERS[tier].ringHeight;
      const skin: TankSkinId = v.skin ?? 'aluminum';
      const mat = SKIN_MATERIAL_MAP[skin];
      const outline = rectPoly(0, 0, D, h);

      const nodes = makeStackNodes({
        height: h,
        topTier: tier,
        bottomTier: tier,
        includeRadialSurface: true,
        radialHalfWidth: D / 2,
      });
      nodes.push({
        id: 'engine_bay_internal',
        type: 'internal',
        x: 0,
        y: hh - ringH,
        nx: 0,
        ny: -1,
        tier,
        diameter: D,
      });

      return {
        width: D,
        height: h,
        dryMassKg: Math.max(14, Math.round(D * h * 22)),
        cost: Math.max(60, Math.round(D * h * 65 + 40)),
        comX: 0,
        comY: 0,
        outlinePolygon: outline,
        collisionPolygons: [outline],
        nodes,
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: hh,
            width: D,
            material: mat,
            skin,
            weldEveryM: 1.25,
            stringers: true,
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
        ],
        resources: {},
      };
    },
  },
  {
    id: 'STR-14',
    family: 'STR',
    uiCategory: 'structural',
    nameZh: 'LPF-25 登月下降级八角平台框架',
    nameEn: 'LPF-25 Lunar Descent Octagonal Frame',
    manufacturerId: 'bedrock',
    summaryZh: '多层隔热金箔包覆的低重心 M 档八角结构底盘，两侧带重型着陆腿加强耳座。',
    summaryEn: 'MLI gold-foil wrapped M-tier octagonal lander chassis with reinforced outriggers for landing legs.',
    descriptionZh:
      '专为地外天体无大气软着陆器打造的低矮宽体承载平台。中央圆盘可嵌入短喷管下降发动机或搭载科研设备，外围八角铝合金抗扭盒裹有多层聚酰亚胺镀金隔热膜，显著压低全船重心并提升斜坡着陆抗倾覆裕度。',
    descriptionEn:
      'Purpose-built low-CG structural deck for vacuum planetary landers. Combines a gold-MLI insulated avionics/equipment bay with rigid aluminum octagonal outrigger mounts for wide-stance landing legs.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 2300,
    crashToleranceMS: 30,
    dragCoeff: 0.25,
    techNodeId: 'lunar_landing',
    capabilities: {},
    resolve: () => {
      const D = SIZE_TIERS.M.diameter; // 2.5
      const h = 0.75;
      const hh = h / 2;
      const ringH = SIZE_TIERS.M.ringHeight;
      const outline = rectPoly(0, 0, D, h);

      return {
        width: D,
        height: h,
        dryMassKg: 190,
        cost: 620,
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
        drawModules: [
          {
            kind: 'cylinder',
            yBottom: -hh,
            yTop: hh,
            width: D,
            material: 'goldFoil',
          },
          {
            kind: 'truss',
            yBottom: -hh + ringH,
            yTop: hh - ringH,
            width: D * 0.98,
            bays: 2,
            material: 'aluminum',
          },
          {
            kind: 'box',
            cx: 0,
            cy: 0,
            width: D * 0.62,
            height: h - ringH * 2,
            radius: 0.04,
            material: 'goldFoil',
            panelLines: true,
          },
          {
            kind: 'interfaceRing',
            yCenter: hh - ringH / 2,
            height: ringH,
            width: D,
          },
          {
            kind: 'interfaceRing',
            yCenter: -hh + ringH / 2,
            height: ringH,
            width: D,
          },
        ],
        resources: {},
      };
    },
  },

  // ==========================================================================
  // J. 空气动力与隔热 (AER-01 ~ AER-13，共 13 件)
  // ==========================================================================
  {
    id: 'AER-01',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'BF-1 基础梯形稳定尾翼',
    nameEn: 'BF-1 Basic Trapezoidal Stabilizer Fin',
    manufacturerId: 'redflame',
    summaryZh: '廉价可靠的无舵面固定梯形火箭尾翼，把气动压心稳稳拽在重心后方。',
    summaryEn: 'Inexpensive fixed trapezoidal rocket fin that shifts the aerodynamic center of pressure safely aft.',
    descriptionZh:
      '探空火箭与早期无控助推器的救命稻草。冲压铝皮包覆轻木夹芯，对称贴在火箭第一级最底端即可显著后移气动压心（CoP），防止火箭在突破最大动压（Max-Q）时迎风翻跟头。',
    descriptionEn:
      'Stamped sheet-aluminum rocket stabilizer fin. Mount symmetrically near the base of your first stage to pull the Center of Pressure well behind the Center of Mass and prevent aerodynamic flipping through Max-Q.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2000,
    crashToleranceMS: 12,
    dragCoeff: 0.04,
    techNodeId: 'start',
    capabilities: {
      wingAreaM2: 0.65,
    },
    resolve: () =>
      buildWingGeometry({
        span: 0.75,
        rootChord: 1.1,
        tipChord: 0.45,
        tipOffsetY: -0.25,
        material: 'aluminum',
        accentStripe: 'brandRed',
        dryMassKg: 18,
        cost: 45,
      }),
  },
  {
    id: 'AER-02',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'DF-2 超音速三角稳定尾翼',
    nameEn: 'DF-2 Clipped-Delta Supersonic Fin',
    manufacturerId: 'redflame',
    summaryZh: '大前缘后掠角三角形固定尾翼，在跨音速与高马赫数爬升段阻力更低。',
    summaryEn: 'Steeply swept delta stabilizer fin engineered for low wave drag during high-Mach ascent.',
    descriptionZh:
      '针对马赫数 1.5 以上超音速火箭气动加热与激波后移优化的薄剖面三角尾翼。前缘敷有深色耐热涂层，在稠密大气高速穿刺时比传统梯形翼减少约 30% 的激波阻力。',
    descriptionEn:
      'Thin supersonic wedge airfoil with a dark heat-resistant leading edge. Sustains crisp directional stability above Mach 1.5 with 30% lower wave drag than blunt trapezoidal fins.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2300,
    crashToleranceMS: 14,
    dragCoeff: 0.03,
    techNodeId: 'stability',
    capabilities: {
      wingAreaM2: 0.88,
    },
    resolve: () =>
      buildWingGeometry({
        span: 0.95,
        rootChord: 1.45,
        tipChord: 0.12,
        tipOffsetY: -0.52,
        material: 'thermalWhite',
        leadingEdgeHeatTile: true,
        dryMassKg: 24,
        cost: 85,
      }),
  },
  {
    id: 'AER-03',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'AV-R8 带舵面气动控制小翼',
    nameEn: 'AV-R8 Steerable Control Winglet',
    manufacturerId: 'dome_elec',
    summaryZh: '后缘集成电动伺服铰链舵面的主动稳定翼（±18° 偏转），赋予无万向节火箭俯仰转向力矩。',
    summaryEn: 'Active stabilizer winglet featuring a ±18° servo-actuated trailing-edge flap for atmospheric steering.',
    descriptionZh:
      '在使用“隼”等无喷管摆动万向节的大推力助推器或纯固体火箭起飞时，四片带伺服舵面的 AV-R8 小翼可以在稠密大气层内提供精准灵敏的重力转弯气动控制力矩。',
    descriptionEn:
      'Combines passive fin stability with an electric servo-driven trailing-edge control flap (±18° deflection), providing responsive pitch authority during atmospheric ascent even on non-gimbaled boosters.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2200,
    crashToleranceMS: 14,
    dragCoeff: 0.04,
    techNodeId: 'stability',
    capabilities: {
      wingAreaM2: 1.05,
      controlSurfaceDeflectionDeg: 18,
    },
    resolve: () =>
      buildWingGeometry({
        span: 1.05,
        rootChord: 1.38,
        tipChord: 0.52,
        tipOffsetY: -0.32,
        material: 'thermalWhite',
        hasControlFlap: true,
        dryMassKg: 36,
        cost: 240,
      }),
  },
  {
    id: 'AER-04',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'GF-T 钛合金折叠栅格翼',
    nameEn: 'GF-T Titanium Folding Grid Fin',
    manufacturerId: 'redflame',
    summaryZh: '整体锻造钛灰蜂窝网格舵（支持小/大尺寸，可折叠展开与 ±25° 偏转），一子级再入精准返场利器！',
    summaryEn: 'Forged titanium lattice grid fin (small/large, foldable with ±25° deflection) for supersonic booster return.',
    descriptionZh:
      '可重复使用运载火箭一子级垂直回收的核心黑科技！上升段紧贴箭体折叠收起降低迎风阻力；分离掉头再入后向外翻折 90° 展开，蜂窝状超薄钛灰（#8C8F93）激波格栅无论在高超音速、跨音速还是亚音速尾部朝下下落段均不失速，耐受高达 2600 K 的气动灼烧。',
    descriptionEn:
      'Precision-cast titanium honeycomb lattice fin (#8C8F93) built for reusable first-stage tail-first reentry. Stows flush against the tank wall during ascent, then deploys outward to deliver stall-free ±25° aerodynamic steering from hypersonic entry down to landing burn.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R', length: 0.75 },
    adjustableLength: { min: 0.75, max: 1.35, step: 0.6 },
    maxTempK: 2600,
    crashToleranceMS: 22,
    dragCoeff: 0.06,
    techNodeId: 'clustered_engines',
    capabilities: {
      wingAreaM2: 0.8,
      controlSurfaceDeflectionDeg: 25,
      isDeployable: true,
      deployAnimDurationSec: 0.9,
      deployLabelZh: '展开栅格翼',
      deployLabelEn: 'Deploy Grid Fin',
    },
    resolve: (v) => {
      const h = Number((v.length ?? 0.75).toFixed(2));
      const isLarge = h > 1.0;
      const w = isLarge ? 0.42 : 0.28;
      return buildRadialOrStackUtilityGeometry({
        tier: 'R',
        width: w,
        height: h,
        dryMassKg: isLarge ? 95 : 42,
        cost: isLarge ? 680 : 380,
        drawModules: [
          {
            kind: 'box',
            cx: -w * 0.22,
            cy: h * 0.35,
            width: w * 0.55,
            height: h * 0.25,
            radius: 0.03,
            material: 'decouplerGray',
          },
          {
            kind: 'box',
            cx: w * 0.06,
            cy: -h * 0.04,
            width: w * 0.82,
            height: h * 0.88,
            radius: 0.02,
            material: 'titaniumGrid',
            panelLines: true,
          },
          {
            kind: 'truss',
            yBottom: -h * 0.44,
            yTop: h * 0.36,
            width: w * 0.76,
            bays: isLarge ? 5 : 3,
            material: 'titaniumGrid',
          },
        ],
      });
    },
  },
  {
    id: 'AER-05',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'WC-R 模块化矩形升力翼板',
    nameEn: 'WC-R Modular Rectangular Wing Connector',
    manufacturerId: 'galaxy_tour',
    summaryZh: '平直翼型结构升力板（支持 1 m / 2 m / 4 m 多规格拼接），适合建造大展弦比滑翔机与运输机。',
    summaryEn: 'Modular straight-chord wing plank (1 m / 2 m / 4 m) for high-aspect-ratio aircraft and gliders.',
    descriptionZh:
      '采用经典双梁盒式蒙皮结构与层流翼型剖面，可在 2D 侧投影平面内提供充沛的低速升力。既可单独做亚音速侦察机平直主翼，也能与三角翼及升降副翼自由组合出大翼面积重载空天运载母机。',
    descriptionEn:
      'Twin-spar laminar-airfoil wing plank delivering generous low-speed lift in the 2D flight plane. Combine with delta sections and trailing-edge elevons to assemble custom high-aspect-ratio aircraft or carrier planes.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R', length: 2.0 },
    adjustableLength: { min: 1.0, max: 4.0, step: 1.0 },
    isSurfaceOverlay: true,
    maxTempK: 2300,
    crashToleranceMS: 15,
    dragCoeff: 0.03,
    techNodeId: 'aviation',
    capabilities: {
      wingAreaM2: 5.6,
    },
    resolve: (v) => {
      const chord = Number(Math.max(1.0, Math.min(4.0, v.length ?? 2.0)).toFixed(2));
      return buildSideProfileWingGeometry({
        chord,
        thickness: Number((0.42 + chord * 0.04).toFixed(2)),
        style: 'plank',
        material: 'thermalWhite',
        dryMassKg: Math.round(chord * 72),
        cost: Math.round(chord * 220),
      });
    },
  },
  {
    id: 'AER-06',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'DW-X 大后掠主三角机翼',
    nameEn: 'DW-X High-Sweep Main Delta Wing',
    manufacturerId: 'galaxy_tour',
    summaryZh: '航天飞机与单级入轨空天飞机标志性的侧贴大后掠三角主翼（支持小型 2.2 m / 大型 4.0 m 弦长），前缘铺设防热瓦。',
    summaryEn: 'Iconic side-mounted spaceplane main delta wing (2.2 m / 4.0 m root chord) armored with carbon-carbon leading-edge tiles.',
    descriptionZh:
      '专为跨大气层高超音速飞行器研发的 55° 大后掠三角主翼，贴合安装在机身中下部侧面，呈现纯正的流线翼根整流包皮、黑色防热瓦斜掠前缘与微上翘翼尖小翼。再入大气层拉起大迎角时可产生强劲涡升力与高空空气动力减速效应。',
    descriptionEn:
      'A 55-degree swept spaceplane main delta wing mounting flush along the lower fuselage flank in authentic side profile, featuring dark carbon-carbon leading-edge tiles, wing-root fairing, and integrated elevon trim.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R', length: 4.0 },
    adjustableLength: { min: 2.0, max: 4.0, step: 2.0 },
    isSurfaceOverlay: true,
    maxTempK: 2750,
    crashToleranceMS: 16,
    dragCoeff: 0.03,
    techNodeId: 'aviation',
    capabilities: {
      wingAreaM2: 9.6,
      controlSurfaceDeflectionDeg: 18,
    },
    resolve: (v) => {
      const chord = (v.length ?? 4.0) < 3.0 ? 2.2 : 4.0;
      return buildSideProfileWingGeometry({
        chord,
        thickness: chord < 3.0 ? 0.48 : 0.62,
        style: 'delta',
        material: 'thermalWhite',
        dryMassKg: chord < 3.0 ? 160 : 380,
        cost: chord < 3.0 ? 520 : 1150,
      });
    },
  },
  {
    id: 'AER-07',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'SW-42 超音速后掠机翼',
    nameEn: 'SW-42 Transonic Swept Wing',
    manufacturerId: 'galaxy_tour',
    summaryZh: '42° 后掠角高速喷气机侧贴主翼，带融合式上翘翼尖小翼，兼顾超音速低激波阻力与起降升力效率。',
    summaryEn: '42-degree swept jet main wing with blended winglets, balancing low transonic drag with docile takeoff and landing speeds.',
    descriptionZh:
      '比大三角翼拥有更高展弦比的后掠主翼构型，贴合在喷气机身中下部侧面并配有优雅上翘的星途蓝融合式翼尖小翼。非常适合搭载“飓风”涡扇或“猎豹”加力涡喷的高空高速大气层考察机与侦察机。',
    descriptionEn:
      'Higher-aspect-ratio 42-degree swept main wing with blended upturned winglets, ideal for long-range atmospheric survey jets and supersonic reconnaissance aircraft.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    isSurfaceOverlay: true,
    maxTempK: 2500,
    crashToleranceMS: 15,
    dragCoeff: 0.03,
    techNodeId: 'supersonic_flight',
    capabilities: {
      wingAreaM2: 7.2,
      controlSurfaceDeflectionDeg: 16,
    },
    resolve: () =>
      buildSideProfileWingGeometry({
        chord: 2.6,
        thickness: 0.56,
        style: 'swept',
        material: 'thermalWhite',
        dryMassKg: 260,
        cost: 860,
      }),
  },
  {
    id: 'AER-08',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'CN-A 全动鸭式前翼',
    nameEn: 'CN-A All-Moving Canard Foreplane',
    manufacturerId: 'galaxy_tour',
    summaryZh: '贴装在机头座舱侧面的高敏捷钛轴全动鸭翼（整片 ±24° 偏转），大幅提升跑道抬头拉起能力。',
    summaryEn: 'High-agility side-mounted all-moving foreplane canard (±24° full-surface pivot) for crisp nose-up pitch authority.',
    descriptionZh:
      '整片翼面绕钛合金中心扭力轴偏转达 ±24°，贴装在喷气机或空天飞机机头侧面时与重心力臂极长，而且在拉杆抬头时产生正升力而非传统尾水平舵的负升力，让满载重型飞机在跑道上轻松抬轮离地。',
    descriptionEn:
      'Pivots its entire planform ±24° around a visible titanium torque spindle on the forward fuselage flank, generating positive nose-up lift for effortless runway rotation.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    isSurfaceOverlay: true,
    maxTempK: 2600,
    crashToleranceMS: 15,
    dragCoeff: 0.035,
    techNodeId: 'supersonic_flight',
    capabilities: {
      wingAreaM2: 1.24,
      controlSurfaceDeflectionDeg: 24,
    },
    resolve: () =>
      buildSideProfileWingGeometry({
        chord: 1.05,
        thickness: 0.36,
        style: 'canard',
        material: 'thermalWhite',
        dryMassKg: 48,
        cost: 480,
      }),
  },
  {
    id: 'AER-09',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'ELV-S 铰链升降副翼舵面',
    nameEn: 'ELV-S Hinged Elevon Control Surface',
    manufacturerId: 'galaxy_tour',
    summaryZh: '贴装在主翼后缘或机尾侧面的高扭矩气动控制舵面（支持小 0.8 m / 中 1.4 m / 大 2.0 m 规格，±22° 偏转）。',
    summaryEn: 'Trailing-edge hinged control surface (0.8 / 1.4 / 2.0 m chord, ±22° deflection) for wings and spaceplane tails.',
    descriptionZh:
      '内置冗余电动液压作动筒的后缘控制面侧剖面，贴附在主翼尾缘或机尾侧面，为飞机与有翼再入飞行器提供强劲灵敏的俯仰姿态配平与高攻角保持能力。',
    descriptionEn:
      'Electro-hydraulic trailing-edge control flap mounting aft of main wings on the fuselage flank, delivering authoritative ±22° pitch trim and high-alpha reentry control.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R', length: 1.4 },
    adjustableLength: { min: 0.8, max: 2.0, step: 0.6 },
    isSurfaceOverlay: true,
    maxTempK: 2650,
    crashToleranceMS: 15,
    dragCoeff: 0.03,
    techNodeId: 'aviation',
    capabilities: {
      wingAreaM2: 1.65,
      controlSurfaceDeflectionDeg: 22,
    },
    resolve: (v) => {
      const len = Number(Math.max(0.8, Math.min(2.0, v.length ?? 1.4)).toFixed(2));
      return buildSideProfileWingGeometry({
        chord: len,
        thickness: 0.32,
        style: 'elevon',
        material: 'aluminum',
        dryMassKg: Math.round(len * 32),
        cost: Math.round(180 + len * 120),
      });
    },
  },
  {
    id: 'AER-10',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'VT-S 航天飞机大型垂直尾翼',
    nameEn: 'VT-S Spaceplane Vertical Tail Stabilizer',
    manufacturerId: 'galaxy_tour',
    summaryZh: '侧视最醒目的高耸机背垂直尾翼，带背鳍延伸过渡边条、星途蓝涂装条带与后缘方向/减速舵面。',
    summaryEn: 'Prominent dorsal vertical stabilizer fin featuring dorsal strake fillet, Starward livery striping, and rudder flap.',
    descriptionZh:
      '高耸于飞机与空天飞机机尾背部的标志性垂直安定面！前缘底部延伸出流畅的背鳍过渡边条并敷设黑色高温防热瓦，翼面印有星途蓝品牌斜带与后缘气动配平舵面，既为高速飞行提供可靠的纵向航向安定性，也是正侧面飞机剪影的颜值灵魂。',
    descriptionEn:
      'Towering dorsal tailfin with a smooth dorsal root strake, black thermal-tile leading edge, Starward Blue livery stripe, and integrated trailing-edge rudder/speedbrake surface.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2700,
    crashToleranceMS: 15,
    dragCoeff: 0.035,
    techNodeId: 'supersonic_flight',
    capabilities: {
      wingAreaM2: 2.4,
      controlSurfaceDeflectionDeg: 15,
    },
    resolve: () => {
      const base = buildWingGeometry({
        span: 1.72,
        rootChord: 2.35,
        tipChord: 0.68,
        tipOffsetY: -0.74,
        material: 'thermalWhite',
        leadingEdgeHeatTile: true,
        hasControlFlap: true,
        accentStripe: 'brandBlue',
        dryMassKg: 115,
        cost: 460,
      });
      // 前缘底部流畅背鳍过渡边条 (Dorsal Fillet) 与垂尾顶端防撞红灯座
      base.drawModules.unshift({
        kind: 'polygon',
        points: [
          [-0.86, 0.42],
          [-0.46, 0.56],
          [-0.86, 1.38],
        ],
        material: 'thermalWhite',
      });
      base.drawModules.push({
        kind: 'box',
        cx: 0.78,
        cy: -0.72,
        width: 0.14,
        height: 0.62,
        radius: 0.03,
        material: 'brandBlue',
      });
      return base;
    },
  },
  {
    id: 'AER-11',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'AB-R 液压气动减速板',
    nameEn: 'AB-R Hydraulic Aerodynamic Airbrake',
    manufacturerId: 'redflame',
    summaryZh: '紧贴机身的耐高温穿孔减速障板，展开后迎风翻起大幅提升气动阻力以辅助再入减速与短距降落。',
    summaryEn: 'Flush-stowed perforated airbrake panel that flips into the airstream for steep atmospheric deceleration.',
    descriptionZh:
      '收起时厚度仅 0.16 m 紧贴机身或可回收助推器上部，几乎不增加爬升阻力；再入大气层或着陆进近时由重型液压杆向外顶开 70°，产生巨大且远离重心的稳定迎风阻力，既能快速消耗超音速动能，又能像羽毛球裙一样强制保持再入姿态稳定。',
    descriptionEn:
      'Lies flush at just 0.16 m thick during ascent, then swings 70 degrees out into the slipstream on a heavy hydraulic actuator—bleeding off orbital reentry velocity and stabilizing tail-first boosters like shuttlecock feathers.',
    availableTiers: ['R'],
    defaultVariant: { tier: 'R' },
    maxTempK: 2500,
    crashToleranceMS: 18,
    dragCoeff: 0.05,
    techNodeId: 'supersonic_flight',
    capabilities: {
      isAirbrake: true,
      isDeployable: true,
      deployAnimDurationSec: 0.6,
      deployLabelZh: '展开减速板',
      deployLabelEn: 'Deploy Airbrake',
      wingAreaM2: 0.58,
    },
    resolve: () =>
      buildRadialOrStackUtilityGeometry({
        tier: 'R',
        width: 0.18,
        height: 1.15,
        dryMassKg: 45,
        cost: 320,
        drawModules: [
          {
            kind: 'box',
            cx: 0,
            cy: 0,
            width: 0.18,
            height: 1.15,
            radius: 0.03,
            material: 'thermalWhite',
            panelLines: true,
          },
          {
            kind: 'box',
            cx: 0.05,
            cy: 0,
            width: 0.06,
            height: 0.95,
            material: 'heatTile',
          },
          {
            kind: 'warningBand',
            yCenter: 0.42,
            height: 0.08,
            width: 0.16,
          },
        ],
      }),
  },
  {
    id: 'AER-12',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'HS-A 酚醛碳烧蚀隔热罩',
    nameEn: 'HS-A Phenolic-Carbon Ablative Heat Shield',
    manufacturerId: 'starward',
    summaryZh: '耐受 3400 K 极端再入等离子激波的蜂窝烧蚀防热盾（XS~XXL），通过挥发烧蚀剂带走海量气动热。',
    summaryEn: '3400 K honeycomb phenolic ablative heat shield (XS–XXL) carrying sacrificial Ablator for orbital and interplanetary reentry.',
    descriptionZh:
      '从轨道以数千米每秒冲回行星大气层时的生命防线！采用略微外凸的球冠蜂窝酚醛树脂烧蚀层，高超音速再入时表层烧蚀防热剂受热热解气化，形成低温边界层阻隔 3400 K 激波等离子体，外观会随烧蚀量经历边缘发暗、整体碳化变黑与放射状细裂纹三个真实阶段。可在组装车间按任务需要减载烧蚀剂以节省质量。',
    descriptionEn:
      'Filled with honeycomb phenolic-carbon Ablator rated to 3,400 K. During high-energy atmospheric entry, pyrolyzing gases carry away extreme shock-layer heat while the shield visually progresses through three realistic charring stages.',
    availableTiers: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    defaultVariant: { tier: 'M' },
    maxTempK: 3400,
    crashToleranceMS: 14,
    dragCoeff: 0.35,
    techNodeId: 'survivability',
    capabilities: {
      isHeatShield: true,
    },
    resolve: (v) => {
      const tier: SizeTier =
        SIZE_TIERS[v.tier]?.diameter > 0 && v.tier !== 'P2' ? v.tier : 'M';
      return buildHeatShieldGeometry({ tier, inflatable: false });
    },
  },
  {
    id: 'AER-13',
    family: 'AER',
    uiCategory: 'aero',
    nameZh: 'HIAD-60 充气式高超音速隔热罩',
    nameEn: 'HIAD-60 Inflatable Hypersonic Heat Shield',
    manufacturerId: 'northstar',
    summaryZh: '收起为 M 档（2.5 m）紧凑扁环，充气 2.5 s 展开为直径 6.0 m 的巨型柔性碳化硅防热减速锥（耐温 3500 K）！',
    summaryEn: 'Stows as a 2.5 m M-tier collar and inflates in 2.5 s into a massive 6.0 m 3500 K flexible hypersonic decelerator!',
    descriptionZh:
      '重型火星基地着陆器与金星/木星深空大气捕获任务的终极法宝！发射时以 2.5 m 直径轻松塞进中型整流罩；再入大气层前高压氮气在 2.5 秒内充入多道凯夫拉波纹环，撑开覆盖柔性碳化硅陶瓷织物的 6 m 宽巨型钝锥伞盾，迎风减速面积暴增近 6 倍，即使在稀薄火星高空也能提前刹住第一宇宙速度。',
    descriptionEn:
      'Fits neatly inside a standard M-tier fairing during launch, then inflates stacked Kevlar toroids wrapped in flexible silicon-carbide thermal fabric into a 6.0 m blunt aerobrake cone—multiplying drag area nearly sixfold for heavy Mars landings and aerocapture.',
    availableTiers: ['M'],
    defaultVariant: { tier: 'M' },
    maxTempK: 3500,
    crashToleranceMS: 16,
    dragCoeff: 0.45,
    techNodeId: 'reentry_tech',
    capabilities: {
      isHeatShield: true,
      isDeployable: true,
      deployAnimDurationSec: 2.5,
      deployLabelZh: '充气展开防热盾 (6m)',
      deployLabelEn: 'Inflate 6m Heat Shield',
    },
    resolve: () => buildHeatShieldGeometry({ tier: 'M', inflatable: true }),
  },
];
