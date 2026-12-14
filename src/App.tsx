import React, { useEffect } from 'react';
import { useGameStore } from './store/gameStore';
import { MainMenu } from './components/MainMenu';
import { SpaceCenterView } from './components/SpaceCenterView';
import { VABEditor } from './components/VABEditor';
import { FlightView } from './components/FlightView';
import { SystemOverlays } from './components/SystemOverlays';
import { collectSubtreeIds } from './engine/blueprintCalc';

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

  // 组装车间全局键盘快捷键（Ctrl+Z 撤销 / Ctrl+Y 重做 / Delete 删除选中零件 / X 切换对称 / C 切换三中心）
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
            st.setSelectedInstanceId(null);
            st.setEditorBlueprint(
              {
                ...bp,
                rootInstanceId:
                  bp.rootInstanceId && !toRemove.has(bp.rootInstanceId)
                    ? bp.rootInstanceId
                    : remaining[0]?.instanceId ?? null,
                parts: remaining,
              },
              true
            );
          }
          return;
        }
        if (e.code === 'KeyX') {
          st.toggleSymmetry();
          return;
        }
        if (e.code === 'KeyC') {
          st.toggleShowCenters();
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const zoomFactor = Math.max(0.75, Math.min(1.4, (uiScalePercent || 100) / 100));

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        position: 'relative',
        zoom: zoomFactor !== 1 ? zoomFactor : undefined,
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
