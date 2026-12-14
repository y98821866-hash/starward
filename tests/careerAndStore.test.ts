import { describe, expect, it } from 'vitest';
import { useGameStore } from '../src/store/gameStore';
import { PART_CATALOG } from '../src/data/parts';
import { TECH_TREE_NODES } from '../src/data/career/techTree';
import { MILESTONE_MEDALS } from '../src/data/career/contractsAndScience';

describe('Career Mode, Procedural Tank Reflow & GameStore Lifecycle', () => {
  it('supports career building upgrades, tech tree unlocking, and contract acceptance', () => {
    const store = useGameStore.getState();
    store.startNewGame('career');

    let st = useGameStore.getState();
    expect(st.save.mode).toBe('career');
    expect(st.save.unlockedTechIds).toEqual(['start']);
    expect(st.save.buildings.vab).toBe(1);

    // 注入充裕资金与科学点验证完整建筑升级与科技树解锁链路
    st.addCurrencyDelta({ funds: 1_000_000, science: 20_000 });
    expect(useGameStore.getState().upgradeBuilding('rnd')).toBe(true);
    expect(useGameStore.getState().upgradeBuilding('rnd')).toBe(true);
    expect(useGameStore.getState().save.buildings.rnd).toBe(3);

    // 按层级从 Tier 1 到 Tier 8 完整解锁全部 46 个节点
    const sortedNodes = [...TECH_TREE_NODES].sort((a, b) => a.tier - b.tier);
    for (const node of sortedNodes) {
      if (node.id === 'start') continue;
      const ok = useGameStore.getState().unlockTechNode(node.id);
      expect(ok).toBe(true);
    }
    expect(useGameStore.getState().save.unlockedTechIds.length).toBe(TECH_TREE_NODES.length);

    // 承接一项合同
    const offered = useGameStore.getState().save.contracts.find((c) => c.status === 'offered');
    expect(offered).toBeDefined();
    if (offered) {
      useGameStore.getState().acceptContract(offered.id);
      const updated = useGameStore
        .getState()
        .save.contracts.find((c) => c.id === offered.id);
      expect(updated?.status).toBe('active');
    }
  });

  it('maintains 0.000m seamless node fit when resizing adjustable fuel tank length and taper', () => {
    useGameStore.getState().startNewGame('sandbox');
    const bp = useGameStore.getState().editorBlueprint;
    const tank = bp.parts.find((p) => PART_CATALOG[p.partId]?.adjustableLength);
    expect(tank).toBeDefined();
    if (!tank) return;

    // 将燃料箱从默认长度拉长到 9.5m，并切换锥形顶底档位与不锈钢皮肤
    const nextParts = bp.parts.map((p) =>
      p.instanceId === tank.instanceId
        ? {
            ...p,
            variant: {
              ...p.variant,
              length: 9.5,
              topTier: 'S' as const,
              bottomTier: 'M' as const,
              skin: 'stainless' as const,
              fuelFillRatio: 0.8,
            },
          }
        : p
    );
    useGameStore.getState().setEditorBlueprint({ ...bp, parts: nextParts }, true);

    const reflowed = useGameStore.getState().editorBlueprint;
    const partMap = new Map(reflowed.parts.map((p) => [p.instanceId, p]));

    for (const child of reflowed.parts) {
      if (!child.parentInstanceId || !child.parentNodeId || !child.attachedNodeId) continue;
      const parent = partMap.get(child.parentInstanceId)!;
      const pGeo = PART_CATALOG[parent.partId].resolve(parent.variant);
      const cGeo = PART_CATALOG[child.partId].resolve(child.variant);
      const pNode = pGeo.nodes.find((n) => n.id === child.parentNodeId)!;
      const cNode = cGeo.nodes.find((n) => n.id === child.attachedNodeId)!;
      expect(Math.abs((parent.y + pNode.y) - (child.y + cNode.y))).toBeLessThan(1e-4);
    }
  });

  it('launches vessel, runs EVA flag planting, records discoveries/medals, and recovers cleanly', () => {
    useGameStore.getState().startNewGame('career');
    useGameStore.getState().addCurrencyDelta({ funds: 200_000 });

    const launched = useGameStore.getState().launchPadBlueprintDirectly();
    expect(launched).toBe(true);
    expect(useGameStore.getState().screen).toBe('flight');
    expect(useGameStore.getState().save.vessels.length).toBe(1);

    // 发现彩蛋应自动解锁 first_easter_egg 奖章（存在于 MILESTONE_MEDALS 列表中）
    const isFirstEgg = useGameStore.getState().recordDiscovery({
      id: 'egg:test_monolith',
      kind: 'easterEgg',
      bodyId: 'europa',
      nameZh: '欧罗巴黑色方碑',
      nameEn: 'Europa Monolith',
      category: 'ice',
      firstAltitudeM: 120,
    });
    expect(isFirstEgg).toBe(true);
    expect(MILESTONE_MEDALS.some((m) => m.id === 'first_easter_egg')).toBe(true);
    expect(useGameStore.getState().save.unlockedMedals['first_easter_egg']).toBeDefined();

    // 宇航员出舱 EVA 并插下纪念旗
    useGameStore.getState().startEvaFromVessel();
    expect(useGameStore.getState().save.evaAstronauts.length).toBe(1);
    useGameStore.getState().plantFlagOnSurface('赤道首航旗', '迈向群星的第一步');
    expect(useGameStore.getState().save.surfaceObjects.length).toBe(1);
    useGameStore.getState().boardVesselFromEva();
    expect(useGameStore.getState().save.evaAstronauts.length).toBe(0);

    // 地球表面安全回收结算
    useGameStore.getState().recoverActiveVessel();
    expect(useGameStore.getState().screen).toBe('spaceCenter');
    expect(useGameStore.getState().recoverySummaryModal).not.toBeNull();
  });
});
