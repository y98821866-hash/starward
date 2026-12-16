import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlightPartState,
  ResourceType,
  SASMode,
  UI_COLORS,
} from '../types';
import { useGameStore } from '../store/gameStore';
import { PART_CATALOG } from '../data/parts';
import {
  ALL_CELESTIAL_BODIES,
  CELESTIAL_MAP,
  EASTER_EGGS,
  getEasterEggPositionInBodyFrame,
  sampleBiomeAtAngle,
  sampleLandmarkAtAngle,
  sampleTerrainElevationM,
} from '../data/celestials';
import {
  sampleAtmosphere,
  stepFlightWorld,
  triggerNextStage,
  tryDockVessels,
} from '../engine/physics';
import {
  classifyOrbitRegime,
  getCelestialWorldState,
  orbitToState,
  stateToOrbit,
} from '../engine/orbit';
import { ActiveTitleCardState, TitleCardController } from '../engine/titleCards';
import { ActivePlumeAudioInput, audioEngine } from '../engine/audio';
import {
  ParticleSystem,
  computeSkyColors,
  renderEnginePlume,
  renderReentryPlasmaSheath,
  renderStarfield,
  renderTransonicVaporCone,
} from '../renderer/fxRenderer';
import {
  PartRenderDynamicState,
  renderAstronautEVA,
  renderResolvedPart,
} from '../renderer/partRenderer';
import {
  renderCelestialAndTerrain,
  renderForegroundCloudsOverVessel,
  renderOrbitalEasterEggs,
} from '../renderer/terrainRenderer';
import {
  MapCameraState,
  MapRenderInteractiveTargets,
  renderOrbitalMap,
} from '../renderer/mapRenderer';
import {
  formatDistance,
  formatMissionTime,
  formatSpeed,
} from '../utils/format';
import {
  ActionIcon,
  SASModeIcon,
} from './icons/StarwardIcons';
import { ModalDialog, ResourceBarRow } from './ui/Widgets';
import { TitleCardOverlay } from './TitleCardOverlay';
import { AstronautPortraitSvg } from './SpaceCenterView';

const WARP_LEVELS = [1, 2, 5, 10, 50, 1000, 10000] as const;

export const FlightView: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const portraitPaused = useGameStore((s) => s.portraitPaused);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const pushToast = useGameStore((s) => s.pushToast);
  const switchToExistingVessel = useGameStore((s) => s.switchToExistingVessel);
  const recordDiscovery = useGameStore((s) => s.recordDiscovery);
  const runPartScienceExperiment = useGameStore((s) => s.runPartScienceExperiment);
  const evaluateContractsAndMilestonesInFlight = useGameStore(
    (s) => s.evaluateContractsAndMilestonesInFlight
  );
  const recoverActiveVessel = useGameStore((s) => s.recoverActiveVessel);
  const startEvaFromVessel = useGameStore((s) => s.startEvaFromVessel);
  const boardVesselFromEva = useGameStore((s) => s.boardVesselFromEva);
  const plantFlagOnSurface = useGameStore((s) => s.plantFlagOnSurface);
  const deploySurfaceExperimentFromEva = useGameStore(
    (s) => s.deploySurfaceExperimentFromEva
  );
  const sandboxTeleportActiveVessel = useGameStore((s) => s.sandboxTeleportActiveVessel);
  const preLaunchSnapshot = useGameStore((s) => s.preLaunchSnapshot);
  const revertToLaunch = useGameStore((s) => s.revertToLaunch);
  const revertToEditor = useGameStore((s) => s.revertToEditor);
  const acknowledgeVesselDestroyed = useGameStore((s) => s.acknowledgeVesselDestroyed);

  const lang = save.settings.language;

  // 视图与相机状态
  const [mapMode, setMapMode] = useState<boolean>(false);
  const mapModeRef = useRef(mapMode);
  mapModeRef.current = mapMode;

  // P0-1: 默认开启当地天顶朝上 (surfaceUp)，支持一键切换自由轨道惯性视角 (freeOrbit)
  const [cameraMode, setCameraMode] = useState<'surfaceUp' | 'freeOrbit'>('surfaceUp');
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;

  const [paused, setPaused] = useState<boolean>(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [pauseMenuOpen, setPauseMenuOpen] = useState<boolean>(false);

  const [warpIdx, setWarpIdx] = useState<number>(0);
  const warpIdxRef = useRef(warpIdx);
  warpIdxRef.current = warpIdx;

  const [altMode, setAltMode] = useState<'asl' | 'agl'>('asl');
  const [spdMode, setSpdMode] = useState<'surface' | 'orbit'>('surface');
  const [rcsPadOpen, setRcsPadOpen] = useState<boolean>(false);
  const [teleportOpen, setTeleportOpen] = useState<boolean>(false);
  const [tpBodyId, setTpBodyId] = useState<string>('earth');
  const [flagModalOpen, setFlagModalOpen] = useState<boolean>(false);
  const [flagTitle, setFlagTitle] = useState<string>('');
  const [flagPlaque, setFlagPlaque] = useState<string>('');
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);

  // 高频 HUD 刷新快照 (15fps 节流触发 React 文本重绘，Canvas 保持满帧 60fps！)
  const [, setHudTick] = useState<number>(0);
  const [centerTitleCard, setCenterTitleCard] = useState<ActiveTitleCardState | null>(null);
  const [orbitTitleCard, setOrbitTitleCard] = useState<ActiveTitleCardState | null>(null);
  const [masterWarning, setMasterWarning] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const flightZoomRef = useRef<number>(18); // pxPerMeter
  const defaultFlightZoomRef = useRef<number>(18);
  const lastAutoZoomVesselIdRef = useRef<string | null>(null);
  const lastKnownFocusRef = useRef<{
    vesselName: string;
    soiBodyId: string;
    x: number;
    y: number;
    missionTimeSec: number;
  } | null>(null);
  // P1-7: 实景单指拖拽临时视角偏移 (px)，松手后 2s 平滑指数回中
  const flightPanPxRef = useRef<{ x: number; y: number; releaseMs: number; dragging: boolean }>({
    x: 0,
    y: 0,
    releaseMs: 0,
    dragging: false,
  });
  const lastTapRef = useRef<{ timeMs: number; x: number; y: number }>({
    timeMs: 0,
    x: 0,
    y: 0,
  });

  const mapCamRef = useRef<MapCameraState>({
    focusBodyId: null,
    panX: 0,
    panY: 0,
    pxPerMeter: 0.00018,
  });
  const mapTargetsRef = useRef<MapRenderInteractiveTargets>({
    bodyHits: [],
    vesselHits: [],
    maneuverHandles: [],
    activeOrbitScreenPolyline: [],
  });

  const particleSysRef = useRef<ParticleSystem>(new ParticleSystem());
  const titleCtrlRef = useRef<TitleCardController>(new TitleCardController());
  const screenShakeRef = useRef<number>(0);
  const prevOrbitRegimeRef = useRef<string>('');
  const prevAboveKarmanRef = useRef<boolean>(false);
  const prevSpecialZoneRef = useRef<string>('');

  // 实时操控输入缓存（同时合并键盘与 iPad 触控虚拟按钮）
  const controlsRef = useRef<{
    steerLeft: boolean;
    steerRight: boolean;
    throttleUp: boolean;
    throttleDown: boolean;
    rcsFwd: number;
    rcsRight: number;
    evaJump: boolean;
  }>({
    steerLeft: false,
    steerRight: false,
    throttleUp: false,
    throttleDown: false,
    rcsFwd: 0,
    rcsRight: 0,
    evaJump: false,
  });

  // 分级防连击节流时间戳 (ms) & 指针按下已处理标记（防止慢按 >220ms 松手时合成 click 连发第二级！）
  const lastStageExecMsRef = useRef<number>(0);
  const stagePointerHandledRef = useRef<boolean>(false);

  // 触控与地图机动节点拖拽状态
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    draggingManeuver: {
      handle: 'prograde' | 'retrograde' | 'radialOut' | 'radialIn' | 'center';
      ux: number;
      uy: number;
    } | null;
    lastX: number;
    lastY: number;
    pinchDist: number;
    moved: boolean;
  }>({
    draggingManeuver: null,
    lastX: 0,
    lastY: 0,
    pinchDist: 0,
    moved: false,
  });

  // 严禁在主船坠毁时静默回退到残骸 debris，以便准确触发坠毁结算与回退弹窗
  const activeVessel =
    save.vessels.find((v) => v.id === save.activeVesselId) ?? null;
  const activeEva = save.evaAstronauts.find((e) => e.id === save.activeEvaId) ?? null;
  const isVesselDestroyed = Boolean(save.activeVesselId && !activeVessel && !activeEva);

  // 新载具上台时根据整船包络尺寸自适应初始相机缩放，确保 30m+ 巨型火箭完整入屏
  useEffect(() => {
    if (!activeVessel) return;
    if (lastAutoZoomVesselIdRef.current === activeVessel.id) return;
    lastAutoZoomVesselIdRef.current = activeVessel.id;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of activeVessel.parts) {
      const def = PART_CATALOG[p.partId];
      if (!def) continue;
      const geo = def.resolve(p.variant);
      minX = Math.min(minX, p.localX - geo.width * 0.5);
      maxX = Math.max(maxX, p.localX + geo.width * 0.5);
      minY = Math.min(minY, p.localY - geo.height * 0.5);
      maxY = Math.max(maxY, p.localY + geo.height * 0.5);
    }
    const maxDimM = Number.isFinite(minX)
      ? Math.max(9, maxX - minX, maxY - minY)
      : 10;
    const minScreen = Math.max(420, Math.min(window.innerWidth || 1024, window.innerHeight || 768));
    const idealZoom = Math.max(3.6, Math.min(18, (minScreen * 0.54) / maxDimM));
    defaultFlightZoomRef.current = idealZoom;
    flightZoomRef.current = idealZoom;
    flightPanPxRef.current.x = 0;
    flightPanPxRef.current.y = 0;
  }, [activeVessel]);

  // 切入轨道地图时自动聚焦母星并根据当前轨道远拱点自适应缩放视野
  const toggleMapModeWithAutoFit = () => {
    setMapMode((prev) => {
      const next = !prev;
      if (next) {
        const st = useGameStore.getState();
        const curV = st.save.vessels.find((v) => v.id === st.save.activeVesselId) ?? null;
        const curE = st.save.evaAstronauts.find((e) => e.id === st.save.activeEvaId) ?? null;
        const focus = curE ?? curV;
        const body = focus ? CELESTIAL_MAP[focus.soiBodyId] : CELESTIAL_MAP.earth;
        if (body) {
          mapCamRef.current.focusBodyId = body.id;
          mapCamRef.current.panX = 0;
          mapCamRef.current.panY = 0;
          const rNow = focus ? Math.max(body.radiusM, Math.hypot(focus.x, focus.y)) : body.radiusM * 1.2;
          let apoR = rNow * 1.35;
          if (curV) {
            const orb =
              curV.orbit ??
              stateToOrbit(curV.x, curV.y, curV.vx, curV.vy, body, st.save.utSec);
            if (orb.eccentricity < 1 && Number.isFinite(orb.apoapsisAltM)) {
              apoR = Math.max(rNow, body.radiusM + Math.max(0, orb.apoapsisAltM));
            } else {
              apoR = Math.max(rNow * 1.8, body.radiusM * 2.4);
            }
          }
          const spanM = Math.max(
            body.radiusM * 3.3,
            Math.min(
              Number.isFinite(body.soiRadiusM) ? body.soiRadiusM * 2.1 : apoR * 3,
              apoR * 2.65
            )
          );
          const minScreen = Math.max(
            360,
            Math.min(window.innerWidth || 1024, window.innerHeight || 768)
          );
          mapCamRef.current.pxPerMeter = Math.max(1e-10, Math.min(0.05, minScreen / spanM));
        }
      }
      return next;
    });
  };

  // 原地重新发射 (Revert to Launch) 时彻底清理上一局残留的爆炸粒子、标题卡冷却、主告警与视角偏移
  const resetFlightTransientUiState = () => {
    particleSysRef.current = new ParticleSystem();
    titleCtrlRef.current.reset();
    setCenterTitleCard(null);
    setOrbitTitleCard(null);
    prevOrbitRegimeRef.current = '';
    prevAboveKarmanRef.current = false;
    prevSpecialZoneRef.current = '';
    setSelectedPartId(null);
    setMasterWarning(null);
    screenShakeRef.current = 0;
    flightPanPxRef.current = { x: 0, y: 0, releaseMs: 0, dragging: false };
    lastAutoZoomVesselIdRef.current = null;
    setPauseMenuOpen(false);
    setPaused(false);
    setWarpIdx(0);
    setMapMode(false);
  };

  // 按住式触控方向按钮统一绑定指针捕获与失焦复位，彻底杜绝手指滑出按钮后卡死旋转
  const bindHoldControl = (setFlag: (active: boolean) => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic pointer events
      }
      setFlag(true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      setFlag(false);
    },
    onPointerCancel: () => setFlag(false),
    onLostPointerCapture: () => setFlag(false),
    onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        setFlag(false);
      }
    },
  });

  // 执行下一分级点火/分离（触屏与鼠标统一一点即发 + 220ms 防抖 + 测试合同精准上报）
  const executeStage = () => {
    const nowMs = performance.now();
    if (nowMs - lastStageExecMsRef.current < 220) return;
    lastStageExecMsRef.current = nowMs;

    const st = useGameStore.getState();
    const vessel = st.save.vessels.find((v) => v.id === st.save.activeVesselId);
    if (!vessel) return;
    const body = CELESTIAL_MAP[vessel.soiBodyId];
    if (!body) return;

    const partIdBeforeMap = new Map(vessel.parts.map((p) => [p.instanceId, p.partId]));
    const plannedStageGroup = vessel.stages[vessel.currentStageCursor] ?? [];

    const atmo = sampleAtmosphere(body, vessel.altitudeSeaLevelM);
    const inVac = atmo.pressureAtm < 0.01;
    if (vessel.situation === 'prelaunch' && vessel.throttle < 0.05) {
      vessel.throttle = 1.0;
    }

    const res = triggerNextStage(
      vessel,
      st.save.vessels,
      PART_CATALOG,
      body,
      st.save.utSec
    );

    // 汇总本级实际激活或分离的所有零件目录 ID，通知生涯测试合同判定（含分离器/整流罩/降落伞/引擎）
    const activatedPartIdSet = new Set<string>();
    for (const instId of plannedStageGroup) {
      const pid = partIdBeforeMap.get(instId);
      if (pid) activatedPartIdSet.add(pid);
    }
    for (const instId of [
      ...res.activatedEngines,
      ...res.jettisonedFairings,
      ...res.armedChutes,
    ]) {
      const pid = partIdBeforeMap.get(instId);
      if (pid) activatedPartIdSet.add(pid);
    }
    for (const sv of res.separatedVessels) {
      for (const sp of sv.parts) {
        if ((PART_CATALOG[sp.partId]?.capabilities.decoupleForceKN ?? 0) > 0) {
          activatedPartIdSet.add(sp.partId);
        }
      }
    }
    if (activatedPartIdSet.size > 0) {
      st.notifyStagePartsActivatedInFlight(Array.from(activatedPartIdSet), vessel);
    }

    if (res.separatedVessels.length > 0 || res.releasedClamps) {
      audioEngine.playStageSeparation();
      particleSysRef.current.emitStageSeparation(
        vessel.x,
        vessel.y,
        vessel.vx,
        vessel.vy,
        inVac
      );
      screenShakeRef.current = Math.max(screenShakeRef.current, 0.35);
    }
    if (res.jettisonedFairings.length > 0) {
      audioEngine.playFairingJettison();
    }
    if (res.armedChutes.length > 0) {
      audioEngine.playParachuteDeploy();
    }
    if (res.activatedEngines.length > 0 && res.separatedVessels.length === 0) {
      audioEngine.playStageSeparation();
      screenShakeRef.current = Math.max(screenShakeRef.current, 0.25);
    }

    st.saveNow();
    setHudTick((t) => t + 1);
  };

  // 键盘飞行控制绑定（09 文档第 8 节完整键位）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        (document.activeElement.tagName === 'INPUT' ||
          document.activeElement.tagName === 'TEXTAREA')
      ) {
        return;
      }

      const st = useGameStore.getState();
      if (st.portraitPaused) return;
      const vessel = st.save.vessels.find((v) => v.id === st.save.activeVesselId);

      switch (e.code) {
        case 'KeyA':
        case 'ArrowLeft':
          controlsRef.current.steerLeft = true;
          break;
        case 'KeyD':
        case 'ArrowRight':
          controlsRef.current.steerRight = true;
          break;
        case 'KeyW':
        case 'ArrowUp':
          controlsRef.current.evaJump = true;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          controlsRef.current.throttleUp = true;
          break;
        case 'ControlLeft':
        case 'ControlRight':
          controlsRef.current.throttleDown = true;
          break;
        case 'KeyZ':
          if (vessel) {
            vessel.throttle = 1;
            setHudTick((t) => t + 1);
          }
          break;
        case 'KeyX':
          if (vessel) {
            vessel.throttle = 0;
            setHudTick((t) => t + 1);
          }
          break;
        case 'KeyV':
          audioEngine.playUiClick();
          setCameraMode((cm) => (cm === 'surfaceUp' ? 'freeOrbit' : 'surfaceUp'));
          break;
        case 'Space':
          e.preventDefault();
          if (!e.repeat) {
            if (st.save.activeEvaId) {
              controlsRef.current.evaJump = true;
            } else {
              executeStage();
            }
          }
          break;
        case 'KeyM':
          audioEngine.playUiClick();
          toggleMapModeWithAutoFit();
          break;
        case 'KeyT':
          if (vessel) {
            audioEngine.playUiClick();
            if (vessel.sasMode === 'off') {
              vessel.sasTargetAngle = vessel.angle;
              vessel.sasMode = 'stability';
            } else {
              vessel.sasMode = 'off';
            }
            setHudTick((t) => t + 1);
          }
          break;
        case 'KeyR':
          if (st.save.activeEvaId) {
            const eva = st.save.evaAstronauts.find((x) => x.id === st.save.activeEvaId);
            if (eva) eva.jetpackEnabled = !eva.jetpackEnabled;
          } else if (vessel) {
            audioEngine.playUiClick();
            vessel.rcsEnabled = !vessel.rcsEnabled;
          }
          setHudTick((t) => t + 1);
          break;
        case 'KeyG':
          if (vessel) {
            audioEngine.playUiClick();
            vessel.gearDeployed = !vessel.gearDeployed;
            for (const p of vessel.parts) {
              const d = PART_CATALOG[p.partId];
              if (d?.capabilities.landingGear) p.deployed = vessel.gearDeployed;
            }
            setHudTick((t) => t + 1);
          }
          break;
        case 'KeyU':
          if (vessel) {
            audioEngine.playUiClick();
            vessel.lightsEnabled = !vessel.lightsEnabled;
            setHudTick((t) => t + 1);
          }
          break;
        case 'KeyB':
          if (vessel) {
            audioEngine.playUiClick();
            vessel.brakesEnabled = !vessel.brakesEnabled;
            for (const p of vessel.parts) {
              if (PART_CATALOG[p.partId]?.capabilities.isAirbrake) {
                p.deployed = vessel.brakesEnabled;
              }
            }
            setHudTick((t) => t + 1);
          }
          break;
        case 'KeyH':
          controlsRef.current.rcsFwd = 1;
          break;
        case 'KeyN':
          controlsRef.current.rcsFwd = -1;
          break;
        case 'KeyJ':
          controlsRef.current.rcsRight = -1;
          break;
        case 'KeyL':
          controlsRef.current.rcsRight = 1;
          break;
        case 'Period':
          setWarpIdx((idx) => Math.min(WARP_LEVELS.length - 1, idx + 1));
          break;
        case 'Comma':
          setWarpIdx((idx) => Math.max(0, idx - 1));
          break;
        case 'Escape':
          setPaused((p) => {
            const next = !p;
            setPauseMenuOpen(next);
            return next;
          });
          break;
      }
    };

    const resetAllControls = () => {
      controlsRef.current.steerLeft = false;
      controlsRef.current.steerRight = false;
      controlsRef.current.throttleUp = false;
      controlsRef.current.throttleDown = false;
      controlsRef.current.rcsFwd = 0;
      controlsRef.current.rcsRight = 0;
      controlsRef.current.evaJump = false;
    };

    const onVisibilityOrHide = () => {
      resetAllControls();
      useGameStore.getState().saveNow();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyA':
        case 'ArrowLeft':
          controlsRef.current.steerLeft = false;
          break;
        case 'KeyD':
        case 'ArrowRight':
          controlsRef.current.steerRight = false;
          break;
        case 'KeyW':
        case 'ArrowUp':
        case 'Space':
          controlsRef.current.evaJump = false;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          controlsRef.current.throttleUp = false;
          break;
        case 'ControlLeft':
        case 'ControlRight':
          controlsRef.current.throttleDown = false;
          break;
        case 'KeyH':
        case 'KeyN':
          controlsRef.current.rcsFwd = 0;
          break;
        case 'KeyJ':
        case 'KeyL':
          controlsRef.current.rcsRight = 0;
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', resetAllControls);
    window.addEventListener('pagehide', onVisibilityOrHide);
    document.addEventListener('visibilitychange', onVisibilityOrHide);
    return () => {
      resetAllControls();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', resetAllControls);
      window.removeEventListener('pagehide', onVisibilityOrHide);
      document.removeEventListener('visibilitychange', onVisibilityOrHide);
      audioEngine.stopEngineLoop();
    };
  }, []);

  // 主 60fps 模拟 + 矢量渲染循环
  useEffect(() => {
    let rafId = 0;
    let lastPerf = performance.now();
    let hudTimer = 0;
    let contractEvalTimer = 0;
    let autoSaveTimer = 0;

    const terrainApi = {
      sampleElevationM: sampleTerrainElevationM,
      sampleBiome: sampleBiomeAtAngle,
      sampleLandmark: sampleLandmarkAtAngle,
    };

    const loop = (nowMs: number) => {
      const dtReal = Math.min(0.05, Math.max(0.001, (nowMs - lastPerf) / 1000));
      lastPerf = nowMs;
      const nowRealSec = nowMs / 1000;

      const store = useGameStore.getState();
      const curSave = store.save;
      const isSimPaused = pausedRef.current || store.portraitPaused;
      const quality = curSave.settings.quality;
      particleSysRef.current.setBudget(
        quality === 'high' ? 2600 : quality === 'medium' ? 1400 : 600
      );
      titleCtrlRef.current.setDurationScale(curSave.settings.titleCardDurationScale);

      // P1-7: 实景单指拖拽临时平移松手后 2 秒平滑指数回中
      const panState = flightPanPxRef.current;
      if (!panState.dragging && (Math.abs(panState.x) > 0.4 || Math.abs(panState.y) > 0.4)) {
        const elapsedSinceRelease = (nowMs - panState.releaseMs) / 1000;
        if (elapsedSinceRelease > 0.45) {
          const decay = Math.exp(-dtReal * 3.2);
          panState.x *= decay;
          panState.y *= decay;
          if (Math.hypot(panState.x, panState.y) < 0.5) {
            panState.x = 0;
            panState.y = 0;
          }
        }
      }

      const vessel =
        curSave.vessels.find((v) => v.id === curSave.activeVesselId) ?? null;
      const eva =
        curSave.evaAstronauts.find((e) => e.id === curSave.activeEvaId) ?? null;

      if (vessel) {
        lastKnownFocusRef.current = {
          vesselName: vessel.name,
          soiBodyId: vessel.soiBodyId,
          x: vessel.x,
          y: vessel.y,
          missionTimeSec: vessel.missionTimeSec,
        };
      } else if (eva) {
        lastKnownFocusRef.current = {
          vesselName: eva.name,
          soiBodyId: eva.soiBodyId,
          x: eva.x,
          y: eva.y,
          missionTimeSec: curSave.utSec,
        };
      }

      // 节流阀渐进推拉
      if (vessel && !isSimPaused) {
        if (controlsRef.current.throttleUp) {
          vessel.throttle = Math.min(1, vessel.throttle + dtReal * 0.65);
        }
        if (controlsRef.current.throttleDown) {
          vessel.throttle = Math.max(0, vessel.throttle - dtReal * 0.65);
        }
      }

      // 计算有效时间加速倍率（大气内、无大气天体最高山峰安全高度以下或点火时自动保护限制在 <= 5x）
      let requestedWarp = WARP_LEVELS[warpIdxRef.current] ?? 1;
      if (vessel) {
        const body = CELESTIAL_MAP[vessel.soiBodyId];
        const atmoTop = body?.atmosphere?.heightM ?? 0;
        let peakTerrainM = 0;
        if (body && atmoTop <= 0) {
          for (const bm of body.biomes) {
            if (bm.maxElevationM > peakTerrainM) peakTerrainM = bm.maxElevationM;
          }
          for (const lm of body.landmarks) {
            if (!lm.silhouettePoints) continue;
            for (const sp of lm.silhouettePoints) {
              if (sp.elevationM > peakTerrainM) peakTerrainM = sp.elevationM;
            }
          }
        }
        const safeLowSeaAltM = body
          ? Math.max(peakTerrainM + 3_000, body.radiusM * 0.02, 8_000)
          : 8_000;
        const tooLowAirless =
          atmoTop <= 0 &&
          vessel.situation !== 'landed' &&
          vessel.situation !== 'splashed' &&
          vessel.situation !== 'prelaunch' &&
          vessel.altitudeSeaLevelM < safeLowSeaAltM;
        const thrusting =
          vessel.throttle > 0.01 && vessel.parts.some((p) => p.engineActive);
        if (
          requestedWarp > 5 &&
          (thrusting || (atmoTop > 0 && vessel.altitudeSeaLevelM < atmoTop + 300) || tooLowAirless)
        ) {
          requestedWarp = 2;
          if (warpIdxRef.current > 1) setWarpIdx(1);
        }
      }

      const steerInput =
        (controlsRef.current.steerLeft ? 1 : 0) -
        (controlsRef.current.steerRight ? 1 : 0);

      // 1. 物理与轨道步进
      if (!isSimPaused && (vessel || eva)) {
        const dtSim = dtReal * requestedWarp;
        curSave.utSec += dtSim;

        const stepOut = stepFlightWorld({
          vessels: curSave.vessels,
          activeVesselId: eva ? null : vessel?.id ?? null,
          evaList: curSave.evaAstronauts,
          activeEvaId: eva?.id ?? null,
          partCatalog: PART_CATALOG,
          bodyMap: CELESTIAL_MAP,
          sampleElevationFn: sampleTerrainElevationM,
          dtSec: dtSim,
          timeWarp: requestedWarp,
          utSec: curSave.utSec,
          steerInput,
          rcsForwardInput: eva
            ? controlsRef.current.evaJump
              ? 1
              : controlsRef.current.rcsFwd
            : controlsRef.current.rcsFwd,
          rcsRightInput: controlsRef.current.rcsRight,
          wheelDriveInput: -steerInput,
        });

        // 尝试磁吸交会对接或天钩机械抓爪捕获
        if (vessel && curSave.vessels.length > 1 && requestedWarp <= 2) {
          const body = CELESTIAL_MAP[vessel.soiBodyId];
          if (body && tryDockVessels(curSave.vessels, vessel.id, PART_CATALOG, body, curSave.utSec)) {
            audioEngine.playDockingLock();
            store.unlockMedal('first_docking');
            store.pushToast(
              lang === 'zh' ? '轨道交会对接锁定成功！' : 'Orbital Docking Complete!',
              'gold'
            );
          }
        }

        // 爆炸粒子与震动
        for (const exp of stepOut.explosions) {
          audioEngine.playExplosion(exp.inVacuum);
          particleSysRef.current.emitExplosion({
            worldX: exp.worldX,
            worldY: exp.worldY,
            baseVx: vessel?.vx ?? 0,
            baseVy: vessel?.vy ?? 0,
            partSizeM: 2.2,
            partColors: ['#f2f2f2', '#d7d7d7', '#b3b3b3'],
            inVacuum: exp.inVacuum,
          });
          screenShakeRef.current = Math.min(1.2, screenShakeRef.current + 0.75);
        }

        // T1 进入天体引力范围标题卡
        for (const sc of stepOut.soiChanges) {
          if (sc.vesselId === vessel?.id) {
            const toBody = CELESTIAL_MAP[sc.toBodyId];
            if (toBody && curSave.settings.titleCardsEnabled) {
              const ok = titleCtrlRef.current.pushCelestialSoiCard({
                nowRealSec,
                timeWarp: requestedWarp,
                bodyId: toBody.id,
                nameZh: toBody.nameZh,
                nameEn: toBody.nameEn,
                themeColor: toBody.themeColor,
                radiusKm: toBody.radiusM / 1000,
                gravityMS2: toBody.surfaceGravityMS2,
              });
              if (ok) audioEngine.playTitleCardChime('T1', false);
            }
          }
        }

        // T3 着陆 / 溅落标题卡
        for (const td of stepOut.touchdowns) {
          if (td.vesselId === vessel?.id && vessel) {
            const b = CELESTIAL_MAP[td.bodyId];
            if (b) {
              const bm = sampleBiomeAtAngle(b, td.angleRad);
              const lm = sampleLandmarkAtAngle(b, td.angleRad);
              const upX = Math.cos(td.angleRad);
              const upY = Math.sin(td.angleRad);
              if (td.splashed) {
                particleSysRef.current.emitSplashdown(vessel.x, vessel.y, upX, upY);
              } else {
                particleSysRef.current.emitSurfaceDust({
                  worldX: vessel.x,
                  worldY: vessel.y,
                  upX,
                  upY,
                  surfaceColor: bm.surfacePalette.base,
                  inVacuum: !b.atmosphere,
                  intensity: Math.min(1, td.speedMS / 6),
                  dt: 0.12,
                });
              }
              if (curSave.settings.titleCardsEnabled && td.speedMS > 0.6) {
                const ok = titleCtrlRef.current.pushTouchdownCard({
                  nowRealSec,
                  splashed: td.splashed,
                  regionNameZh: bm.nameZh,
                  regionNameEn: bm.nameEn,
                  category: bm.category,
                  touchdownSpeedMS: td.speedMS,
                  nearestLandmarkNoteZh: lm ? `邻近${lm.nameZh}` : undefined,
                  nearestLandmarkNoteEn: lm ? `Near ${lm.nameEn}` : undefined,
                });
                if (ok) audioEngine.playTitleCardChime('T3', false);
              }
            }
          }
        }

        // 发射发动机尾烟、低温结霜白雾与着陆反推扬尘
        if (vessel) {
          const body = CELESTIAL_MAP[vessel.soiBodyId];
          if (body) {
            const r = Math.max(1, Math.hypot(vessel.x, vessel.y));
            const upX = vessel.x / r;
            const upY = vessel.y / r;
            const gMag = body.mu / (r * r);
            const atmo = sampleAtmosphere(body, vessel.altitudeSeaLevelM);
            const hasAtmo = Boolean(body.atmosphere && atmo.pressureAtm > 1e-4);
            const vesselThetaRad = Math.atan2(vessel.y, vessel.x);
            const elevBelowVessel = sampleTerrainElevationM(body, vesselThetaRad);
            const surfBelowVessel =
              body.seaLevelM !== null
                ? Math.max(body.seaLevelM, elevBelowVessel)
                : elevBelowVessel;
            const groundRadiusM = body.radiusM + surfBelowVessel;

            const fwdX = Math.cos(vessel.angle);
            const fwdY = Math.sin(vessel.angle);
            const rightX = Math.sin(vessel.angle);
            const rightY = -Math.cos(vessel.angle);

            const activePlumesAudio: ActivePlumeAudioInput[] = [];
            let totalActiveNozzles = 0;
            for (const p of vessel.parts) {
              const d = PART_CATALOG[p.partId];
              const g = d?.resolve(p.variant);
              if (g?.engine && p.engineActive && p.currentThrottle > 0.01) {
                const nCount =
                  g.engine.nozzleOffsetsXM && g.engine.nozzleOffsetsXM.length > 0
                    ? g.engine.nozzleOffsetsXM.length
                    : 1;
                totalActiveNozzles += nCount;
              }
            }
            const nozzleShare =
              totalActiveNozzles > 1 ? 1 / Math.pow(totalActiveNozzles, 0.55) : 1;
            let maxActiveThrottle = 0;

            for (const p of vessel.parts) {
              const def = PART_CATALOG[p.partId];
              if (!def) continue;
              const geo = def.resolve(p.variant);
              const pwX = vessel.x + rightX * p.localX + fwdX * p.localY;
              const pwY = vessel.y + rightY * p.localX + fwdY * p.localY;

              // 台上待发低温白雾或刚升空冰屑飘落
              if (p.frostLevel > 0.15 && vessel.altitudeTerrainM < 450 && requestedWarp === 1) {
                particleSysRef.current.emitCryoMistOrFrost(
                  pwX,
                  pwY,
                  -upX,
                  -upY,
                  vessel.situation === 'flying',
                  dtReal,
                  vessel.situation === 'flying' ? vessel.vx : 0,
                  vessel.situation === 'flying' ? vessel.vy : 0
                );
              }

              if (geo.engine && p.engineActive && p.currentThrottle > 0.01) {
                maxActiveThrottle = Math.max(maxActiveThrottle, p.currentThrottle);
                const plumeType =
                  p.variant.dualMode === 'closedCycle' && geo.engine.dualModeClosed
                    ? geo.engine.dualModeClosed.plumeType
                    : geo.engine.plumeType;
                activePlumesAudio.push({
                  type: plumeType,
                  thrustRatio: p.currentThrottle,
                });

                if (requestedWarp <= 5) {
                  const offsets =
                    geo.engine.nozzleOffsetsXM && geo.engine.nozzleOffsetsXM.length > 0
                      ? geo.engine.nozzleOffsetsXM
                      : [0];
                  const subExitDiam =
                    geo.engine.nozzleExitDiameterM / Math.sqrt(offsets.length);
                  const cLoc = Math.cos(p.localRotation);
                  const sLoc = Math.sin(p.localRotation);
                  const jetWorldAngle =
                    vessel.angle + p.localRotation + p.gimbalAngleRad;
                  const jetDirX = -Math.cos(jetWorldAngle);
                  const jetDirY = -Math.sin(jetWorldAngle);

                  for (const ox of offsets) {
                    const mx = p.mirrored ? -ox : ox;
                    const nozLocalX =
                      p.localX + mx * cLoc - geo.engine.nozzleOffsetYM * sLoc;
                    const nozLocalY =
                      p.localY + mx * sLoc + geo.engine.nozzleOffsetYM * cLoc;
                    const nozWorldX =
                      vessel.x + rightX * nozLocalX + fwdX * nozLocalY;
                    const nozWorldY =
                      vessel.y + rightY * nozLocalX + fwdY * nozLocalY;
                    const nozGroundAltM = Math.max(
                      0,
                      Math.hypot(nozWorldX, nozWorldY) - groundRadiusM
                    );

                    particleSysRef.current.emitEngineExhaust({
                      worldX: nozWorldX,
                      worldY: nozWorldY,
                      dirX: jetDirX,
                      dirY: jetDirY,
                      vesselVx: vessel.vx,
                      vesselVy: vessel.vy,
                      atmoVx: 0,
                      atmoVy: 0,
                      plumeType,
                      exitDiameterM: subExitDiam,
                      throttle: p.currentThrottle,
                      altitudeM: vessel.altitudeSeaLevelM,
                      nozzleGroundAltM: nozGroundAltM,
                      groundRadiusM,
                      nozzleShare,
                      hasAtmosphere: hasAtmo,
                      isOnPad: nozGroundAltM < 16,
                      dt: dtReal,
                    });
                  }
                }
              }
            }

            // 野外自然地形低空反推着陆扬尘（混凝土发射台起飞不喷泥土颗粒，仅下降着陆或远离星港野外低空悬停触发）
            const vesselDeg = (((vesselThetaRad * 180) / Math.PI) % 360 + 360) % 360;
            const onConcreteSpaceportPad =
              body.id === 'earth' && vesselDeg >= 0.05 && vesselDeg <= 0.95 && vessel.verticalSpeedMS >= -0.4;
            const overLiquidOcean =
              body.seaLevelM !== null && elevBelowVessel < body.seaLevelM - 0.5;
            if (
              maxActiveThrottle > 0.05 &&
              requestedWarp <= 5 &&
              !onConcreteSpaceportPad &&
              !overLiquidOcean &&
              vessel.altitudeTerrainM < 22 &&
              vessel.altitudeTerrainM > 0.15
            ) {
              const bm = sampleBiomeAtAngle(body, vesselThetaRad);
              particleSysRef.current.emitSurfaceDust({
                worldX: upX * (groundRadiusM + 0.35),
                worldY: upY * (groundRadiusM + 0.35),
                upX,
                upY,
                surfaceColor: bm.surfacePalette.base,
                inVacuum: !hasAtmo,
                intensity: maxActiveThrottle * (1 - vessel.altitudeTerrainM / 22),
                dt: dtReal,
                baseVx: 0,
                baseVy: 0,
              });
            }

            particleSysRef.current.step(
              dtReal,
              -upX * gMag,
              -upY * gMag,
              hasAtmo,
              0,
              0,
              groundRadiusM
            );

            // P2-4: 在轨高倍时间加速 (onRails 或 >5x) 时平滑停止发动机推进循环声，杜绝残留噪音
            if (vessel.onRails || requestedWarp > 5) {
              audioEngine.stopEngineLoop();
            } else {
              const atmoTop = body.atmosphere?.heightM ?? 0;
              const inSpaceRatio =
                atmoTop > 0 ? Math.max(0, Math.min(1, vessel.altitudeSeaLevelM / atmoTop)) : 1;
              audioEngine.updateEngineLoop({
                activePlumes: activePlumesAudio,
                atmPressureAtm: atmo.pressureAtm,
                mach: vessel.machNumber,
                reentryHeat: vessel.heatingIntensity,
                inSpaceRatio,
              });
            }

            // 2. 评估 T2 轨道卡、T3 地貌卡、T4 知名地标卡与 8 大隐藏彩蛋！
            const focusX = eva ? eva.x : vessel.x;
            const focusY = eva ? eva.y : vessel.y;
            const focusR = Math.max(1, Math.hypot(focusX, focusY));
            const focusTheta = Math.atan2(focusY, focusX);
            const focusDeg = (((focusTheta * 180) / Math.PI) % 360 + 360) % 360;
            const focusAlt = eva ? focusR - body.radiusM : vessel.altitudeSeaLevelM;
            const atmoTop = body.atmosphere?.heightM ?? 0;

            if (curSave.settings.titleCardsEnabled) {
              // 2.1 卡门线 / 太空边界突破胶囊卡
              const aboveSpace = atmoTop > 0 && vessel.altitudeSeaLevelM >= atmoTop;
              if (aboveSpace && !prevAboveKarmanRef.current && vessel.missionTimeSec > 3) {
                const ok = titleCtrlRef.current.pushOrbitEvent({
                  nowRealSec,
                  timeWarp: requestedWarp,
                  key: `karman:${body.id}`,
                  titleZh: `跨越 ${body.nameZh} 太空边界`,
                  titleEn: `ENTERED ${body.nameEn.toUpperCase()} SPACE`,
                  infoLineZh: `突破大气层顶 ${formatDistance(atmoTop)} · 进入深空真空`,
                  infoLineEn: `Above ${formatDistance(atmoTop)} atmosphere boundary`,
                  statusKind: 'milestone',
                });
                if (ok) audioEngine.playTitleCardChime('T2', false);
              }
              prevAboveKarmanRef.current = aboveSpace;

              // 2.1b P0-4: 穿越行星光环带（如土星 A/B/C 三环与卡西尼环缝）或深入太阳日冕高温辐射层 T2 胶囊卡
              let specialZoneKey = '';
              if (body.rings) {
                const rRatio = focusR / body.radiusM;
                if (
                  rRatio >= body.rings.innerRadiusRatio * 0.98 &&
                  rRatio <= body.rings.outerRadiusRatio * 1.02
                ) {
                  const inCassini =
                    body.rings.cassiniDivisionRatio &&
                    rRatio >= body.rings.cassiniDivisionRatio[0] &&
                    rRatio <= body.rings.cassiniDivisionRatio[1];
                  specialZoneKey = inCassini
                    ? `ring_cassini:${body.id}`
                    : `ring_plane:${body.id}`;
                  if (specialZoneKey !== prevSpecialZoneRef.current) {
                    const ok = titleCtrlRef.current.pushOrbitEvent({
                      nowRealSec,
                      timeWarp: requestedWarp,
                      key: specialZoneKey,
                      titleZh: inCassini
                        ? `穿越 ${body.nameZh}光环 · 卡西尼环缝`
                        : `穿越 ${body.nameZh}光环水冰晶粒带`,
                      titleEn: inCassini
                        ? `CROSSING ${body.nameEn.toUpperCase()} CASSINI DIVISION`
                        : `ENTERING ${body.nameEn.toUpperCase()} RING SYSTEM`,
                      infoLineZh: `环面径向距 ${rRatio.toFixed(2)} R · 亿万水冰微粒轨道共振区`,
                      infoLineEn: `Radial distance ${rRatio.toFixed(2)} R · Water-ice ringlet plane`,
                      statusKind: 'milestone',
                    });
                    if (ok) audioEngine.playTitleCardChime('T2', false);
                  }
                }
              } else if (body.id === 'sun' && focusR < body.radiusM * 3.5) {
                specialZoneKey = 'sun_corona';
                if (specialZoneKey !== prevSpecialZoneRef.current) {
                  const ok = titleCtrlRef.current.pushOrbitEvent({
                    nowRealSec,
                    timeWarp: requestedWarp,
                    key: specialZoneKey,
                    titleZh: '深入太阳日冕高温辐射层',
                    titleEn: 'ENTERED SOLAR CORONA RADIATION ZONE',
                    infoLineZh: `距日面 ${formatDistance(focusAlt)} · 请密切监控隔热罩热通量！`,
                    infoLineEn: `Corona altitude ${formatDistance(focusAlt)} · Extreme thermal flux!`,
                    statusKind: 'aerobrake',
                  });
                  if (ok) audioEngine.playTitleCardChime('T2', false);
                }
              }
              prevSpecialZoneRef.current = specialZoneKey;

              // 2.2 轨道区跃迁胶囊卡 (低轨道 / 高轨道 / 逃逸 / 大气制动)
              const orb =
                vessel.orbit ??
                stateToOrbit(vessel.x, vessel.y, vessel.vx, vessel.vy, body, curSave.utSec);
              if (
                vessel.situation !== 'prelaunch' &&
                vessel.situation !== 'landed' &&
                vessel.situation !== 'splashed'
              ) {
                const regime = classifyOrbitRegime(orb, body);
                const regimeKey = `${body.id}:${regime.tag}`;
                if (regimeKey !== prevOrbitRegimeRef.current) {
                  prevOrbitRegimeRef.current = regimeKey;
                  if (regime.tag !== 'impact' || vessel.altitudeSeaLevelM > Math.max(atmoTop, 15_000)) {
                    const infoZh =
                      orb.eccentricity >= 1
                        ? `偏心率 e = ${orb.eccentricity.toFixed(2)} · 近拱点 ${formatDistance(orb.periapsisAltM)}`
                        : `Pe ${formatDistance(orb.periapsisAltM)} · Ap ${formatDistance(orb.apoapsisAltM)} · 周期 ${formatMissionTime(orb.periodSec)}`;
                    const infoEn =
                      orb.eccentricity >= 1
                        ? `Eccentricity e = ${orb.eccentricity.toFixed(2)}`
                        : `Pe ${formatDistance(orb.periapsisAltM)} · Ap ${formatDistance(orb.apoapsisAltM)}`;
                    const ok = titleCtrlRef.current.pushOrbitEvent({
                      nowRealSec,
                      timeWarp: requestedWarp,
                      key: `orbit:${regimeKey}`,
                      titleZh: regime.titleZh,
                      titleEn: regime.titleEn,
                      infoLineZh: infoZh,
                      infoLineEn: infoEn,
                      statusKind: regime.statusKind,
                    });
                    if (ok && regime.statusKind !== 'impact') {
                      audioEngine.playTitleCardChime('T2', false);
                    }
                  }
                }
              }

              // 2.3 低空地貌 T3 与知名地标 T4 评估（P1-10: 严格使用真实地标边界裕度与 08 文档触发高度表）
              const bm = sampleBiomeAtAngle(body, focusTheta);
              const lm = sampleLandmarkAtAngle(body, focusTheta);
              const elevHere = sampleTerrainElevationM(body, focusTheta);

              const degDist = (a: number, b: number) => {
                return Math.abs(((a - b) % 360 + 540) % 360 - 180);
              };
              const biomeMargin = Math.min(
                degDist(focusDeg, bm.startDeg),
                degDist(focusDeg, bm.endDeg)
              );
              const lmMargin = lm
                ? Math.min(degDist(focusDeg, lm.startDeg), degDist(focusDeg, lm.endDeg))
                : 0;

              const biomeDiscId = `biome:${body.id}:${bm.id}`;
              const lmDiscId = lm ? `landmark:${lm.id}` : '';

              const evalRes = titleCtrlRef.current.evaluateBiomeOrLandmark({
                nowRealSec,
                dtRealSec: dtReal,
                timeWarp: requestedWarp,
                altitudeM: Math.max(0, focusAlt),
                maxDisplayAltM: body.titleDisplayAltitudeM,
                bodyId: body.id,
                bodyNameZh: body.nameZh,
                bodyNameEn: body.nameEn,
                biomeKey: biomeDiscId,
                biomeNameZh: bm.nameZh,
                biomeNameEn: bm.nameEn,
                category: lm ? lm.category : bm.category,
                marginInsideDeg: lm ? lmMargin : biomeMargin,
                isFirstBiomeDiscovery: !curSave.discoveries[biomeDiscId],
                subseaDepthNoteM:
                  body.seaLevelM !== null && elevHere < -200 ? elevHere : undefined,
                landmark: lm
                  ? {
                      key: lmDiscId,
                      nameZh: lm.nameZh,
                      nameEn: lm.nameEn,
                      taglineZh: lm.taglineZh,
                      taglineEn: lm.taglineEn,
                      triggerAltM: lm.customTriggerAltitudeM ?? body.titleDisplayAltitudeM,
                      isFirstDiscovery: !curSave.discoveries[lmDiscId],
                    }
                  : null,
              });

              if (evalRes.triggeredKind === 'landmark' && lm) {
                const isFirst = recordDiscovery({
                  id: lmDiscId,
                  kind: 'landmark',
                  bodyId: body.id,
                  nameZh: lm.nameZh,
                  nameEn: lm.nameEn,
                  category: lm.category,
                  firstAltitudeM: focusAlt,
                });
                audioEngine.playTitleCardChime('T4', isFirst);
              } else if (evalRes.triggeredKind === 'biome') {
                const isFirst = recordDiscovery({
                  id: biomeDiscId,
                  kind: 'biome',
                  bodyId: body.id,
                  nameZh: bm.nameZh,
                  nameEn: bm.nameEn,
                  category: bm.category,
                  firstAltitudeM: focusAlt,
                });
                audioEngine.playTitleCardChime('T3', isFirst);
              }
            }

            // 2.4 P0-5: 使用单一真源 getEasterEggPositionInBodyFrame 判定全部 8 大隐藏彩蛋距离触发！
            for (const egg of EASTER_EGGS) {
              if (egg.bodyId !== body.id) continue;
              const eggDiscKey = `egg:${egg.id}`;
              if (curSave.discoveries[eggDiscKey]) continue;

              const eggPos = getEasterEggPositionInBodyFrame(
                egg,
                body,
                sampleTerrainElevationM,
                curSave.utSec
              );
              const distM = Math.hypot(focusX - eggPos.x, focusY - eggPos.y);

              if (distM <= egg.discoverRadiusM) {
                const isFirst = recordDiscovery({
                  id: eggDiscKey,
                  kind: 'easterEgg',
                  bodyId: body.id,
                  nameZh: egg.nameZh,
                  nameEn: egg.nameEn,
                  category: 'spaceport',
                  firstAltitudeM: focusAlt,
                });
                titleCtrlRef.current.pushEasterEggCard({
                  nowRealSec,
                  eggId: egg.id,
                  nameZh: egg.nameZh,
                  nameEn: egg.nameEn,
                  taglineZh: egg.taglineZh,
                  taglineEn: egg.taglineEn,
                  bodyNameZh: body.nameZh,
                  bodyNameEn: body.nameEn,
                  isFirstDiscovery: isFirst,
                });
                audioEngine.playTitleCardChime('T4', true);
              }
            }

            // 2.5 主告警检测（零件过热 > 82% / 电量耗尽 / 高速坠地告警，零原生彩色 Emoji！）
            let warnMsg: string | null = null;
            const hotPart = vessel.parts.find((p) => p.tempK / p.maxTempK > 0.82);
            const totalEc = vessel.parts.reduce((s, p) => s + (p.resources.electric ?? 0), 0);
            const maxEc = vessel.parts.reduce((s, p) => s + (p.maxResources.electric ?? 0), 0);
            if (hotPart) {
              warnMsg =
                lang === 'zh'
                  ? `▲ 高温热流告警：${PART_CATALOG[hotPart.partId]?.nameZh} (${Math.round(hotPart.tempK)} K)`
                  : `▲ OVERHEAT WARNING (${Math.round(hotPart.tempK)} K)`;
            } else if (maxEc > 0 && totalEc / maxEc < 0.08) {
              warnMsg =
                lang === 'zh'
                  ? '◆ 电力濒临耗尽：请展开太阳能电池翼或关闭高耗电负载'
                  : '◆ LOW ELECTRIC CHARGE';
            } else if (
              vessel.altitudeTerrainM < 1800 &&
              vessel.verticalSpeedMS < -45 &&
              vessel.situation === 'flying'
            ) {
              warnMsg =
                lang === 'zh'
                  ? '▼ 地形接近告警：下降率过大，请立即减速或开伞！'
                  : '▼ TERRAIN PULL UP WARNING';
            }
            setMasterWarning((prev) => {
              if (warnMsg && prev !== warnMsg) audioEngine.playMasterWarningBeep();
              return warnMsg;
            });
          }
        } else {
          setMasterWarning((prev) => (prev !== null ? null : prev));
        }

        // 每 0.8s 核查一次生涯合同与里程碑成就
        contractEvalTimer += dtReal;
        if (vessel && contractEvalTimer >= 0.8) {
          contractEvalTimer = 0;
          evaluateContractsAndMilestonesInFlight(vessel);
        }

        // 每 5.0s 自动持久化飞行存档，防止刷新网页丢失进度
        autoSaveTimer += dtReal;
        if (autoSaveTimer >= 5.0) {
          autoSaveTimer = 0;
          store.saveNow();
        }
      } else {
        audioEngine.stopEngineLoop();
        if (!vessel) {
          setMasterWarning((prev) => (prev !== null ? null : prev));
        }
        // 飞船刚全毁爆炸时继续推进爆炸粒子烟火动画！
        if (!isSimPaused && lastKnownFocusRef.current) {
          const deadFocus = lastKnownFocusRef.current;
          const body = CELESTIAL_MAP[deadFocus.soiBodyId];
          if (body) {
            const r = Math.max(1, Math.hypot(deadFocus.x, deadFocus.y));
            const upX = deadFocus.x / r;
            const upY = deadFocus.y / r;
            const gMag = body.mu / (r * r);
            const atmo = sampleAtmosphere(body, Math.max(0, r - body.radiusM));
            const hasAtmo = Boolean(body.atmosphere && atmo.pressureAtm > 1e-4);
            const deadElev = sampleTerrainElevationM(
              body,
              Math.atan2(deadFocus.y, deadFocus.x)
            );
            const deadSurf =
              body.seaLevelM !== null ? Math.max(body.seaLevelM, deadElev) : deadElev;
            particleSysRef.current.step(
              dtReal,
              -upX * gMag,
              -upY * gMag,
              hasAtmo,
              0,
              0,
              body.radiusM + deadSurf
            );
          }
        }
      }

      // 推进标题卡淡入淡出计时器
      titleCtrlRef.current.tick(nowRealSec, dtReal);
      screenShakeRef.current = Math.max(0, screenShakeRef.current - dtReal * 1.9);

      // 节流同步 React HUD 数字与标题卡浮层
      hudTimer += dtReal;
      if (hudTimer >= 0.065) {
        hudTimer = 0;
        const cSt = titleCtrlRef.current.getActiveCenterState();
        const oSt = titleCtrlRef.current.getActiveOrbitState();
        setCenterTitleCard(cSt ? { ...cSt } : null);
        setOrbitTitleCard(oSt ? { ...oSt } : null);
        setHudTick((t) => (t + 1) % 100000);
      }

      // 3. Canvas 渲染（实景飞行视图 vs 轨道地图视图）
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          if (mapModeRef.current) {
            mapTargetsRef.current = renderOrbitalMap(ctx, {
              canvasW: w,
              canvasH: h,
              camera: mapCamRef.current,
              bodyMap: CELESTIAL_MAP,
              vessels: curSave.vessels,
              activeVesselId: vessel?.id ?? null,
              evaList: curSave.evaAstronauts,
              surfaceObjects: curSave.surfaceObjects,
              easterEggs: EASTER_EGGS,
              discoveredIds: curSave.discoveries,
              utSec: curSave.utSec,
              isTouchDevice: 'ontouchstart' in window,
              trackingStationLevel: curSave.buildings.trackingStation,
              lang,
            });
          } else if (vessel || eva || lastKnownFocusRef.current) {
            const fallbackFocus = lastKnownFocusRef.current;
            const focusBodyId = eva
              ? eva.soiBodyId
              : vessel
                ? vessel.soiBodyId
                : fallbackFocus!.soiBodyId;
            const body = CELESTIAL_MAP[focusBodyId] ?? ALL_CELESTIAL_BODIES[3];
            const originX = eva ? eva.x : vessel ? vessel.x : fallbackFocus!.x;
            const originY = eva ? eva.y : vessel ? vessel.y : fallbackFocus!.y;
            const pxPerMeter = flightZoomRef.current;

            // 计算太阳方向矢量
            const bodyWorld = getCelestialWorldState(body, CELESTIAL_MAP, curSave.utSec);
            const shipSunVecX = -(bodyWorld.x + originX);
            const shipSunVecY = -(bodyWorld.y + originY);
            const sunDist = Math.max(1, Math.hypot(shipSunVecX, shipSunVecY));
            const sunDirX = body.id === 'sun' ? 0 : shipSunVecX / sunDist;
            const sunDirY = body.id === 'sun' ? 1 : shipSunVecY / sunDist;

            const rFocus = Math.max(1, Math.hypot(originX, originY));
            const upX = originX / rFocus;
            const upY = originY / rFocus;
            const sinSunElev = upX * sunDirX + upY * sunDirY;
            const sunElevRad = Math.asin(Math.max(-1, Math.min(1, sinSunElev)));

            // P1-6: 真实行星遮挡本影判定（地表背阳夜面 或 轨道背阳圆锥本影）
            const dotAlongSun = originX * sunDirX + originY * sunDirY;
            const perpToSunLine = Math.abs(originX * sunDirY - originY * sunDirX);
            const inOrbitalUmbra =
              body.id !== 'sun' && dotAlongSun < 0 && perpToSunLine < body.radiusM * 0.99;
            const isNightShadow = sinSunElev < -0.08 || inOrbitalUmbra;

            const atmo = sampleAtmosphere(body, Math.max(0, rFocus - body.radiusM));
            const sky = computeSkyColors(body, atmo.pressureAtm, sunElevRad);

            // 3.1 天空大气散射渐变与晨昏暖色霞光
            const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
            skyGrad.addColorStop(0, sky.zenithColor);
            skyGrad.addColorStop(0.75, sky.horizonColor);
            skyGrad.addColorStop(1, sky.horizonColor);
            ctx.fillStyle = skyGrad;
            ctx.fillRect(0, 0, w, h);

            if (sky.sunsetWarmAlpha > 0.02) {
              const warmG = ctx.createLinearGradient(0, h * 0.35, 0, h);
              warmG.addColorStop(0, 'rgba(196, 196, 196, 0)');
              warmG.addColorStop(1, `rgba(255, 138, 72, ${sky.sunsetWarmAlpha * 0.55})`);
              ctx.fillStyle = warmG;
              ctx.fillRect(0, h * 0.35, w, h * 0.65);
            }

            // 3.2 三层视差星空与银河带
            renderStarfield(
              ctx,
              w,
              h,
              Math.atan2(originY, originX),
              sky.starAlpha,
              sky.starAlpha > 0.6
            );

            // 3.3 屏幕相机震动偏移 + 单指临时平移 + 当地天顶朝上旋转 (P0-1)
            const shakeMag =
              (screenShakeRef.current +
                (!isSimPaused &&
                vessel &&
                vessel.throttle > 0.05 &&
                vessel.parts.some((p) => p.engineActive)
                  ? 0.08 * vessel.throttle
                  : 0)) *
              curSave.settings.screenShakeScale *
              9;
            const shakeX = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;
            const shakeY = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;

            const localUpRad = Math.atan2(originY, originX);
            const camRotRad =
              cameraModeRef.current === 'surfaceUp' ? localUpRad - Math.PI / 2 : 0;
            const panPxX = flightPanPxRef.current.x;
            const panPxY = flightPanPxRef.current.y;
            const paddedSpanW = w + Math.abs(panPxX) * 2.2;
            const paddedSpanH = h + Math.abs(panPxY) * 2.2;

            ctx.save();
            ctx.translate(w * 0.5 + shakeX + panPxX, h * 0.52 + shakeY + panPxY);
            ctx.rotate(camRotRad);
            ctx.scale(pxPerMeter, pxPerMeter);

            // 3.4 浮动原点星球、地形、彩色岩层、深海水体、11 类生态点缀、近景光环与地标彩蛋装饰
            renderCelestialAndTerrain(ctx, {
              body,
              api: terrainApi,
              originX,
              originY,
              pxPerMeter,
              canvasWidthPx: paddedSpanW,
              canvasHeightPx: paddedSpanH,
              viewportHeightPx: h,
              sunDirX,
              sunDirY,
              skyHorizonColor: sky.horizonColor,
              timeSec: nowRealSec,
              quality,
              launchpadLevel: curSave.buildings.launchpad,
              surfaceObjects: curSave.surfaceObjects.filter((s) => s.bodyId === body.id),
              easterEggs: EASTER_EGGS.filter((e) => e.bodyId === body.id),
            });

            // 3.4b P0-5: 渲染深空公转轨道彩蛋（樱桃红敞篷跑车 Starman & 旅行者号金唱片）
            renderOrbitalEasterEggs(ctx, {
              body,
              easterEggs: EASTER_EGGS,
              originX,
              originY,
              pxPerMeter,
              utSec: curSave.utSec,
              timeSec: nowRealSec,
            });

            // 3.5 世界空间粒子渲染
            particleSysRef.current.render(ctx, originX, originY, pxPerMeter);

            // 3.6 同一天体附近的所有载具与全部零件渲染
            for (const v of curSave.vessels) {
              if (v.soiBodyId !== body.id) continue;
              const relX = v.x - originX;
              const relY = -(v.y - originY); // 未旋转米制 Canvas +y 向下对应世界 -y
              if (
                Math.hypot(relX, relY) * pxPerMeter >
                Math.max(paddedSpanW, paddedSpanH) * 1.8
              ) {
                continue;
              }

              const vAtmo = sampleAtmosphere(body, v.altitudeSeaLevelM);
              const totalEc = v.parts.reduce((acc, p) => acc + (p.resources.electric ?? 0), 0);
              const maxEc = v.parts.reduce((acc, p) => acc + (p.maxResources.electric ?? 0), 0);
              const batRatio = maxEc > 0 ? totalEc / maxEc : 1;

              // 预索引哪些发动机的底部连有下一级零件，用于自动套绘级间护罩
              const shroudedEngineIds = new Set<string>();
              const partById = new Map<string, FlightPartState>();
              for (const p of v.parts) {
                partById.set(p.instanceId, p);
                if (p.parentInstanceId) {
                  const par = v.parts.find((x) => x.instanceId === p.parentInstanceId);
                  if (par && p.localY < par.localY - 0.15) {
                    shroudedEngineIds.add(par.instanceId);
                  }
                }
              }

              ctx.save();
              ctx.translate(relX, relY);

              // 先画发动机动态尾焰（位于船体喷管后层）
              ctx.save();
              ctx.rotate(Math.PI / 2 - v.angle);
              for (const p of v.parts) {
                const def = PART_CATALOG[p.partId];
                if (!def) continue;
                const geo = def.resolve(p.variant);
                if (geo.engine && p.engineActive && p.currentThrottle > 0.01) {
                  const pType =
                    p.variant.dualMode === 'closedCycle' && geo.engine.dualModeClosed
                      ? geo.engine.dualModeClosed.plumeType
                      : geo.engine.plumeType;
                  const offsets =
                    geo.engine.nozzleOffsetsXM && geo.engine.nozzleOffsetsXM.length > 0
                      ? geo.engine.nozzleOffsetsXM
                      : [0];
                  for (const ox of offsets) {
                    const mx = p.mirrored ? -ox : ox;
                    ctx.save();
                    ctx.translate(p.localX, -p.localY);
                    ctx.rotate(-p.localRotation);
                    ctx.translate(mx, -geo.engine.nozzleOffsetYM);
                    ctx.rotate(-p.gimbalAngleRad);
                    renderEnginePlume(ctx, {
                      plumeType: pType,
                      exitDiameterM: geo.engine.nozzleExitDiameterM / Math.sqrt(offsets.length),
                      throttle: p.currentThrottle,
                      pressureAtm: vAtmo.pressureAtm,
                      isVacuumOptimized: geo.engine.ispVacuum - geo.engine.ispSeaLevel > 65,
                      timeSec: nowRealSec,
                    });
                    ctx.restore();
                  }
                }
              }

              // 绘制飞船每一个零件（机身主体在下，表面侧贴水平机翼/太阳能贴片居中，整流罩在最上层）
              let maxW = 1.5;
              let maxLen = 3.0;
              const sortedVesselParts = [...v.parts].sort((a, b) => {
                const aFair = PART_CATALOG[a.partId]?.capabilities.isFairing ? 1 : 0;
                const bFair = PART_CATALOG[b.partId]?.capabilities.isFairing ? 1 : 0;
                if (aFair !== bFair) return aFair - bFair;
                const aOver = PART_CATALOG[a.partId]?.isSurfaceOverlay ? 1 : 0;
                const bOver = PART_CATALOG[b.partId]?.isSurfaceOverlay ? 1 : 0;
                return aOver - bOver;
              });
              for (const p of sortedVesselParts) {
                if (p.fairingJettisoned && PART_CATALOG[p.partId]?.capabilities.isFairing) {
                  continue;
                }
                const def = PART_CATALOG[p.partId];
                if (!def) continue;
                const geo = def.resolve(p.variant);
                maxW = Math.max(maxW, geo.width);
                maxLen = Math.max(maxLen, Math.abs(p.localY) * 2 + geo.height);

                ctx.save();
                ctx.translate(p.localX, -p.localY);
                ctx.rotate(-p.localRotation);
                const dynState: PartRenderDynamicState & {
                  groundDistanceM?: number;
                  hasInterstageShroud?: boolean;
                } = {
                  mirrored: p.mirrored,
                  deployProgress: p.deployProgress,
                  gimbalAngleRad: p.gimbalAngleRad,
                  throttle: p.currentThrottle,
                  afterglow: p.afterglow,
                  tempRatio: p.tempK / p.maxTempK,
                  charLevel: p.charLevel,
                  frostLevel: p.frostLevel,
                  chuteState: p.chuteState,
                  fairingAlpha: 1.0,
                  isNightOrShadow: isNightShadow,
                  lightsOn: v.lightsEnabled,
                  batteryRatio: batRatio,
                  sunAngleLocalRad: sunElevRad,
                  timeSec: nowRealSec,
                  broken: p.broken,
                  groundDistanceM: Math.max(0, v.altitudeTerrainM),
                  hasInterstageShroud: Boolean(geo.engine && shroudedEngineIds.has(p.instanceId)),
                };
                renderResolvedPart(ctx, def, p.variant, geo, pxPerMeter, dynState);

                // 进入行星本影或夜面时为船体蒙上一层通透冷蓝夜色暗影
                if (isNightShadow && !v.lightsEnabled) {
                  ctx.fillStyle = 'rgba(4, 4, 4, 0.22)';
                  ctx.fillRect(-geo.width * 0.5, -geo.height * 0.5, geo.width, geo.height);
                }

                // 过热零件头顶 40×5 px 温度条（04 文档 3.2 节）
                const tRatio = p.tempK / p.maxTempK;
                if (tRatio > 0.58) {
                  const barW = 40 / pxPerMeter;
                  const barH = 5 / pxPerMeter;
                  ctx.fillStyle = 'rgba(4, 4, 4, 0.85)';
                  ctx.fillRect(-barW / 2, -geo.height / 2 - barH * 2, barW, barH);
                  ctx.fillStyle = tRatio > 0.85 ? UI_COLORS.danger : UI_COLORS.warning;
                  ctx.fillRect(
                    -barW / 2,
                    -geo.height / 2 - barH * 2,
                    barW * Math.min(1, tRatio),
                    barH
                  );
                }

                if (p.instanceId === selectedPartId) {
                  ctx.strokeStyle = UI_COLORS.accentBlue;
                  ctx.lineWidth = 2 / pxPerMeter;
                  ctx.strokeRect(-geo.width / 2, -geo.height / 2, geo.width, geo.height);
                }
                ctx.restore();
              }

              // P0-8: 绘制飞船上的 DEC-10 外部燃料导管与 DEC-11 结构加强撑杆连线
              for (const p of v.parts) {
                if (!p.targetInstanceId) continue;
                const tp = partById.get(p.targetInstanceId);
                if (!tp) continue;
                const isFuelDuct = p.partId === 'DEC-10';
                const x1 = p.localX;
                const y1 = -p.localY;
                const x2 = tp.localX;
                const y2 = -tp.localY;
                ctx.save();
                ctx.strokeStyle = isFuelDuct ? '#cdcdcd' : '#c5c5c5';
                ctx.lineWidth = Math.max(0.06, 2.2 / pxPerMeter);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
                if (isFuelDuct) {
                  const mx = (x1 + x2) * 0.5;
                  const my = (y1 + y2) * 0.5;
                  const ang = Math.atan2(y2 - y1, x2 - x1);
                  const ar = Math.max(0.11, 3.5 / pxPerMeter);
                  ctx.translate(mx, my);
                  ctx.rotate(ang);
                  ctx.fillStyle = '#ececec';
                  ctx.beginPath();
                  ctx.moveTo(ar, 0);
                  ctx.lineTo(-ar * 0.7, -ar * 0.65);
                  ctx.lineTo(-ar * 0.7, ar * 0.65);
                  ctx.closePath();
                  ctx.fill();
                }
                ctx.restore();
              }

              // 跨音速白色水汽锥 (Mach 0.93 ~ 1.08)
              renderTransonicVaporCone(ctx, maxW, v.machNumber, vAtmo.pressureAtm);
              ctx.restore();

              // P1-6: 朝向真实相对大气气流速度方向的弓形再入等离子激波光罩！
              if (v.heatingIntensity > 0.08) {
                const airVx = v.vx;
                const airVy = v.vy;
                const velScreenAngle =
                  Math.hypot(airVx, airVy) > 0.5
                    ? Math.atan2(-airVy, airVx)
                    : Math.atan2(-v.vy, v.vx);
                renderReentryPlasmaSheath(ctx, {
                  velAngleRad: velScreenAngle,
                  airSpeedMS: Math.max(v.surfaceSpeedMS, Math.hypot(airVx, airVy)),
                  heatingIntensity: v.heatingIntensity,
                  vesselWidthM: maxW,
                  vesselLengthM: maxLen,
                  timeSec: nowRealSec,
                });
              }

              ctx.restore();
            }

            // 3.7 渲染舱外活动 (EVA) 宇航员
            for (const eItem of curSave.evaAstronauts) {
              if (eItem.soiBodyId !== body.id) continue;
              const ex = eItem.x - originX;
              const ey = -(eItem.y - originY);
              ctx.save();
              ctx.translate(ex, ey);
              ctx.rotate(-eItem.angle);
              renderAstronautEVA(ctx, eItem, pxPerMeter, false, isNightShadow);
              ctx.restore();
            }

            // 3.8 飞船穿云前景薄雾掠过层（钻入云层高度带时，轻柔半透明分形碎云丝从机翼与箭体前方掠过）
            renderForegroundCloudsOverVessel(ctx, {
              body,
              api: terrainApi,
              originX,
              originY,
              pxPerMeter,
              canvasWidthPx: paddedSpanW,
              canvasHeightPx: paddedSpanH,
              sunDirX,
              sunDirY,
              timeSec: nowRealSec,
            });

            ctx.restore();
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    evaluateContractsAndMilestonesInFlight,
    lang,
    recordDiscovery,
    selectedPartId,
  ]);

  // 画布指针交互（实景模式点选飞船零件/单指临时平移/双击复位/捏合缩放；地图模式拖拽机动节点手柄/点选在轨飞船/点轨道创建机动节点/聚焦天体）
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    pointersRef.current.set(e.pointerId, { x: sx, y: sy });

    if (pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      gestureRef.current.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      gestureRef.current.lastX = (pts[0].x + pts[1].x) / 2;
      gestureRef.current.lastY = (pts[0].y + pts[1].y) / 2;
      gestureRef.current.moved = true;
      flightPanPxRef.current.dragging = false;
      return;
    }

    gestureRef.current = {
      draggingManeuver: null,
      lastX: sx,
      lastY: sy,
      pinchDist: 0,
      moved: false,
    };

    if (mapModeRef.current) {
      // 检查是否点中了机动节点的 44px 手柄（记录精确屏幕方向单位向量 ux, uy）
      const hitHandle = mapTargetsRef.current.maneuverHandles.find(
        (mh) => Math.hypot(sx - mh.sx, sy - mh.sy) <= 28
      );
      if (hitHandle) {
        gestureRef.current.draggingManeuver = {
          handle: hitHandle.handle,
          ux: hitHandle.ux,
          uy: hitHandle.uy,
        };
      }
    } else {
      flightPanPxRef.current.dragging = true;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const w = e.currentTarget.clientWidth || window.innerWidth;
    const h = e.currentTarget.clientHeight || window.innerHeight;
    pointersRef.current.set(e.pointerId, { x: sx, y: sy });

    if (pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = gestureRef.current.pinchDist > 10 ? dist / gestureRef.current.pinchDist : 1;
      if (mapModeRef.current) {
        mapCamRef.current.pxPerMeter = Math.max(
          1e-10,
          Math.min(0.08, mapCamRef.current.pxPerMeter * ratio)
        );
      } else {
        flightZoomRef.current = Math.max(0.000015, Math.min(95, flightZoomRef.current * ratio));
      }
      gestureRef.current.pinchDist = dist;
      return;
    }

    const dx = sx - gestureRef.current.lastX;
    const dy = sy - gestureRef.current.lastY;
    if (Math.hypot(dx, dy) > 5) gestureRef.current.moved = true;
    gestureRef.current.lastX = sx;
    gestureRef.current.lastY = sy;

    if (mapModeRef.current) {
      const dragMn = gestureRef.current.draggingManeuver;
      if (dragMn && activeVessel?.maneuverNode) {
        const mn = activeVessel.maneuverNode;
        if (dragMn.handle === 'center') {
          const poly = mapTargetsRef.current.activeOrbitScreenPolyline;
          let bestPt: { utGuessSec: number; dist: number } | null = null;
          for (const pt of poly) {
            const d = Math.hypot(sx - pt.sx, sy - pt.sy);
            if (!bestPt || d < bestPt.dist) {
              bestPt = { utGuessSec: pt.utGuessSec, dist: d };
            }
          }
          if (bestPt && bestPt.dist < 160) {
            mn.utSec = Math.max(save.utSec + 5, bestPt.utGuessSec);
          } else {
            mn.utSec = Math.max(save.utSec + 5, mn.utSec + dx * 4);
          }
        } else {
          // 沿手柄真实屏幕空间外拉单位向量 (ux, uy) 做点积投影：任意轨道方位角向外拉一律增加对应方向速度！
          const projPx = dx * dragMn.ux + dy * dragMn.uy;
          const curMag = Math.hypot(mn.progradeMS, mn.radialOutMS);
          const dv = projPx * (1.6 + 0.012 * curMag);
          if (dragMn.handle === 'prograde') mn.progradeMS += dv;
          else if (dragMn.handle === 'retrograde') mn.progradeMS -= dv;
          else if (dragMn.handle === 'radialOut') mn.radialOutMS += dv;
          else if (dragMn.handle === 'radialIn') mn.radialOutMS -= dv;
        }
        setHudTick((t) => t + 1);
      } else {
        mapCamRef.current.panX -= dx / mapCamRef.current.pxPerMeter;
        mapCamRef.current.panY += dy / mapCamRef.current.pxPerMeter;
      }
    } else if (gestureRef.current.moved) {
      // P1-7: 实景单指拖拽临时平移相机视野
      const maxPan = Math.min(w, h) * 0.65;
      flightPanPxRef.current.x = Math.max(-maxPan, Math.min(maxPan, flightPanPxRef.current.x + dx));
      flightPanPxRef.current.y = Math.max(-maxPan, Math.min(maxPan, flightPanPxRef.current.y + dy));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = gestureRef.current.moved;
    const wasDraggingHandle = Boolean(gestureRef.current.draggingManeuver);
    pointersRef.current.delete(e.pointerId);
    gestureRef.current.draggingManeuver = null;
    if (wasDraggingHandle) {
      useGameStore.getState().saveNow();
    }
    if (pointersRef.current.size === 0) {
      flightPanPxRef.current.dragging = false;
      flightPanPxRef.current.releaseMs = performance.now();
    }

    if (wasMoved || wasDraggingHandle) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const w = e.currentTarget.clientWidth || window.innerWidth;
    const h = e.currentTarget.clientHeight || window.innerHeight;

    // 检测双击手势 (320ms 内且间距 < 28px)
    const nowMs = performance.now();
    const isDoubleTap =
      nowMs - lastTapRef.current.timeMs < 320 &&
      Math.hypot(sx - lastTapRef.current.x, sy - lastTapRef.current.y) < 28;
    lastTapRef.current = { timeMs: nowMs, x: sx, y: sy };

    if (mapModeRef.current) {
      // 0. P0-11: 优先检测是否点中了星图上的在轨载具图标（交会目标选定 / 二次点击切换操控）
      const hitVessel = mapTargetsRef.current.vesselHits.find(
        (vh) => Math.hypot(sx - vh.sx, sy - vh.sy) <= 24
      );
      if (hitVessel) {
        audioEngine.playUiClick();
        if (hitVessel.vesselId === activeVessel?.id) {
          mapCamRef.current.focusBodyId = null;
          mapCamRef.current.panX = 0;
          mapCamRef.current.panY = 0;
        } else if (
          activeVessel &&
          !(activeVessel.targetType === 'vessel' && activeVessel.targetId === hitVessel.vesselId)
        ) {
          const tv = save.vessels.find((v) => v.id === hitVessel.vesselId);
          activeVessel.targetId = hitVessel.vesselId;
          activeVessel.targetType = 'vessel';
          pushToast(
            lang === 'zh'
              ? `已将「${tv?.name ?? '在轨载具'}」设为交会目标（再次点击可接管操控）`
              : `Target vessel set: ${tv?.name ?? 'Vessel'} (tap again to control)`,
            'info'
          );
        } else {
          switchToExistingVessel(hitVessel.vesselId);
          const tv = save.vessels.find((v) => v.id === hitVessel.vesselId);
          pushToast(
            lang === 'zh' ? `已切换操控载具：${tv?.name ?? ''}` : `Switched to ${tv?.name ?? ''}`,
            'success'
          );
        }
        setHudTick((t) => t + 1);
        return;
      }

      // 1. 点击天体聚焦或设为目标
      const hitBody = mapTargetsRef.current.bodyHits.find(
        (b) => Math.hypot(sx - b.sx, sy - b.sy) <= Math.max(22, b.hitRadiusPx)
      );
      if (hitBody) {
        audioEngine.playUiClick();
        if (mapCamRef.current.focusBodyId === hitBody.bodyId && activeVessel) {
          activeVessel.targetId = hitBody.bodyId;
          activeVessel.targetType = 'body';
          pushToast(
            lang === 'zh'
              ? `已将 ${CELESTIAL_MAP[hitBody.bodyId]?.nameZh} 设为导航目标`
              : `Target set: ${CELESTIAL_MAP[hitBody.bodyId]?.nameEn}`,
            'info'
          );
        } else {
          mapCamRef.current.focusBodyId = hitBody.bodyId;
          mapCamRef.current.panX = 0;
          mapCamRef.current.panY = 0;
        }
        setHudTick((t) => t + 1);
        return;
      }

      // 2. 点击飞船轨道线添加机动节点
      if (activeVessel && !activeVessel.maneuverNode) {
        const poly = mapTargetsRef.current.activeOrbitScreenPolyline;
        let bestPt: { utGuessSec: number; dist: number } | null = null;
        for (const pt of poly) {
          const d = Math.hypot(sx - pt.sx, sy - pt.sy);
          if (d < 24 && (!bestPt || d < bestPt.dist)) {
            bestPt = { utGuessSec: pt.utGuessSec, dist: d };
          }
        }
        if (bestPt) {
          audioEngine.playUiClick();
          activeVessel.maneuverNode = {
            id: `mn_${Date.now()}`,
            utSec: Math.max(save.utSec + 15, bestPt.utGuessSec),
            progradeMS: 0,
            radialOutMS: 0,
          };
          useGameStore.getState().saveNow();
          setHudTick((t) => t + 1);
          return;
        }
      }

      // 3. P1-7: 双击星图空白处立即把焦点切回当前操控飞船
      if (isDoubleTap) {
        audioEngine.playUiClick();
        mapCamRef.current.focusBodyId = null;
        mapCamRef.current.panX = 0;
        mapCamRef.current.panY = 0;
        setHudTick((t) => t + 1);
      }
      return;
    }

    // 飞行实景下：计算逆旋转 -camRotRad 后的精确世界偏移坐标！
    const focusObj = activeEva ?? activeVessel;
    if (!focusObj) return;
    const originX = focusObj.x;
    const originY = focusObj.y;
    const localUpRad = Math.atan2(originY, originX);
    const camRotRad = cameraModeRef.current === 'surfaceUp' ? localUpRad - Math.PI / 2 : 0;
    const pxPerM = flightZoomRef.current;

    const rawDx = (sx - (w * 0.5 + flightPanPxRef.current.x)) / pxPerM;
    const rawDy = (sy - (h * 0.52 + flightPanPxRef.current.y)) / pxPerM;
    const cosInv = Math.cos(-camRotRad);
    const sinInv = Math.sin(-camRotRad);
    const unrotX = rawDx * cosInv - rawDy * sinInv;
    const unrotY = rawDx * sinInv + rawDy * cosInv;
    const worldClickdx = unrotX;
    const worldClickdy = -unrotY;
    const clickWorldX = originX + worldClickdx;
    const clickWorldY = originY + worldClickdy;

    // P1-7: 检测是否点中了舱外 EVA 宇航员（当操控飞船时点宇航员直接切换操控 EVA）
    if (!activeEva && save.evaAstronauts.length > 0) {
      const hitEva = save.evaAstronauts.find(
        (ev) =>
          ev.soiBodyId === focusObj.soiBodyId &&
          Math.hypot(clickWorldX - ev.x, clickWorldY - ev.y) <= Math.max(1.5, 22 / pxPerM)
      );
      if (hitEva) {
        audioEngine.playUiClick();
        const st = useGameStore.getState();
        st.save.activeEvaId = hitEva.id;
        st.saveNow();
        setSelectedPartId(null);
        setHudTick((t) => t + 1);
        return;
      }
    }

    // 当操控 EVA 时点击旁边的飞船直接切回飞船操控
    if (activeEva) {
      const hitShip = save.vessels.find(
        (v) =>
          v.soiBodyId === activeEva.soiBodyId &&
          Math.hypot(clickWorldX - v.x, clickWorldY - v.y) <= Math.max(4.0, 28 / pxPerM)
      );
      if (hitShip) {
        audioEngine.playUiClick();
        switchToExistingVessel(hitShip.id);
        setHudTick((t) => t + 1);
        return;
      }
    }

    // 飞行实景下点击当前飞船零件打开零件上下文菜单
    if (activeVessel && !activeEva) {
      const fwdX = Math.cos(activeVessel.angle);
      const fwdY = Math.sin(activeVessel.angle);
      const rightX = Math.sin(activeVessel.angle);
      const rightY = -Math.cos(activeVessel.angle);

      let foundId: string | null = null;
      for (let i = activeVessel.parts.length - 1; i >= 0; i--) {
        const p = activeVessel.parts[i];
        const def = PART_CATALOG[p.partId];
        if (!def) continue;
        const geo = def.resolve(p.variant);
        const px = rightX * p.localX + fwdX * p.localY;
        const py = rightY * p.localX + fwdY * p.localY;
        const dist = Math.hypot(worldClickdx - px, worldClickdy - py);
        if (dist <= Math.max(geo.width, geo.height) * 0.6 + Math.max(0.35, 10 / pxPerM)) {
          foundId = p.instanceId;
          break;
        }
      }
      if (foundId) {
        audioEngine.playUiClick();
        setSelectedPartId(foundId);
        return;
      }
      setSelectedPartId(null);

      // 点击附近另一艘在轨飞船可直接切换操控
      const nearbyOther = save.vessels.find(
        (v) =>
          v.id !== activeVessel.id &&
          v.soiBodyId === activeVessel.soiBodyId &&
          Math.hypot(clickWorldX - v.x, clickWorldY - v.y) <= Math.max(3.5, 24 / pxPerM)
      );
      if (nearbyOther) {
        audioEngine.playUiClick();
        switchToExistingVessel(nearbyOther.id);
        return;
      }
    }

    // P1-7: 双击实景空白处立即复位自适应标准缩放与中心视角
    if (isDoubleTap) {
      audioEngine.playUiClick();
      flightZoomRef.current = defaultFlightZoomRef.current;
      flightPanPxRef.current.x = 0;
      flightPanPxRef.current.y = 0;
      setHudTick((t) => t + 1);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    if (mapModeRef.current) {
      mapCamRef.current.pxPerMeter = Math.max(
        1e-10,
        Math.min(0.08, mapCamRef.current.pxPerMeter * factor)
      );
    } else {
      flightZoomRef.current = Math.max(
        0.000015,
        Math.min(95, flightZoomRef.current * factor)
      );
    }
  };

  // 汇总当前整船资源与乘员列表
  const resourceTotals = useMemo(() => {
    const map = new Map<ResourceType, { cur: number; max: number }>();
    if (!activeVessel) return [];
    for (const p of activeVessel.parts) {
      for (const [k, maxV] of Object.entries(p.maxResources)) {
        if (!maxV || maxV <= 0) continue;
        const rt = k as ResourceType;
        const prev = map.get(rt) ?? { cur: 0, max: 0 };
        prev.cur += p.resources[rt] ?? 0;
        prev.max += maxV;
        map.set(rt, prev);
      }
    }
    return Array.from(map.entries());
  }, [activeVessel, activeVessel?.parts.length, save.utSec]);

  const crewOnBoard = useMemo(() => {
    if (!activeVessel) return [];
    const ids = new Set<string>();
    for (const p of activeVessel.parts) {
      for (const cid of p.crewIds) ids.add(cid);
    }
    return save.astronauts.filter((a) => ids.has(a.id));
  }, [activeVessel, save.astronauts, save.evaAstronauts.length]);

  const selectedFlightPart: FlightPartState | null =
    activeVessel?.parts.find((p) => p.instanceId === selectedPartId) ?? null;
  const selectedFlightDef = selectedFlightPart ? PART_CATALOG[selectedFlightPart.partId] : null;

  const currentBody = CELESTIAL_MAP[activeEva?.soiBodyId ?? activeVessel?.soiBodyId ?? 'earth'];
  const currentTheta = activeVessel ? Math.atan2(activeVessel.y, activeVessel.x) : 0;
  const currentBiome = currentBody ? sampleBiomeAtAngle(currentBody, currentTheta) : null;

  const canRecover =
    activeVessel &&
    activeVessel.soiBodyId === 'earth' &&
    (activeVessel.situation === 'landed' ||
      activeVessel.situation === 'splashed' ||
      activeVessel.situation === 'prelaunch');

  const crewExpression =
    !activeVessel
      ? 'calm'
      : activeVessel.heatingIntensity > 0.45 || activeVessel.gForce > 5.5
        ? 'scared'
        : activeVessel.situation === 'orbiting'
          ? 'excited'
          : activeVessel.throttle > 0.2
            ? 'focused'
            : 'calm';

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#020202',
        userSelect: 'none',
      }}
    >
      {/* 主飞行 / 轨道地图 Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'none',
        }}
      />

      {/* 地名、地标、天体与轨道淡入淡出标题卡浮层 */}
      {save.settings.titleCardsEnabled && (
        <TitleCardOverlay
          centerState={centerTitleCard}
          orbitState={orbitTitleCard}
          fontScale={save.settings.titleCardFontScale}
          lang={lang}
        />
      )}

      {/* 屏幕四周 4px 红色呼吸主警示框 + 顶部警示胶囊（09 文档第 7 节） */}
      {masterWarning && (
        <>
          <div
            className="sw-flash-low"
            style={{
              position: 'fixed',
              inset: 0,
              border: `4px solid ${UI_COLORS.danger}`,
              pointerEvents: 'none',
              zIndex: 58,
            }}
          />
          <div
            className="sw-flash-low"
            style={{
              position: 'fixed',
              top: 'calc(var(--safe-top) + 72px)',
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '8px 18px',
              borderRadius: 999,
              backgroundColor: 'rgba(17, 17, 17, 0.9)',
              border: `1px solid ${UI_COLORS.danger}`,
              color: '#ffffff',
              fontSize: 13,
              fontWeight: 700,
              zIndex: 59,
              pointerEvents: 'none',
            }}
          >
            {masterWarning}
          </div>
        </>
      )}

      {/* 1. 左上角飞行遥测面板（204px 紧凑宽度确保 1080×810 窄屏零重叠，按钮 >= 44px） */}
      {activeVessel && (
        <div
          className="sw-glass-panel"
          style={{
            position: 'absolute',
            top: 'calc(var(--safe-top) + 10px)',
            left: 'calc(var(--safe-left) + 10px)',
            width: 204,
            borderRadius: 13,
            padding: '8px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            zIndex: 30,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              overflow: 'hidden',
            }}
          >
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: currentBody?.themeColor ?? UI_COLORS.accentBlue,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {currentBody ? (lang === 'zh' ? currentBody.nameZh : currentBody.nameEn) : ''}
              {currentBiome ? ` · ${lang === 'zh' ? currentBiome.nameZh : currentBiome.nameEn}` : ''}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setAltMode((m) => (m === 'asl' ? 'agl' : 'asl'))}
            style={{
              minHeight: 44,
              minWidth: 44,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'rgba(4, 4, 4, 0.65)',
              border: `1px solid ${UI_COLORS.border}`,
              borderRadius: 8,
              padding: '4px 8px',
              color: UI_COLORS.textPrimary,
              cursor: 'pointer',
            }}
          >
            <span style={{ fontSize: 11, color: UI_COLORS.textSecondary }}>
              {altMode === 'asl'
                ? lang === 'zh'
                  ? '海平面海拔'
                  : 'ALT (ASL)'
                : lang === 'zh'
                  ? '离地真高'
                  : 'ALT (AGL)'}
            </span>
            <strong className="sw-tabular" style={{ fontSize: 15 }}>
              {formatDistance(
                altMode === 'asl' ? activeVessel.altitudeSeaLevelM : activeVessel.altitudeTerrainM
              )}
            </strong>
          </button>

          <button
            type="button"
            onClick={() => setSpdMode((m) => (m === 'surface' ? 'orbit' : 'surface'))}
            style={{
              minHeight: 44,
              minWidth: 44,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'rgba(4, 4, 4, 0.65)',
              border: `1px solid ${UI_COLORS.border}`,
              borderRadius: 8,
              padding: '4px 8px',
              color: UI_COLORS.textPrimary,
              cursor: 'pointer',
            }}
          >
            <span style={{ fontSize: 11, color: UI_COLORS.textSecondary }}>
              {spdMode === 'surface'
                ? lang === 'zh'
                  ? '地表速度'
                  : 'VEL (SRF)'
                : lang === 'zh'
                  ? '轨道速度'
                  : 'VEL (ORB)'}
            </span>
            <strong className="sw-tabular" style={{ fontSize: 15, color: UI_COLORS.accentBlue }}>
              {formatSpeed(
                spdMode === 'surface' ? activeVessel.surfaceSpeedMS : activeVessel.orbitalSpeedMS
              )}
            </strong>
          </button>

          <div
            className="sw-tabular"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 4,
              fontSize: 11,
              color: UI_COLORS.textSecondary,
              paddingTop: 2,
            }}
          >
            <span>
              V↕{' '}
              <strong
                style={{
                  color:
                    activeVessel.verticalSpeedMS < -12 ? UI_COLORS.warning : UI_COLORS.textPrimary,
                }}
              >
                {activeVessel.verticalSpeedMS >= 0 ? '+' : ''}
                {activeVessel.verticalSpeedMS.toFixed(1)}
              </strong>
            </span>
            <span>
              G <strong style={{ color: UI_COLORS.textPrimary }}>{activeVessel.gForce.toFixed(2)}g</strong>
            </span>
            {activeVessel.orbit && (
              <>
                <span>
                  Ap{' '}
                  <strong style={{ color: UI_COLORS.success }}>
                    {formatDistance(activeVessel.orbit.apoapsisAltM)}
                  </strong>
                </span>
                <span>
                  Pe{' '}
                  <strong style={{ color: UI_COLORS.scienceBlue }}>
                    {formatDistance(activeVessel.orbit.periapsisAltM)}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* 2. 顶部居中：任务计时 + 7 档时间加速 (全 44×44 px) + 地图切换 + 暂停/设置 */}
      <div
        className="sw-glass-panel"
        style={{
          position: 'absolute',
          top: 'calc(var(--safe-top) + 10px)',
          left: '50%',
          transform: 'translateX(-50%)',
          borderRadius: 13,
          padding: '6px 10px',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          zIndex: 30,
        }}
      >
        <span
          className="sw-tabular"
          style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', paddingRight: 2 }}
        >
          {formatMissionTime(activeVessel?.missionTimeSec ?? 0)}
        </span>

        <div style={{ display: 'flex', gap: 3 }}>
          {WARP_LEVELS.map((lv, idx) => {
            const act = !paused && !portraitPaused && warpIdx === idx;
            return (
              <button
                key={lv}
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  setPaused(false);
                  setWarpIdx(idx);
                }}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  padding: '0 4px',
                  borderRadius: 8,
                  border: `1px solid ${act ? UI_COLORS.accentBlue : UI_COLORS.border}`,
                  backgroundColor: act ? 'rgba(185, 185, 185, 0.24)' : 'rgba(4, 4, 4, 0.55)',
                  color: act ? '#ffffff' : UI_COLORS.textSecondary,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {lv >= 1000 ? `${lv / 1000}k×` : `${lv}×`}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={`sw-btn ${mapMode ? 'sw-btn-primary' : ''}`}
          onClick={() => {
            audioEngine.playUiClick();
            toggleMapModeWithAutoFit();
          }}
          style={{ minHeight: 44, minWidth: 92, padding: '0 10px', fontSize: 12 }}
        >
          <ActionIcon name="map" size={16} />
          <span>{mapMode ? (lang === 'zh' ? '返回实景' : 'Flight') : (lang === 'zh' ? '轨道地图' : 'Map')}</span>
        </button>

        <button
          type="button"
          className="sw-btn sw-btn-icon"
          aria-label={paused ? 'Play' : 'Pause'}
          onClick={() => {
            audioEngine.playUiClick();
            setPaused((p) => {
              const next = !p;
              setPauseMenuOpen(next);
              return next;
            });
          }}
          style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
        >
          <ActionIcon name={paused ? 'play' : 'pause'} size={17} />
        </button>

        <button
          type="button"
          className="sw-btn sw-btn-icon"
          aria-label="Settings"
          onClick={() => setSettingsOpen(true)}
          style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
        >
          <ActionIcon name="settings" size={17} />
        </button>
      </div>

      {/* 地图模式机动节点顶部精确 Δv 读数条（P0-9: 快进同步传播所有在轨载具开普勒位置速度！） */}
      {mapMode && activeVessel?.maneuverNode && currentBody && (
        <div
          className="sw-glass-panel"
          style={{
            position: 'absolute',
            top: 'calc(var(--safe-top) + 74px)',
            left: '50%',
            transform: 'translateX(-50%)',
            borderRadius: 12,
            padding: '8px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            zIndex: 32,
          }}
        >
          <span className="sw-tabular" style={{ fontSize: 13.5, fontWeight: 700, color: UI_COLORS.warning }}>
            机动节点 Δv:{' '}
            {Math.hypot(
              activeVessel.maneuverNode.progradeMS,
              activeVessel.maneuverNode.radialOutMS
            ).toFixed(1)}{' '}
            m/s
          </span>
          <span className="sw-tabular" style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>
            T− {Math.max(0, Math.round(activeVessel.maneuverNode.utSec - save.utSec))} s
          </span>
          <button
            type="button"
            className="sw-btn sw-btn-primary"
            style={{ minHeight: 44, padding: '0 12px', fontSize: 12 }}
            onClick={() => {
              if (!activeVessel.maneuverNode) return;
              const rawTargetUt = Math.max(save.utSec, activeVessel.maneuverNode.utSec - 15);
              let safeTargetUt = rawTargetUt;
              let clippedByDanger = false;

              // 安全预检：若快进区间途中会坠入大气层或触地，自动裁剪至进入危险高度前的安全时刻
              const actBody = CELESTIAL_MAP[activeVessel.soiBodyId];
              if (actBody && rawTargetUt > save.utSec + 1) {
                const actOrb =
                  activeVessel.orbit ??
                  stateToOrbit(
                    activeVessel.x,
                    activeVessel.y,
                    activeVessel.vx,
                    activeVessel.vy,
                    actBody,
                    save.utSec
                  );
                const safetyFloorAltM = Math.max(
                  actBody.atmosphere?.heightM ?? 0,
                  500
                );
                const steps = 64;
                let lastSafe = save.utSec;
                for (let s = 1; s <= steps; s++) {
                  const tTest = save.utSec + ((rawTargetUt - save.utSec) * s) / steps;
                  const stPos = orbitToState(actOrb, actBody.mu, tTest);
                  const rSample = Math.hypot(stPos.x, stPos.y);
                  const elevSample = sampleTerrainElevationM(
                    actBody,
                    Math.atan2(stPos.y, stPos.x)
                  );
                  const minAllowR =
                    actBody.radiusM + Math.max(safetyFloorAltM, elevSample + 500);
                  if (rSample < minAllowR) {
                    safeTargetUt = lastSafe;
                    clippedByDanger = true;
                    break;
                  }
                  lastSafe = tTest;
                }
              }

              const dtJump = safeTargetUt - save.utSec;
              if (dtJump > 0) {
                for (const v of save.vessels) {
                  if (
                    v.situation === 'landed' ||
                    v.situation === 'splashed' ||
                    v.situation === 'prelaunch'
                  ) {
                    continue;
                  }
                  const vBody = CELESTIAL_MAP[v.soiBodyId];
                  if (!vBody) continue;
                  const orb =
                    v.orbit ?? stateToOrbit(v.x, v.y, v.vx, v.vy, vBody, save.utSec);
                  const nextState = orbitToState(orb, vBody.mu, safeTargetUt);
                  v.x = nextState.x;
                  v.y = nextState.y;
                  v.vx = nextState.vx;
                  v.vy = nextState.vy;
                  const rNow = Math.hypot(v.x, v.y);
                  v.altitudeSeaLevelM = rNow - vBody.radiusM;
                  v.altitudeTerrainM =
                    rNow - (vBody.radiusM + sampleTerrainElevationM(vBody, Math.atan2(v.y, v.x)));
                  v.orbitalSpeedMS = Math.hypot(v.vx, v.vy);
                  v.missionTimeSec += dtJump;
                  v.orbit = stateToOrbit(v.x, v.y, v.vx, v.vy, vBody, safeTargetUt);
                }
                save.utSec = safeTargetUt;
                useGameStore.getState().saveNow();
              }
              if (clippedByDanger) {
                pushToast(
                  lang === 'zh'
                    ? '航线途中即将再入大气或接近地表，已自动停止在安全高度前'
                    : 'Trajectory enters atmosphere/terrain; warp stopped at safe altitude',
                  'warning'
                );
              }
              setHudTick((t) => t + 1);
            }}
          >
            {lang === 'zh' ? '快进至点火前15s' : 'Warp to Node'}
          </button>
          <button
            type="button"
            className="sw-btn sw-btn-danger"
            style={{ minHeight: 44, padding: '0 12px', fontSize: 12 }}
            onClick={() => {
              activeVessel.maneuverNode = null;
              useGameStore.getState().saveNow();
              setHudTick((t) => t + 1);
            }}
          >
            {lang === 'zh' ? '删除节点' : 'Delete'}
          </button>
        </div>
      )}

      {/* 3. 右上角：全船资源面板 + 乘员实时表情头像舱 + 地球着陆回收按钮 + 沙盒太阳系观光传送台（208px 窄屏友好） */}
      <div
        style={{
          position: 'absolute',
          top: 'calc(var(--safe-top) + 10px)',
          right: 'calc(var(--safe-right) + 10px)',
          width: 208,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          zIndex: 30,
        }}
      >
        {/* 资源条 */}
        {resourceTotals.length > 0 && (
          <div
            className="sw-glass-panel"
            style={{
              borderRadius: 13,
              padding: '8px 8px',
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
            }}
          >
            {resourceTotals.map(([rType, val]) => (
              <ResourceBarRow
                key={rType}
                type={rType}
                current={val.cur}
                max={val.max}
                lang={lang}
              />
            ))}
          </div>
        )}

        {/* 乘员舱实时表情与一键 EVA */}
        {crewOnBoard.length > 0 && !activeEva && (
          <div
            className="sw-glass-panel"
            style={{
              borderRadius: 12,
              padding: '8px 8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <AstronautPortraitSvg
                profile={crewOnBoard[0]}
                size={40}
                expression={crewExpression}
              />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {crewOnBoard[0].name}
                </div>
                <div style={{ fontSize: 10.5, color: UI_COLORS.textSecondary }}>
                  {crewOnBoard.length > 1 ? `+${crewOnBoard.length - 1} 名同乘` : '舱内值守'}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="sw-btn sw-btn-primary"
              onClick={() => startEvaFromVessel()}
              style={{ minHeight: 44, minWidth: 52, padding: '0 10px', fontSize: 12 }}
            >
              EVA
            </button>
          </div>
        )}

        {/* 地球安全着陆/溅落后的一键回收结算 */}
        {canRecover && (
          <button
            type="button"
            className="sw-btn sw-btn-launch"
            onClick={() => {
              audioEngine.playUiClick();
              recoverActiveVessel();
            }}
            style={{ width: '100%', minHeight: 46, borderRadius: 12, fontSize: 12.5 }}
          >
            <ActionIcon name="star" size={15} />
            <span>{lang === 'zh' ? '回收载具并结算科研' : 'Recover Vessel'}</span>
          </button>
        )}

        {/* 沙盒专属：太阳系 26 天体 & 知名地标 & 8 大彩蛋观光瞬移台 */}
        {save.mode === 'sandbox' && activeVessel && (
          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              setTeleportOpen(true);
            }}
            style={{
              width: '100%',
              minHeight: 44,
              borderRadius: 11,
              borderColor: UI_COLORS.milestoneGold,
              color: UI_COLORS.milestoneGold,
              fontSize: 12,
            }}
          >
            <ActionIcon name="teleport" size={16} />
            <span>{lang === 'zh' ? '太阳系奇观观光瞬移' : 'Solar System Teleport'}</span>
          </button>
        )}

        <button
          type="button"
          className="sw-btn"
          onClick={() => {
            audioEngine.stopEngineLoop();
            useGameStore.getState().saveNow();
            setScreen('spaceCenter');
          }}
          style={{ width: '100%', minHeight: 44, fontSize: 12 }}
        >
          {lang === 'zh' ? '返回赤道星港' : 'Space Center'}
        </button>
      </div>

      {/* 飞船零件点击上下文操作面板（所有按钮 >= 44×44 px） */}
      {selectedFlightPart && selectedFlightDef && activeVessel && (
        <div
          className="sw-glass-panel sw-dialog-anim"
          style={{
            position: 'absolute',
            bottom: 'calc(var(--safe-bottom) + 132px)',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'min(372px, 90vw)',
            borderRadius: 14,
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            zIndex: 38,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong style={{ fontSize: 14.5 }}>
                {lang === 'zh' ? selectedFlightDef.nameZh : selectedFlightDef.nameEn}
              </strong>
              <div className="sw-tabular" style={{ fontSize: 11.5, color: UI_COLORS.textSecondary }}>
                {Math.round(selectedFlightPart.tempK)} K / {selectedFlightPart.maxTempK} K
              </div>
            </div>
            <button
              type="button"
              className="sw-btn sw-btn-icon"
              aria-label="Close part menu"
              onClick={() => setSelectedPartId(null)}
              style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
            >
              <ActionIcon name="close" size={16} />
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {selectedFlightDef.capabilities.science && (
              <button
                type="button"
                className="sw-btn sw-btn-primary"
                style={{ flex: 1, minHeight: 46 }}
                onClick={() => {
                  runPartScienceExperiment(selectedFlightPart.instanceId);
                  setSelectedPartId(null);
                }}
              >
                {lang === 'zh'
                  ? `采集：${selectedFlightDef.capabilities.science.experimentNameZh}`
                  : 'Run Experiment'}
              </button>
            )}

            {selectedFlightDef.capabilities.isDeployable && (
              <button
                type="button"
                className="sw-btn"
                style={{ flex: 1, minHeight: 46 }}
                onClick={() => {
                  selectedFlightPart.deployed = !selectedFlightPart.deployed;
                  useGameStore.getState().saveNow();
                  setHudTick((t) => t + 1);
                }}
              >
                {selectedFlightPart.deployed
                  ? lang === 'zh'
                    ? '收起机构'
                    : 'Retract'
                  : lang === 'zh'
                    ? selectedFlightDef.capabilities.deployLabelZh ?? '展开机构'
                    : 'Deploy'}
              </button>
            )}

            {selectedFlightDef.resolve(selectedFlightPart.variant).engine && (
              <button
                type="button"
                className="sw-btn"
                style={{ flex: 1, minHeight: 46 }}
                onClick={() => {
                  selectedFlightPart.engineActive = !selectedFlightPart.engineActive;
                  useGameStore.getState().saveNow();
                  setHudTick((t) => t + 1);
                }}
              >
                {selectedFlightPart.engineActive
                  ? lang === 'zh'
                    ? '关闭此发动机'
                    : 'Shutdown Engine'
                  : lang === 'zh'
                    ? '点燃此发动机'
                    : 'Activate Engine'}
              </button>
            )}

            {selectedFlightDef.resolve(selectedFlightPart.variant).engine?.dualModeClosed && (
              <button
                type="button"
                className="sw-btn sw-btn-primary"
                style={{ flex: 1, minHeight: 46 }}
                onClick={() => {
                  selectedFlightPart.variant = {
                    ...selectedFlightPart.variant,
                    dualMode:
                      selectedFlightPart.variant.dualMode === 'closedCycle'
                        ? 'airBreathing'
                        : 'closedCycle',
                  };
                  pushToast(
                    selectedFlightPart.variant.dualMode === 'closedCycle'
                      ? '已切换至闭式火箭推进模态'
                      : '已切换至大气吸气模态',
                    'info'
                  );
                  useGameStore.getState().saveNow();
                  setHudTick((t) => t + 1);
                }}
              >
                {lang === 'zh' ? '切换双模态循环' : 'Switch Mode'}
              </button>
            )}

            {selectedFlightDef.capabilities.parachute && (
              <button
                type="button"
                className="sw-btn sw-btn-launch"
                style={{ flex: 1, minHeight: 46 }}
                onClick={() => {
                  if (selectedFlightPart.chuteState === 'stowed') {
                    selectedFlightPart.chuteState = 'armed';
                    audioEngine.playParachuteDeploy();
                    useGameStore.getState().notifyStagePartsActivatedInFlight(
                      [selectedFlightPart.partId],
                      activeVessel
                    );
                  } else if (
                    selectedFlightPart.chuteState === 'semi' ||
                    selectedFlightPart.chuteState === 'full'
                  ) {
                    selectedFlightPart.chuteState = 'cut';
                  }
                  useGameStore.getState().saveNow();
                  setHudTick((t) => t + 1);
                }}
              >
                {selectedFlightPart.chuteState === 'stowed'
                  ? lang === 'zh'
                    ? '预备开伞'
                    : 'Deploy Chute'
                  : lang === 'zh'
                    ? '切断伞绳'
                    : 'Cut Chute'}
              </button>
            )}

            {selectedFlightPart.crewIds.length > 0 && (
              <button
                type="button"
                className="sw-btn sw-btn-primary"
                style={{ flex: 1, minHeight: 46 }}
                onClick={() => {
                  startEvaFromVessel(selectedFlightPart.instanceId);
                  setSelectedPartId(null);
                }}
              >
                {lang === 'zh' ? '宇航员出舱 EVA' : 'Crew EVA'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4. 左下左手拇指操控区（飞船姿态左/右转 + 7种SAS + RCS十字键；EVA 时自动切换行走跳跃插旗！） */}
      <div
        style={{
          position: 'absolute',
          bottom: 'calc(var(--safe-bottom) + 12px)',
          left: 'calc(var(--safe-left) + 12px)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          zIndex: 30,
        }}
      >
        {activeEva ? (
          /* EVA 舱外宇航员专属触控面板 */
          <div
            className="sw-glass-panel"
            style={{
              borderRadius: 14,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700, color: UI_COLORS.accentBlue }}>
              EVA · {activeEva.name} ({lang === 'zh' ? '喷气燃料' : 'EVA Fuel'}{' '}
              {Math.round(activeEva.jetpackFuel)}%)
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="sw-btn"
                {...bindHoldControl((act) => {
                  controlsRef.current.steerLeft = act;
                })}
                style={{ width: 64, height: 56, touchAction: 'none' }}
              >
                ◀
              </button>
              <button
                type="button"
                className="sw-btn"
                {...bindHoldControl((act) => {
                  controlsRef.current.evaJump = act;
                })}
                style={{ width: 64, height: 56, touchAction: 'none' }}
              >
                ▲
              </button>
              <button
                type="button"
                className="sw-btn"
                {...bindHoldControl((act) => {
                  controlsRef.current.steerRight = act;
                })}
                style={{ width: 64, height: 56, touchAction: 'none' }}
              >
                ▶
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {activeEva.grounded && activeEva.flagsRemaining > 0 && (
                <button
                  type="button"
                  className="sw-btn"
                  style={{ borderColor: UI_COLORS.milestoneGold, color: UI_COLORS.milestoneGold }}
                  onClick={() => setFlagModalOpen(true)}
                >
                  <ActionIcon name="flag" size={16} />
                  <span>{lang === 'zh' ? '插旗留念' : 'Plant Flag'}</span>
                </button>
              )}
              {activeEva.grounded && activeEva.hasSurfaceExpPack && (
                <button
                  type="button"
                  className="sw-btn sw-btn-primary"
                  onClick={deploySurfaceExperimentFromEva}
                >
                  {lang === 'zh' ? '部署实验站' : 'Deploy Science'}
                </button>
              )}
              <button
                type="button"
                className="sw-btn sw-btn-launch"
                onClick={boardVesselFromEva}
              >
                {lang === 'zh' ? '返回舱内' : 'Board'}
              </button>
            </div>
          </div>
        ) : (
          activeVessel && (
            <>
              {/* 7 个 SAS 姿态目标模式快捷圆钮 */}
              {activeVessel.sasMode !== 'off' && (
                <div
                  className="sw-glass-panel"
                  style={{
                    borderRadius: 12,
                    padding: 6,
                    display: 'flex',
                    gap: 4,
                    flexWrap: 'wrap',
                    maxWidth: 224,
                  }}
                >
                  {(
                    [
                      'stability',
                      'prograde',
                      'retrograde',
                      'radialOut',
                      'radialIn',
                      'target',
                      'maneuver',
                    ] as SASMode[]
                  ).map((m) => {
                    const active = activeVessel.sasMode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          audioEngine.playUiClick();
                          if (m === 'stability') {
                            activeVessel.sasTargetAngle = activeVessel.angle;
                          }
                          activeVessel.sasMode = m;
                          useGameStore.getState().saveNow();
                          setHudTick((t) => t + 1);
                        }}
                        title={m}
                        style={{
                          width: 44,
                          height: 44,
                          minWidth: 44,
                          minHeight: 44,
                          borderRadius: 10,
                          border: `1px solid ${active ? UI_COLORS.accentBlue : UI_COLORS.border}`,
                          backgroundColor: active ? 'rgba(185, 185, 185, 0.24)' : 'rgba(4, 4, 4, 0.7)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <SASModeIcon mode={m} size={20} />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* RCS 平移十字键折叠抽屉 */}
              {rcsPadOpen && (
                <div
                  className="sw-glass-panel"
                  style={{
                    borderRadius: 12,
                    padding: 6,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 44px)',
                    gap: 4,
                    width: 'fit-content',
                  }}
                >
                  <span />
                  <button
                    type="button"
                    className="sw-btn"
                    style={{ width: 44, height: 44, minWidth: 44, minHeight: 44, padding: 0, touchAction: 'none' }}
                    {...bindHoldControl((act) => {
                      controlsRef.current.rcsFwd = act ? 1 : 0;
                    })}
                  >
                    ▲
                  </button>
                  <span />
                  <button
                    type="button"
                    className="sw-btn"
                    style={{ width: 44, height: 44, minWidth: 44, minHeight: 44, padding: 0, touchAction: 'none' }}
                    {...bindHoldControl((act) => {
                      controlsRef.current.rcsRight = act ? -1 : 0;
                    })}
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    className="sw-btn"
                    style={{ width: 44, height: 44, minWidth: 44, minHeight: 44, padding: 0, touchAction: 'none' }}
                    {...bindHoldControl((act) => {
                      controlsRef.current.rcsFwd = act ? -1 : 0;
                    })}
                  >
                    ▼
                  </button>
                  <button
                    type="button"
                    className="sw-btn"
                    style={{ width: 44, height: 44, minWidth: 44, minHeight: 44, padding: 0, touchAction: 'none' }}
                    {...bindHoldControl((act) => {
                      controlsRef.current.rcsRight = act ? 1 : 0;
                    })}
                  >
                    ▶
                  </button>
                </div>
              )}

              {/* 左转 / 右转 84×84 大触控力矩按钮（带指针捕获，滑出按钮边界松手绝不卡死） */}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="sw-glass-panel"
                  {...bindHoldControl((act) => {
                    controlsRef.current.steerLeft = act;
                  })}
                  style={{
                    width: 84,
                    height: 84,
                    minWidth: 84,
                    minHeight: 84,
                    borderRadius: 18,
                    color: UI_COLORS.textPrimary,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    cursor: 'pointer',
                    touchAction: 'none',
                  }}
                >
                  <ActionIcon name="rotateLeft" size={28} />
                  <span style={{ fontSize: 11.5, fontWeight: 700 }}>A / ↺</span>
                </button>

                <button
                  type="button"
                  className="sw-glass-panel"
                  {...bindHoldControl((act) => {
                    controlsRef.current.steerRight = act;
                  })}
                  style={{
                    width: 84,
                    height: 84,
                    minWidth: 84,
                    minHeight: 84,
                    borderRadius: 18,
                    color: UI_COLORS.textPrimary,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    cursor: 'pointer',
                    touchAction: 'none',
                  }}
                >
                  <ActionIcon name="rotateRight" size={28} />
                  <span style={{ fontSize: 11.5, fontWeight: 700 }}>D / ↻</span>
                </button>
              </div>
            </>
          )
        )}
      </div>

      {/* 5. 底部居中：2D 姿态导航盘 (Navball) + SAS / RCS / 起落 / 照明 / 刹车(P0-11) / 视角切换 六大飞控开关 */}
      {activeVessel && !activeEva && (
        <div
          className="sw-glass-panel"
          style={{
            position: 'absolute',
            bottom: 'calc(var(--safe-bottom) + 10px)',
            left: '50%',
            transform: 'translateX(-50%)',
            borderRadius: 18,
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            zIndex: 30,
          }}
        >
          {/* 2D 姿态仪表盘 SVG（固定当地天顶蓝天/天底棕地地平线，船头指针与顺行矢量精准对应真实俯仰角） */}
          {(() => {
            const localUp = Math.atan2(activeVessel.y, activeVessel.x);
            const relPitchRad = activeVessel.angle - localUp; // 0 为垂直天顶朝上，-π/2 为向东水平飞行
            const hasVel = Math.hypot(activeVessel.vx, activeVessel.vy) > 0.5;
            const velAngle = hasVel
              ? Math.atan2(activeVessel.vy, activeVessel.vx) - localUp
              : 0;
            const proX = 44 - Math.sin(velAngle) * 29;
            const proY = 44 - Math.cos(velAngle) * 29;
            const noseX = 44 - Math.sin(relPitchRad) * 31;
            const noseY = 44 - Math.cos(relPitchRad) * 31;

            return (
              <svg width={88} height={88} viewBox="0 0 88 88" style={{ flexShrink: 0 }}>
                <defs>
                  <clipPath id="navClip">
                    <circle cx="44" cy="44" r="38" />
                  </clipPath>
                </defs>
                <g clipPath="url(#navClip)">
                  <rect x="0" y="0" width="88" height="44" fill="#888888" />
                  <rect x="0" y="44" width="88" height="44" fill="#858585" />
                  <line x1="28" y1="29" x2="60" y2="29" stroke="rgba(255, 255, 255, 0.28)" strokeWidth="1" />
                  <line x1="33" y1="17" x2="55" y2="17" stroke="rgba(255, 255, 255, 0.22)" strokeWidth="1" />
                  <line x1="28" y1="59" x2="60" y2="59" stroke="rgba(255, 255, 255, 0.22)" strokeWidth="1" />
                  <line x1="0" y1="44" x2="88" y2="44" stroke="#ffffff" strokeWidth="1.5" />
                  <line x1="44" y1="6" x2="44" y2="82" stroke="rgba(255, 255, 255, 0.16)" strokeWidth="1" strokeDasharray="2 3" />
                </g>
                <circle cx="44" cy="44" r="38" fill="none" stroke={UI_COLORS.border} strokeWidth="2.5" />
                {/* 顺行速度标记 */}
                {hasVel && (
                  <g>
                    <circle cx={proX} cy={proY} r="4.5" fill="none" stroke={UI_COLORS.attitudePrograde} strokeWidth="2" />
                    <circle cx={proX} cy={proY} r="1.3" fill={UI_COLORS.attitudePrograde} />
                  </g>
                )}
                {/* 船头指向线 */}
                <line x1="44" y1="44" x2={noseX} y2={noseY} stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
                <circle cx={noseX} cy={noseY} r="2.2" fill="#ffffff" />
                <circle cx="44" cy="44" r="3" fill={UI_COLORS.warning} />
              </svg>
            );
          })()}

          {/* 六大飞控系统 46×48 触控开关 */}
          <div style={{ display: 'flex', gap: 5 }}>
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                if (activeVessel.sasMode === 'off') {
                  activeVessel.sasTargetAngle = activeVessel.angle;
                  activeVessel.sasMode = 'stability';
                } else {
                  activeVessel.sasMode = 'off';
                }
                useGameStore.getState().saveNow();
                setHudTick((t) => t + 1);
              }}
              style={{
                minWidth: 46,
                minHeight: 48,
                borderRadius: 11,
                border: `1px solid ${activeVessel.sasMode !== 'off' ? UI_COLORS.accentBlue : UI_COLORS.border}`,
                backgroundColor:
                  activeVessel.sasMode !== 'off' ? 'rgba(185, 185, 185, 0.26)' : 'rgba(4, 4, 4, 0.65)',
                color: activeVessel.sasMode !== 'off' ? '#ffffff' : UI_COLORS.textSecondary,
                fontWeight: 700,
                fontSize: 11.5,
                cursor: 'pointer',
              }}
            >
              SAS
            </button>

            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                activeVessel.rcsEnabled = !activeVessel.rcsEnabled;
                setRcsPadOpen(activeVessel.rcsEnabled);
                setHudTick((t) => t + 1);
              }}
              style={{
                minWidth: 46,
                minHeight: 48,
                borderRadius: 11,
                border: `1px solid ${activeVessel.rcsEnabled ? UI_COLORS.success : UI_COLORS.border}`,
                backgroundColor: activeVessel.rcsEnabled
                  ? 'rgba(199, 199, 199, 0.22)'
                  : 'rgba(4, 4, 4, 0.65)',
                color: activeVessel.rcsEnabled ? UI_COLORS.success : UI_COLORS.textSecondary,
                fontWeight: 700,
                fontSize: 11.5,
                cursor: 'pointer',
              }}
            >
              RCS
            </button>

            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                activeVessel.gearDeployed = !activeVessel.gearDeployed;
                for (const p of activeVessel.parts) {
                  if (PART_CATALOG[p.partId]?.capabilities.landingGear) {
                    p.deployed = activeVessel.gearDeployed;
                  }
                }
                setHudTick((t) => t + 1);
              }}
              style={{
                minWidth: 46,
                minHeight: 48,
                borderRadius: 11,
                border: `1px solid ${activeVessel.gearDeployed ? UI_COLORS.warning : UI_COLORS.border}`,
                backgroundColor: activeVessel.gearDeployed
                  ? 'rgba(214, 214, 214, 0.22)'
                  : 'rgba(4, 4, 4, 0.65)',
                color: activeVessel.gearDeployed ? UI_COLORS.warning : UI_COLORS.textSecondary,
                fontWeight: 700,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {lang === 'zh' ? '起落' : 'GEAR'}
            </button>

            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                activeVessel.lightsEnabled = !activeVessel.lightsEnabled;
                setHudTick((t) => t + 1);
              }}
              style={{
                minWidth: 46,
                minHeight: 48,
                borderRadius: 11,
                border: `1px solid ${activeVessel.lightsEnabled ? '#eeeeee' : UI_COLORS.border}`,
                backgroundColor: activeVessel.lightsEnabled
                  ? 'rgba(238, 238, 238, 0.2)'
                  : 'rgba(4, 4, 4, 0.65)',
                color: activeVessel.lightsEnabled ? '#eeeeee' : UI_COLORS.textSecondary,
                fontWeight: 700,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {lang === 'zh' ? '照明' : 'LIGHT'}
            </button>

            {/* P0-11: 触控刹车 / 气动减速板开关 (B) */}
            <button
              type="button"
              title="Brakes (B)"
              onClick={() => {
                audioEngine.playUiClick();
                activeVessel.brakesEnabled = !activeVessel.brakesEnabled;
                for (const p of activeVessel.parts) {
                  if (PART_CATALOG[p.partId]?.capabilities.isAirbrake) {
                    p.deployed = activeVessel.brakesEnabled;
                  }
                }
                setHudTick((t) => t + 1);
              }}
              style={{
                minWidth: 46,
                minHeight: 48,
                borderRadius: 11,
                border: `1px solid ${activeVessel.brakesEnabled ? UI_COLORS.danger : UI_COLORS.border}`,
                backgroundColor: activeVessel.brakesEnabled
                  ? 'rgba(182, 182, 182, 0.24)'
                  : 'rgba(4, 4, 4, 0.65)',
                color: activeVessel.brakesEnabled ? '#d4d4d4' : UI_COLORS.textSecondary,
                fontWeight: 700,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {lang === 'zh' ? '刹车' : 'BRK'}
            </button>

            {/* P0-1: 当地天顶朝上 vs 自由轨道视角切换 (V) */}
            <button
              type="button"
              title="Camera Orientation (V)"
              onClick={() => {
                audioEngine.playUiClick();
                setCameraMode((cm) => (cm === 'surfaceUp' ? 'freeOrbit' : 'surfaceUp'));
              }}
              style={{
                minWidth: 46,
                minHeight: 48,
                borderRadius: 11,
                border: `1px solid ${cameraMode === 'surfaceUp' ? UI_COLORS.scienceBlue : UI_COLORS.border}`,
                backgroundColor:
                  cameraMode === 'surfaceUp' ? 'rgba(211, 211, 211, 0.18)' : 'rgba(4, 4, 4, 0.65)',
                color: cameraMode === 'surfaceUp' ? UI_COLORS.scienceBlue : UI_COLORS.textSecondary,
                fontWeight: 700,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {cameraMode === 'surfaceUp'
                ? lang === 'zh'
                  ? '天顶'
                  : 'UP'
                : lang === 'zh'
                  ? '自由'
                  : 'FREE'}
            </button>
          </div>
        </div>
      )}

      {/* 6. 右下右手拇指操控区：64×256 px 标准触控节流阀 + 86×86 防误触分级点火大按钮 */}
      {activeVessel && !activeEva && (
        <div
          style={{
            position: 'absolute',
            bottom: 'calc(var(--safe-bottom) + 12px)',
            right: 'calc(var(--safe-right) + 12px)',
            display: 'flex',
            alignItems: 'flex-end',
            gap: 10,
            zIndex: 30,
          }}
        >
          {/* 竖向节流阀总成（总宽 64px，总高 ~256px，所有按钮 >= 44px） */}
          <div
            className="sw-glass-panel"
            style={{
              width: 64,
              borderRadius: 14,
              padding: 6,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                activeVessel.throttle = 1;
                setHudTick((t) => t + 1);
              }}
              style={{
                width: 52,
                minWidth: 52,
                minHeight: 44,
                borderRadius: 9,
                border: `1px solid ${UI_COLORS.border}`,
                backgroundColor: 'rgba(185, 185, 185, 0.18)',
                color: '#ffffff',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {lang === 'zh' ? '满推' : '100%'}
            </button>

            {/* 竖向触控轨道 (44×144 px 宽裕拇指滑槽 + 横向防滑推柄) */}
            <div
              onPointerDown={(e) => {
                const el = e.currentTarget;
                const updateThrottle = (clientY: number) => {
                  const r = el.getBoundingClientRect();
                  const ratio = 1 - (clientY - r.top) / r.height;
                  activeVessel.throttle = Math.max(0, Math.min(1, ratio));
                  setHudTick((t) => t + 1);
                };
                updateThrottle(e.clientY);
                const mv = (ev: PointerEvent) => updateThrottle(ev.clientY);
                const up = () => {
                  window.removeEventListener('pointermove', mv);
                  window.removeEventListener('pointerup', up);
                  window.removeEventListener('pointercancel', up);
                };
                window.addEventListener('pointermove', mv);
                window.addEventListener('pointerup', up);
                window.addEventListener('pointercancel', up);
              }}
              style={{
                position: 'relative',
                width: 44,
                height: 144,
                borderRadius: 10,
                backgroundColor: 'rgba(4, 4, 4, 0.88)',
                border: `1px solid ${UI_COLORS.border}`,
                overflow: 'hidden',
                cursor: 'ns-resize',
                touchAction: 'none',
              }}
            >
              {[25, 50, 75].map((pct) => (
                <div
                  key={pct}
                  style={{
                    position: 'absolute',
                    left: 6,
                    right: 6,
                    bottom: `${pct}%`,
                    height: 1,
                    backgroundColor: 'rgba(220, 220, 220, 0.18)',
                    pointerEvents: 'none',
                  }}
                />
              ))}
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: `${activeVessel.throttle * 100}%`,
                  background: 'linear-gradient(180deg, #cccccc 0%, #b9b9b9 100%)',
                }}
              />
              {/* 实体防滑推柄指示线 */}
              <div
                style={{
                  position: 'absolute',
                  left: 2,
                  right: 2,
                  bottom: `calc(${activeVessel.throttle * 100}% - 4px)`,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: '#f4f4f4',
                  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.65)',
                  pointerEvents: 'none',
                }}
              />
              <span
                className="sw-tabular"
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#ffffff',
                  textShadow: '0 1px 4px #000000',
                  pointerEvents: 'none',
                }}
              >
                {Math.round(activeVessel.throttle * 100)}%
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                activeVessel.throttle = 0;
                setHudTick((t) => t + 1);
              }}
              style={{
                width: 52,
                minWidth: 52,
                minHeight: 44,
                borderRadius: 9,
                border: `1px solid ${UI_COLORS.border}`,
                backgroundColor: 'rgba(182, 182, 182, 0.16)',
                color: UI_COLORS.danger,
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {lang === 'zh' ? '关车' : 'OFF'}
            </button>
          </div>

          {/* 86×86 px 分级点火大按钮 (触屏与鼠标统一一点即发，内置 220ms 防连跳保护) */}
          <button
            type="button"
            data-tutorial="flight-stage"
            onPointerDown={(e) => {
              if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
              e.preventDefault();
              stagePointerHandledRef.current = true;
              executeStage();
            }}
            onClick={(e) => {
              if (stagePointerHandledRef.current || e.detail > 0) {
                stagePointerHandledRef.current = false;
                return;
              }
              executeStage();
            }}
            style={{
              position: 'relative',
              width: 86,
              height: 86,
              minWidth: 86,
              minHeight: 86,
              borderRadius: 20,
              border: `2px solid ${UI_COLORS.warning}`,
              background: 'linear-gradient(180deg, rgba(207, 207, 207, 0.32) 0%, rgba(164, 164, 164, 0.42) 100%)',
              color: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              cursor: 'pointer',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
              touchAction: 'manipulation',
            }}
          >
            <ActionIcon name="launch" size={26} color={UI_COLORS.warning} />
            <span style={{ fontSize: 12.5, fontWeight: 800, letterSpacing: '0.05em' }}>
              {lang === 'zh' ? '分级点火' : 'STAGE'}
            </span>
            <span className="sw-tabular" style={{ fontSize: 10, color: UI_COLORS.milestoneGold }}>
              S{activeVessel.currentStageCursor + 1}/{Math.max(1, activeVessel.stages.length)}
            </span>
          </button>
        </div>
      )}

      {/* 飞行暂停与任务回退菜单模态窗 */}
      <ModalDialog
        open={pauseMenuOpen && !isVesselDestroyed}
        title={lang === 'zh' ? '任务飞行已暂停' : 'Flight Paused'}
        width={430}
        onClose={() => {
          setPauseMenuOpen(false);
          setPaused(false);
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            className="sw-btn sw-btn-primary"
            style={{ width: '100%', minHeight: 46 }}
            onClick={() => {
              audioEngine.playUiClick();
              setPauseMenuOpen(false);
              setPaused(false);
            }}
          >
            <ActionIcon name="play" size={16} />
            <span>{lang === 'zh' ? '继续任务飞行' : 'Resume Flight'}</span>
          </button>

          {preLaunchSnapshot && (
            <>
              <button
                type="button"
                className="sw-btn sw-btn-launch"
                style={{ width: '100%', minHeight: 46 }}
                onClick={() => {
                  audioEngine.stopEngineLoop();
                  audioEngine.playUiClick();
                  if (revertToLaunch()) {
                    resetFlightTransientUiState();
                  }
                }}
              >
                <ActionIcon name="launch" size={16} />
                <span>
                  {lang === 'zh'
                    ? '重新发射（退回发射台 / 跑道起点）'
                    : 'Revert to Launch'}
                </span>
              </button>

              <button
                type="button"
                className="sw-btn"
                style={{
                  width: '100%',
                  minHeight: 46,
                  borderColor: UI_COLORS.milestoneGold,
                  color: UI_COLORS.milestoneGold,
                }}
                onClick={() => {
                  audioEngine.stopEngineLoop();
                  audioEngine.playUiClick();
                  setPauseMenuOpen(false);
                  setPaused(false);
                  revertToEditor();
                }}
              >
                <span>
                  {lang === 'zh'
                    ? '回退至组装车间（退还本次试飞经费）'
                    : 'Revert to Editor (Refund)'}
                </span>
              </button>
            </>
          )}

          <button
            type="button"
            className="sw-btn"
            style={{ width: '100%', minHeight: 46 }}
            onClick={() => {
              audioEngine.playUiClick();
              setSettingsOpen(true);
            }}
          >
            <ActionIcon name="settings" size={16} />
            <span>{lang === 'zh' ? '系统与视听设置' : 'Settings'}</span>
          </button>

          <button
            type="button"
            className="sw-btn"
            style={{ width: '100%', minHeight: 46 }}
            onClick={() => {
              audioEngine.stopEngineLoop();
              useGameStore.getState().saveNow();
              setPauseMenuOpen(false);
              setPaused(false);
              setScreen('spaceCenter');
            }}
          >
            <span>
              {lang === 'zh'
                ? '保存飞行进度并返回赤道星港'
                : 'Save & Return to Space Center'}
            </span>
          </button>
        </div>
      </ModalDialog>

      {/* 载具全毁爆炸后的飞行事故结算与一键回退弹窗 */}
      <ModalDialog
        open={isVesselDestroyed}
        title={lang === 'zh' ? '飞行事故报告 · 载具已损毁' : 'Flight Report · Vessel Destroyed'}
        width={460}
        onClose={() => acknowledgeVesselDestroyed('spaceCenter')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 11,
              backgroundColor: 'rgba(182, 182, 182, 0.12)',
              border: `1px solid ${UI_COLORS.danger}66`,
              fontSize: 13.5,
              color: UI_COLORS.textPrimary,
              lineHeight: 1.55,
            }}
          >
            <div>
              {lang === 'zh'
                ? `「${lastKnownFocusRef.current?.vesselName ?? '当前航天器'}」在任务用时 ${formatMissionTime(lastKnownFocusRef.current?.missionTimeSec ?? 0)} 时因高速撞击或极端气动热负荷解体损毁。`
                : `The spacecraft was destroyed at MET ${formatMissionTime(lastKnownFocusRef.current?.missionTimeSec ?? 0)} due to impact or thermal overload.`}
            </div>
            {preLaunchSnapshot && (
              <div style={{ fontSize: 12, color: UI_COLORS.textSecondary, marginTop: 6 }}>
                {lang === 'zh'
                  ? '你可以直接退回本次发射起点重试，或回退至组装车间调整分级、推重比与降落伞配置（试飞经费全额退还）。'
                  : 'You may revert to launch or return to the editor with a full refund to adjust your design.'}
              </div>
            )}
          </div>

          {preLaunchSnapshot && (
            <>
              <button
                type="button"
                className="sw-btn sw-btn-launch"
                style={{ width: '100%', minHeight: 46 }}
                onClick={() => {
                  audioEngine.stopEngineLoop();
                  audioEngine.playUiClick();
                  if (revertToLaunch()) {
                    resetFlightTransientUiState();
                  }
                }}
              >
                <ActionIcon name="launch" size={16} />
                <span>
                  {lang === 'zh' ? '重新发射（退回发射台 / 跑道）' : 'Revert to Launch'}
                </span>
              </button>

              <button
                type="button"
                className="sw-btn sw-btn-primary"
                style={{ width: '100%', minHeight: 46 }}
                onClick={() => {
                  audioEngine.stopEngineLoop();
                  audioEngine.playUiClick();
                  setPauseMenuOpen(false);
                  setPaused(false);
                  revertToEditor();
                }}
              >
                <span>
                  {lang === 'zh'
                    ? '回退至组装车间修改设计（退还经费）'
                    : 'Revert to Editor (Modify & Refund)'}
                </span>
              </button>
            </>
          )}

          {!preLaunchSnapshot && (
            <button
              type="button"
              className="sw-btn sw-btn-primary"
              style={{ width: '100%', minHeight: 46 }}
              onClick={() => {
                audioEngine.stopEngineLoop();
                acknowledgeVesselDestroyed('vab');
              }}
            >
              <span>{lang === 'zh' ? '前往组装车间改进设计' : 'Go to Vehicle Assembly'}</span>
            </button>
          )}

          <button
            type="button"
            className="sw-btn"
            style={{ width: '100%', minHeight: 46 }}
            onClick={() => {
              audioEngine.stopEngineLoop();
              acknowledgeVesselDestroyed('spaceCenter');
            }}
          >
            <span>{lang === 'zh' ? '确认损失并返回赤道星港' : 'Confirm & Return to Space Center'}</span>
          </button>
        </div>
      </ModalDialog>

      {/* EVA 插旗纪念弹窗 */}
      <ModalDialog
        open={flagModalOpen}
        title={lang === 'zh' ? '插下星途探索纪念旗帜' : 'Plant Commemorative Flag'}
        width={440}
        onClose={() => setFlagModalOpen(false)}
        footer={
          <button
            type="button"
            className="sw-btn sw-btn-launch"
            onClick={() => {
              plantFlagOnSurface(flagTitle, flagPlaque);
              setFlagTitle('');
              setFlagPlaque('');
              setFlagModalOpen(false);
            }}
          >
            {lang === 'zh' ? '立旗铭刻' : 'Plant Flag'}
          </button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input
            type="text"
            value={flagTitle}
            onChange={(e) => setFlagTitle(e.target.value)}
            placeholder={lang === 'zh' ? '着陆点名称 (如：静海一号基地)...' : 'Site Title...'}
            style={{
              height: 46,
              minHeight: 46,
              padding: '0 12px',
              borderRadius: 8,
              border: `1px solid ${UI_COLORS.border}`,
              backgroundColor: UI_COLORS.panelInput,
              color: UI_COLORS.textPrimary,
            }}
          />
          <textarea
            rows={3}
            value={flagPlaque}
            onChange={(e) => setFlagPlaque(e.target.value)}
            placeholder={lang === 'zh' ? '铭牌题词：个人的一小步，全人类的一大步...' : 'Plaque inscription...'}
            style={{
              padding: 12,
              borderRadius: 8,
              border: `1px solid ${UI_COLORS.border}`,
              backgroundColor: UI_COLORS.panelInput,
              color: UI_COLORS.textPrimary,
              resize: 'none',
            }}
          />
        </div>
      </ModalDialog>

      {/* 沙盒太阳系 26 天体 & 知名地标 & 8 大深空彩蛋观光瞬移测试台 */}
      <ModalDialog
        open={teleportOpen}
        title={lang === 'zh' ? '沙盒太阳系 26 天体 · 知名地标 · 秘闻彩蛋观光瞬移台' : 'Solar System Sightseeing Teleporter'}
        width={780}
        onClose={() => setTeleportOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {ALL_CELESTIAL_BODIES.map((b) => {
              const act = b.id === tpBodyId;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setTpBodyId(b.id)}
                  style={{
                    padding: '6px 12px',
                    minWidth: 48,
                    minHeight: 44,
                    borderRadius: 999,
                    border: `1px solid ${act ? b.themeColor : UI_COLORS.border}`,
                    backgroundColor: act ? `${b.themeColor}33` : 'rgba(6, 6, 6, 0.75)',
                    color: UI_COLORS.textPrimary,
                    fontSize: 12.5,
                    fontWeight: act ? 700 : 500,
                    cursor: 'pointer',
                  }}
                >
                  {lang === 'zh' ? b.nameZh : b.nameEn}
                </button>
              );
            })}
          </div>

          {CELESTIAL_MAP[tpBodyId] && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="sw-btn sw-btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const b = CELESTIAL_MAP[tpBodyId];
                    titleCtrlRef.current.reset();
                    prevOrbitRegimeRef.current = '';
                    prevSpecialZoneRef.current = '';
                    flightPanPxRef.current.x = 0;
                    flightPanPxRef.current.y = 0;
                    flightZoomRef.current = Math.max(0.000018, Math.min(0.02, 175 / b.radiusM));
                    sandboxTeleportActiveVessel({ bodyId: tpBodyId, mode: 'orbit' });
                    setTeleportOpen(false);
                  }}
                >
                  {lang === 'zh'
                    ? `一键进入【${CELESTIAL_MAP[tpBodyId].nameZh}】标准环绕圆轨道`
                    : `Enter ${CELESTIAL_MAP[tpBodyId].nameEn} Circular Orbit`}
                </button>

                {CELESTIAL_MAP[tpBodyId].rings && (
                  <button
                    type="button"
                    className="sw-btn"
                    style={{
                      flex: 1,
                      borderColor: UI_COLORS.milestoneGold,
                      color: UI_COLORS.milestoneGold,
                    }}
                    onClick={() => {
                      const b = CELESTIAL_MAP[tpBodyId];
                      const ringRatio = b.rings?.cassiniDivisionRatio
                        ? (b.rings.cassiniDivisionRatio[0] + b.rings.cassiniDivisionRatio[1]) * 0.5
                        : ((b.rings?.innerRadiusRatio ?? 1.4) + (b.rings?.outerRadiusRatio ?? 2.0)) *
                          0.5;
                      titleCtrlRef.current.reset();
                      prevOrbitRegimeRef.current = '';
                      prevSpecialZoneRef.current = '';
                      flightPanPxRef.current.x = 0;
                      flightPanPxRef.current.y = 0;
                      flightZoomRef.current = Math.max(0.000015, Math.min(0.01, 92 / b.radiusM));
                      sandboxTeleportActiveVessel({
                        bodyId: tpBodyId,
                        mode: 'orbit',
                        orbitAltM: b.radiusM * (ringRatio - 1),
                      });
                      setTeleportOpen(false);
                    }}
                  >
                    {lang === 'zh'
                      ? `穿越【${CELESTIAL_MAP[tpBodyId].nameZh}光环 · 卡西尼环缝】轨道`
                      : `Orbit Inside ${CELESTIAL_MAP[tpBodyId].nameEn} Rings`}
                  </button>
                )}
              </div>

              {CELESTIAL_MAP[tpBodyId].landmarks.length > 0 && (
                <>
                  <div style={{ fontSize: 13, fontWeight: 700, color: UI_COLORS.milestoneGold }}>
                    {lang === 'zh'
                      ? `飞越【${CELESTIAL_MAP[tpBodyId].nameZh}】知名自然与行星地标 (低空 850 m 白昼全景触发地标卡)`
                      : 'Fly Over Named Landmarks'}
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {CELESTIAL_MAP[tpBodyId].landmarks.map((lm) => (
                      <button
                        key={lm.id}
                        type="button"
                        className="sw-btn"
                        style={{
                          justifyContent: 'flex-start',
                          textAlign: 'left',
                          padding: '8px 12px',
                          minHeight: 52,
                        }}
                        onClick={() => {
                          titleCtrlRef.current.reset();
                          flightPanPxRef.current.x = 0;
                          flightPanPxRef.current.y = 0;
                          flightZoomRef.current = 0.22;
                          sandboxTeleportActiveVessel({
                            bodyId: tpBodyId,
                            mode: 'flyover',
                            angleDeg: (lm.startDeg + lm.endDeg) / 2,
                            flyoverAltM: 850,
                          });
                          setTeleportOpen(false);
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13, color: UI_COLORS.milestoneGold }}>
                            {lang === 'zh' ? lm.nameZh : lm.nameEn}
                          </div>
                          <div style={{ fontSize: 11, color: UI_COLORS.textSecondary }}>
                            {lang === 'zh' ? lm.taglineZh : lm.taglineEn}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* 8 大太阳系隐藏秘闻彩蛋直达伴飞传送专区 */}
              <div
                style={{
                  marginTop: 6,
                  paddingTop: 10,
                  borderTop: `1px solid ${UI_COLORS.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700, color: UI_COLORS.scienceBlue }}>
                  {lang === 'zh'
                    ? '太阳系 8 大深空秘闻彩蛋直达抵近伴飞 (14m~26m 近景目视)'
                    : '8 Deep-Space & Surface Easter Eggs Direct Rendezvous'}
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                    gap: 8,
                  }}
                >
                  {EASTER_EGGS.map((egg) => (
                    <button
                      key={egg.id}
                      type="button"
                      className="sw-btn"
                      style={{
                        justifyContent: 'flex-start',
                        textAlign: 'left',
                        padding: '8px 12px',
                        minHeight: 52,
                        borderColor: 'rgba(211, 211, 211, 0.45)',
                      }}
                      onClick={() => {
                        titleCtrlRef.current.reset();
                        flightPanPxRef.current.x = 0;
                        flightPanPxRef.current.y = 0;
                        flightZoomRef.current = egg.orbitRadiusM ? 22 : 12;
                        sandboxTeleportActiveVessel({
                          bodyId: egg.bodyId,
                          mode: 'easterEgg',
                          eggId: egg.id,
                        });
                        setTeleportOpen(false);
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 12.5, color: UI_COLORS.scienceBlue }}>
                          {lang === 'zh' ? egg.nameZh : egg.nameEn}
                        </div>
                        <div style={{ fontSize: 11, color: UI_COLORS.textSecondary }}>
                          {CELESTIAL_MAP[egg.bodyId]?.nameZh} ·{' '}
                          {lang === 'zh' ? egg.taglineZh : egg.taglineEn}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </ModalDialog>
    </div>
  );
};
