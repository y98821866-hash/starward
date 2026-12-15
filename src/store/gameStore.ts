import { create } from 'zustand';
import {
  AstronautEVA,
  Blueprint,
  BuildingId,
  CollectedScienceReport,
  DiscoveryEntry,
  GameSaveData,
  GameSettings,
  MilestoneMedal,
  ScienceSituation,
  VesselData,
} from '../types';
import {
  BUILDING_SPECS,
  TECH_NODE_MAP,
  TECH_TREE_NODES,
  canUnlockTechNode,
} from '../data/career/techTree';
import {
  MILESTONE_MEDALS,
  createInitialAstronauts,
  generateAvailableContracts,
  generateCandidateAstronauts,
  generateScienceFlavorText,
} from '../data/career/contractsAndScience';
import { STARTER_BLUEPRINTS } from '../data/career/starterBlueprints';
import { PART_CATALOG } from '../data/parts';
import {
  CELESTIAL_MAP,
  EARTH_BODY,
  EASTER_EGGS,
  getEasterEggPositionInBodyFrame,
  sampleBiomeAtAngle,
  sampleTerrainElevationM,
} from '../data/celestials';
import { computeBlueprintStats, reflowBlueprintConnections } from '../engine/blueprintCalc';
import { spawnVesselFromBlueprint } from '../engine/physics';
import { getCelestialWorldState, stateToOrbit } from '../engine/orbit';
import { audioEngine } from '../engine/audio';

const STORAGE_KEY = 'starward_save_v1';
const QUICK_STORAGE_KEY = 'starward_quick_vab_v1';

export type ScreenRoute = 'mainMenu' | 'spaceCenter' | 'vab' | 'flight';

export interface ToastItem {
  id: string;
  text: string;
  kind: 'info' | 'success' | 'warning' | 'danger' | 'gold';
}

export interface CurrencyFloatItem {
  id: string;
  kind: 'funds' | 'science' | 'reputation';
  deltaText: string;
  positive: boolean;
}

export interface RecoverySummary {
  vesselName: string;
  distanceFromSpaceportKm: number;
  recoveryRatePercent: number;
  refundedFunds: number;
  earnedScience: number;
  recoveredCrewNames: string[];
}

export const DEFAULT_SETTINGS: GameSettings = {
  language: 'zh',
  quality: 'high',
  uiScalePercent: 100,
  titleCardsEnabled: true,
  titleCardDurationScale: 1.0,
  titleCardFontScale: 1.0,
  screenShakeScale: 0.85,
  masterVolume: 0.75,
  sfxVolume: 0.85,
  musicVolume: 0.55,
  vabBackgroundMode: 'blueprint',
  astronautRespawn: true,
};

export function createFreshSave(mode: 'career' | 'sandbox'): GameSaveData {
  const isSandbox = mode === 'sandbox';
  const unlockedTechIds = isSandbox ? TECH_TREE_NODES.map((n) => n.id) : ['start'];
  const contracts = isSandbox ? [] : generateAvailableContracts(unlockedTechIds, 0, [], [], 0);

  return {
    version: 1,
    mode,
    saveName: isSandbox ? '沙盒自由探索' : '星途航天计划',
    utSec: 0,
    funds: isSandbox ? 99_999_999 : 25_000,
    science: isSandbox ? 99_999 : 0,
    reputation: isSandbox ? 1000 : 0,
    buildings: {
      vab: isSandbox ? 3 : 1,
      sph: isSandbox ? 3 : 1,
      launchpad: isSandbox ? 3 : 1,
      runway: isSandbox ? 3 : 1,
      rnd: isSandbox ? 3 : 1,
      missionControl: isSandbox ? 3 : 1,
      astronautComplex: isSandbox ? 3 : 1,
      trackingStation: isSandbox ? 3 : 1,
      archives: isSandbox ? 3 : 1,
    },
    unlockedTechIds,
    contracts,
    astronauts: createInitialAstronauts(),
    completedScienceKeys: {},
    discoveries: {},
    unlockedMedals: {},
    savedBlueprints: [],
    lastPadBlueprintId: isSandbox ? STARTER_BLUEPRINTS[1].id : '',
    vessels: [],
    activeVesselId: null,
    evaAstronauts: [],
    activeEvaId: null,
    surfaceObjects: [],
    tutorialCompleted: isSandbox,
    settings: { ...DEFAULT_SETTINGS },
  };
}

function loadStoredSave(): GameSaveData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameSaveData;
    if (!parsed || typeof parsed.version !== 'number') return null;
    parsed.settings = { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) };
    return parsed;
  } catch {
    return null;
  }
}

let activePersistIsQuick = false;

function persistSave(save: GameSaveData): void {
  if (typeof window === 'undefined') return;
  try {
    const key = activePersistIsQuick ? QUICK_STORAGE_KEY : STORAGE_KEY;
    window.localStorage.setItem(key, JSON.stringify(save));
  } catch {
    // ignore quota errors
  }
}

function cloneSaveData(save: GameSaveData): GameSaveData {
  return JSON.parse(JSON.stringify(save)) as GameSaveData;
}

function cloneBp(bp: Blueprint): Blueprint {
  return JSON.parse(JSON.stringify(bp)) as Blueprint;
}

export interface GameStoreState {
  screen: ScreenRoute;
  hasStoredSave: boolean;
  isQuickSandboxSession: boolean;
  preLaunchSnapshot: GameSaveData | null;
  contractRefreshCounter: number;
  save: GameSaveData;

  // 组装车间状态与历史栈
  editorBlueprint: Blueprint;
  undoStack: Blueprint[];
  redoStack: Blueprint[];
  selectedInstanceId: string | null;
  symmetryEnabled: boolean;
  angleSnapEnabled: boolean;
  showNodes: boolean;
  showCenters: boolean;

  // 全局浮层与反馈
  portraitPaused: boolean;
  settingsOpen: boolean;
  codexOpen: boolean;
  activeSpaceCenterModal: 'rnd' | 'missionControl' | 'astronautComplex' | 'archives' | 'trackingStation' | null;
  tutorialActive: boolean;
  tutorialStep: number;
  toasts: ToastItem[];
  currencyFloats: CurrencyFloatItem[];
  pendingMedalPopup: MilestoneMedal | null;
  activeScienceReportModal: { report: CollectedScienceReport; partInstanceId: string } | null;
  recoverySummaryModal: RecoverySummary | null;
  candidatePool: ReturnType<typeof generateCandidateAstronauts>;

  // Actions
  setScreen: (screen: ScreenRoute) => void;
  startNewGame: (mode: 'career' | 'sandbox') => void;
  continueSavedGame: () => void;
  openQuickVab: () => void;
  saveNow: () => void;
  updateSettings: (patch: Partial<GameSettings>) => void;
  setPortraitPaused: (paused: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setCodexOpen: (open: boolean) => void;
  setSpaceCenterModal: (modal: GameStoreState['activeSpaceCenterModal']) => void;
  pushToast: (text: string, kind?: ToastItem['kind']) => void;
  addCurrencyDelta: (deltas: { funds?: number; science?: number; reputation?: number }) => void;

  // 组装车间 Actions
  setEditorBlueprint: (next: Blueprint, pushHistory?: boolean) => void;
  loadBlueprintIntoEditor: (bp: Blueprint, facility?: 'vab' | 'sph') => void;
  undoEditor: () => void;
  redoEditor: () => void;
  setSelectedInstanceId: (id: string | null) => void;
  toggleSymmetry: () => void;
  toggleAngleSnap: () => void;
  toggleShowNodes: () => void;
  toggleShowCenters: () => void;
  saveCurrentBlueprintToLibrary: () => void;
  deleteSavedBlueprint: (bpId: string) => void;

  // 生涯 Actions
  upgradeBuilding: (id: BuildingId) => boolean;
  unlockTechNode: (nodeId: string) => boolean;
  acceptContract: (contractId: string) => void;
  cancelContract: (contractId: string) => void;
  refreshOfferedContracts: () => void;
  hireAstronaut: (candidateId: string) => void;

  // 飞行、科学、发现、EVA、回收、回退与沙盒观光传送 Actions
  launchFromEditor: () => boolean;
  launchPadBlueprintDirectly: () => boolean;
  revertToLaunch: () => boolean;
  revertToEditor: () => boolean;
  acknowledgeVesselDestroyed: (target: 'spaceCenter' | 'vab') => void;
  notifyStagePartsActivatedInFlight: (activatedPartIds: string[], vessel: VesselData) => void;
  switchToExistingVessel: (vesselId: string) => void;
  recordDiscovery: (entry: Omit<DiscoveryEntry, 'discoveredAtUtSec'>) => boolean;
  unlockMedal: (medalId: string) => void;
  dismissMedalPopup: () => void;
  runPartScienceExperiment: (partInstanceId: string) => void;
  resolveScienceReportModal: (action: 'keep' | 'transmit' | 'discard') => void;
  evaluateContractsAndMilestonesInFlight: (vessel: VesselData) => void;
  recoverActiveVessel: () => void;
  dismissRecoveryModal: () => void;
  startEvaFromVessel: (partInstanceId?: string) => void;
  boardVesselFromEva: () => void;
  plantFlagOnSurface: (title: string, plaqueText: string) => void;
  deploySurfaceExperimentFromEva: () => void;
  sandboxTeleportActiveVessel: (dest: {
    bodyId: string;
    mode: 'orbit' | 'flyover' | 'easterEgg';
    orbitAltM?: number;
    angleDeg?: number;
    flyoverAltM?: number;
    eggId?: string;
  }) => void;
  setTutorialStep: (step: number | null) => void;
}

let uidSeq = 1;

export const useGameStore = create<GameStoreState>((set, get) => {
  const initialStored = loadStoredSave();
  const initialSave = initialStored ?? createFreshSave('career');
  audioEngine.applySettings(initialSave.settings);

  return {
    screen: 'mainMenu',
    hasStoredSave: Boolean(initialStored),
    isQuickSandboxSession: false,
    preLaunchSnapshot: null,
    contractRefreshCounter: 0,
    save: initialSave,

    editorBlueprint: reflowBlueprintConnections(cloneBp(STARTER_BLUEPRINTS[0]), PART_CATALOG),
    undoStack: [],
    redoStack: [],
    selectedInstanceId: null,
    symmetryEnabled: true,
    angleSnapEnabled: true,
    showNodes: true,
    showCenters: false,

    portraitPaused: false,
    settingsOpen: false,
    codexOpen: false,
    activeSpaceCenterModal: null,
    tutorialActive: false,
    tutorialStep: 0,
    toasts: [],
    currencyFloats: [],
    pendingMedalPopup: null,
    activeScienceReportModal: null,
    recoverySummaryModal: null,
    candidatePool: generateCandidateAstronauts(5),

    setScreen: (screen) => set({ screen }),

    startNewGame: (mode) => {
      activePersistIsQuick = false;
      const fresh = createFreshSave(mode);
      fresh.settings = { ...get().save.settings };
      persistSave(fresh);
      const starterBp = mode === 'sandbox' ? STARTER_BLUEPRINTS[1] : STARTER_BLUEPRINTS[0];
      set({
        save: fresh,
        hasStoredSave: true,
        isQuickSandboxSession: false,
        preLaunchSnapshot: null,
        contractRefreshCounter: 0,
        screen: 'spaceCenter',
        editorBlueprint: reflowBlueprintConnections(cloneBp(starterBp), PART_CATALOG),
        undoStack: [],
        redoStack: [],
        selectedInstanceId: null,
        activeSpaceCenterModal: null,
        tutorialActive: mode === 'career',
        tutorialStep: 0,
      });
    },

    continueSavedGame: () => {
      activePersistIsQuick = false;
      const stored = loadStoredSave() ?? get().save;
      audioEngine.applySettings(stored.settings);
      const hasLiveActive =
        stored.activeVesselId && stored.vessels.some((v) => v.id === stored.activeVesselId);
      set({
        save: stored,
        isQuickSandboxSession: false,
        screen: hasLiveActive ? 'flight' : 'spaceCenter',
      });
    },

    openQuickVab: () => {
      // 使用独立沙盒会话键，100% 保护玩家原有的正式生涯/沙盒主存档不被覆盖！
      activePersistIsQuick = true;
      const sandbox = createFreshSave('sandbox');
      sandbox.settings = { ...get().save.settings };
      set({
        save: sandbox,
        isQuickSandboxSession: true,
        preLaunchSnapshot: null,
        editorBlueprint: reflowBlueprintConnections(cloneBp(STARTER_BLUEPRINTS[1]), PART_CATALOG),
        undoStack: [],
        redoStack: [],
        selectedInstanceId: null,
        screen: 'vab',
      });
    },

    saveNow: () => {
      persistSave(get().save);
      if (!activePersistIsQuick) {
        set({ hasStoredSave: true });
      }
    },

    updateSettings: (patch) => {
      const nextSettings = { ...get().save.settings, ...patch };
      audioEngine.applySettings(nextSettings);
      const nextSave = { ...get().save, settings: nextSettings };
      persistSave(nextSave);
      set({ save: nextSave });
    },

    setPortraitPaused: (paused) => {
      if (paused) audioEngine.stopEngineLoop();
      set({ portraitPaused: paused });
    },
    setSettingsOpen: (open) => set({ settingsOpen: open }),
    setCodexOpen: (open) => set({ codexOpen: open }),
    setSpaceCenterModal: (modal) => set({ activeSpaceCenterModal: modal }),

    pushToast: (text, kind = 'info') => {
      const id = `toast_${uidSeq++}`;
      set((st) => ({ toasts: [...st.toasts.slice(-3), { id, text, kind }] }));
      setTimeout(() => {
        set((st) => ({ toasts: st.toasts.filter((t) => t.id !== id) }));
      }, 3200);
    },

    addCurrencyDelta: (deltas) => {
      const { save } = get();
      if (save.mode === 'sandbox' && deltas.funds) {
        // 沙盒不扣资金，但允许记录科学点荣誉
      }
      const nextFunds =
        save.mode === 'sandbox' ? save.funds : Math.max(0, save.funds + (deltas.funds ?? 0));
      const nextSci = Math.max(0, Number((save.science + (deltas.science ?? 0)).toFixed(1)));
      const nextRep = Math.max(0, save.reputation + (deltas.reputation ?? 0));

      const floats: CurrencyFloatItem[] = [];
      if (deltas.funds && save.mode === 'career') {
        floats.push({
          id: `cf_${uidSeq++}`,
          kind: 'funds',
          deltaText: `${deltas.funds > 0 ? '+' : '−'}${Math.abs(Math.round(deltas.funds)).toLocaleString()}`,
          positive: deltas.funds > 0,
        });
      }
      if (deltas.science && Math.abs(deltas.science) >= 0.1) {
        floats.push({
          id: `cf_${uidSeq++}`,
          kind: 'science',
          deltaText: `${deltas.science > 0 ? '+' : '−'}${Math.abs(Number(deltas.science.toFixed(1)))}`,
          positive: deltas.science > 0,
        });
      }
      if (deltas.reputation) {
        floats.push({
          id: `cf_${uidSeq++}`,
          kind: 'reputation',
          deltaText: `${deltas.reputation > 0 ? '+' : '−'}${Math.abs(Math.round(deltas.reputation))}`,
          positive: deltas.reputation > 0,
        });
      }

      const nextSave = { ...save, funds: nextFunds, science: nextSci, reputation: nextRep };
      persistSave(nextSave);
      set((st) => ({
        save: nextSave,
        currencyFloats: [...st.currencyFloats, ...floats],
      }));

      if (floats.length > 0) {
        const ids = new Set(floats.map((f) => f.id));
        setTimeout(() => {
          set((st) => ({ currencyFloats: st.currencyFloats.filter((f) => !ids.has(f.id)) }));
        }, 1300);
      }
    },

    setEditorBlueprint: (next, pushHistory = true) => {
      const reflowed = reflowBlueprintConnections(next, PART_CATALOG);
      set((st) => ({
        editorBlueprint: reflowed,
        symmetryEnabled:
          reflowed.facility !== st.editorBlueprint.facility
            ? reflowed.facility !== 'sph'
            : st.symmetryEnabled,
        undoStack: pushHistory ? [...st.undoStack.slice(-45), cloneBp(st.editorBlueprint)] : st.undoStack,
        redoStack: pushHistory ? [] : st.redoStack,
      }));
    },

    loadBlueprintIntoEditor: (bp, facility) => {
      const cloned = cloneBp(bp);
      if (facility) cloned.facility = facility;
      const reflowed = reflowBlueprintConnections(cloned, PART_CATALOG);
      set({
        editorBlueprint: reflowed,
        symmetryEnabled: reflowed.facility !== 'sph',
        undoStack: [],
        redoStack: [],
        selectedInstanceId: null,
      });
    },

    undoEditor: () => {
      const { undoStack, editorBlueprint, redoStack } = get();
      if (undoStack.length === 0) return;
      const prev = undoStack[undoStack.length - 1];
      audioEngine.playUiClick();
      set({
        editorBlueprint: prev,
        undoStack: undoStack.slice(0, -1),
        redoStack: [...redoStack, cloneBp(editorBlueprint)],
        selectedInstanceId: null,
      });
    },

    redoEditor: () => {
      const { redoStack, editorBlueprint, undoStack } = get();
      if (redoStack.length === 0) return;
      const next = redoStack[redoStack.length - 1];
      audioEngine.playUiClick();
      set({
        editorBlueprint: next,
        redoStack: redoStack.slice(0, -1),
        undoStack: [...undoStack, cloneBp(editorBlueprint)],
        selectedInstanceId: null,
      });
    },

    setSelectedInstanceId: (id) => set({ selectedInstanceId: id }),
    toggleSymmetry: () => set((st) => ({ symmetryEnabled: !st.symmetryEnabled })),
    toggleAngleSnap: () => set((st) => ({ angleSnapEnabled: !st.angleSnapEnabled })),
    toggleShowNodes: () => set((st) => ({ showNodes: !st.showNodes })),
    toggleShowCenters: () => set((st) => ({ showCenters: !st.showCenters })),

    saveCurrentBlueprintToLibrary: () => {
      const { editorBlueprint, save, pushToast } = get();
      if (editorBlueprint.parts.length === 0) {
        pushToast('画布为空，请先放置至少一个零件', 'warning');
        return;
      }

      // 命名趣味彩蛋检查
      const lower = editorBlueprint.name.trim().toLowerCase();
      if (lower === '42') {
        pushToast('指挥官彩蛋：生命、宇宙以及一切的终极答案已装填完毕，不要恐慌！', 'gold');
      } else if (lower.includes('apollo') || lower.includes('阿波罗')) {
        pushToast('指挥官彩蛋：“休斯顿，我们选择登月，不是因为它容易，而是因为它艰难。”', 'gold');
      } else if (lower.includes('kessler') || lower.includes('凯斯勒')) {
        pushToast('指挥官彩蛋：轨道碎片监测部门正紧张地盯着您的分离器数量……', 'warning');
      }

      const toSave: Blueprint = {
        ...cloneBp(editorBlueprint),
        id: editorBlueprint.isPreset ? `bp_user_${Date.now()}` : editorBlueprint.id,
        isPreset: false,
        updatedAt: Date.now(),
      };
      const existingIdx = save.savedBlueprints.findIndex((b) => b.id === toSave.id || b.name === toSave.name);
      const nextList = [...save.savedBlueprints];
      if (existingIdx >= 0) nextList[existingIdx] = toSave;
      else nextList.unshift(toSave);

      const nextSave = { ...save, savedBlueprints: nextList, lastPadBlueprintId: toSave.id };
      persistSave(nextSave);
      set({ save: nextSave, editorBlueprint: toSave });
      pushToast(`蓝图「${toSave.name}」已保存`, 'success');
    },

    deleteSavedBlueprint: (bpId) => {
      const { save } = get();
      const nextSave = {
        ...save,
        savedBlueprints: save.savedBlueprints.filter((b) => b.id !== bpId),
      };
      persistSave(nextSave);
      set({ save: nextSave });
    },

    upgradeBuilding: (id) => {
      const { save, addCurrencyDelta, pushToast } = get();
      const curLvl = save.buildings[id];
      if (curLvl >= 3) return false;
      const nextLvl = (curLvl + 1) as 2 | 3;
      const spec = BUILDING_SPECS[id].levels[nextLvl];
      if (save.mode === 'career' && save.funds < spec.upgradeCostFunds) {
        pushToast(`资金不足：升级需要 ${spec.upgradeCostFunds.toLocaleString()}`, 'danger');
        return false;
      }
      addCurrencyDelta({ funds: -spec.upgradeCostFunds });
      const nextSave: GameSaveData = {
        ...get().save,
        buildings: { ...get().save.buildings, [id]: nextLvl },
      };
      persistSave(nextSave);
      set({ save: nextSave });
      audioEngine.playMedalUnlocked();
      pushToast(`${BUILDING_SPECS[id].nameZh} 已升级至 ${nextLvl} 级（${spec.titleZh}）！`, 'gold');
      return true;
    },

    unlockTechNode: (nodeId) => {
      const { save, addCurrencyDelta, pushToast } = get();
      const node = TECH_NODE_MAP[nodeId];
      if (!node) return false;
      const rndMaxTier = BUILDING_SPECS.rnd.levels[save.buildings.rnd].maxTechTier ?? 8;
      if (node.tier > rndMaxTier) {
        pushToast(`需要升级研发中心才能研发第 ${node.tier} 层科技`, 'warning');
        return false;
      }
      const check = canUnlockTechNode(nodeId, save.unlockedTechIds, save.science, save.buildings.rnd);
      if (!check.canUnlock) {
        pushToast(check.reasonZh ?? '前置节点未解锁或科学点数不足', 'warning');
        return false;
      }
      addCurrencyDelta({ science: -node.costScience });
      const nextUnlocked = [...get().save.unlockedTechIds, nodeId];
      const keptContracts = get().save.contracts.filter((c) => c.status !== 'offered');
      const newlyOffered = generateAvailableContracts(
        nextUnlocked,
        get().save.reputation,
        keptContracts.filter((c) => c.status === 'completed').map((c) => c.id),
        keptContracts,
        get().save.utSec
      );
      const nextSave = {
        ...get().save,
        unlockedTechIds: nextUnlocked,
        contracts: [...keptContracts, ...newlyOffered],
      };
      persistSave(nextSave);
      set({ save: nextSave });
      audioEngine.playMedalUnlocked();
      pushToast(`已解锁科技「${node.nameZh}」！`, 'success');
      return true;
    },

    acceptContract: (contractId) => {
      const { save, addCurrencyDelta, pushToast } = get();
      const maxActive = BUILDING_SPECS.missionControl.levels[save.buildings.missionControl].maxActiveContracts ?? 2;
      const curActive = save.contracts.filter((c) => c.status === 'active').length;
      if (curActive >= maxActive) {
        pushToast(`同时进行的合同已达任务中心上限（${maxActive} 项）`, 'warning');
        return;
      }
      const target = save.contracts.find((c) => c.id === contractId);
      if (!target || target.status !== 'offered') return;

      const updated = save.contracts.map((c) =>
        c.id === contractId ? { ...c, status: 'active' as const } : c
      );

      let nextAstronauts = save.astronauts;
      let nextVessels = save.vessels;

      // 第 7 类 rescue 轨道救援合同：在目标天体低轨道真实生成受困太空舱与待救宇航员
      if (target.type === 'rescue') {
        const rescueBodyId =
          target.objectives.find((o) => o.targetBodyId)?.targetBodyId ?? 'earth';
        const rBody = CELESTIAL_MAP[rescueBodyId] ?? EARTH_BODY;
        const stranded = generateCandidateAstronauts(1)[0];
        const rescueCrewId = `rescue_${contractId}_${stranded.id}`;
        const orbitAlt = rescueBodyId === 'moon' ? 48_000 : 108_000;
        const podBp: Blueprint = {
          id: `bp_rescue_${contractId}`,
          name: `受困飞船 · ${stranded.name}号`,
          facility: 'vab',
          rootInstanceId: 'pod_cmd',
          parts: [
            {
              instanceId: 'pod_cmd',
              partId: 'CMD-01',
              variant: { ...PART_CATALOG['CMD-01'].defaultVariant },
              x: 0,
              y: 1.5,
              rotation: 0,
              mirrored: false,
              parentInstanceId: null,
              stageIndex: 0,
            },
            {
              instanceId: 'pod_dock',
              partId: 'DEC-06',
              variant: { tier: 'XS' },
              x: 0,
              y: 2.31,
              rotation: 0,
              mirrored: false,
              parentInstanceId: 'pod_cmd',
              parentNodeId: 'top',
              attachedNodeId: 'bottom',
              stageIndex: 0,
            },
          ],
          stages: [[]],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        const podVessel = spawnVesselFromBlueprint({
          blueprint: podBp,
          partCatalog: PART_CATALOG,
          body: rBody,
          launchAngleDeg: 42,
          sampleElevationFn: sampleTerrainElevationM,
          utSec: save.utSec,
          assignedCrewIds: [rescueCrewId],
        });
        const rOrbit = rBody.radiusM + orbitAlt;
        const vCirc = Math.sqrt(rBody.mu / rOrbit);
        const phaseRad = (42 * Math.PI) / 180;
        podVessel.x = rOrbit * Math.cos(phaseRad);
        podVessel.y = rOrbit * Math.sin(phaseRad);
        podVessel.vx = -Math.sin(phaseRad) * vCirc;
        podVessel.vy = Math.cos(phaseRad) * vCirc;
        podVessel.situation = 'orbiting';
        podVessel.onRails = true;
        podVessel.orbit = stateToOrbit(
          podVessel.x,
          podVessel.y,
          podVessel.vx,
          podVessel.vy,
          rBody,
          save.utSec
        );

        nextAstronauts = [
          ...save.astronauts,
          {
            ...stranded,
            id: rescueCrewId,
            status: 'assigned' as const,
            assignedVesselId: podVessel.id,
          },
        ];
        nextVessels = [...save.vessels, podVessel];
      }

      const nextSave = {
        ...save,
        contracts: updated,
        astronauts: nextAstronauts,
        vessels: nextVessels,
      };
      persistSave(nextSave);
      set({ save: nextSave });
      if (target.advanceFunds > 0) {
        addCurrencyDelta({ funds: target.advanceFunds });
      }
      pushToast(`已承接合同：${target.titleZh}`, 'success');
    },

    cancelContract: (contractId) => {
      const { save, addCurrencyDelta, pushToast } = get();
      const updated = save.contracts.filter((c) => c.id !== contractId);
      const nextSave = { ...save, contracts: updated };
      persistSave(nextSave);
      set({ save: nextSave });
      addCurrencyDelta({ reputation: -5 });
      pushToast('已终止该项合同', 'info');
    },

    refreshOfferedContracts: () => {
      const { save, contractRefreshCounter, pushToast } = get();
      const nextCounter = contractRefreshCounter + 1;
      const activeAndDone = save.contracts.filter((c) => c.status !== 'offered');
      const newlyOffered = generateAvailableContracts(
        save.unlockedTechIds,
        save.reputation,
        activeAndDone.filter((c) => c.status === 'completed').map((c) => c.id),
        activeAndDone,
        save.utSec + nextCounter * 16 * 86_400
      );
      const nextSave = { ...save, contracts: [...activeAndDone, ...newlyOffered] };
      persistSave(nextSave);
      set({ save: nextSave, contractRefreshCounter: nextCounter });
      pushToast('任务中心已刷新最新航天委托', 'info');
    },

    hireAstronaut: (candidateId) => {
      const { save, candidatePool, addCurrencyDelta, pushToast } = get();
      const maxCrew = BUILDING_SPECS.astronautComplex.levels[save.buildings.astronautComplex].maxAstronauts ?? 5;
      if (save.astronauts.length >= maxCrew) {
        pushToast(`宇航员编制已满（上限 ${maxCrew} 人），请先升级宇航员中心`, 'warning');
        return;
      }
      const hireCost = 10_000;
      if (save.mode === 'career' && save.funds < hireCost) {
        pushToast('资金不足：招募新宇航员需 10,000 资金', 'danger');
        return;
      }
      const cand = candidatePool.find((c) => c.id === candidateId);
      if (!cand) return;
      addCurrencyDelta({ funds: -hireCost });
      const nextSave = {
        ...get().save,
        astronauts: [...get().save.astronauts, cand],
      };
      persistSave(nextSave);
      set({
        save: nextSave,
        candidatePool: [
          ...candidatePool.filter((c) => c.id !== candidateId),
          ...generateCandidateAstronauts(1),
        ],
      });
      pushToast(`宇航员 ${cand.name} 已正式入列！`, 'success');
    },

    launchFromEditor: () => {
      const { editorBlueprint, save, pushToast, addCurrencyDelta } = get();
      if (editorBlueprint.parts.length === 0) {
        pushToast('请先放置至少一个零件再发射', 'warning');
        return false;
      }

      const hasControl = editorBlueprint.parts.some((p) => {
        const d = PART_CATALOG[p.partId];
        return Boolean(d?.capabilities.isCommand || d?.capabilities.isProbe);
      });
      if (!hasControl) {
        pushToast('载具缺少指令舱或无人探测核心，无法操控！', 'danger');
        return false;
      }

      const stats = computeBlueprintStats(editorBlueprint, PART_CATALOG);
      const isPlane = editorBlueprint.facility === 'sph';

      // 在扣减发射费用与指派宇航员前记录完整发射前快照，支持随时「回退至发射台 / 回退至组装车间」无损试飞！
      const snapshotBeforeLaunch = cloneSaveData(get().save);

      if (save.mode === 'career') {
        const buildBuilding = isPlane ? 'sph' : 'vab';
        const padBuilding = isPlane ? 'runway' : 'launchpad';
        const bLimit = BUILDING_SPECS[buildBuilding].levels[save.buildings[buildBuilding]];
        const pLimit = BUILDING_SPECS[padBuilding].levels[save.buildings[padBuilding]];

        if (bLimit.maxPartCount && stats.partCount > bLimit.maxPartCount) {
          pushToast(
            `零件数 (${stats.partCount}) 超出当前${BUILDING_SPECS[buildBuilding].nameZh}上限 (${bLimit.maxPartCount})`,
            'danger'
          );
          return false;
        }
        if (bLimit.maxHeightM && stats.heightM > bLimit.maxHeightM) {
          pushToast(
            `载具高度 (${stats.heightM.toFixed(1)} m) 超出当前车间上限 (${bLimit.maxHeightM} m)`,
            'danger'
          );
          return false;
        }
        if (pLimit.maxMassKg && stats.totalMassKg > pLimit.maxMassKg) {
          pushToast(
            `起飞总重 (${(stats.totalMassKg / 1000).toFixed(1)} t) 超出当前${BUILDING_SPECS[padBuilding].nameZh}承重上限 (${pLimit.maxMassTons} t)`,
            'danger'
          );
          return false;
        }
        if (save.funds < stats.totalCost) {
          pushToast(`发射资金不足：需要 ${stats.totalCost.toLocaleString()}，当前仅有 ${Math.round(save.funds).toLocaleString()}`, 'danger');
          return false;
        }
        addCurrencyDelta({ funds: -stats.totalCost });
      }

      // 自动分配待命宇航员进入载人舱
      const availCrew = get().save.astronauts.filter((a) => a.status === 'available');
      const totalSeats = editorBlueprint.parts.reduce(
        (acc, p) => acc + (PART_CATALOG[p.partId]?.capabilities.crewCapacity ?? 0),
        0
      );
      const assignedIds = availCrew.slice(0, totalSeats).map((a) => a.id);

      const vessel = spawnVesselFromBlueprint({
        blueprint: editorBlueprint,
        partCatalog: PART_CATALOG,
        body: EARTH_BODY,
        launchAngleDeg: isPlane ? 0.25 : 0.5,
        sampleElevationFn: sampleTerrainElevationM,
        utSec: get().save.utSec,
        assignedCrewIds: assignedIds,
        horizontalRunway: isPlane,
      });

      const nextAstronauts = get().save.astronauts.map((a) =>
        assignedIds.includes(a.id)
          ? { ...a, status: 'assigned' as const, assignedVesselId: vessel.id }
          : a
      );

      const nextSave: GameSaveData = {
        ...get().save,
        lastPadBlueprintId: editorBlueprint.id,
        astronauts: nextAstronauts,
        vessels: [...get().save.vessels.filter((v) => v.situation !== 'prelaunch'), vessel],
        activeVesselId: vessel.id,
        activeEvaId: null,
      };
      persistSave(nextSave);
      set({
        save: nextSave,
        preLaunchSnapshot: snapshotBeforeLaunch,
        screen: 'flight',
      });
      return true;
    },

    launchPadBlueprintDirectly: () => {
      const { save, loadBlueprintIntoEditor, launchFromEditor } = get();
      const bp =
        save.savedBlueprints.find((b) => b.id === save.lastPadBlueprintId) ??
        STARTER_BLUEPRINTS.find((b) => b.id === save.lastPadBlueprintId) ??
        (save.mode === 'sandbox' ? STARTER_BLUEPRINTS[1] : STARTER_BLUEPRINTS[0]);
      loadBlueprintIntoEditor(bp);
      return launchFromEditor();
    },

    revertToLaunch: () => {
      const { preLaunchSnapshot, launchFromEditor, pushToast } = get();
      audioEngine.stopEngineLoop();
      if (preLaunchSnapshot) {
        const restored = cloneSaveData(preLaunchSnapshot);
        persistSave(restored);
        set({ save: restored });
      }
      const ok = launchFromEditor();
      if (ok) {
        pushToast('已回退并重置至发射台待命状态', 'info');
      }
      return ok;
    },

    revertToEditor: () => {
      const { preLaunchSnapshot, save, pushToast } = get();
      audioEngine.stopEngineLoop();
      if (preLaunchSnapshot) {
        const restored = cloneSaveData(preLaunchSnapshot);
        persistSave(restored);
        set({
          save: restored,
          preLaunchSnapshot: null,
          screen: 'vab',
        });
        pushToast('已回退至发射前并退还本次试飞经费与乘员', 'info');
        return true;
      }
      // 兜底：若无快照（如读档继续的在轨任务），释放任何指向已不存在载具的乘员并返回组装车间
      const liveVesselIds = new Set(save.vessels.map((v) => v.id));
      const fixedAstros = save.astronauts.map((a) =>
        a.status === 'assigned' && (!a.assignedVesselId || !liveVesselIds.has(a.assignedVesselId))
          ? {
              ...a,
              status: (save.settings.astronautRespawn ? 'available' : 'kia') as 'available' | 'kia',
              assignedVesselId: undefined,
            }
          : a
      );
      const nextSave = { ...save, astronauts: fixedAstros, activeVesselId: null };
      persistSave(nextSave);
      set({ save: nextSave, screen: 'vab' });
      return true;
    },

    acknowledgeVesselDestroyed: (target) => {
      const { save } = get();
      audioEngine.stopEngineLoop();
      const liveVesselIds = new Set(save.vessels.map((v) => v.id));
      const respawn = save.settings.astronautRespawn;
      const nextAstronauts = save.astronauts.map((a) => {
        if (a.status === 'assigned' && (!a.assignedVesselId || !liveVesselIds.has(a.assignedVesselId))) {
          return {
            ...a,
            status: (respawn ? 'available' : 'kia') as 'available' | 'kia',
            assignedVesselId: undefined,
          };
        }
        return a;
      });
      const nextSave: GameSaveData = {
        ...save,
        astronauts: nextAstronauts,
        activeVesselId: null,
        activeEvaId: null,
      };
      persistSave(nextSave);
      set({
        save: nextSave,
        preLaunchSnapshot: null,
        screen: target,
      });
    },

    notifyStagePartsActivatedInFlight: (activatedPartIds, vessel) => {
      if (activatedPartIds.length === 0) return;
      const { addCurrencyDelta, pushToast } = get();
      const idSet = new Set(activatedPartIds);
      let anyChanged = false;
      const completedRewards: { title: string; funds: number; sci: number; rep: number }[] = [];

      const nextContracts = get().save.contracts.map((c) => {
        if (c.status !== 'active') return c;
        let allDone = true;
        const nextObjs = c.objectives.map((obj) => {
          if (obj.completed) return obj;
          let hit = false;
          if (obj.checkKind === 'activatePart' && obj.targetPartId && idSet.has(obj.targetPartId)) {
            const altOk =
              vessel.altitudeSeaLevelM >= (obj.minAltM ?? -Infinity) &&
              vessel.altitudeSeaLevelM <= (obj.maxAltM ?? Infinity);
            const bodyOk = !obj.targetBodyId || obj.targetBodyId === vessel.soiBodyId;
            if (altOk && bodyOk) hit = true;
          }
          if (hit) anyChanged = true;
          const finalDone = obj.completed || hit;
          if (!finalDone) allDone = false;
          return hit ? { ...obj, completed: true } : obj;
        });
        if (allDone) {
          anyChanged = true;
          completedRewards.push({
            title: c.titleZh,
            funds: c.rewardFunds,
            sci: c.rewardScience,
            rep: c.rewardReputation,
          });
          return { ...c, objectives: nextObjs, status: 'completed' as const };
        }
        return { ...c, objectives: nextObjs };
      });

      if (anyChanged) {
        const nextSave = { ...get().save, contracts: nextContracts };
        persistSave(nextSave);
        set({ save: nextSave });
        for (const rw of completedRewards) {
          audioEngine.playMedalUnlocked();
          addCurrencyDelta({ funds: rw.funds, science: rw.sci, reputation: rw.rep });
          pushToast(`合同完成：${rw.title}！`, 'gold');
        }
      }
    },

    switchToExistingVessel: (vesselId) => {
      const { save } = get();
      if (!save.vessels.some((v) => v.id === vesselId)) return;
      const nextSave = { ...save, activeVesselId: vesselId, activeEvaId: null };
      persistSave(nextSave);
      set({ save: nextSave, screen: 'flight', activeSpaceCenterModal: null });
    },

    recordDiscovery: (entry) => {
      const { save, addCurrencyDelta } = get();
      if (save.discoveries[entry.id]) return false;

      const full: DiscoveryEntry = {
        ...entry,
        discoveredAtUtSec: save.utSec,
      };
      const nextDiscoveries = { ...save.discoveries, [entry.id]: full };
      const nextSave = { ...save, discoveries: nextDiscoveries };
      persistSave(nextSave);
      set({ save: nextSave });

      // 首次发现知名地标奖励科学点与声望
      if (entry.kind === 'landmark') {
        addCurrencyDelta({ science: 6, reputation: 4 });
      } else if (entry.kind === 'easterEgg') {
        addCurrencyDelta({ science: 45, reputation: 25 });
        get().unlockMedal('first_easter_egg');
      }

      const earthDiscoveries = Object.values(nextDiscoveries).filter((d) => d.bodyId === 'earth').length;
      if (earthDiscoveries >= 15) {
        get().unlockMedal('earth_geographer');
      }
      return true;
    },

    unlockMedal: (medalId) => {
      const { save, addCurrencyDelta } = get();
      if (save.unlockedMedals[medalId]) return;
      const spec = MILESTONE_MEDALS.find((m) => m.id === medalId);
      if (!spec) return;

      const unlocked: MilestoneMedal = { ...spec, unlockedAtUtSec: save.utSec };
      const nextSave: GameSaveData = {
        ...save,
        unlockedMedals: { ...save.unlockedMedals, [medalId]: unlocked },
      };
      persistSave(nextSave);
      audioEngine.playMedalUnlocked();
      set({ save: nextSave, pendingMedalPopup: unlocked });
      addCurrencyDelta({ funds: 8000, reputation: 15, science: 5 });
      setTimeout(() => {
        if (get().pendingMedalPopup?.id === medalId) {
          set({ pendingMedalPopup: null });
        }
      }, 5200);
    },

    dismissMedalPopup: () => set({ pendingMedalPopup: null }),

    runPartScienceExperiment: (partInstanceId) => {
      const { save, pushToast } = get();
      const vessel = save.vessels.find((v) => v.id === save.activeVesselId);
      if (!vessel) return;
      const part = vessel.parts.find((p) => p.instanceId === partInstanceId);
      if (!part) return;
      const def = PART_CATALOG[part.partId];
      if (!def?.capabilities.science) return;

      const body = CELESTIAL_MAP[vessel.soiBodyId];
      if (!body) return;

      const theta = Math.atan2(vessel.y, vessel.x);
      const biome = sampleBiomeAtAngle(body, theta);
      const atmoTop = body.atmosphere?.heightM ?? 0;

      let situation: ScienceSituation = 'inSpaceHigh';
      if (vessel.situation === 'splashed') situation = 'splashed';
      else if (vessel.situation === 'landed' || vessel.situation === 'prelaunch') situation = 'landed';
      else if (atmoTop > 0 && vessel.altitudeSeaLevelM < atmoTop) {
        situation =
          vessel.altitudeSeaLevelM <= body.titleDisplayAltitudeM ? 'flyingLow' : 'flyingHigh';
      } else {
        situation =
          vessel.altitudeSeaLevelM <= body.highSpaceAltitudeM ? 'inSpaceLow' : 'inSpaceHigh';
      }

      const sciSpec = def.capabilities.science;
      if (sciSpec.requiresSurface && situation !== 'landed' && situation !== 'splashed') {
        pushToast(`${def.nameZh} 需要在地表着陆后才能开展测量`, 'warning');
        return;
      }
      if (sciSpec.requiresAtmosphere && situation !== 'flyingLow' && situation !== 'flyingHigh' && ( !body.atmosphere || (situation !== 'landed' && situation !== 'splashed'))) {
        pushToast(`${def.nameZh} 只能在大气层环境中使用`, 'warning');
        return;
      }
      if (sciSpec.requiresSpace && situation !== 'inSpaceLow' && situation !== 'inSpaceHigh') {
        pushToast(`${def.nameZh} 需要在太空真空轨道环境中工作`, 'warning');
        return;
      }

      const key = `${sciSpec.experimentId}:${body.id}:${situation}:${biome.id}`;
      const alreadyDoneRatio = save.completedScienceKeys[key] ?? 0;
      const mult = biome.scienceMultiplier ?? 1.0;
      const sitMult =
        situation === 'landed'
          ? 1.5
          : situation === 'splashed'
            ? 1.3
            : situation === 'flyingLow'
              ? 1.1
              : 1.0;
      const rawMaxPts = sciSpec.baseScienceValue * mult * sitMult;
      const remainingPts = Math.max(0, Number((rawMaxPts * (1 - alreadyDoneRatio)).toFixed(1)));
      const transmitPts = Number((remainingPts * sciSpec.transmitEfficiency).toFixed(1));

      const flavor = generateScienceFlavorText(
        sciSpec.experimentId,
        body.id,
        body.nameZh,
        situation,
        biome.nameZh
      );

      const report: CollectedScienceReport = {
        key,
        experimentId: sciSpec.experimentId,
        experimentNameZh: sciSpec.experimentNameZh,
        experimentNameEn: sciSpec.experimentNameEn,
        bodyId: body.id,
        bodyNameZh: body.nameZh,
        situation,
        biomeId: biome.id,
        biomeNameZh: biome.nameZh,
        flavorTextZh: flavor.zh,
        flavorTextEn: flavor.en,
        sciencePoints: remainingPts,
        transmitPoints: transmitPts,
      };

      part.deployed = true;
      set({ activeScienceReportModal: { report, partInstanceId } });
    },

    resolveScienceReportModal: (action) => {
      const { activeScienceReportModal, save, addCurrencyDelta, pushToast } = get();
      if (!activeScienceReportModal) return;
      const { report, partInstanceId } = activeScienceReportModal;
      const vessel = save.vessels.find((v) => v.id === save.activeVesselId);
      const part = vessel?.parts.find((p) => p.instanceId === partInstanceId);

      if (action === 'keep' && part) {
        part.storedScience = [
          ...part.storedScience.filter((r) => r.key !== report.key),
          report,
        ];
        persistSave(save);
        pushToast(`实验数据已存入 ${PART_CATALOG[part.partId]?.nameZh}，返航回收可获全额科学点`, 'info');
      } else if (action === 'transmit' && vessel) {
        // 真实计算飞船与地球的太阳系距离，以及本船天线 + 轨道中继网有效通信距离与耗电量 (P1-4)
        const vBody = CELESTIAL_MAP[vessel.soiBodyId] ?? EARTH_BODY;
        const vBodyWorld = getCelestialWorldState(vBody, CELESTIAL_MAP, save.utSec);
        const earthWorld = getCelestialWorldState(EARTH_BODY, CELESTIAL_MAP, save.utSec);
        const shipWorldX = vBodyWorld.x + vessel.x;
        const shipWorldY = vBodyWorld.y + vessel.y;
        const distToEarthM = Math.max(
          0,
          Math.hypot(shipWorldX - earthWorld.x, shipWorldY - earthWorld.y) - EARTH_BODY.radiusM
        );

        let bestDirectRangeM = 0;
        let bestEcPerMit = 0.6;
        for (const p of vessel.parts) {
          if (p.broken) continue;
          const pDef = PART_CATALOG[p.partId];
          if (!pDef) continue;
          if (pDef.capabilities.antenna) {
            // 可展开高增益天线必须已展开才能全功率通信
            if (pDef.capabilities.isDeployable && !p.deployed && p.deployProgress < 0.5) {
              continue;
            }
            if (pDef.capabilities.antenna.rangeMeters > bestDirectRangeM) {
              bestDirectRangeM = pDef.capabilities.antenna.rangeMeters;
              bestEcPerMit = pDef.capabilities.antenna.ecPerMit;
            }
          } else if (pDef.capabilities.isCommand || pDef.capabilities.isProbe) {
            // 指令舱与探测核心自带 500 km 近地基础甚高频遥测天线
            bestDirectRangeM = Math.max(bestDirectRangeM, 500_000);
          }
        }

        // 检查在轨中继卫星网络（isRelay: true）信号桥接增益
        let relayBoostM = 0;
        for (const other of save.vessels) {
          if (other.id === vessel.id) continue;
          for (const op of other.parts) {
            const oDef = PART_CATALOG[op.partId];
            if (oDef?.capabilities.antenna?.isRelay && (!oDef.capabilities.isDeployable || op.deployed)) {
              relayBoostM = Math.max(relayBoostM, oDef.capabilities.antenna.rangeMeters * 0.75);
            }
          }
        }
        const effectiveRangeM = bestDirectRangeM + relayBoostM;
        const dataMits = Math.max(4, report.sciencePoints * 1.2);
        const requiredEc = Number(Math.max(2.5, dataMits * bestEcPerMit).toFixed(1));
        const totalEc = vessel.parts.reduce((acc, p) => acc + (p.resources.electric ?? 0), 0);

        if (effectiveRangeM <= 0 || distToEarthM > effectiveRangeM) {
          pushToast(
            `通信距离不足（距地球 ${(distToEarthM / 1e6).toFixed(1)} Mm，天线有效距离 ${(effectiveRangeM / 1e6).toFixed(1)} Mm）！请展开高增益天线或暂存带回。`,
            'warning'
          );
          if (part) {
            part.storedScience = [
              ...part.storedScience.filter((r) => r.key !== report.key),
              report,
            ];
          }
        } else if (totalEc < requiredEc) {
          pushToast(
            `电力不足：传输需 ${requiredEc} EC（当前仅 ${totalEc.toFixed(1)} EC），数据已暂存在舱内。`,
            'warning'
          );
          if (part) {
            part.storedScience = [
              ...part.storedScience.filter((r) => r.key !== report.key),
              report,
            ];
          }
        } else {
          let remEc = requiredEc;
          for (const p of vessel.parts) {
            const cur = p.resources.electric ?? 0;
            if (cur > 0) {
              const take = Math.min(cur, remEc);
              p.resources.electric = cur - take;
              remEc -= take;
              if (remEc <= 0) break;
            }
          }
          const def = part ? PART_CATALOG[part.partId] : null;
          const eff = def?.capabilities.science?.transmitEfficiency ?? 0.5;
          const prevRatio = save.completedScienceKeys[report.key] ?? 0;
          const nextCompleted = {
            ...save.completedScienceKeys,
            [report.key]: Math.min(1, prevRatio + (1 - prevRatio) * eff),
          };
          const nextSave = { ...save, completedScienceKeys: nextCompleted };
          persistSave(nextSave);
          set({ save: nextSave });
          if (report.transmitPoints > 0) {
            addCurrencyDelta({ science: report.transmitPoints });
            pushToast(
              `深空遥测传输成功（消耗 ${requiredEc} EC）！获得 +${report.transmitPoints} 科学点`,
              'success'
            );
          } else {
            pushToast('该区域的此项科学实验已研究透彻', 'info');
          }
        }
      }

      set({ activeScienceReportModal: null });
    },

    evaluateContractsAndMilestonesInFlight: (vessel) => {
      const { save, unlockMedal, addCurrencyDelta, pushToast } = get();

      // 里程碑奖章检查（完整覆盖全部 29 枚里程碑勋章）
      const landed = vessel.situation === 'landed' || vessel.situation === 'splashed';
      if (vessel.soiBodyId === 'earth') {
        if (vessel.altitudeTerrainM > 50 && vessel.missionTimeSec > 1) {
          unlockMedal('first_launch');
        }
        if (vessel.altitudeSeaLevelM >= 70_000) {
          unlockMedal('karman_line');
        }
        if (vessel.situation === 'orbiting') {
          unlockMedal('first_orbit');
        }
        if (
          landed &&
          vessel.visitedBodies?.includes('moon') &&
          get().save.unlockedMedals['moon_landing'] &&
          vessel.missionTimeSec > 30
        ) {
          unlockMedal('moon_sample_return');
        }
      } else if (vessel.soiBodyId === 'moon') {
        unlockMedal('moon_flyby');
        if (vessel.situation === 'orbiting') unlockMedal('moon_orbit');
        if (landed) unlockMedal('moon_landing');
      } else if (vessel.soiBodyId === 'sun') {
        unlockMedal('interplanetary_pioneer');
        if (vessel.situation === 'escaping') unlockMedal('solar_escape');
      } else if (vessel.soiBodyId === 'mars') {
        unlockMedal('mars_flyby');
        if (landed) unlockMedal('mars_landing');
      } else if (vessel.soiBodyId === 'phobos' || vessel.soiBodyId === 'deimos') {
        if (landed) unlockMedal('martian_moons_landing');
      } else if (vessel.soiBodyId === 'venus' && landed) {
        unlockMedal('venus_landing');
      } else if (vessel.soiBodyId === 'mercury' && landed) {
        unlockMedal('mercury_landing');
      } else if ((vessel.soiBodyId === 'ceres' || vessel.soiBodyId === 'vesta') && landed) {
        unlockMedal('main_belt_landing');
      } else if (vessel.soiBodyId === 'jupiter') {
        unlockMedal('jupiter_arrival');
      } else if (vessel.soiBodyId === 'io') {
        unlockMedal('jupiter_arrival');
        if (landed) unlockMedal('io_landing');
      } else if (vessel.soiBodyId === 'europa') {
        unlockMedal('jupiter_arrival');
        if (landed) unlockMedal('europa_landing');
      } else if (vessel.soiBodyId === 'ganymede') {
        unlockMedal('jupiter_arrival');
        if (landed) unlockMedal('ganymede_landing');
      } else if (vessel.soiBodyId === 'callisto') {
        unlockMedal('jupiter_arrival');
        if (landed) unlockMedal('callisto_landing');
      } else if (vessel.soiBodyId === 'saturn' || vessel.soiBodyId === 'mimas' || vessel.soiBodyId === 'iapetus') {
        unlockMedal('saturn_rings_flyby');
      } else if (vessel.soiBodyId === 'titan') {
        unlockMedal('saturn_rings_flyby');
        if (landed) unlockMedal('titan_landing');
      } else if (vessel.soiBodyId === 'enceladus') {
        unlockMedal('saturn_rings_flyby');
        if (landed) unlockMedal('enceladus_landing');
      } else if (
        vessel.soiBodyId === 'uranus' ||
        vessel.soiBodyId === 'miranda' ||
        vessel.soiBodyId === 'neptune' ||
        vessel.soiBodyId === 'triton'
      ) {
        unlockMedal('ice_giants_arrival');
      } else if ((vessel.soiBodyId === 'pluto' || vessel.soiBodyId === 'charon') && landed) {
        unlockMedal('pluto_landing');
      }

      // 检查进行中合同的各个子目标
      let anyContractChanged = false;
      const completedRewards: { title: string; funds: number; sci: number; rep: number }[] = [];

      const nextContracts = get().save.contracts.map((c) => {
        if (c.status !== 'active') return c;

        // 第一遍：先评估所有非 returnHome 的前置目标，确保往返合同不能在未完成去程前提前勾选返航！
        const requiredRemoteBodies = Array.from(
          new Set(
            c.objectives
              .map((o) => o.targetBodyId)
              .filter((bid): bid is string => Boolean(bid && bid !== 'earth'))
          )
        );
        const firstPassObjs = c.objectives.map((obj) => {
          if (obj.completed || obj.checkKind === 'returnHome') return obj;
          let hit = false;
          if (obj.checkKind === 'reachAltitude') {
            if (
              (!obj.targetBodyId || obj.targetBodyId === vessel.soiBodyId) &&
              vessel.altitudeSeaLevelM >= (obj.minAltM ?? 0)
            ) {
              hit = true;
            }
          } else if (obj.checkKind === 'enterOrbit') {
            if (
              (!obj.targetBodyId || obj.targetBodyId === vessel.soiBodyId) &&
              vessel.situation === 'orbiting' &&
              (!obj.minPeriapsisM ||
                (vessel.orbit && vessel.orbit.periapsisAltM >= obj.minPeriapsisM))
            ) {
              hit = true;
            }
          } else if (obj.checkKind === 'orbitParams' && vessel.orbit && vessel.situation === 'orbiting') {
            if (
              (!obj.targetBodyId || obj.targetBodyId === vessel.soiBodyId) &&
              vessel.orbit.periapsisAltM >= (obj.minPeriapsisM ?? 0) &&
              vessel.orbit.apoapsisAltM >= (obj.minApoapsisM ?? 0)
            ) {
              hit = true;
            }
          } else if (obj.checkKind === 'landOnBody') {
            if (
              obj.targetBodyId === vessel.soiBodyId &&
              (vessel.situation === 'landed' || vessel.situation === 'splashed')
            ) {
              hit = true;
            }
          } else if (obj.checkKind === 'visitLandmark' && obj.targetLandmarkId) {
            if (get().save.discoveries[`landmark:${obj.targetLandmarkId}`]) {
              hit = true;
            }
          } else if (obj.checkKind === 'stationParts') {
            const isValidStationOrBaseSituation =
              vessel.situation === 'orbiting' ||
              (vessel.soiBodyId !== 'earth' &&
                (vessel.situation === 'landed' || vessel.situation === 'splashed'));
            if (
              isValidStationOrBaseSituation &&
              (!obj.targetBodyId || obj.targetBodyId === vessel.soiBodyId) &&
              (!obj.targetPartId || vessel.parts.some((p) => p.partId === obj.targetPartId))
            ) {
              hit = true;
            }
          } else if (obj.checkKind === 'activatePart' && obj.targetPartId) {
            const hasActiveTarget = vessel.parts.some(
              (p) =>
                p.partId === obj.targetPartId &&
                (p.engineActive || p.deployed || p.chuteState !== 'stowed' || p.fairingJettisoned)
            );
            const altOk =
              vessel.altitudeSeaLevelM >= (obj.minAltM ?? -Infinity) &&
              vessel.altitudeSeaLevelM <= (obj.maxAltM ?? Infinity);
            if (hasActiveTarget && altOk && (!obj.targetBodyId || obj.targetBodyId === vessel.soiBodyId)) {
              hit = true;
            }
          } else if (obj.checkKind === 'collectScience') {
            const keys = [
              ...Object.keys(get().save.completedScienceKeys),
              ...vessel.parts.flatMap((vp) => vp.storedScience.map((sr) => sr.key)),
            ];
            const matched = keys.some(
              (k) =>
                (!obj.targetBodyId || k.includes(`:${obj.targetBodyId}:`)) &&
                (!obj.targetBiomeId || k.endsWith(`:${obj.targetBiomeId}`))
            );
            if (matched) hit = true;
          }

          if (hit) anyContractChanged = true;
          return hit ? { ...obj, completed: true } : obj;
        });

        const allOutboundDone = firstPassObjs
          .filter((o) => o.checkKind !== 'returnHome')
          .every((o) => o.completed);
        const visitedRequiredBodies = requiredRemoteBodies.every((bid) =>
          Boolean(vessel.visitedBodies?.includes(bid))
        );

        let allDone = true;
        const nextObjs = firstPassObjs.map((obj) => {
          if (obj.completed) return obj;
          let hit = false;
          if (obj.checkKind === 'returnHome') {
            const hasRescueTargetOnBoard =
              c.type !== 'rescue' ||
              vessel.parts.some((vp) =>
                vp.crewIds.some((cid) => cid.startsWith(`rescue_${c.id}_`))
              );
            if (
              allOutboundDone &&
              visitedRequiredBodies &&
              hasRescueTargetOnBoard &&
              vessel.soiBodyId === 'earth' &&
              vessel.missionTimeSec > 25 &&
              (vessel.situation === 'landed' || vessel.situation === 'splashed')
            ) {
              hit = true;
            }
          }
          if (hit) anyContractChanged = true;
          const finalDone = obj.completed || hit;
          if (!finalDone) allDone = false;
          return hit ? { ...obj, completed: true } : obj;
        });

        if (allDone) {
          anyContractChanged = true;
          completedRewards.push({
            title: c.titleZh,
            funds: c.rewardFunds,
            sci: c.rewardScience,
            rep: c.rewardReputation,
          });
          return { ...c, objectives: nextObjs, status: 'completed' as const };
        }
        return { ...c, objectives: nextObjs };
      });

      if (anyContractChanged) {
        const nextSave = { ...get().save, contracts: nextContracts };
        persistSave(nextSave);
        set({ save: nextSave });
        for (const rw of completedRewards) {
          audioEngine.playMedalUnlocked();
          addCurrencyDelta({ funds: rw.funds, science: rw.sci, reputation: rw.rep });
          pushToast(`合同完成：${rw.title}！`, 'gold');
        }
      }
    },

    recoverActiveVessel: () => {
      const { save, addCurrencyDelta, pushToast } = get();
      const vessel = save.vessels.find((v) => v.id === save.activeVesselId);
      if (!vessel) return;
      if (
        vessel.soiBodyId !== 'earth' ||
        (vessel.situation !== 'landed' && vessel.situation !== 'splashed' && vessel.situation !== 'prelaunch')
      ) {
        pushToast('只有安全降落或溅落在地球表面的载具才能执行回收', 'warning');
        return;
      }

      // 计算距赤道星港 (0.5 deg) 的圆周弧长距离与回收返还比例 (98% -> 35%)
      const thetaDeg = (((Math.atan2(vessel.y, vessel.x) * 180) / Math.PI) % 360 + 360) % 360;
      let diffDeg = Math.abs(thetaDeg - 0.5);
      if (diffDeg > 180) diffDeg = 360 - diffDeg;
      const distKm = ((diffDeg * Math.PI) / 180) * (EARTH_BODY.radiusM / 1000);
      const recoveryRatio = Math.max(0.35, 0.98 - (diffDeg / 180) * 0.63);

      let rawValue = 0;
      let earnedScience = 0;
      const nextCompletedSci = { ...save.completedScienceKeys };
      const crewIdsOnBoard = new Set<string>();

      for (const p of vessel.parts) {
        const def = PART_CATALOG[p.partId];
        if (!def) continue;
        rawValue += def.resolve(p.variant).cost;
        for (const cid of p.crewIds) crewIdsOnBoard.add(cid);
        for (const rep of p.storedScience) {
          const prev = nextCompletedSci[rep.key] ?? 0;
          if (prev < 1) {
            earnedScience += rep.sciencePoints * (1 - prev);
            nextCompletedSci[rep.key] = 1;
          }
        }
      }

      // 同在地球附近的 EVA 宇航员也一并接回并结算身上携带的样本
      for (const eva of save.evaAstronauts) {
        if (eva.soiBodyId === 'earth') {
          crewIdsOnBoard.add(eva.astronautId);
          for (const rep of eva.carriedScience) {
            const prev = nextCompletedSci[rep.key] ?? 0;
            if (prev < 1) {
              earnedScience += rep.sciencePoints * (1 - prev);
              nextCompletedSci[rep.key] = 1;
            }
          }
        }
      }

      const refundedFunds = Math.round(rawValue * recoveryRatio);
      earnedScience = Number(earnedScience.toFixed(1));

      const recoveredCrewNames: string[] = [];
      const nextAstronauts = save.astronauts.map((a) => {
        if (crewIdsOnBoard.has(a.id) || a.assignedVesselId === vessel.id) {
          recoveredCrewNames.push(a.name);
          const nextXp = a.xp + 10;
          const nextLvl = Math.min(5, Math.floor(nextXp / 15)) as 0 | 1 | 2 | 3 | 4 | 5;
          return {
            ...a,
            status: 'available' as const,
            assignedVesselId: undefined,
            xp: nextXp,
            level: nextLvl,
          };
        }
        return a;
      });

      // 检查是否有受困救援合同乘员随本次任务安全返航地球
      const rescuedContractIds = new Set<string>();
      for (const cid of crewIdsOnBoard) {
        if (cid.startsWith('rescue_')) {
          const matchedContract = save.contracts.find(
            (c) => c.status === 'active' && c.type === 'rescue' && cid.startsWith(`rescue_${c.id}_`)
          );
          if (matchedContract) rescuedContractIds.add(matchedContract.id);
        }
      }

      let rescueBonusFunds = 0;
      let rescueBonusSci = 0;
      let rescueBonusRep = 0;
      const completedSciKeysNow = Object.keys(nextCompletedSci);
      const updatedContractsOnRecovery = save.contracts.map((c) => {
        if (rescuedContractIds.has(c.id)) {
          rescueBonusFunds += c.rewardFunds;
          rescueBonusSci += c.rewardScience;
          rescueBonusRep += c.rewardReputation;
          return {
            ...c,
            status: 'completed' as const,
            objectives: c.objectives.map((o) => ({ ...o, completed: true })),
          };
        }
        // 同步核验因本次回收结算样本（nextCompletedSci）或安全返航（returnHome）而全部达成的进行中合同！
        if (c.status === 'active' && c.type !== 'rescue') {
          const requiredRemoteBodies = Array.from(
            new Set(
              c.objectives
                .map((o) => o.targetBodyId)
                .filter((bid): bid is string => Boolean(bid && bid !== 'earth'))
            )
          );
          const firstPassObjs = c.objectives.map((obj) => {
            if (obj.completed || obj.checkKind === 'returnHome') return obj;
            let hit = false;
            if (obj.checkKind === 'collectScience') {
              hit = completedSciKeysNow.some(
                (k) =>
                  (!obj.targetBodyId || k.includes(`:${obj.targetBodyId}:`)) &&
                  (!obj.targetBiomeId || k.endsWith(`:${obj.targetBiomeId}`))
              );
            }
            return hit ? { ...obj, completed: true } : obj;
          });
          const allOutboundDone = firstPassObjs
            .filter((o) => o.checkKind !== 'returnHome')
            .every((o) => o.completed);
          const visitedRequiredBodies = requiredRemoteBodies.every((bid) =>
            Boolean(vessel.visitedBodies?.includes(bid))
          );

          let allDone = true;
          const nextObjs = firstPassObjs.map((obj) => {
            if (obj.completed) return obj;
            let hit = false;
            if (
              obj.checkKind === 'returnHome' &&
              allOutboundDone &&
              visitedRequiredBodies &&
              vessel.missionTimeSec > 25
            ) {
              hit = true;
            }
            if (!obj.completed && !hit) allDone = false;
            return hit ? { ...obj, completed: true } : obj;
          });
          if (allDone) {
            rescueBonusFunds += c.rewardFunds;
            rescueBonusSci += c.rewardScience;
            rescueBonusRep += c.rewardReputation;
            return { ...c, status: 'completed' as const, objectives: nextObjs };
          }
          return { ...c, objectives: nextObjs };
        }
        return c;
      });

      const nextSave: GameSaveData = {
        ...save,
        contracts: updatedContractsOnRecovery,
        completedScienceKeys: nextCompletedSci,
        astronauts: nextAstronauts,
        vessels: save.vessels.filter((v) => v.id !== vessel.id),
        activeVesselId: null,
        evaAstronauts: save.evaAstronauts.filter((e) => e.soiBodyId !== 'earth'),
        activeEvaId: null,
      };
      persistSave(nextSave);
      set({
        save: nextSave,
        screen: 'spaceCenter',
        recoverySummaryModal: {
          vesselName: vessel.name,
          distanceFromSpaceportKm: Math.round(distKm),
          recoveryRatePercent: Math.round(recoveryRatio * 100),
          refundedFunds: refundedFunds + rescueBonusFunds,
          earnedScience: Number((earnedScience + rescueBonusSci).toFixed(1)),
          recoveredCrewNames,
        },
      });

      if (rescuedContractIds.size > 0) {
        audioEngine.playMedalUnlocked();
        pushToast('太空应急搜救任务圆满成功！获救宇航员已正式加入我局编制！', 'gold');
      }
      addCurrencyDelta({
        funds: refundedFunds + rescueBonusFunds,
        science: earnedScience + rescueBonusSci,
        reputation: 5 + rescueBonusRep,
      });
    },

    dismissRecoveryModal: () => set({ recoverySummaryModal: null }),

    startEvaFromVessel: (partInstanceId) => {
      const { save, pushToast, unlockMedal } = get();
      const vessel = save.vessels.find((v) => v.id === save.activeVesselId);
      if (!vessel) return;

      const cabin = partInstanceId
        ? vessel.parts.find((p) => p.instanceId === partInstanceId && p.crewIds.length > 0)
        : vessel.parts.find((p) => p.crewIds.length > 0);

      if (!cabin || cabin.crewIds.length === 0) {
        pushToast('当前飞船舱内没有可出舱的宇航员', 'warning');
        return;
      }

      const astroId = cabin.crewIds.shift()!;
      const profile = save.astronauts.find((a) => a.id === astroId);
      const theta = Math.atan2(vessel.y, vessel.x);
      const grounded =
        vessel.situation === 'landed' || vessel.situation === 'prelaunch' || vessel.situation === 'splashed';

      const eva: AstronautEVA = {
        id: `eva_${Date.now()}`,
        astronautId: astroId,
        name: profile?.name ?? '星途宇航员',
        role: profile?.role ?? 'pilot',
        soiBodyId: vessel.soiBodyId,
        x: vessel.x + Math.sin(theta) * 2.2,
        y: vessel.y - Math.cos(theta) * 2.2,
        vx: vessel.vx,
        vy: vessel.vy,
        angle: theta - Math.PI / 2,
        facingRight: true,
        jetpackEnabled: !grounded,
        jetpackFuel: 100,
        grounded,
        landedAngleRad: grounded ? theta + 2.5 / Math.max(1000, CELESTIAL_MAP[vessel.soiBodyId].radiusM) : undefined,
        animState: 'float',
        animTime: 0,
        flagsRemaining: 2,
        hasSurfaceExpPack: true,
        carriedScience: [],
      };

      const nextSave: GameSaveData = {
        ...save,
        evaAstronauts: [...save.evaAstronauts, eva],
        activeEvaId: eva.id,
      };
      persistSave(nextSave);
      set({ save: nextSave });
      if (!grounded) unlockMedal('first_eva');
      pushToast(`宇航员 ${eva.name} 已出舱活动 (EVA)！`, 'info');
    },

    boardVesselFromEva: () => {
      const { save, pushToast } = get();
      const eva = save.evaAstronauts.find((e) => e.id === save.activeEvaId);
      if (!eva) return;
      const vessel = save.vessels.find(
        (v) =>
          v.soiBodyId === eva.soiBodyId &&
          Math.hypot(v.x - eva.x, v.y - eva.y) < 35 &&
          v.parts.some((p) => (PART_CATALOG[p.partId]?.capabilities.crewCapacity ?? 0) > p.crewIds.length)
      );
      if (!vessel) {
        pushToast('距离飞船舱门过远（需在 35 m 以内）或舱内座位已满', 'warning');
        return;
      }
      const seatPart = vessel.parts.find(
        (p) => (PART_CATALOG[p.partId]?.capabilities.crewCapacity ?? 0) > p.crewIds.length
      )!;
      seatPart.crewIds.push(eva.astronautId);
      seatPart.storedScience.push(...eva.carriedScience);

      const nextSave: GameSaveData = {
        ...save,
        evaAstronauts: save.evaAstronauts.filter((e) => e.id !== eva.id),
        activeEvaId: null,
        activeVesselId: vessel.id,
      };
      persistSave(nextSave);
      set({ save: nextSave });
      pushToast(`${eva.name} 已安全返回 ${vessel.name} 舱内`, 'success');
    },

    plantFlagOnSurface: (title, plaqueText) => {
      const { save, pushToast, addCurrencyDelta } = get();
      const eva = save.evaAstronauts.find((e) => e.id === save.activeEvaId);
      if (!eva || !eva.grounded) {
        pushToast('只有站在星球表面时才能插旗', 'warning');
        return;
      }
      const body = CELESTIAL_MAP[eva.soiBodyId];
      const theta = eva.landedAngleRad ?? Math.atan2(eva.y, eva.x);
      const elev = sampleTerrainElevationM(body, theta);
      eva.animState = 'plantFlag';
      eva.flagsRemaining = Math.max(0, eva.flagsRemaining - 1);

      const flagObj = {
        id: `flag_${Date.now()}`,
        kind: 'flag' as const,
        bodyId: body.id,
        angleRad: theta,
        elevationM: elev,
        title: title.trim() || `${body.nameZh}着陆纪念旗`,
        plaqueText: plaqueText.trim() || '我们仰望群星，然后踏足其上。',
        plantedBy: eva.name,
        plantedUtSec: save.utSec,
      };

      const nextSave: GameSaveData = {
        ...save,
        surfaceObjects: [...save.surfaceObjects, flagObj],
      };
      persistSave(nextSave);
      set({ save: nextSave });
      audioEngine.playMedalUnlocked();
      addCurrencyDelta({ reputation: 10, science: body.id === 'earth' ? 2 : 18 });
      pushToast(`${eva.name} 在 ${body.nameZh} 插下了「${flagObj.title}」！`, 'gold');
    },

    deploySurfaceExperimentFromEva: () => {
      const { save, pushToast, addCurrencyDelta } = get();
      const eva = save.evaAstronauts.find((e) => e.id === save.activeEvaId);
      if (!eva || !eva.grounded || !eva.hasSurfaceExpPack) return;
      const body = CELESTIAL_MAP[eva.soiBodyId];
      const theta = eva.landedAngleRad ?? Math.atan2(eva.y, eva.x);
      const elev = sampleTerrainElevationM(body, theta);
      eva.hasSurfaceExpPack = false;
      eva.animState = 'deployExp';

      const expObj = {
        id: `exp_${Date.now()}`,
        kind: 'experimentStation' as const,
        bodyId: body.id,
        angleRad: theta + 1.5 / body.radiusM,
        elevationM: elev,
        title: `${body.nameZh}长期地表遥测站`,
        plaqueText: '',
        plantedBy: eva.name,
        plantedUtSec: save.utSec,
      };
      const nextSave: GameSaveData = {
        ...save,
        surfaceObjects: [...save.surfaceObjects, expObj],
      };
      persistSave(nextSave);
      set({ save: nextSave });
      const bonusSci = body.id === 'earth' ? 8 : 35;
      addCurrencyDelta({ science: bonusSci });
      pushToast(`地表科学实验包已展开部署！持续传回 +${bonusSci} 科学点`, 'success');
    },

    sandboxTeleportActiveVessel: (dest) => {
      const { save, pushToast } = get();
      const vessel = save.vessels.find((v) => v.id === save.activeVesselId);
      const egg = dest.eggId ? EASTER_EGGS.find((e) => e.id === dest.eggId) : undefined;
      const body = CELESTIAL_MAP[egg?.bodyId ?? dest.bodyId];
      if (!vessel || !body) return;

      vessel.soiBodyId = body.id;
      vessel.onRails = false;
      vessel.throttle = 0;

      // 辅助：在沙盒观光瞬移至地表地标/彩蛋时，自动将宇宙时间拨至该经度的明媚白昼黄金斜阳时刻（太阳仰角 ~38°）
      const alignDaylightForAngle = (targetAngleRad: number) => {
        let rootPlanet = body;
        while (rootPlanet.parentId && rootPlanet.parentId !== 'sun' && CELESTIAL_MAP[rootPlanet.parentId]) {
          rootPlanet = CELESTIAL_MAP[rootPlanet.parentId];
        }
        const sunBody = CELESTIAL_MAP['sun'];
        if (rootPlanet.parentId === 'sun' && rootPlanet.orbit && sunBody) {
          const desiredSunDir = targetAngleRad - 0.88; // 距天顶 50° -> 太阳仰角 +40° 黄金白昼斜阳
          const desiredPlanetOrbitAngle = desiredSunDir + Math.PI;
          const twoPi = Math.PI * 2;
          const deltaM =
            (((desiredPlanetOrbitAngle -
              rootPlanet.orbit.argOfPeriapsisRad -
              rootPlanet.orbit.meanAnomalyAtEpochRad) %
              twoPi) +
              twoPi) %
            twoPi;
          const n = Math.sqrt(sunBody.mu / Math.pow(rootPlanet.orbit.semiMajorAxisM, 3));
          if (n > 0 && Number.isFinite(deltaM / n)) {
            save.utSec = deltaM / n;
          }
        }
      };

      if (dest.mode === 'easterEgg' && egg) {
        if (egg.surfaceDeg !== undefined) {
          alignDaylightForAngle((egg.surfaceDeg * Math.PI) / 180);
        }
        const pos = getEasterEggPositionInBodyFrame(egg, body, sampleTerrainElevationM, save.utSec);
        if (pos.isOrbital) {
          const r = Math.max(1, Math.hypot(pos.x, pos.y));
          const vCirc = Math.sqrt(body.mu / r);
          const th = pos.angleRad;
          // 停泊在太空彩蛋旁 14m 处并精确匹配开普勒圆轨道速度实现零相对速度伴飞观赏！
          vessel.x = pos.x - Math.sin(th) * 14;
          vessel.y = pos.y + Math.cos(th) * 14;
          vessel.vx = -Math.sin(th) * vCirc;
          vessel.vy = Math.cos(th) * vCirc;
          vessel.angle = th + Math.PI / 2;
          vessel.angularVel = 0;
          vessel.situation = 'orbiting';
          vessel.orbit = stateToOrbit(vessel.x, vessel.y, vessel.vx, vessel.vy, body, save.utSec);
        } else {
          const th = pos.angleRad;
          const elev = sampleTerrainElevationM(body, th);
          // 地表或深海彩蛋：直接贴近彩蛋上方 24m 低速掠过（深海彩蛋潜入海底信标上方 28m！）
          const r = body.radiusM + elev + 26;
          vessel.x = r * Math.cos(th);
          vessel.y = r * Math.sin(th);
          const speed = body.atmosphere ? 18 : 6;
          vessel.vx = -Math.sin(th) * speed;
          vessel.vy = Math.cos(th) * speed;
          vessel.angle = th;
          vessel.angularVel = 0;
          vessel.situation = body.seaLevelM !== null && elev < -50 ? 'splashed' : 'flying';
          vessel.orbit = stateToOrbit(vessel.x, vessel.y, vessel.vx, vessel.vy, body, save.utSec);
        }
        persistSave(save);
        set({ save: { ...save } });
        pushToast(`已抵近秘闻坐标：${egg.nameZh}`, 'gold');
        return;
      }

      if (dest.mode === 'orbit') {
        const atmoH = body.atmosphere?.heightM ?? 0;
        const alt = dest.orbitAltM ?? Math.max(atmoH + 45_000, body.radiusM * 0.22, 30_000);
        const r = body.radiusM + alt;
        const vCirc = Math.sqrt(body.mu / r);
        vessel.x = 0;
        vessel.y = r;
        vessel.vx = -vCirc;
        vessel.vy = 0;
        vessel.angle = Math.PI;
        vessel.angularVel = 0;
        vessel.situation = 'orbiting';
        vessel.orbit = stateToOrbit(vessel.x, vessel.y, vessel.vx, vessel.vy, body, save.utSec);
      } else {
        const deg = dest.angleDeg ?? 0;
        const th = (deg * Math.PI) / 180;
        alignDaylightForAngle(th);
        const elev = sampleTerrainElevationM(body, th);
        const surf = body.seaLevelM !== null ? Math.max(body.seaLevelM, elev) : elev;
        const flyAlt = dest.flyoverAltM ?? 900;
        const r = body.radiusM + surf + flyAlt;
        vessel.x = r * Math.cos(th);
        vessel.y = r * Math.sin(th);
        // 赋予柔和的水平切向滑翔初速以便从容欣赏地形与标题卡
        const speed = body.atmosphere ? 110 : Math.sqrt(body.mu / r) * 0.55;
        vessel.vx = -Math.sin(th) * speed;
        vessel.vy = Math.cos(th) * speed;
        vessel.angle = th + Math.PI / 2;
        vessel.angularVel = 0;
        vessel.situation = 'flying';
        vessel.orbit = stateToOrbit(vessel.x, vessel.y, vessel.vx, vessel.vy, body, save.utSec);
      }

      persistSave(save);
      set({ save: { ...save } });
      pushToast(`已传送至 ${body.nameZh}${dest.mode === 'orbit' ? ' 轨道' : ' 地标低空'}`, 'info');
    },

    setTutorialStep: (step) => {
      if (step === null) {
        const nextSave = { ...get().save, tutorialCompleted: true };
        persistSave(nextSave);
        set({ tutorialActive: false, save: nextSave });
      } else {
        set({ tutorialStep: step });
      }
    },
  };
});
