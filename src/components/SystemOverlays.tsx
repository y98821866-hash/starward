import React, { useEffect, useState } from 'react';
import { UI_COLORS } from '../types';
import { useGameStore } from '../store/gameStore';
import { audioEngine } from '../engine/audio';
import { ActionIcon, CurrencyIcon } from './icons/StarwardIcons';
import {
  ModalDialog,
  SegmentedSelect,
  SliderControl,
  ToggleSwitch,
} from './ui/Widgets';

export const SystemOverlays: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const screen = useGameStore((s) => s.screen);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const toasts = useGameStore((s) => s.toasts);
  const pendingMedal = useGameStore((s) => s.pendingMedalPopup);
  const dismissMedalPopup = useGameStore((s) => s.dismissMedalPopup);
  const sciModal = useGameStore((s) => s.activeScienceReportModal);
  const resolveScienceReportModal = useGameStore((s) => s.resolveScienceReportModal);
  const recoveryModal = useGameStore((s) => s.recoverySummaryModal);
  const dismissRecoveryModal = useGameStore((s) => s.dismissRecoveryModal);
  const tutorialActive = useGameStore((s) => s.tutorialActive);
  const tutorialStep = useGameStore((s) => s.tutorialStep);
  const setTutorialStep = useGameStore((s) => s.setTutorialStep);

  const lang = save.settings.language;

  // iPad 竖屏检测（05 文档第 2 节：高 > 宽 时提示横屏游玩）
  const [isPortrait, setIsPortrait] = useState<boolean>(false);
  const [portraitDismissed, setPortraitDismissed] = useState<boolean>(false);

  useEffect(() => {
    const checkOrientation = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortrait(h > w * 1.05 && w <= 1024);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    return () => window.removeEventListener('resize', checkOrientation);
  }, []);

  // 自动根据场景推进新手引导步骤
  useEffect(() => {
    if (!tutorialActive) return;
    if (screen === 'spaceCenter' && tutorialStep !== 0) {
      setTutorialStep(0);
    } else if (screen === 'vab' && tutorialStep < 1) {
      setTutorialStep(1);
    } else if (screen === 'flight' && tutorialStep < 2) {
      setTutorialStep(2);
    }
  }, [screen, tutorialActive, tutorialStep, setTutorialStep]);

  const settings = save.settings;

  return (
    <>
      {/* 1. 左下角非阻塞 Toast 消息通知栈 */}
      {toasts.length > 0 && (
        <div
          style={{
            position: 'fixed',
            bottom: 'calc(var(--safe-bottom) + 84px)',
            left: 'calc(var(--safe-left) + 18px)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            zIndex: 85,
            pointerEvents: 'none',
          }}
        >
          {toasts.map((t) => {
            const borderCol =
              t.kind === 'gold'
                ? UI_COLORS.milestoneGold
                : t.kind === 'success'
                  ? UI_COLORS.success
                  : t.kind === 'danger'
                    ? UI_COLORS.danger
                    : t.kind === 'warning'
                      ? UI_COLORS.warning
                      : UI_COLORS.accentBlue;
            return (
              <div
                key={t.id}
                className="sw-glass-panel sw-dialog-anim"
                style={{
                  padding: '10px 16px',
                  borderRadius: 11,
                  borderLeft: `4px solid ${borderCol}`,
                  fontSize: 13.5,
                  fontWeight: 600,
                  color: UI_COLORS.textPrimary,
                  maxWidth: 420,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                }}
              >
                {t.text}
              </div>
            );
          })}
        </div>
      )}

      {/* 2. 新手互动引导卡片（09 文档第 9 节：指挥官讲解 + 随时跳过） */}
      {tutorialActive && screen !== 'mainMenu' && (
        <div
          className="sw-glass-panel sw-dialog-anim"
          style={{
            position: 'fixed',
            top: 'calc(var(--safe-top) + 74px)',
            right: 'calc(var(--safe-right) + 16px)',
            width: 310,
            borderRadius: 14,
            padding: '12px 14px',
            border: `1.5px solid ${UI_COLORS.accentBlue}`,
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.5)',
            zIndex: 48,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: UI_COLORS.accentBlue }}>
              {lang === 'zh' ? '✦ 飞行指挥官 · 快速上手引导' : '✦ Flight Director Tutorial'}
            </span>
            <button
              type="button"
              onClick={() => setTutorialStep(null)}
              style={{
                border: 'none',
                background: 'transparent',
                color: UI_COLORS.textSecondary,
                fontSize: 11.5,
                cursor: 'pointer',
              }}
            >
              {lang === 'zh' ? '跳过' : 'Skip'}
            </button>
          </div>

          <div style={{ fontSize: 12.5, color: UI_COLORS.textPrimary, lineHeight: 1.5 }}>
            {screen === 'spaceCenter' &&
              (lang === 'zh'
                ? '欢迎来到赤道星港！点击右上角「进入组装车间」按钮（或点选画布中央的总装大楼），建造您的第一枚探空火箭。您也可以先去「任务中心」承接首飞合同赚取奖金！'
                : 'Welcome to Equatorial Spaceport! Tap "Enter VAB" to assemble your first rocket.')}
            {screen === 'vab' &&
              (lang === 'zh'
                ? '车间内已为您预置探空火箭！点选燃料箱可直接上下拖动 ↕ 手柄调节长度、切换 8 种涂装或顶底变径；也可从左侧 18 类零件库拖入新零件。准备好后点击右下绿色「送上发射台」！'
                : 'Tap any fuel tank to resize length, taper, or skin. Tap green LAUNCH when ready!')}
            {screen === 'flight' &&
              (lang === 'zh'
                ? '火箭已在发射台就位！按下键盘【空格键】或右下角橙色【分级点火】按钮点火升空！飞行中飞越不同地形或入轨将自动浮现旅行标题卡。'
                : 'Press SPACE or hold the orange STAGE button on the bottom-right to ignite and liftoff!')}
          </div>

          {screen === 'flight' && (
            <button
              type="button"
              className="sw-btn sw-btn-primary"
              style={{ minHeight: 34, fontSize: 12 }}
              onClick={() => setTutorialStep(null)}
            >
              {lang === 'zh' ? '明白，开始自由探索！' : 'Got it!'}
            </button>
          )}
        </div>
      )}

      {/* 3. 科学实验观测报告卡模态窗（06 文档第 5 节） */}
      <ModalDialog
        open={Boolean(sciModal)}
        title={
          sciModal
            ? lang === 'zh'
              ? `科学观测报告 · ${sciModal.report.experimentNameZh}`
              : `Science Report · ${sciModal.report.experimentNameEn}`
            : ''
        }
        width={520}
        onClose={() => resolveScienceReportModal('keep')}
      >
        {sciModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 9,
                backgroundColor: 'rgba(61, 165, 255, 0.14)',
                fontSize: 12.5,
                color: UI_COLORS.scienceBlue,
                fontWeight: 600,
              }}
            >
              {sciModal.report.bodyNameZh} · {sciModal.report.biomeNameZh} (
              {sciModal.report.situation})
            </div>

            <div
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                backgroundColor: 'rgba(9, 15, 26, 0.72)',
                borderLeft: `3px solid ${UI_COLORS.scienceBlue}`,
                fontSize: 13.5,
                lineHeight: 1.6,
                color: UI_COLORS.textPrimary,
              }}
            >
              “{lang === 'zh' ? sciModal.report.flavorTextZh : sciModal.report.flavorTextEn}”
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
                padding: 12,
                borderRadius: 10,
                backgroundColor: 'rgba(13, 22, 38, 0.85)',
                border: `1px solid ${UI_COLORS.border}`,
              }}
            >
              <div>
                <div style={{ fontSize: 11.5, color: UI_COLORS.textSecondary }}>
                  {lang === 'zh' ? '返航回收全额科研值' : 'Recovery Value'}
                </div>
                <div
                  className="sw-tabular"
                  style={{
                    fontSize: 18,
                    fontWeight: 700,
                    color: UI_COLORS.success,
                    marginTop: 2,
                  }}
                >
                  +{sciModal.report.sciencePoints.toFixed(1)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: UI_COLORS.textSecondary }}>
                  {lang === 'zh' ? '天线无线传输立得' : 'Transmit Value'}
                </div>
                <div
                  className="sw-tabular"
                  style={{
                    fontSize: 18,
                    fontWeight: 700,
                    color: UI_COLORS.scienceBlue,
                    marginTop: 2,
                  }}
                >
                  +{sciModal.report.transmitPoints.toFixed(1)}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="sw-btn"
                onClick={() => resolveScienceReportModal('discard')}
              >
                {lang === 'zh' ? '丢弃数据' : 'Discard'}
              </button>
              <button
                type="button"
                className="sw-btn sw-btn-primary"
                onClick={() => resolveScienceReportModal('transmit')}
              >
                <CurrencyIcon kind="science" size={16} />
                <span>
                  {lang === 'zh'
                    ? `无线传输 (+${sciModal.report.transmitPoints})`
                    : `Transmit (+${sciModal.report.transmitPoints})`}
                </span>
              </button>
              <button
                type="button"
                className="sw-btn sw-btn-launch"
                onClick={() => resolveScienceReportModal('keep')}
              >
                {lang === 'zh' ? '存入舱内带回' : 'Keep Data'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* 4. 载具回收结算面板 */}
      <ModalDialog
        open={Boolean(recoveryModal)}
        title={lang === 'zh' ? '★ 航天任务安全回收结算' : '★ Mission Recovery Summary'}
        width={540}
        onClose={dismissRecoveryModal}
        footer={
          <button
            type="button"
            className="sw-btn sw-btn-launch"
            onClick={dismissRecoveryModal}
          >
            {lang === 'zh' ? '确认归档' : 'Continue'}
          </button>
        }
      >
        {recoveryModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: UI_COLORS.accentBlue }}>
              {recoveryModal.vesselName}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
                padding: 14,
                borderRadius: 12,
                backgroundColor: 'rgba(11, 19, 34, 0.85)',
                border: `1px solid ${UI_COLORS.border}`,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>
                  {lang === 'zh' ? '距赤道星港距离' : 'Distance from Spaceport'}
                </div>
                <div className="sw-tabular" style={{ fontSize: 16, fontWeight: 700 }}>
                  {recoveryModal.distanceFromSpaceportKm.toLocaleString()} km (
                  {recoveryModal.recoveryRatePercent}% {lang === 'zh' ? '折算率' : 'Rate'})
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>
                  {lang === 'zh' ? '硬件回收返还资金' : 'Refunded Funds'}
                </div>
                <div
                  className="sw-tabular"
                  style={{ fontSize: 17, fontWeight: 700, color: UI_COLORS.milestoneGold }}
                >
                  +{recoveryModal.refundedFunds.toLocaleString()}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>
                  {lang === 'zh' ? '样品与数据结算科研点' : 'Science Earned'}
                </div>
                <div
                  className="sw-tabular"
                  style={{ fontSize: 17, fontWeight: 700, color: UI_COLORS.scienceBlue }}
                >
                  +{recoveryModal.earnedScience.toFixed(1)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: UI_COLORS.textSecondary }}>
                  {lang === 'zh' ? '安全返航乘员 (+10 XP)' : 'Recovered Crew'}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: UI_COLORS.success }}>
                  {recoveryModal.recoveredCrewNames.length > 0
                    ? recoveryModal.recoveredCrewNames.join('、')
                    : lang === 'zh'
                      ? '无人自主飞行器'
                      : 'Uncrewed'}
                </div>
              </div>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* 5. 里程碑金色六边形勋章解锁庆典弹窗 */}
      <ModalDialog
        open={Boolean(pendingMedal)}
        title={lang === 'zh' ? '★ 达成历史性航天里程碑！' : '★ Historic Spaceflight Milestone!'}
        width={460}
        onClose={dismissMedalPopup}
        footer={
          <button
            type="button"
            className="sw-btn sw-btn-primary"
            onClick={dismissMedalPopup}
          >
            {lang === 'zh' ? '载入星途史册' : 'Awesome'}
          </button>
        }
      >
        {pendingMedal && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 12,
              padding: '8px 0',
            }}
          >
            <svg width={88} height={96} viewBox="0 0 48 52" fill="none">
              <polygon
                points="24,2 45,14 45,38 24,50 3,38 3,14"
                fill="rgba(232,198,106,0.25)"
                stroke={UI_COLORS.milestoneGold}
                strokeWidth="2.6"
              />
              <polygon
                points="24,8 39,17 39,35 24,44 9,35 9,17"
                stroke="#FFF3C4"
                strokeWidth="1.4"
              />
              <text
                x="24"
                y="31"
                textAnchor="middle"
                fill={UI_COLORS.milestoneGold}
                fontSize="18"
                fontWeight="700"
              >
                ★
              </text>
            </svg>
            <div style={{ fontSize: 22, fontWeight: 700, color: UI_COLORS.milestoneGold }}>
              {lang === 'zh' ? pendingMedal.nameZh : pendingMedal.nameEn}
            </div>
            <div style={{ fontSize: 13.5, color: UI_COLORS.textSecondary, lineHeight: 1.5 }}>
              {lang === 'zh' ? pendingMedal.descriptionZh : pendingMedal.descriptionEn}
            </div>
            <div style={{ fontSize: 12.5, color: UI_COLORS.success, fontWeight: 700 }}>
              {lang === 'zh'
                ? '里程碑嘉奖：+8,000 资金 · +5 科学点 · +15 声望'
                : 'Bonus: +8,000 Funds · +5 Science · +15 Reputation'}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* 6. 系统全局设置面板（画质、界面缩放、标题卡定制、音量、中英双语） */}
      <ModalDialog
        open={settingsOpen}
        title={lang === 'zh' ? '系统与视听设置' : 'System & Audio-Visual Settings'}
        width={560}
        onClose={() => setSettingsOpen(false)}
        footer={
          <button
            type="button"
            className="sw-btn sw-btn-primary"
            onClick={() => setSettingsOpen(false)}
          >
            {lang === 'zh' ? '完成' : 'Done'}
          </button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 14 }}>{lang === 'zh' ? '界面语言 / Language' : 'Language'}</span>
            <SegmentedSelect
              value={settings.language}
              onChange={(v) => updateSettings({ language: v })}
              options={[
                { value: 'zh', label: '简体中文' },
                { value: 'en', label: 'English' },
              ]}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 14 }}>{lang === 'zh' ? '渲染与粒子画质' : 'Graphics Quality'}</span>
            <SegmentedSelect
              value={settings.quality}
              onChange={(v) => updateSettings({ quality: v })}
              options={[
                { value: 'low', label: lang === 'zh' ? '流畅' : 'Low' },
                { value: 'medium', label: lang === 'zh' ? '均衡' : 'Medium' },
                { value: 'high', label: lang === 'zh' ? '极致' : 'High' },
              ]}
            />
          </div>

          <SliderControl
            label={lang === 'zh' ? '全局界面缩放比例' : 'UI Scale'}
            min={80}
            max={125}
            step={5}
            value={settings.uiScalePercent}
            formatValue={(v) => `${v}%`}
            onChange={(v) => updateSettings({ uiScalePercent: v })}
          />

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              backgroundColor: 'rgba(10, 17, 30, 0.72)',
              border: `1px solid ${UI_COLORS.border}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <ToggleSwitch
              label={
                lang === 'zh'
                  ? '启用旅行模组式地名与轨道淡入淡出标题卡'
                  : 'Enable Biome & Orbit Title Cards'
              }
              checked={settings.titleCardsEnabled}
              onChange={(v) => updateSettings({ titleCardsEnabled: v })}
            />
            {settings.titleCardsEnabled && (
              <>
                <SliderControl
                  label={lang === 'zh' ? '标题卡停留时长倍率' : 'Title Card Duration'}
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={settings.titleCardDurationScale}
                  formatValue={(v) => `${v.toFixed(1)}×`}
                  onChange={(v) => updateSettings({ titleCardDurationScale: v })}
                />
                <SliderControl
                  label={lang === 'zh' ? '标题卡字号倍率' : 'Title Card Font Scale'}
                  min={0.8}
                  max={1.35}
                  step={0.05}
                  value={settings.titleCardFontScale}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateSettings({ titleCardFontScale: v })}
                />
              </>
            )}
          </div>

          <SliderControl
            label={lang === 'zh' ? '发动机与音爆镜头震动强度' : 'Camera Shake Intensity'}
            min={0}
            max={1}
            step={0.05}
            value={settings.screenShakeScale}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => updateSettings({ screenShakeScale: v })}
          />

          <SliderControl
            label={lang === 'zh' ? '主音量' : 'Master Volume'}
            min={0}
            max={1}
            step={0.05}
            value={settings.masterVolume}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => updateSettings({ masterVolume: v })}
          />

          <SliderControl
            label={lang === 'zh' ? '火箭推进与机械音效' : 'Rocket & SFX Volume'}
            min={0}
            max={1}
            step={0.05}
            value={settings.sfxVolume}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => updateSettings({ sfxVolume: v })}
          />

          <SliderControl
            label={lang === 'zh' ? '深空生成式环境合成器配乐' : 'Deep-Space Ambient Music'}
            min={0}
            max={1}
            step={0.05}
            value={settings.musicVolume}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => updateSettings({ musicVolume: v })}
          />
        </div>
      </ModalDialog>

      {/* 7. iPad / 平板竖屏旋转提示遮罩（05 文档第 2 节） */}
      {isPortrait && !portraitDismissed && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: '#0B1220',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
            padding: 28,
            textAlign: 'center',
            zIndex: 120,
          }}
        >
          <div style={{ transform: 'rotate(-90deg)', transition: 'transform 0.6s ease' }}>
            <ActionIcon name="ipadRotate" size={88} color={UI_COLORS.accentBlue} />
          </div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: '#FFFFFF' }}>
            {lang === 'zh' ? '请将 iPad 横过来游玩' : 'Please Rotate Your iPad to Landscape'}
          </h2>
          <p style={{ margin: 0, maxWidth: 360, fontSize: 14, color: UI_COLORS.textSecondary, lineHeight: 1.6 }}>
            {lang === 'zh'
              ? '《星途 STARWARD》专为横屏双拇指操控、宽幅组装车间与壮阔行星地平线设计，横置屏幕即可获得最佳体验。'
              : 'STARWARD is designed for landscape dual-thumb flight controls and wide VAB blueprints.'}
          </p>
          <button
            type="button"
            className="sw-btn"
            onClick={() => {
              audioEngine.playUiClick();
              setPortraitDismissed(true);
            }}
          >
            {lang === 'zh' ? '在当前窗口继续' : 'Continue Anyway'}
          </button>
        </div>
      )}
    </>
  );
};
