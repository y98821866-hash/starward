import React from 'react';
import { ActiveTitleCardState } from '../engine/titleCards';
import { UI_COLORS } from '../types';

/**
 * 01_视觉系统与界面.md 第 6 章灵魂系统：Minecraft 旅行模组风格地名与轨道淡入淡出标题卡
 * - T1 天体引力范围卡（64px 思源宋体 + 天体简图 + 小型大写字距 0.5em + 横带渐变）
 * - T2 轨道状态胶囊卡（440x64px 顶栏下方，动态画出椭圆轨道线 + 绕轨亮点 + 等宽近远拱点周期）
 * - T3 地貌与着陆/溅落卡（46px 思源宋体 + 0.28em->0.14em 收字距与 6px->0 模糊淡入 + 分隔线中心展开）
 * - T4 知名地标与彩蛋秘闻卡（52px 主标题 + 里程碑金 #dcdcdc 6px 菱形端头分隔线 + 28字内简介 + 首次发现 -12° 金色回弹“新发现”印章）
 * - 可读性保护：柔边椭圆暗底 rgba(2, 2, 2, .35) + 双层深邃文字阴影，在雪原、云海、亮蓝天上均清晰夺目！
 */
export const TitleCardOverlay: React.FC<{
  centerState: ActiveTitleCardState | null;
  orbitState: ActiveTitleCardState | null;
  fontScale?: number;
  lang?: 'zh' | 'en';
}> = ({ centerState, orbitState, fontScale = 1.0, lang = 'zh' }) => {
  return (
    <>
      {orbitState && <OrbitCapsuleCard state={orbitState} fontScale={fontScale} lang={lang} />}
      {centerState && <CenterCinematicCard state={centerState} fontScale={fontScale} lang={lang} />}
    </>
  );
};

const OrbitCapsuleCard: React.FC<{
  state: ActiveTitleCardState;
  fontScale: number;
  lang: 'zh' | 'en';
}> = ({ state, fontScale, lang }) => {
  const { event, elapsedSec } = state;
  const total = event.durationSec;

  // 01 文档 6.6 节：下滑 12px + 淡入 0.35s，停留，最后 0.5s 淡出
  let opacity = 1;
  let offsetY = 0;
  if (elapsedSec < 0.35) {
    const u = elapsedSec / 0.35;
    const ease = 1 - Math.pow(1 - u, 3);
    opacity = ease;
    offsetY = -12 * (1 - ease);
  } else if (elapsedSec > total - 0.5) {
    const u = Math.min(1, (elapsedSec - (total - 0.5)) / 0.5);
    opacity = 1 - u * u;
    offsetY = -6 * u;
  }

  const isImpact = event.orbitStatusKind === 'impact';
  const drawDashProgress = Math.min(1, elapsedSec / 0.8);
  const dotAngle = Math.max(0, elapsedSec - 0.4) * 2.4;
  const dotX = 16 + 11 * Math.cos(dotAngle);
  const dotY = 16 + 6.5 * Math.sin(dotAngle);

  return (
    <div
      style={{
        position: 'fixed',
        top: 'calc(var(--safe-top) + 84px)',
        left: '50%',
        transform: `translate(-50%, ${offsetY}px)`,
        opacity,
        pointerEvents: 'none',
        zIndex: 55,
      }}
    >
      <div
        className={isImpact ? 'sw-flash-low' : undefined}
        style={{
          minWidth: 440,
          maxWidth: '92vw',
          minHeight: 64,
          padding: '8px 22px 8px 16px',
          borderRadius: 32,
          backgroundColor: 'rgba(6, 6, 6, 0.84)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          border: `1px solid ${event.categoryColor}77`,
          boxShadow: '0 8px 28px rgba(0, 0, 0, 0.45)',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
        }}
      >
        {/* 左侧 32px 动态椭圆轨道线与绕行小点 */}
        <svg width={34} height={34} viewBox="0 0 32 32" fill="none" style={{ flexShrink: 0 }}>
          <g transform="rotate(-18 16 16)">
            <ellipse
              cx="16"
              cy="16"
              rx="11"
              ry="6.5"
              stroke={event.categoryColor}
              strokeWidth="1.6"
              strokeDasharray="60"
              strokeDashoffset={60 * (1 - drawDashProgress)}
            />
            <circle cx="16" cy="16" r="2.6" fill={event.categoryColor} fillOpacity="0.45" />
            {elapsedSec > 0.35 && <circle cx={dotX} cy={dotY} r="2.1" fill="#ffffff" />}
          </g>
        </svg>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div
            style={{
              fontFamily: 'var(--font-sans)',
              fontWeight: 700,
              fontSize: Math.round(20 * fontScale),
              color: '#f8f8f8',
              lineHeight: 1.2,
            }}
          >
            {lang === 'zh' ? event.titleZh : event.titleEn}
          </div>
          <div
            className="sw-tabular"
            style={{
              fontSize: Math.round(12.5 * fontScale),
              color: event.categoryColor,
              opacity: 0.92,
            }}
          >
            {lang === 'zh' ? event.infoLineZh : event.infoLineEn}
          </div>
        </div>
      </div>
    </div>
  );
};

const CenterCinematicCard: React.FC<{
  state: ActiveTitleCardState;
  fontScale: number;
  lang: 'zh' | 'en';
}> = ({ state, fontScale, lang }) => {
  const { event, elapsedSec: t } = state;
  const total = event.durationSec;
  const fadeOutStart = total - 1.2;

  // 01 文档 6.2 节精确时间线：
  // 0~0.9s 主标题淡入(缓出三次曲线)、字距 0.28em->0.14em、从下方 8px 上移、模糊 6px->0
  // 0.25~0.95s 类别行淡入 | 0.4~1.0s 分隔线从中心向两侧展开 | 0.6~1.2s 英文名和信息行淡入 | 末 1.2s 整体淡出上移 4px
  const easeOut3 = (x: number) => {
    const c = Math.max(0, Math.min(1, x));
    return 1 - Math.pow(1 - c, 3);
  };

  const titleIn = easeOut3(t / 0.9);
  const catIn = easeOut3((t - 0.25) / 0.7);
  const lineExpand = easeOut3((t - 0.4) / 0.6);
  const subIn = easeOut3((t - 0.6) / 0.6);

  let masterOutAlpha = 1;
  let masterOutY = 0;
  if (t > fadeOutStart) {
    const u = Math.max(0, Math.min(1, (t - fadeOutStart) / 1.2));
    const easeIn = u * u;
    masterOutAlpha = 1 - easeIn;
    masterOutY = -4 * easeIn;
  }

  const isT1 = event.tier === 'T1';
  const isT4 = event.tier === 'T4';

  const baseTitlePx = isT1 ? 62 : isT4 ? 52 : 46;
  const titleLetterSpacingEm = 0.28 - 0.14 * titleIn;
  const titleBlurPx = (1 - titleIn) * 6;
  const titleOffsetY = (1 - titleIn) * 8;

  return (
    <div
      style={{
        position: 'fixed',
        top: '27%',
        left: '50%',
        transform: `translate(-50%, calc(-50% + ${masterOutY}px))`,
        opacity: masterOutAlpha,
        pointerEvents: 'none',
        zIndex: 54,
        width: isT1 ? '100vw' : 'auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
      }}
    >
      {/* 可读性保护：柔边椭圆暗底 rgba(2, 2, 2, .38)（01 文档 6.2 节，保证在雪地/云海/亮天空上清晰） */}
      <div
        style={{
          position: 'absolute',
          inset: isT1 ? '-28px 0' : '-36px -90px',
          background: isT1
            ? `linear-gradient(90deg, rgba(2, 2, 2, 0) 0%, rgba(2, 2, 2, 0.52) 30%, rgba(2, 2, 2, 0.52) 70%, rgba(2, 2, 2, 0) 100%)`
            : 'radial-gradient(ellipse at center, rgba(2, 2, 2, 0.44) 0%, rgba(2, 2, 2, 0.18) 55%, rgba(2, 2, 2, 0) 78%)',
          zIndex: -1,
        }}
      />

      {/* T1 天体卡顶部 40px 简化天体图形（土星带环，木星带条纹） */}
      {isT1 && (
        <div style={{ opacity: catIn, marginBottom: 8 }}>
          <svg width={44} height={44} viewBox="0 0 44 44" fill="none">
            {event.bodyId === 'saturn' && (
              <ellipse
                cx="22"
                cy="22"
                rx="20"
                ry="6"
                transform="rotate(-15 22 22)"
                stroke={event.categoryColor}
                strokeWidth="2"
              />
            )}
            <circle
              cx="22"
              cy="22"
              r="12"
              fill={event.categoryColor}
              fillOpacity="0.24"
              stroke={event.categoryColor}
              strokeWidth="1.8"
            />
            {event.bodyId === 'jupiter' && (
              <path d="M11 19h22M11 25h22" stroke={event.categoryColor} strokeWidth="1.5" />
            )}
          </svg>
        </div>
      )}

      {/* ① 类别行 */}
      <div
        style={{
          opacity: catIn * 0.85,
          fontFamily: 'var(--font-sans)',
          fontWeight: 500,
          fontSize: Math.round(12 * fontScale),
          letterSpacing: '0.38em',
          color: event.categoryColor,
          textShadow: '0 1px 8px rgba(0, 0, 0, 0.85)',
          marginBottom: 4,
        }}
      >
        {lang === 'zh' ? event.categoryTextZh : event.categoryTextEn}
      </div>

      {/* ② 主标题 + 首次发现金色印章（含 maxWidth 安全区保护防止印章越界） */}
      <div
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          maxWidth: 'calc(100vw - 180px)',
        }}
      >
        <div
          style={{
            opacity: titleIn,
            transform: `translateY(${titleOffsetY}px)`,
            filter: titleBlurPx > 0.08 ? `blur(${titleBlurPx.toFixed(2)}px)` : 'none',
            fontFamily: 'var(--font-serif-zh)',
            fontWeight: 700,
            fontSize: `min(${Math.round(baseTitlePx * fontScale)}px, 5.2vw)`,
            letterSpacing: `${titleLetterSpacingEm.toFixed(3)}em`,
            paddingLeft: `${titleLetterSpacingEm.toFixed(3)}em`,
            color: '#f7f7f7',
            lineHeight: 1.18,
            textShadow: '0 2px 16px rgba(0, 0, 0, 0.65), 0 0 3px rgba(0, 0, 0, 0.88)',
            textAlign: 'center',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {lang === 'zh' ? event.titleZh : event.titleEn}
        </div>

        {/* 01 文档 6.4 节：首次发现时在 t=1.0s 盖一枚 56px -12° 金色描边圆“新发现”印章 */}
        {event.isFirstDiscovery && t >= 0.95 && (
          <div
            className="sw-discovery-stamp"
            style={{
              position: 'absolute',
              right: -68,
              top: -8,
              width: 56,
              height: 56,
              borderRadius: '50%',
              border: `2px solid ${UI_COLORS.milestoneGold}`,
              backgroundColor: 'rgba(5, 5, 5, 0.55)',
              boxShadow: '0 2px 12px rgba(0, 0, 0, 0.6)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              color: UI_COLORS.milestoneGold,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              lineHeight: 1.1,
            }}
          >
            <span>{lang === 'zh' ? '新发现' : 'NEW'}</span>
            <svg width="10" height="10" viewBox="0 0 24 24" fill={UI_COLORS.milestoneGold}>
              <path d="M12 2.5l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17l-5.7 3.1 1.1-6.4-4.6-4.5 6.4-.9L12 2.5Z" />
            </svg>
          </div>
        )}
      </div>

      {/* ③ 中心展开分隔线（T4 两端加 6px 里程碑金菱形装饰） */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 'calc(100% + 120px)',
          minWidth: 280,
          margin: '8px 0 6px',
          transform: `scaleX(${lineExpand})`,
          opacity: lineExpand,
        }}
      >
        {isT4 && (
          <span
            style={{
              width: 6,
              height: 6,
              backgroundColor: UI_COLORS.milestoneGold,
              transform: 'rotate(45deg)',
              flexShrink: 0,
            }}
          />
        )}
        <div
          style={{
            flex: 1,
            height: 1,
            background: isT4
              ? `linear-gradient(90deg, rgba(220, 220, 220, 0.15) 0%, ${UI_COLORS.milestoneGold} 50%, rgba(220, 220, 220, 0.15) 100%)`
              : `linear-gradient(90deg, transparent 0%, ${event.categoryColor} 50%, transparent 100%)`,
          }}
        />
        {isT4 && (
          <span
            style={{
              width: 6,
              height: 6,
              backgroundColor: UI_COLORS.milestoneGold,
              transform: 'rotate(45deg)',
              flexShrink: 0,
            }}
          />
        )}
      </div>

      {/* ④ 英文副标题（Cormorant Garamond 600 斜体 / T1 小型大写 0.5em） */}
      <div
        style={{
          opacity: subIn,
          fontFamily: 'var(--font-serif-en)',
          fontWeight: 600,
          fontStyle: isT1 ? 'normal' : 'italic',
          fontSize: Math.round((isT1 ? 20 : 18) * fontScale),
          letterSpacing: isT1 ? '0.35em' : '0.06em',
          color: '#e4e4e4',
          textShadow: '0 2px 10px rgba(0, 0, 0, 0.8)',
        }}
      >
        {event.titleEn}
      </div>

      {/* T4 知名地标或彩蛋 28 字内简介 */}
      {event.taglineZh && (
        <div
          style={{
            opacity: subIn,
            marginTop: 4,
            fontFamily: 'var(--font-sans)',
            fontSize: Math.round(14 * fontScale),
            color: '#ebebeb',
            textShadow: '0 1px 8px rgba(0, 0, 0, 0.85)',
          }}
        >
          {lang === 'zh' ? event.taglineZh : event.taglineEn}
        </div>
      )}

      {/* ⑤ 等宽信息行 */}
      <div
        className="sw-tabular"
        style={{
          opacity: subIn * 0.76,
          marginTop: 4,
          fontSize: Math.round(12 * fontScale),
          color: '#d2d2d2',
          textShadow: '0 1px 8px rgba(0, 0, 0, 0.85)',
        }}
      >
        {lang === 'zh' ? event.infoLineZh : event.infoLineEn}
      </div>
    </div>
  );
};
