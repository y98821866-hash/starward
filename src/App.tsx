import React, { useEffect, useState } from 'react';
import { useGameStore } from './store/gameStore';
import { MainMenu } from './components/MainMenu';
import { SpaceCenterView } from './components/SpaceCenterView';
import { VABEditor } from './components/VABEditor';
import { FlightView } from './components/FlightView';
import { SystemOverlays } from './components/SystemOverlays';
import { StarwardLogo } from './components/icons/StarwardIcons';
import { collectSubtreeIds } from './engine/blueprintCalc';
import { UI_COLORS } from './types';

export const App: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const hasStoredSave = useGameStore((s) => s.hasStoredSave);
  const lang = useGameStore((s) => s.save.settings.language);
  const uiScalePercent = useGameStore((s) => s.save.settings.uiScalePercent);
  const continueSavedGame = useGameStore((s) => s.continueSavedGame);
  const startNewGame = useGameStore((s) => s.startNewGame);
  const openQuickVab = useGameStore((s) => s.openQuickVab);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSpaceCenterModal = useGameStore((s) => s.setSpaceCenterModal);

  // 05 §2.4 & §10：启动字体与着色器预热守卫，避免标题卡首次弹出字体闪烁跳变
  const [fontsReady, setFontsReady] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    const finish = () => {
      if (!cancelled) setFontsReady(true);
    };
    const timeoutId = window.setTimeout(finish, 650);
    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(finish).catch(finish);
    } else {
      finish();
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, []);

  // P1-3：使用根级字号与 CSS 变量 --ui-scale 控制 UI 密度，绝不使用非标准 CSS zoom 扭曲 Canvas 视口与指针坐标！
  useEffect(() => {
    const scale = Math.max(0.75, Math.min(1.5, (uiScalePercent || 100) / 100));
    document.documentElement.style.setProperty('--ui-scale', String(scale));
    document.documentElement.style.fontSize = `${(15 * scale).toFixed(2)}px`;
  }, [uiScalePercent]);

  // 09 §8：组装车间全局键盘快捷键（Ctrl+Z 撤销 / Ctrl+Y 重做 / Delete 删除 / F 水平镜像翻转 / C 复制选中子树 / X 切换对称）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const st = useGameStore.getState();
      if (
        document.activeElement &&
        (document.activeElement.tagName === 'INPUT' ||
          document.activeElement.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (st.screen === 'vab') {
        if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
          e.preventDefault();
          st.undoEditor();
          return;
        }
        if (
          ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') ||
          ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyZ')
        ) {
          e.preventDefault();
          st.redoEditor();
          return;
        }
        if ((e.code === 'Delete' || e.code === 'Backspace') && st.selectedInstanceId) {
          e.preventDefault();
          const bp = st.editorBlueprint;
          const target = bp.parts.find((p) => p.instanceId === st.selectedInstanceId);
          if (target) {
            const toRemove = collectSubtreeIds(bp.parts, target.instanceId);
            if (target.symmetryPartnerId) {
              collectSubtreeIds(bp.parts, target.symmetryPartnerId).forEach((id) =>
                toRemove.add(id)
              );
            }
            const remaining = bp.parts.filter((p) => !toRemove.has(p.instanceId));
            const cleanedStages = bp.stages
              .map((s) => s.filter((id) => !toRemove.has(id)))
              .filter((s, _, arr) => s.length > 0 || arr.length === 1);
            st.setSelectedInstanceId(null);
            st.setEditorBlueprint(
              {
                ...bp,
                rootInstanceId:
                  bp.rootInstanceId && !toRemove.has(bp.rootInstanceId)
                    ? bp.rootInstanceId
                    : remaining[0]?.instanceId ?? null,
                parts: remaining,
                stages: cleanedStages.length > 0 ? cleanedStages : [[]],
              },
              true
            );
          }
          return;
        }
        // F：水平镜像翻转当前选中零件（同步镜像伙伴）
        if (e.code === 'KeyF' && st.selectedInstanceId) {
          e.preventDefault();
          const bp = st.editorBlueprint;
          const sel = bp.parts.find((p) => p.instanceId === st.selectedInstanceId);
          const partnerId = sel?.symmetryPartnerId;
          const nextParts = bp.parts.map((p) =>
            p.instanceId === st.selectedInstanceId || (partnerId && p.instanceId === partnerId)
              ? { ...p, mirrored: !p.mirrored, rotation: -p.rotation }
              : p
          );
          st.setEditorBlueprint({ ...bp, parts: nextParts }, true);
          return;
        }
        // C：复制当前选中零件及其子树（向右上偏移 1.2m 方便拖拽复用）
        if (e.code === 'KeyC' && !e.ctrlKey && !e.metaKey && st.selectedInstanceId) {
          e.preventDefault();
          const bp = st.editorBlueprint;
          const subIds = collectSubtreeIds(bp.parts, st.selectedInstanceId);
          const idMap = new Map<string, string>();
          subIds.forEach((oid) => idMap.set(oid, `${oid}_cp_${Date.now().toString(36)}`));
          const clones = bp.parts
            .filter((p) => subIds.has(p.instanceId))
            .map((p) => ({
              ...p,
              instanceId: idMap.get(p.instanceId)!,
              parentInstanceId:
                p.instanceId === st.selectedInstanceId
                  ? null
                  : p.parentInstanceId
                    ? idMap.get(p.parentInstanceId) ?? null
                    : null,
              symmetryPartnerId: undefined,
              x: p.x + 1.5,
              y: p.y + 0.5,
            }));
          if (clones.length > 0) {
            const newRootCloneId = idMap.get(st.selectedInstanceId)!;
            st.setEditorBlueprint({ ...bp, parts: [...bp.parts, ...clones] }, true);
            st.setSelectedInstanceId(newRootCloneId);
            st.pushToast(lang === 'zh' ? '已复制零件子树' : 'Subtree Duplicated', 'info');
          }
          return;
        }
        if (e.code === 'KeyX') {
          st.toggleSymmetry();
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lang]);

  if (!fontsReady) {
    return (
      <div
        style={{
          width: '100vw',
          height: '100vh',
          backgroundColor: '#0B1220',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
        }}
      >
        <StarwardLogo size={56} showText animateIntro />
        <span style={{ fontSize: 13, color: UI_COLORS.textSecondary, letterSpacing: '0.12em' }}>
          {lang === 'zh'
            ? '正在初始化太阳系星历与矢量推进引擎…'
            : 'Initializing Solar System Ephemeris & Vector Shaders...'}
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {screen === 'mainMenu' && (
        <MainMenu
          hasSavedGame={hasStoredSave}
          lang={lang}
          onContinue={continueSavedGame}
          onStartNewGame={startNewGame}
          onQuickVab={openQuickVab}
          onOpenCodex={() => {
            const st = useGameStore.getState();
            if (st.isQuickSandboxSession && st.hasStoredSave) {
              continueSavedGame();
            }
            setScreen('spaceCenter');
            setSpaceCenterModal('archives');
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
      {screen === 'spaceCenter' && <SpaceCenterView />}
      {screen === 'vab' && <VABEditor />}
      {screen === 'flight' && <FlightView />}
      <SystemOverlays />
    </div>
  );
};

export default App;
