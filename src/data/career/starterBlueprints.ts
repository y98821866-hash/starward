import { Blueprint, PartVariantConfig, PlacedPart } from '../../types';
import { PART_CATALOG } from '../parts';
import { reflowBlueprintConnections } from '../../engine/blueprintCalc';

/**
 * 辅助构建垂直无缝堆叠的预设蓝图，自动调用 reflowBlueprintConnections 保证 0.000m 误差贴合！
 */
function buildStackedBlueprint(opts: {
  id: string;
  name: string;
  description: string;
  facility?: 'vab' | 'sph';
  stackTopToBottom: {
    instanceId: string;
    partId: string;
    variant: PartVariantConfig;
    stageIndex: number;
    initialDeployed?: boolean;
  }[];
  radialAddons?: {
    instanceId: string;
    partId: string;
    variant: PartVariantConfig;
    parentInstanceId: string;
    offsetY?: number;
    /** 挂载方位：ventral(+x 机腹/右侧)、dorsal(-x 机背/左侧)、lateral(机身侧面贴附)、both(±x 双侧镜像) */
    side?: 'ventral' | 'dorsal' | 'lateral' | 'both';
    /** lateral 侧面贴附时的横向相对位置 (-0.4 ~ +0.4，正值偏机腹下单翼) */
    lateralFraction?: number;
    mirrorBothSides?: boolean;
    stageIndex: number;
    initialDeployed?: boolean;
  }[];
  stages: string[][];
}): Blueprint {
  const parts: PlacedPart[] = [];
  let cursorY = 14.0;

  opts.stackTopToBottom.forEach((item, idx) => {
    const def = PART_CATALOG[item.partId];
    const geo = def.resolve(item.variant);
    const centerY = idx === 0 ? cursorY : cursorY - geo.height / 2;
    parts.push({
      instanceId: item.instanceId,
      partId: item.partId,
      variant: item.variant,
      x: 0,
      y: Number(centerY.toFixed(6)),
      rotation: 0,
      mirrored: false,
      parentInstanceId: idx === 0 ? null : opts.stackTopToBottom[idx - 1].instanceId,
      parentNodeId: idx === 0 ? undefined : 'bottom',
      attachedNodeId: idx === 0 ? undefined : 'top',
      stageIndex: item.stageIndex,
      initialDeployed: item.initialDeployed,
    });
    cursorY = centerY - geo.height / 2;
  });

  const extraStageMap = new Map<number, string[]>();
  for (const rad of opts.radialAddons ?? []) {
    const host = parts.find((p) => p.instanceId === rad.parentInstanceId);
    if (!host) continue;
    const hostGeo = PART_CATALOG[host.partId].resolve(host.variant);
    const radDef = PART_CATALOG[rad.partId];
    const radGeo = radDef.resolve(rad.variant);
    const isStageableRadial = Boolean(
      radGeo.engine ||
        radDef.capabilities.decoupleForceKN ||
        radDef.capabilities.isLaunchClamp ||
        radDef.capabilities.isFairing ||
        radDef.capabilities.parachute
    );
    const ry = host.y + (rad.offsetY ?? 0);
    const resolvedSide: 'ventral' | 'dorsal' | 'lateral' | 'both' =
      rad.side ?? (rad.mirrorBothSides ? 'both' : 'ventral');
    const hasSurfaceNode = radGeo.nodes.some((n) => n.type === 'surface');

    if (resolvedSide === 'lateral' || (hasSurfaceNode && resolvedSide !== 'both')) {
      const lx = hostGeo.width * (rad.lateralFraction ?? 0.18);
      parts.push({
        instanceId: `${rad.instanceId}_S`,
        partId: rad.partId,
        variant: rad.variant,
        x: Number(lx.toFixed(6)),
        y: Number(ry.toFixed(6)),
        rotation: 0,
        mirrored: false,
        parentInstanceId: host.instanceId,
        attachedNodeId: hasSurfaceNode ? 'surface' : 'radial',
        stageIndex: rad.stageIndex,
        initialDeployed: rad.initialDeployed,
      });
      if (isStageableRadial) {
        if (!extraStageMap.has(rad.stageIndex)) extraStageMap.set(rad.stageIndex, []);
        extraStageMap.get(rad.stageIndex)!.push(`${rad.instanceId}_S`);
      }
      continue;
    }

    const rx = hostGeo.width / 2 + radGeo.width / 2 - 0.02;

    if (resolvedSide === 'dorsal') {
      parts.push({
        instanceId: `${rad.instanceId}_D`,
        partId: rad.partId,
        variant: rad.variant,
        x: Number((-rx).toFixed(6)),
        y: Number(ry.toFixed(6)),
        rotation: 0,
        mirrored: true,
        parentInstanceId: host.instanceId,
        attachedNodeId: 'radial',
        stageIndex: rad.stageIndex,
        initialDeployed: rad.initialDeployed,
      });
      if (isStageableRadial) {
        if (!extraStageMap.has(rad.stageIndex)) extraStageMap.set(rad.stageIndex, []);
        extraStageMap.get(rad.stageIndex)!.push(`${rad.instanceId}_D`);
      }
      continue;
    }

    const isBoth = resolvedSide === 'both';
    parts.push({
      instanceId: `${rad.instanceId}_R`,
      partId: rad.partId,
      variant: rad.variant,
      x: Number(rx.toFixed(6)),
      y: Number(ry.toFixed(6)),
      rotation: 0,
      mirrored: false,
      symmetryPartnerId: isBoth ? `${rad.instanceId}_L` : undefined,
      parentInstanceId: host.instanceId,
      attachedNodeId: hasSurfaceNode ? 'surface' : 'radial',
      stageIndex: rad.stageIndex,
      initialDeployed: rad.initialDeployed,
    });
    if (isStageableRadial) {
      if (!extraStageMap.has(rad.stageIndex)) extraStageMap.set(rad.stageIndex, []);
      extraStageMap.get(rad.stageIndex)!.push(`${rad.instanceId}_R`);
    }

    if (isBoth) {
      parts.push({
        instanceId: `${rad.instanceId}_L`,
        partId: rad.partId,
        variant: rad.variant,
        x: Number((-rx).toFixed(6)),
        y: Number(ry.toFixed(6)),
        rotation: 0,
        mirrored: true,
        symmetryPartnerId: `${rad.instanceId}_R`,
        parentInstanceId: host.instanceId,
        attachedNodeId: hasSurfaceNode ? 'surface' : 'radial',
        stageIndex: rad.stageIndex,
        initialDeployed: rad.initialDeployed,
      });
      if (isStageableRadial) {
        extraStageMap.get(rad.stageIndex)!.push(`${rad.instanceId}_L`);
      }
    }
  }

  const radialBaseIds = new Set((opts.radialAddons ?? []).map((r) => r.instanceId));
  const finalStages = opts.stages
    .map((st, idx) => {
      const merged: string[] = [];
      for (const sid of st) {
        if (!radialBaseIds.has(sid) && !merged.includes(sid)) {
          merged.push(sid);
        }
      }
      for (const rid of extraStageMap.get(idx) ?? []) {
        if (!merged.includes(rid)) merged.push(rid);
      }
      return merged;
    })
    .filter((s, _, arr) => s.length > 0 || arr.length === 1);

  const rawBp: Blueprint = {
    id: opts.id,
    name: opts.name,
    description: opts.description,
    facility: opts.facility ?? 'vab',
    rootInstanceId: opts.stackTopToBottom[0].instanceId,
    parts,
    stages: finalStages,
    createdAt: 0,
    updatedAt: 0,
    isPreset: true,
  };

  return reflowBlueprintConnections(rawBp, PART_CATALOG);
}

export const STARTER_BLUEPRINTS: Blueprint[] = [
  // 1. 生涯第 0 层开局即可直接使用的亚轨道探空/高空火箭
  buildStackedBlueprint({
    id: 'preset_pioneer_1',
    name: '初啼一型 · 亚轨道探空箭',
    description: '全部采用科技树第 0 层起步零件建造的单人亚轨道火箭，配备堆叠主伞与温度计，非常适合生涯首飞与高空科学采集。',
    stackTopToBottom: [
      { instanceId: 'chute', partId: 'LND-06', variant: { tier: 'XS' }, stageIndex: 2 },
      { instanceId: 'pod', partId: 'CMD-01', variant: { tier: 'S' }, stageIndex: 2 },
      { instanceId: 'dec', partId: 'DEC-01', variant: { tier: 'S' }, stageIndex: 1 },
      { instanceId: 'tank', partId: 'TNK-01', variant: { tier: 'S', length: 4.5, skin: 'rollPattern' }, stageIndex: 0 },
      { instanceId: 'eng', partId: 'ENG-04', variant: { tier: 'S' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'fin', partId: 'AER-01', variant: { tier: 'R' }, parentInstanceId: 'tank', offsetY: -1.6, mirrorBothSides: true, stageIndex: 0 },
      { instanceId: 'therm', partId: 'SCI-01', variant: { tier: 'R' }, parentInstanceId: 'pod', offsetY: -0.2, mirrorBothSides: false, stageIndex: 2 },
    ],
    stages: [['eng'], ['dec'], ['chute']],
  }),

  // 2. 标准两级低轨载人飞船（轻松入轨 LEO + 安全再入返回）
  buildStackedBlueprint({
    id: 'preset_dawn_leo',
    name: '启明·晨星号 — 标准载人轨道船',
    description: '经典两级半载人入轨运载火箭。上面级配备高效真空发动机与折叠太阳翼，返回舱配备 2.5m 烧蚀隔热罩与双侧主伞。',
    stackTopToBottom: [
      { instanceId: 'dock', partId: 'DEC-06', variant: { tier: 'S' }, stageIndex: 3 },
      { instanceId: 'pod', partId: 'CMD-02', variant: { tier: 'M' }, stageIndex: 3 },
      { instanceId: 'hs', partId: 'AER-12', variant: { tier: 'M' }, stageIndex: 3 },
      { instanceId: 'dec2', partId: 'DEC-01', variant: { tier: 'M' }, stageIndex: 2 },
      { instanceId: 'tank2', partId: 'TNK-01', variant: { tier: 'M', length: 3.5, skin: 'thermalWhite' }, stageIndex: 1 },
      { instanceId: 'eng2', partId: 'ENG-08', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'dec1', partId: 'DEC-01', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'tank1', partId: 'TNK-01', variant: { tier: 'M', length: 8.5, skin: 'orangeFoam' }, stageIndex: 0 },
      { instanceId: 'eng1', partId: 'ENG-09', variant: { tier: 'M' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'chute', partId: 'LND-05', variant: { tier: 'R' }, parentInstanceId: 'pod', offsetY: 0.3, mirrorBothSides: true, stageIndex: 3 },
      { instanceId: 'solar', partId: 'PWR-08', variant: { tier: 'R' }, parentInstanceId: 'tank2', offsetY: 0.4, mirrorBothSides: true, stageIndex: 1 },
      { instanceId: 'fin', partId: 'AER-03', variant: { tier: 'R' }, parentInstanceId: 'tank1', offsetY: -3.2, mirrorBothSides: true, stageIndex: 0 },
    ],
    stages: [['eng1'], ['dec1', 'eng2'], ['dec2'], ['chute']],
  }),

  // 3. 广寒远征号 — 载人登月往返重型火箭
  buildStackedBlueprint({
    id: 'preset_lunar_expedition',
    name: '广寒远征号 — 载人登月往返巨箭',
    description: '三级重型载人登月架构：L 档巨型芯级搭配双袋鼠固体助推器、高比冲地月转移级，以及配备大型折叠着陆腿与科学仪器的嫦娥登月舱。',
    stackTopToBottom: [
      { instanceId: 'chute', partId: 'LND-06', variant: { tier: 'S' }, stageIndex: 4 },
      { instanceId: 'landerPod', partId: 'CMD-04', variant: { tier: 'M' }, stageIndex: 3 },
      { instanceId: 'landerTank', partId: 'TNK-12', variant: { tier: 'M' }, stageIndex: 2 },
      { instanceId: 'landerEng', partId: 'ENG-08', variant: { tier: 'M' }, stageIndex: 2 },
      { instanceId: 'dec2', partId: 'DEC-01', variant: { tier: 'M' }, stageIndex: 2 },
      { instanceId: 'adapter', partId: 'TNK-14', variant: { tier: 'L', topTier: 'M', bottomTier: 'L', length: 2.5, coneProfile: 'smooth' }, stageIndex: 1 },
      { instanceId: 'tliTank', partId: 'TNK-01', variant: { tier: 'L', length: 5.0, skin: 'rollPattern' }, stageIndex: 1 },
      { instanceId: 'tliEng', partId: 'ENG-12', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'dec1', partId: 'DEC-01', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'coreTank', partId: 'TNK-01', variant: { tier: 'L', length: 11.0, skin: 'thermalWhite' }, stageIndex: 0 },
      { instanceId: 'coreEng', partId: 'ENG-11', variant: { tier: 'L' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'leg', partId: 'LND-03', variant: { tier: 'R' }, parentInstanceId: 'landerTank', offsetY: -0.2, mirrorBothSides: true, stageIndex: 2, initialDeployed: true },
      { instanceId: 'solar', partId: 'PWR-09', variant: { tier: 'R' }, parentInstanceId: 'landerPod', offsetY: 0, mirrorBothSides: true, stageIndex: 2 },
      { instanceId: 'srb', partId: 'SRB-04', variant: { tier: 'M' }, parentInstanceId: 'coreTank', offsetY: -1.5, mirrorBothSides: true, stageIndex: 0 },
    ],
    stages: [['coreEng'], ['dec1', 'tliEng'], ['dec2', 'landerEng'], [], ['chute']],
  }),

  // 4. 群峰·超重星舰 — XXL 7.5m 不锈钢巨箭
  buildStackedBlueprint({
    id: 'preset_colossal_starship',
    name: '群峰·不锈钢超重星舰',
    description: '7.5 米 XXL 巨型两级完全不锈钢复用构型，第一级采用 33 喷管「群峰」集群发动机，起飞尾焰极为壮观，运载能力冠绝太阳系。',
    stackTopToBottom: [
      { instanceId: 'nose', partId: 'STR-10', variant: { tier: 'L', coneProfile: 'ogive' }, stageIndex: 1 },
      { instanceId: 'crew', partId: 'CRW-03', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'guidance', partId: 'PRB-06', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'adaptTop', partId: 'TNK-14', variant: { tier: 'XL', topTier: 'L', bottomTier: 'XL', length: 2.0, skin: 'stainless' }, stageIndex: 1 },
      { instanceId: 'shipTank', partId: 'TNK-01', variant: { tier: 'XL', length: 9.0, skin: 'stainless' }, stageIndex: 1 },
      { instanceId: 'shipEng', partId: 'ENG-13', variant: { tier: 'XL' }, stageIndex: 1 },
      { instanceId: 'interDec', partId: 'DEC-02', variant: { tier: 'XXL' }, stageIndex: 1 },
      { instanceId: 'superTank', partId: 'TNK-01', variant: { tier: 'XXL', length: 16.0, skin: 'stainless' }, stageIndex: 0 },
      { instanceId: 'superEng', partId: 'ENG-14', variant: { tier: 'XXL' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'gridFin', partId: 'AER-04', variant: { tier: 'R' }, parentInstanceId: 'superTank', offsetY: 6.5, mirrorBothSides: true, stageIndex: 0, initialDeployed: true },
      { instanceId: 'flap', partId: 'AER-06', variant: { tier: 'R' }, parentInstanceId: 'shipTank', offsetY: -2.5, mirrorBothSides: true, stageIndex: 1 },
    ],
    stages: [['superEng'], ['interDec', 'shipEng']],
  }),

  // 5. 远航者深空号 — 外太阳系飞掠科学探测器
  buildStackedBlueprint({
    id: 'preset_voyager_deepspace',
    name: '远航者深空号 — 行星际科学探测器',
    description: '搭载同位素温差发电机 (RTG)、大型深空高增益碟形天线、磁力计伸杆与高比冲离子推进级的深空探测器，可飞掠木星、土星直至冥王星。',
    stackTopToBottom: [
      { instanceId: 'dish', partId: 'COM-05', variant: { tier: 'M' }, stageIndex: 2, initialDeployed: true },
      { instanceId: 'bus', partId: 'PRB-08', variant: { tier: 'M' }, stageIndex: 2 },
      { instanceId: 'adaptProbe', partId: 'STR-08', variant: { tier: 'S', topTier: 'M', bottomTier: 'S' }, stageIndex: 2 },
      { instanceId: 'xenon', partId: 'TNK-09', variant: { tier: 'S' }, stageIndex: 2 },
      { instanceId: 'adaptIon', partId: 'STR-08', variant: { tier: 'XS', topTier: 'S', bottomTier: 'XS' }, stageIndex: 2 },
      { instanceId: 'ion', partId: 'ENG-17', variant: { tier: 'XS' }, stageIndex: 2 },
      { instanceId: 'dec2', partId: 'DEC-01', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'upperTank', partId: 'TNK-01', variant: { tier: 'M', length: 5.0, skin: 'goldFoil' }, stageIndex: 1 },
      { instanceId: 'upperEng', partId: 'ENG-08', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'dec1', partId: 'DEC-01', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'boostAdapt', partId: 'TNK-14', variant: { tier: 'L', topTier: 'M', bottomTier: 'L', length: 2.0 }, stageIndex: 0 },
      { instanceId: 'boostTank', partId: 'TNK-01', variant: { tier: 'L', length: 10.0, skin: 'orangeFoam' }, stageIndex: 0 },
      { instanceId: 'boostEng', partId: 'ENG-11', variant: { tier: 'L' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'rtg', partId: 'PWR-12', variant: { tier: 'R' }, parentInstanceId: 'bus', offsetY: 0, mirrorBothSides: true, stageIndex: 2 },
      { instanceId: 'mag', partId: 'SCI-08', variant: { tier: 'R' }, parentInstanceId: 'bus', offsetY: -0.1, mirrorBothSides: false, stageIndex: 2, initialDeployed: true },
    ],
    stages: [['boostEng'], ['dec1', 'upperEng'], ['dec2', 'ion']],
  }),

  // 6. 雷鸟·环球观光侦察机（机库跑道水平起飞，纯正 2D 正侧面构型：气泡座舱 + 机背高耸垂尾 + 中下腹后掠翼与鸭翼 + 机腹前三点起落架）
  buildStackedBlueprint({
    id: 'preset_thunderbird_jet',
    name: '雷鸟·环球地貌观光涡喷机',
    description: '从赤道星港跑道水平滑跑起飞的超音速喷气侦察机。流线气泡座舱、42°后掠主翼与高耸垂直尾翼一应俱全，超长航程纯航空煤油贮箱最适合低空飞越珠峰、张家界、科罗拉多大峡谷欣赏地名标题卡！',
    facility: 'sph',
    stackTopToBottom: [
      { instanceId: 'cockpit', partId: 'CMD-05', variant: { tier: 'S' }, stageIndex: 0 },
      { instanceId: 'intake', partId: 'AIR-10', variant: { tier: 'S' }, stageIndex: 0 },
      { instanceId: 'jfTank', partId: 'TNK-02', variant: { tier: 'S', length: 4.5, skin: 'aluminum' }, stageIndex: 0 },
      { instanceId: 'jet', partId: 'AIR-03', variant: { tier: 'S' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'vtail', partId: 'AER-10', variant: { tier: 'R' }, parentInstanceId: 'jfTank', offsetY: -1.05, side: 'dorsal', stageIndex: 0 },
      { instanceId: 'wing', partId: 'AER-07', variant: { tier: 'R' }, parentInstanceId: 'jfTank', offsetY: -0.25, side: 'lateral', lateralFraction: 0.18, stageIndex: 0 },
      { instanceId: 'canard', partId: 'AER-08', variant: { tier: 'R' }, parentInstanceId: 'intake', offsetY: 0.15, side: 'lateral', lateralFraction: 0.1, stageIndex: 0 },
      { instanceId: 'gearF', partId: 'LND-11', variant: { tier: 'R', length: 1.4 }, parentInstanceId: 'intake', offsetY: 0.1, side: 'ventral', stageIndex: 0, initialDeployed: true },
      { instanceId: 'gearR', partId: 'LND-11', variant: { tier: 'R', length: 1.4 }, parentInstanceId: 'jfTank', offsetY: -1.15, side: 'ventral', stageIndex: 0, initialDeployed: true },
    ],
    stages: [['jet']],
  }),

  // 7. 苍鹰·单级入轨空天飞机 (SSTO)（纯正 2D 正侧面航天飞机构型：全贯通黑瓦防热机腹 + 阶梯风挡钝鼻 + 高耸背垂尾 + 4m 大后掠三角翼）
  buildStackedBlueprint({
    id: 'preset_falcon_ssto',
    name: '苍鹰·双模单级入轨空天飞机 (SSTO)',
    description: '采用狂飙吸气/火箭双模发动机与全贯通黑色防热瓦升力体机身，在大气层内以吸气模式加速至高超音速，随后切换闭式火箭循环直接冲入低地球轨道！',
    facility: 'sph',
    stackTopToBottom: [
      { instanceId: 'cockpit', partId: 'CMD-06', variant: { tier: 'P2' }, stageIndex: 0 },
      { instanceId: 'cabin', partId: 'CRW-08', variant: { tier: 'P2' }, stageIndex: 0 },
      { instanceId: 'inlineIntake', partId: 'AIR-09', variant: { tier: 'P2' }, stageIndex: 0 },
      { instanceId: 'p2Tank', partId: 'TNK-10', variant: { tier: 'P2', length: 5.5 }, stageIndex: 0 },
      { instanceId: 'p2Adapt', partId: 'STR-08', variant: { tier: 'S', topTier: 'P2', bottomTier: 'S', coneProfile: 'smooth', skin: 'thermalWhite' }, stageIndex: 0 },
      { instanceId: 'rapier', partId: 'AIR-04', variant: { tier: 'S' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'vtail', partId: 'AER-10', variant: { tier: 'R' }, parentInstanceId: 'p2Tank', offsetY: -1.55, side: 'dorsal', stageIndex: 0 },
      { instanceId: 'deltaWing', partId: 'AER-06', variant: { tier: 'R', length: 4.0 }, parentInstanceId: 'p2Tank', offsetY: -0.65, side: 'lateral', lateralFraction: 0.22, stageIndex: 0 },
      { instanceId: 'canard', partId: 'AER-08', variant: { tier: 'R' }, parentInstanceId: 'cabin', offsetY: 0.55, side: 'lateral', lateralFraction: 0.1, stageIndex: 0 },
      { instanceId: 'gearNose', partId: 'LND-11', variant: { tier: 'R', length: 1.4 }, parentInstanceId: 'cabin', offsetY: 0.45, side: 'ventral', stageIndex: 0, initialDeployed: true },
      { instanceId: 'gearMain', partId: 'LND-11', variant: { tier: 'R', length: 1.4 }, parentInstanceId: 'p2Tank', offsetY: -1.55, side: 'ventral', stageIndex: 0, initialDeployed: true },
    ],
    stages: [['rapier']],
  }),

  // 8. 伴侣一号 — 人类第一颗人造卫星致敬火箭
  buildStackedBlueprint({
    id: 'preset_sputnik_heritage',
    name: '伴侣一号 · 历史致敬运载火箭',
    description: '顶部整流罩内搭载抛光银球加四根后掠鞭状天线的「伴侣」核心，致敬人类迈向群星的起点。',
    stackTopToBottom: [
      { instanceId: 'sputnik', partId: 'PRB-05', variant: { tier: 'XS' }, stageIndex: 2 },
      { instanceId: 'dec2', partId: 'DEC-01', variant: { tier: 'XS' }, stageIndex: 2 },
      { instanceId: 'adapt2', partId: 'TNK-14', variant: { tier: 'S', topTier: 'XS', bottomTier: 'S', length: 1.5, skin: 'aluminum' }, stageIndex: 1 },
      { instanceId: 'upper', partId: 'TNK-01', variant: { tier: 'S', length: 3.5, skin: 'aluminum' }, stageIndex: 1 },
      { instanceId: 'engUpper', partId: 'ENG-06', variant: { tier: 'S' }, stageIndex: 1 },
      { instanceId: 'dec1', partId: 'DEC-01', variant: { tier: 'S' }, stageIndex: 1 },
      { instanceId: 'coreAdapt', partId: 'TNK-14', variant: { tier: 'M', topTier: 'S', bottomTier: 'M', length: 2.0, skin: 'carbonBlack' }, stageIndex: 0 },
      { instanceId: 'core', partId: 'TNK-01', variant: { tier: 'M', length: 6.5, skin: 'thermalWhite' }, stageIndex: 0 },
      { instanceId: 'engCore', partId: 'ENG-07', variant: { tier: 'M' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'fin', partId: 'AER-02', variant: { tier: 'R' }, parentInstanceId: 'core', offsetY: -2.5, mirrorBothSides: true, stageIndex: 0 },
    ],
    stages: [['engCore'], ['dec1', 'engUpper'], ['dec2']],
  }),

  // 9. 祝融·赤道行者 — 火星充气防热与超音速伞降着陆器
  buildStackedBlueprint({
    id: 'preset_mars_lander',
    name: '祝融·赤道行者 — 火星科学着陆器',
    description: '专为火星稀薄大气再入定制：配备 6m 充气式隔热罩、超音速盘缝带降落伞与全套行星科学仪器，可精准降落乌托邦平原或水手号大峡谷。',
    stackTopToBottom: [
      { instanceId: 'chute', partId: 'LND-09', variant: { tier: 'S' }, stageIndex: 3 },
      { instanceId: 'probe', partId: 'PRB-02', variant: { tier: 'S' }, stageIndex: 2 },
      { instanceId: 'sciBay', partId: 'SCI-07', variant: { tier: 'S' }, stageIndex: 2 },
      { instanceId: 'adaptM', partId: 'TNK-14', variant: { tier: 'M', topTier: 'S', bottomTier: 'M', length: 1.5, skin: 'goldFoil' }, stageIndex: 2 },
      { instanceId: 'infShield', partId: 'AER-13', variant: { tier: 'M' }, stageIndex: 2 },
      { instanceId: 'dec2', partId: 'DEC-01', variant: { tier: 'M' }, stageIndex: 2 },
      { instanceId: 'tmiTank', partId: 'TNK-01', variant: { tier: 'M', length: 5.0, skin: 'thermalWhite' }, stageIndex: 1 },
      { instanceId: 'tmiEng', partId: 'ENG-08', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'dec1', partId: 'DEC-01', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'cAdapt', partId: 'TNK-14', variant: { tier: 'L', topTier: 'M', bottomTier: 'L', length: 2.0 }, stageIndex: 0 },
      { instanceId: 'core', partId: 'TNK-01', variant: { tier: 'L', length: 10.5, skin: 'orangeFoam' }, stageIndex: 0 },
      { instanceId: 'coreEng', partId: 'ENG-11', variant: { tier: 'L' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'leg', partId: 'LND-02', variant: { tier: 'R' }, parentInstanceId: 'adaptM', offsetY: -0.2, mirrorBothSides: true, stageIndex: 2, initialDeployed: true },
      { instanceId: 'radEng', partId: 'ENG-19', variant: { tier: 'R' }, parentInstanceId: 'adaptM', offsetY: 0.1, mirrorBothSides: true, stageIndex: 2 },
      { instanceId: 'dish', partId: 'COM-04', variant: { tier: 'R' }, parentInstanceId: 'probe', offsetY: 0, mirrorBothSides: false, stageIndex: 2, initialDeployed: true },
      { instanceId: 'atmoSci', partId: 'SCI-05', variant: { tier: 'R' }, parentInstanceId: 'sciBay', offsetY: 0, mirrorBothSides: true, stageIndex: 2 },
    ],
    stages: [['coreEng'], ['dec1', 'tmiEng'], ['dec2', 'radEng'], ['chute']],
  }),

  // 10. 天宫·星环核心舱 — 轨道空间站发射组合体
  buildStackedBlueprint({
    id: 'preset_orbital_station',
    name: '天宫·星环核心舱 — 轨道空间站',
    description: '集成观星穹顶舱、轨道科学实验室、家园居住舱、12 米大型旋转柔性电池毯太阳翼与前向/侧向对接口的模块化空间站核心舱。',
    stackTopToBottom: [
      { instanceId: 'cupola', partId: 'CMD-07', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'lab', partId: 'CRW-05', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'hab', partId: 'CRW-04', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'cmg', partId: 'CTL-10', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'srvTank', partId: 'TNK-13', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'srvEng', partId: 'ENG-08', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'dec1', partId: 'DEC-01', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'adapt', partId: 'TNK-14', variant: { tier: 'L', topTier: 'M', bottomTier: 'L', length: 2.0 }, stageIndex: 0 },
      { instanceId: 'core', partId: 'TNK-01', variant: { tier: 'L', length: 12.0, skin: 'thermalWhite' }, stageIndex: 0 },
      { instanceId: 'coreEng', partId: 'ENG-11', variant: { tier: 'L' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'bigSolar', partId: 'PWR-10', variant: { tier: 'R' }, parentInstanceId: 'lab', offsetY: 0.4, mirrorBothSides: true, stageIndex: 1 },
      { instanceId: 'sideDock', partId: 'DEC-07', variant: { tier: 'R' }, parentInstanceId: 'hab', offsetY: 0, mirrorBothSides: true, stageIndex: 1 },
      { instanceId: 'srb', partId: 'SRB-04', variant: { tier: 'M' }, parentInstanceId: 'core', offsetY: -1.5, mirrorBothSides: true, stageIndex: 0 },
    ],
    stages: [['coreEng'], ['dec1', 'srvEng']],
  }),

  // 11. 普罗米修斯号 — 核热推进深空星际母舰
  buildStackedBlueprint({
    id: 'preset_nuclear_cruiser',
    name: '普罗米修斯号 — 核热星际巡洋舰',
    description: '上面级采用 800 秒超高比冲「原子」核热发动机与纯液氢/液体燃料贮箱，配备可折叠散热翼，拥有超过 9,000 m/s 的跨星际机动能力。',
    stackTopToBottom: [
      { instanceId: 'dock', partId: 'DEC-06', variant: { tier: 'S' }, stageIndex: 1 },
      { instanceId: 'pod', partId: 'CMD-02', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'lfTank', partId: 'TNK-02', variant: { tier: 'M', length: 7.5, skin: 'silverFoil' }, stageIndex: 1 },
      { instanceId: 'adaptNtr', partId: 'STR-08', variant: { tier: 'S', topTier: 'M', bottomTier: 'S' }, stageIndex: 1 },
      { instanceId: 'ntr', partId: 'ENG-16', variant: { tier: 'S' }, stageIndex: 1 },
      { instanceId: 'dec1', partId: 'DEC-01', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'adaptCore', partId: 'TNK-14', variant: { tier: 'L', topTier: 'M', bottomTier: 'L', length: 2.5 }, stageIndex: 0 },
      { instanceId: 'core', partId: 'TNK-01', variant: { tier: 'L', length: 11.0, skin: 'carbonBlack' }, stageIndex: 0 },
      { instanceId: 'coreEng', partId: 'ENG-11', variant: { tier: 'L' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'rad', partId: 'RES-08', variant: { tier: 'R' }, parentInstanceId: 'lfTank', offsetY: -1.2, mirrorBothSides: true, stageIndex: 1, initialDeployed: true },
      { instanceId: 'solar', partId: 'PWR-09', variant: { tier: 'R' }, parentInstanceId: 'lfTank', offsetY: 1.8, mirrorBothSides: true, stageIndex: 1 },
      { instanceId: 'srb', partId: 'SRB-04', variant: { tier: 'M' }, parentInstanceId: 'core', offsetY: -1.0, mirrorBothSides: true, stageIndex: 0 },
    ],
    stages: [['coreEng'], ['dec1', 'ntr']],
  }),

  // 12. 磐石·原位采矿补给站 — ISRU 裂变能源月面基地
  buildStackedBlueprint({
    id: 'preset_isru_miner',
    name: '磐石·裂变采矿基地 — 月面自持工厂',
    description: '搭载裂变反应堆、大型散热翼、重型采矿钻机、矿石储罐与燃料精炼转换器的自持式外星地表基地，可在月面或火星就地生产推进剂！',
    stackTopToBottom: [
      { instanceId: 'ant', partId: 'COM-06', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'reactor', partId: 'PWR-15', variant: { tier: 'M' }, stageIndex: 1 },
      { instanceId: 'adaptML', partId: 'STR-08', variant: { tier: 'L', topTier: 'M', bottomTier: 'L' }, stageIndex: 1 },
      { instanceId: 'guidance', partId: 'PRB-06', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'isru', partId: 'RES-05', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'oreTank', partId: 'RES-04', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'baseTank', partId: 'TNK-01', variant: { tier: 'L', length: 3.0, skin: 'aluminum' }, stageIndex: 1 },
      { instanceId: 'baseEng', partId: 'ENG-12', variant: { tier: 'L' }, stageIndex: 1 },
      { instanceId: 'dec1', partId: 'DEC-01', variant: { tier: 'XL' }, stageIndex: 1 },
      { instanceId: 'adaptXL', partId: 'TNK-14', variant: { tier: 'XL', topTier: 'L', bottomTier: 'XL', length: 2.5 }, stageIndex: 0 },
      { instanceId: 'xlCore', partId: 'TNK-01', variant: { tier: 'XL', length: 12.5, skin: 'orangeFoam' }, stageIndex: 0 },
      { instanceId: 'xlEng', partId: 'ENG-13', variant: { tier: 'XL' }, stageIndex: 0 },
    ],
    radialAddons: [
      { instanceId: 'drill', partId: 'RES-02', variant: { tier: 'R' }, parentInstanceId: 'baseTank', offsetY: -0.4, mirrorBothSides: true, stageIndex: 1 },
      { instanceId: 'leg', partId: 'LND-03', variant: { tier: 'R' }, parentInstanceId: 'baseTank', offsetY: -0.6, mirrorBothSides: true, stageIndex: 1, initialDeployed: true },
      { instanceId: 'radiator', partId: 'RES-09', variant: { tier: 'R' }, parentInstanceId: 'reactor', offsetY: 0, mirrorBothSides: true, stageIndex: 1, initialDeployed: true },
      { instanceId: 'srb', partId: 'SRB-05', variant: { tier: 'L' }, parentInstanceId: 'xlCore', offsetY: -1.0, mirrorBothSides: true, stageIndex: 0 },
    ],
    stages: [['xlEng'], ['dec1', 'baseEng']],
  }),
];
