import React, { useEffect, useRef, useState } from 'react';
import { StarwardLogo } from './icons/StarwardIcons';
import { UI_COLORS } from '../types';
import { audioEngine } from '../engine/audio';

interface MainMenuProps {
  hasSavedGame: boolean;
  lang: 'zh' | 'en';
  onContinue: () => void;
  onStartNewGame: (mode: 'career' | 'sandbox') => void;
  onQuickVab: () => void;
  onOpenCodex: () => void;
  onOpenSettings: () => void;
}

/**
 * 01 文档 7.1 节：主菜单
 * - 低轨道看地球晨昏线动态背景 + 右侧日出暖光 (#FF9A5A -> #FFD08A) + 40s 循环火箭剪影 + 20s ±1.5% 呼吸镜头
 * - 隐藏彩蛋：连续点击标志上的小火箭 5 次，背景切换为一整列“星链微卫星列车”划过地球晨昏线！
 */
export const MainMenu: React.FC<MainMenuProps> = ({
  hasSavedGame,
  lang,
  onContinue,
  onStartNewGame,
  onQuickVab,
  onOpenCodex,
  onOpenSettings,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showNewGamePicker, setShowNewGamePicker] = useState(false);
  const [logoClicks, setLogoClicks] = useState(0);
  const starlinkEasterEgg = logoClicks >= 5;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const t0 = performance.now();

    const draw = (now: number) => {
      const elapsed = (now - t0) / 1000;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // 20 秒一次轻微呼吸缩放 (±1.5%)
      const breath = 1 + 0.015 * Math.sin((elapsed * Math.PI * 2) / 20);
      ctx.translate(w / 2, h / 2);
      ctx.scale(breath, breath);
      ctx.translate(-w / 2, -h / 2);

      // 深空底色
      const bg = ctx.createLinearGradient(0, 0, w * 0.85, h);
      bg.addColorStop(0, '#040711');
      bg.addColorStop(0.65, '#0B1220');
      bg.addColorStop(1, '#132444');
      ctx.fillStyle = bg;
      ctx.fillRect(-30, -30, w + 60, h + 60);

      // 三层闪烁星空
      let seed = 71023;
      for (let i = 0; i < 135; i++) {
        seed = (seed * 16807) % 2147483647;
        const sx = ((seed % 10000) / 10000) * w;
        seed = (seed * 16807) % 2147483647;
        const sy = ((seed % 10000) / 10000) * h * 0.78;
        const twinkle = 0.45 + 0.45 * Math.sin(elapsed * 1.4 + i);
        const r = i % 11 === 0 ? 1.8 : 1.0;
        ctx.fillStyle = `rgba(232, 238, 247, ${twinkle})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 下方 1/3 地球巨型弧面 + 右侧晨光升起 (#FF9A5A -> #FFD08A)
      const earthR = Math.max(w, h) * 1.45;
      const earthCx = w * 0.56;
      const earthCy = h * 0.68 + earthR;

      // 右侧晨光辉光
      const sunriseX = w * 0.82;
      const sunriseY = h * 0.69;
      const sunGlow = ctx.createRadialGradient(sunriseX, sunriseY, 10, sunriseX, sunriseY, w * 0.48);
      sunGlow.addColorStop(0, 'rgba(255, 224, 150, 0.78)');
      sunGlow.addColorStop(0.24, 'rgba(255, 154, 90, 0.36)');
      sunGlow.addColorStop(0.55, 'rgba(61, 165, 255, 0.16)');
      sunGlow.addColorStop(1, 'rgba(11, 18, 32, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(-30, -30, w + 60, h + 60);

      // 地球大气层边缘蓝金辉光
      const atmoGrad = ctx.createRadialGradient(earthCx, earthCy, earthR - 6, earthCx, earthCy, earthR + 48);
      atmoGrad.addColorStop(0, 'rgba(111, 184, 255, 0.75)');
      atmoGrad.addColorStop(0.4, 'rgba(61, 165, 255, 0.25)');
      atmoGrad.addColorStop(1, 'rgba(61, 165, 255, 0)');
      ctx.fillStyle = atmoGrad;
      ctx.beginPath();
      ctx.arc(earthCx, earthCy, earthR + 48, Math.PI * 1.15, Math.PI * 1.85);
      ctx.fill();

      // 地球弧面本体（左侧夜面深蓝 + 城市暖光点，右侧晨昏线渐亮海洋与云带）
      ctx.save();
      ctx.beginPath();
      ctx.arc(earthCx, earthCy, earthR, 0, Math.PI * 2);
      ctx.clip();

      const surfGrad = ctx.createLinearGradient(w * 0.15, h * 0.7, w * 0.92, h * 0.7);
      surfGrad.addColorStop(0, '#050914');
      surfGrad.addColorStop(0.45, '#0B1A34');
      surfGrad.addColorStop(0.72, '#1A4B84');
      surfGrad.addColorStop(1, '#3B82C4');
      ctx.fillStyle = surfGrad;
      ctx.fillRect(0, h * 0.55, w, h * 0.5);

      // 缓慢旋转漂移的柔边流云弧带
      ctx.save();
      ctx.lineCap = 'round';
      for (let c = 0; c < 7; c++) {
        const a0 = -Math.PI * 0.61 + c * 0.068 + ((elapsed * 0.0018) % 0.18);
        const span = 0.028 + (c % 3) * 0.016;
        ctx.strokeStyle = c % 2 === 0 ? 'rgba(235, 245, 255, 0.13)' : 'rgba(255, 224, 190, 0.1)';
        ctx.lineWidth = 5 + (c % 3) * 3;
        ctx.beginPath();
        ctx.arc(earthCx, earthCy, earthR - 10 - c * 14, a0, a0 + span);
        ctx.stroke();
      }
      ctx.restore();

      // 左侧夜面城市群琥珀暖光点阵 (#FFC66B) 与柔和光晕
      for (let k = 0; k < 38; k++) {
        const cluster = k % 5;
        const baseU = 0.1 + cluster * 0.08 + (((k * 29) % 17) - 8) * 0.0045;
        const baseV = 0.75 + (((k * 43) % 23) * 0.0095);
        const cxCity = w * baseU;
        const cyCity = h * baseV;
        const rCity = k % 4 === 0 ? 1.9 : 1.05;
        ctx.fillStyle = k % 4 === 0 ? 'rgba(255, 210, 130, 0.85)' : 'rgba(255, 192, 98, 0.52)';
        ctx.beginPath();
        ctx.arc(cxCity, cyCity, rCity, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 地球双层瑞利大气薄辉边缘
      ctx.strokeStyle = 'rgba(110, 190, 255, 0.28)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(earthCx, earthCy, earthR + 2, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(185, 228, 255, 0.76)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(earthCx, earthCy, earthR, Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();

      // 40 秒循环缓缓穿过画面的低轨火箭小剪影（或彩蛋：星链微卫星列车！）
      const cycle = (elapsed % 40) / 40;
      const rx = -w * 0.08 + cycle * w * 1.18;
      const ry = h * 0.54 - Math.sin(cycle * Math.PI) * h * 0.16;
      const rAngle = -0.14 + cycle * 0.28;

      if (starlinkEasterEgg) {
        // 彩蛋：16 颗微卫星排成一列星链列车划过晨昏线！
        for (let s = 0; s < 16; s++) {
          const sx = rx - Math.cos(rAngle) * s * 22;
          const sy = ry - Math.sin(rAngle) * s * 22;
          ctx.fillStyle = 'rgba(220, 240, 255, 0.9)';
          ctx.beginPath();
          ctx.arc(sx, sy, 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(rAngle);
        // 尾焰长拖尾
        const pg = ctx.createLinearGradient(-4, 0, -58, 0);
        pg.addColorStop(0, 'rgba(255, 240, 200, 0.95)');
        pg.addColorStop(0.35, 'rgba(255, 165, 70, 0.55)');
        pg.addColorStop(1, 'rgba(255, 106, 43, 0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.moveTo(-4, -2.5);
        ctx.lineTo(-58, -8);
        ctx.lineTo(-58, 8);
        ctx.lineTo(-4, 2.5);
        ctx.closePath();
        ctx.fill();

        // 火箭小剪影
        ctx.fillStyle = '#E8EEF7';
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(5, -3.5);
        ctx.lineTo(-5, -3.5);
        ctx.lineTo(-5, 3.5);
        ctx.lineTo(5, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animId);
  }, [starlinkEasterEgg]);

  const menuItems: { label: string; sub?: string; onClick: () => void; disabled?: boolean; highlight?: boolean }[] = [
    ...(hasSavedGame
      ? [
          {
            label: lang === 'zh' ? '继续星途' : 'Continue Mission',
            onClick: onContinue,
            highlight: true,
          },
        ]
      : []),
    {
      label: lang === 'zh' ? '新游戏（生涯 / 沙盒）' : 'New Game (Career / Sandbox)',
      onClick: () => setShowNewGamePicker((v) => !v),
      highlight: !hasSavedGame,
    },
    {
      label: lang === 'zh' ? '组装车间（快速试飞）' : 'Vehicle Assembly (Quick Flight)',
      onClick: onQuickVab,
    },
    {
      label: lang === 'zh' ? '探索图鉴与秘闻录' : 'Exploration Atlas & Codex',
      onClick: onOpenCodex,
    },
    {
      label: lang === 'zh' ? '系统设置' : 'Settings',
      onClick: onOpenSettings,
    },
  ];

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <canvas
        ref={canvasRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
      />

      {/* 左侧主导航区（01 文档 7.1 节：竖排在左侧，每个 280x48px，左对齐，悬停左侧 3px 航天蓝竖条） */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          paddingLeft: 'max(48px, calc(var(--safe-left) + 56px))',
          paddingRight: 24,
          maxWidth: 480,
        }}
      >
        <div style={{ marginBottom: 34 }}>
          <StarwardLogo
            size={60}
            largeTitle
            animateIntro
            onRocketClick={() => {
              audioEngine.playUiClick();
              setLogoClicks((c) => c + 1);
            }}
          />
          <p
            style={{
              margin: '12px 0 0 4px',
              fontSize: 14,
              color: UI_COLORS.textSecondary,
              letterSpacing: '0.06em',
            }}
          >
            {starlinkEasterEgg
              ? lang === 'zh'
                ? '已触发晨昏线星链列车彩蛋 · 2D 航天工程模拟'
                : 'Constellation Train Easter Egg Active'
              : lang === 'zh'
                ? '蓝图扁平写实 · 2D 轨道力学与太阳系探索模拟'
                : 'Blueprint Flat-Realism · 2D Orbital Mechanics & Solar System Sim'}
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 296 }}>
          {menuItems.map((item) => (
            <MenuButton
              key={item.label}
              label={item.label}
              highlight={item.highlight}
              onClick={() => {
                audioEngine.playUiClick();
                item.onClick();
              }}
            />
          ))}

          {showNewGamePicker && (
            <div
              className="sw-glass-panel sw-dialog-anim"
              style={{
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                marginTop: 4,
              }}
            >
              <button
                type="button"
                className="sw-btn sw-btn-primary"
                onClick={() => {
                  audioEngine.playUiClick();
                  onStartNewGame('career');
                }}
                style={{ justifyContent: 'space-between', width: '100%' }}
              >
                <span>{lang === 'zh' ? '生涯模式' : 'Career Mode'}</span>
                <span style={{ fontSize: 12, fontWeight: 500, opacity: 0.85 }}>
                  {lang === 'zh' ? '资金 · 科技树 · 合同' : 'Funds · Tech · Contracts'}
                </span>
              </button>
              <button
                type="button"
                className="sw-btn sw-btn-secondary"
                onClick={() => {
                  audioEngine.playUiClick();
                  onStartNewGame('sandbox');
                }}
                style={{ justifyContent: 'space-between', width: '100%' }}
              >
                <span>{lang === 'zh' ? '沙盒模式' : 'Sandbox Mode'}</span>
                <span style={{ fontSize: 12, opacity: 0.85 }}>
                  {lang === 'zh' ? '全部 195 零件解锁' : 'All 195 Parts Unlocked'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 右下版本与快捷提示 */}
      <div
        style={{
          position: 'absolute',
          right: 'max(24px, calc(var(--safe-right) + 24px))',
          bottom: 'max(18px, calc(var(--safe-bottom) + 18px))',
          fontSize: 12,
          color: UI_COLORS.textSecondary,
          opacity: 0.72,
          zIndex: 10,
        }}
      >
        {lang === 'zh'
          ? 'STARWARD v1.0 · 195 零件 · 26 天体 · 桌面与 iPad 触控双端适配'
          : 'STARWARD v1.0 · 195 Parts · 26 Celestial Bodies · Desktop & iPad Ready'}
      </div>
    </div>
  );
};

const MenuButton: React.FC<{ label: string; highlight?: boolean; onClick: () => void }> = ({
  label,
  highlight,
  onClick,
}) => {
  const [hovered, setHovered] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{
        position: 'relative',
        width: 296,
        height: 48,
        padding: '0 18px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        borderRadius: 8,
        backgroundColor: highlight
          ? 'rgba(61, 165, 255, 0.18)'
          : hovered
            ? 'rgba(20, 29, 46, 0.88)'
            : 'rgba(20, 29, 46, 0.68)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        border: `1px solid ${highlight || hovered ? UI_COLORS.accentBlue : UI_COLORS.border}`,
        color: UI_COLORS.textPrimary,
        fontSize: 15.5,
        fontWeight: highlight ? 700 : 500,
        cursor: 'pointer',
        overflow: 'hidden',
        transition: 'all 140ms var(--ease-out-std)',
      }}
    >
      {/* 悬停或主项左侧 3px 航天蓝竖条 */}
      <span
        style={{
          position: 'absolute',
          left: 0,
          top: 6,
          bottom: 6,
          width: 3,
          borderRadius: 2,
          backgroundColor: UI_COLORS.accentBlue,
          opacity: hovered || highlight ? 1 : 0,
          transition: 'opacity 140ms var(--ease-out-std)',
        }}
      />
      <span>{label}</span>
    </button>
  );
};
