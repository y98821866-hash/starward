import React, { useEffect, useState } from 'react';
import { AstronautProfile, UI_COLORS } from '../types';
import { useGameStore } from '../store/gameStore';
import { audioEngine } from '../engine/audio';
import { ActionIcon, CurrencyIcon } from './icons/StarwardIcons';
import { AstronautPortraitSvg } from './SpaceCenterView';
import {
  ModalDialog,
  SegmentedSelect,
  SliderControl,
  ToggleSwitch,
} from './ui/Widgets';

const COMMANDER_PROFILE: AstronautProfile = {
  id: 'director_lin',
  name: '林远',
  role: 'pilot',
  level: 5,
  xp: 100,
  status: 'available',
  courage: 0.95,
  stupidity: 0.05,
  appearance: {
    faceShape: 0,
    skinColor: '#F1C6A7',
    hairStyle: 1,
    hairColor: '#222834',
    glasses: false,
  },
};

export const SystemOverlays: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const screen = useGameStore((s) => s.screen);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setPortraitPaused = useGameStore((s) => s.setPortraitPaused);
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

  // 05 §2.1：严格竖屏检测（innerHeight > innerWidth），激活时自动暂停物理飞行与推进音效
  const [isPortrait, setIsPortrait] = useState<boolean>(false);

  // 05 §2.2：iOS / iPadOS Safari 非全屏模式顶部 36px “添加到主屏幕”引导条
  const [showIosInstallBar, setShowIosInstallBar] = useState<boolean>(false);

  // 09 §9：新手引导目标控件高亮脉冲框坐标
  const [spotlightRect, setSpotlightRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    const checkOrientation = () => {
      const portrait = window.innerHeight > window.innerWidth;
      setIsPortrait(portrait);
      setPortraitPaused(portrait);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    return () => window.removeEventListener('resize', checkOrientation);
  }, [setPortraitPaused]);

  useEffect(() => {
    try {
      const dismissed = window.localStorage.getItem('starward_ios_pwa_dismissed') === '1';
      if (dismissed) return;
      const ua = navigator.userAgent || '';
      const isIosOrIpad =
        /iPad|iPhone|iPod/.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const navStandalone = (navigator as Navigator & { standalone?: boolean }).standalone;
      const isStandalone =
        Boolean(navStandalone) || window.matchMedia('(display-mode: standalone)').matches;
      if (isIosOrIpad && !isStandalone) {
        setShowIosInstallBar(true);
      }
    } catch {
      // ignore storage access errors
    }
  }, []);

  // 自动根据场景推进新手引导步骤并追踪高亮目标按钮
  useEffect(() => {
    if (!tutorialActive || screen === 'mainMenu') {
      setSpotlightRect(null);
      return;
    }
    if (screen === 'spaceCenter' && tutorialStep !== 0) {
      setTutorialStep(0);
    } else if (screen === 'vab' && tutorialStep < 1) {
      setTutorialStep(1);
    } else if (screen === 'flight' && tutorialStep < 2) {
      setTutorialStep(2);
    }

    const updateRect = () => {
      const selector =
        screen === 'spaceCenter'
          ? '[data-tutorial="enter-vab"]'
          : screen === 'vab'
            ? '[data-tutorial="vab-launch"]'
            : '[data-tutorial="flight-stage"]';
      const el = document.querySelector(selector);
      if (el) {
        const r = el.getBoundingClientRect();
        setSpotlightRect({
          left: r.left - 5,
          top: r.top - 5,
          width: r.width + 10,
          height: r.height + 10,
        });
      } else {
        setSpotlightRect(null);
      }
    };

    const timer = window.setInterval(updateRect, 250);
    updateRect();
    return () => window.clearInterval(timer);
  }, [screen, tutorialActive, tutorialStep, setTutorialStep]);

  const settings = save.settings;

  return (
    <>
      {/* 05 §2.2：iPadOS / iOS Safari 添加到主屏幕提示条（仅在主菜单显示，绝不遮挡星港、组装车间或飞行顶栏按钮！） */}
      {showIosInstallBar && screen === 'mainMenu' && (
        <div
          style={{
            position: 'fixed',
            top: 'var(--safe-top)',
            left: 0,
            right: 0,
            minHeight: 40,
            padding: '0 14px',
            backgroundColor: 'rgba(13, 25, 46, 0.92)',
            borderBottom: `1px solid ${UI_COLORS.accentBlue}66`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            fontSize: 12.5,
            color: UI_COLORS.textPrimary,
            zIndex: 95,
          }}
        >
          <ActionIcon name="shareIos" size={16} color={UI_COLORS.accentBlue} />
          <span>
            {lang === 'zh'
              ? 'iPad 全屏体验：点击浏览器【分享】图标 → 选择【添加到主屏幕】 → 从主屏幕启动全屏畅玩'
              : 'iPad Fullscreen: Tap Share → Add to Home Screen → Launch from Home Screen'}
          </span>
          <button
            type="button"
            className="sw-btn sw-btn-ghost"
            onClick={() => {
              setShowIosInstallBar(false);
              try {
                window.localStorage.setItem('starward_ios_pwa_dismissed', '1');
              } catch {}
            }}
            style={{ minWidth: 44, minHeight: 44, padding: 0 }}
            aria-label="Dismiss iOS tip"
          >
            <ActionIcon name="close" size={15} />
          </button>
        </div>
      )}

      {/* 1. 底部中央净空带非阻塞 Toast 消息通知栈 */}
      {toasts.length > 0 && (
        <div
          style={{
            position: 'fixed',
            bottom: 'calc(var(--safe-bottom) + 124px)',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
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
                className="sw-dialog-anim"
                style={{
                  padding: '9px 16px',
                  borderRadius: 11,
                  backgroundColor: 'rgba(13, 22, 38, 0.92)',
                  backdropFilter: 'blur(12px)',
                  border: `1px solid ${UI_COLORS.border}`,
                  borderLeft: `4px solid ${borderCol}`,
                  fontSize: 13,
                  fontWeight: 600,
                  color: UI_COLORS.textPrimary,
                  maxWidth: 390,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                }}
              >
                {t.text}
              </div>
            );
          })}
        </div>
      )}

      {/* 2. 新手互动引导：目标高亮脉冲光环 + 飞行指挥官头像讲解卡（避开所有 HUD 面板零重叠！） */}
      {tutorialActive && screen !== 'mainMenu' && (
        <>
          {spotlightRect && (
            <div
              style={{
                position: 'fixed',
                left: spotlightRect.left,
                top: spotlightRect.top,
                width: spotlightRect.width,
                height: spotlightRect.height,
                borderRadius: 14,
                border: `2.5px solid ${UI_COLORS.accentBlue}`,
                boxShadow: `0 0 0 4px rgba(61,165,255,0.25), 0 0 24px rgba(61,165,255,0.65)`,
                pointerEvents: 'none',
                zIndex: 47,
              }}
            />
          )}

          <div
            className="sw-glass-panel sw-dialog-anim"
            style={{
              position: 'fixed',
              // 根据各场景空旷安全区精准停靠：星港靠右上顶栏下方 14px，VAB 停在左侧抽屉与右侧规格卡之间的净空区，飞行界面停靠在左侧遥测卡下方空白区！
              ...(screen === 'flight'
                ? {
                    top: 'calc(var(--safe-top) + 218px)',
                    left: 'calc(var(--safe-left) + 12px)',
                  }
                : screen === 'vab'
                  ? {
                      top: 'calc(var(--safe-top) + 64px)',
                      left: 'calc(var(--safe-left) + 332px)',
                    }
                  : {
                      top: 'calc(var(--safe-top) + 76px)',
                      right: 'calc(var(--safe-right) + 14px)',
                    }),
              width: screen === 'vab' ? 296 : 312,
              borderRadius: 14,
              padding: '12px 14px',
              border: `1.5px solid ${UI_COLORS.accentBlue}`,
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.52)',
              zIndex: 48,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <AstronautPortraitSvg profile={COMMANDER_PROFILE} size={40} expression="calm" />
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: UI_COLORS.accentBlue }}>
                    {lang === 'zh' ? '总指挥官 · 林远' : 'Flight Director Lin'}
                  </div>
                  <div style={{ fontSize: 11, color: UI_COLORS.textSecondary }}>
                    {lang === 'zh' ? `新航程引导 (${tutorialStep + 1}/3)` : `Quick Guide (${tutorialStep + 1}/3)`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="sw-btn sw-btn-ghost"
                onClick={() => setTutorialStep(null)}
                style={{ minHeight: 44, minWidth: 52, padding: '0 8px', fontSize: 12 }}
              >
                {lang === 'zh' ? '跳过' : 'Skip'}
              </button>
            </div>

            <div style={{ fontSize: 12.5, color: UI_COLORS.textPrimary, lineHeight: 1.52 }}>
              {screen === 'spaceCenter' &&
                (lang === 'zh'
                  ? '欢迎执掌赤道星港！请点击闪烁蓝色光环的「进入组装车间」按钮建造首枚探空火箭；您也可以先在底部点选「任务中心」承接首飞委托赚取经费。'
                  : 'Welcome to Equatorial Spaceport! Tap the highlighted "Enter VAB" button to build your first rocket.')}
              {screen === 'vab' &&
                (lang === 'zh'
                  ? '车间已为您备好探空火箭！点选燃料箱可拖动 ↕ / ↔ 手柄无级调整长度与锥度、切换 8 种航天涂装。就绪后点击右下角闪烁的绿色「送上发射台」！'
                  : 'Tap any fuel tank to resize length, taper, or skin. Tap the highlighted green LAUNCH button when ready!')}
              {screen === 'flight' &&
                (lang === 'zh'
                  ? '火箭已在发射台竖直待命！按键盘【空格键】或右下角高亮的【分级点火】按钮升空！飞越山川奇观或入轨将自动浮现旅行标题卡。'
                  : 'Press SPACE or tap the highlighted STAGE button on the bottom-right to ignite and liftoff!')}
            </div>

            {screen === 'flight' && (
              <button
                type="button"
                className="sw-btn sw-btn-primary"
                style={{ minHeight: 44, fontSize: 13 }}
                onClick={() => setTutorialStep(null)}
              >
                {lang === 'zh' ? '明白，开始星际探索！' : 'Got it!'}
              </button>
            )}
          </div>
        </>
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

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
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
        title={lang === 'zh' ? '航天任务安全回收结算' : 'Mission Recovery Summary'}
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
                  {lang === 'zh' ? '硬件回收与奖励资金' : 'Refunded Funds'}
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

      {/* 5. 非阻塞式里程碑金色六边形勋章庆典横幅（严格控制在左右飞控台之间的中央净空带，零遮挡零糊屏！） */}
      {pendingMedal && save.mode === 'career' && (
        <div
          className="sw-glass-panel sw-dialog-anim"
          style={{
            position: 'fixed',
            bottom: 'calc(var(--safe-bottom) + 124px)',
            left: 0,
            right: 0,
            margin: '0 auto',
            width: 'min(410px, calc(100vw - 448px))',
            padding: '10px 14px',
            borderRadius: 16,
            border: `1.5px solid ${UI_COLORS.milestoneGold}`,
            backgroundColor: 'rgba(14, 20, 34, 0.92)',
            boxShadow: '0 10px 32px rgba(0, 0, 0, 0.6), 0 0 20px rgba(232, 198, 106, 0.22)',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            zIndex: 62,
          }}
        >
          <svg width={52} height={56} viewBox="0 0 48 52" fill="none" style={{ flexShrink: 0 }}>
            <polygon
              points="24,2 45,14 45,38 24,50 3,38 3,14"
              fill="rgba(232,198,106,0.26)"
              stroke={UI_COLORS.milestoneGold}
              strokeWidth="2.6"
            />
            <polygon
              points="24,8 39,17 39,35 24,44 9,35 9,17"
              stroke="#FFF3C4"
              strokeWidth="1.3"
            />
            <path
              d="M24 15l2.6 5.4 6 .9-4.3 4.2 1 6L24 28.7 18.7 31.5l1-6-4.3-4.2 6-.9L24 15Z"
              fill={UI_COLORS.milestoneGold}
            />
          </svg>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: UI_COLORS.milestoneGold, letterSpacing: '0.08em' }}>
              {lang === 'zh' ? '达成历史性航天里程碑' : 'MILESTONE ACHIEVED'}
            </div>
            <div style={{ fontSize: 17, fontWeight: 700, color: '#FFFFFF', marginTop: 1 }}>
              {lang === 'zh' ? pendingMedal.nameZh : pendingMedal.nameEn}
            </div>
            <div style={{ fontSize: 12, color: UI_COLORS.textSecondary, marginTop: 2 }}>
              {lang === 'zh' ? pendingMedal.descriptionZh : pendingMedal.descriptionEn}
            </div>
            <div style={{ fontSize: 11.5, color: UI_COLORS.success, fontWeight: 700, marginTop: 3 }}>
              {lang === 'zh'
                ? '+8,000 资金 · +5 科学点 · +15 声望'
                : '+8,000 Funds · +5 Science · +15 Rep'}
            </div>
          </div>

          <button
            type="button"
            className="sw-btn sw-btn-icon"
            onClick={dismissMedalPopup}
            aria-label="Dismiss milestone"
          >
            <ActionIcon name="close" size={16} />
          </button>
        </div>
      )}

      {/* 6. 系统全局设置面板（画质、75%~150%界面缩放、标题卡定制、音量、中英双语） */}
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
            label={lang === 'zh' ? '全局界面缩放比例 (75% ~ 150%)' : 'UI Scale (75% ~ 150%)'}
            min={75}
            max={150}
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

      {/* 7. 05 §2.1：iPad / 移动设备竖屏旋转提示遮罩（120px 旋转线框动画 + 自动暂停物理飞行，无绕过按钮） */}
      {isPortrait && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: '#0B1220',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 20,
            padding: 28,
            textAlign: 'center',
            zIndex: 130,
          }}
        >
          <div className="sw-ipad-rotate-anim" style={{ width: 120, height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ActionIcon name="ipadRotate" size={112} color="#FFFFFF" />
          </div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: '#FFFFFF' }}>
            {lang === 'zh' ? '请将 iPad 横过来游玩' : 'Please Rotate Your iPad to Landscape'}
          </h2>
          <p style={{ margin: 0, maxWidth: 360, fontSize: 14, color: UI_COLORS.textSecondary, lineHeight: 1.6 }}>
            {lang === 'zh'
              ? '游戏已为您自动暂停。横置屏幕即可恢复宽幅组装车间与双拇指飞行仪表台。'
              : 'Simulation automatically paused. Rotate your device to landscape to resume flight.'}
          </p>
        </div>
      )}
    </>
  );
};
