import React from 'react';
import { PartUiCategory, ResourceType, SASMode, UI_COLORS } from '../../types';

interface IconProps {
  size?: number;
  color?: string;
  active?: boolean;
  className?: string;
}

/** 09 文档第 1 节：星途动态标志（48px 轨道环 + 右上方小三角火箭 + 90° 渐隐弧线 + 宋体/Cormorant 标题） */
export const StarwardLogo: React.FC<{
  size?: number;
  showText?: boolean;
  largeTitle?: boolean;
  animateIntro?: boolean;
  onRocketClick?: () => void;
}> = ({ size = 48, showText = true, largeTitle = false, animateIntro = false, onRocketClick }) => {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: largeTitle ? 18 : 12,
        userSelect: 'none',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        onClick={onRocketClick}
        style={{ cursor: onRocketClick ? 'pointer' : 'default', flexShrink: 0 }}
      >
        <defs>
          <linearGradient id="swTrail" x1="8" y1="36" x2="38" y2="12" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#b9b9b9" stopOpacity="0" />
            <stop offset="100%" stopColor="#b9b9b9" stopOpacity="0.95" />
          </linearGradient>
        </defs>
        {/* 基础轨道圆环 */}
        <circle
          cx="24"
          cy="24"
          r="19"
          stroke="#b9b9b9"
          strokeOpacity="0.32"
          strokeWidth="2.5"
        />
        <g className={animateIntro ? 'sw-logo-spin' : undefined} style={{ transformOrigin: '24px 24px' }}>
          {/* 90 度渐隐拖尾弧线 */}
          <path
            d="M 10.6 37.4 A 19 19 0 0 1 5 24 A 19 19 0 0 1 24 5 A 19 19 0 0 1 37.4 10.6"
            stroke="url(#swTrail)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          {/* 右上方前进的白色小三角火箭 (高 14px) */}
          <g transform="translate(37.4, 10.6) rotate(45)">
            <path
              d="M 0 -7 L 4.5 5.5 L 0 3.2 L -4.5 5.5 Z"
              fill="#ffffff"
            />
          </g>
        </g>
      </svg>

      {showText && size >= 28 && (
        <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
          <span
            style={{
              fontFamily: '"Noto Serif SC", serif',
              fontWeight: 700,
              fontSize: largeTitle ? 64 : 26,
              letterSpacing: '0.08em',
              color: '#ffffff',
            }}
          >
            星途
          </span>
          <span
            style={{
              fontFamily: '"Cormorant Garamond", serif',
              fontWeight: 600,
              fontVariant: 'small-caps',
              fontSize: largeTitle ? 19 : 12,
              letterSpacing: '0.5em',
              color: UI_COLORS.textSecondary,
              marginTop: largeTitle ? 4 : 1,
            }}
          >
            STARWARD
          </span>
        </div>
      )}
    </div>
  );
};

/** 01 文档第 4 节：18 个零件分类图标（24px 网格，1.75px 线宽，圆头圆角，激活态填充） */
export const PartCategoryIcon: React.FC<{ category: PartUiCategory } & IconProps> = ({
  category,
  size = 24,
  color = 'currentColor',
  active = false,
}) => {
  const fill = active ? color : 'none';
  const fillSoft = active ? 'rgba(185, 185, 185, 0.25)' : 'none';
  const sw = 1.75;

  const renderPaths = () => {
    switch (category) {
      case 'command': // 钝锥指令舱
        return (
          <>
            <path d="M9 6h6l4 11a2 2 0 0 1-1.9 2.6H6.9A2 2 0 0 1 5 17L9 6Z" fill={fillSoft} stroke={color} strokeWidth={sw} strokeLinejoin="round" />
            <circle cx="12" cy="12.5" r="2.2" fill={active ? color : 'none'} stroke={color} strokeWidth={sw} />
          </>
        );
      case 'probe': // 八角卫星核心+小天线
        return (
          <>
            <rect x="7" y="9" width="10" height="8" rx="2" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <path d="M12 9V4M8 9L5 5M16 9l3-4M9 17v3M15 17v3" stroke={color} strokeWidth={sw} strokeLinecap="round" />
          </>
        );
      case 'crew': // 乘员圆柱舱双舷窗
        return (
          <>
            <rect x="6" y="4" width="12" height="16" rx="2" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <circle cx="12" cy="9" r="1.8" stroke={color} strokeWidth={sw} />
            <circle cx="12" cy="15" r="1.8" stroke={color} strokeWidth={sw} />
          </>
        );
      case 'fuel': // 圆柱燃料箱+标识带
        return (
          <>
            <rect x="6" y="3.5" width="12" height="17" rx="2" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <path d="M6 8h12M6 16h12" stroke={color} strokeWidth={sw} />
          </>
        );
      case 'liquidEngine': // 钟形液体火箭喷管
        return (
          <>
            <rect x="7" y="4" width="10" height="4" rx="1" fill={fill} stroke={color} strokeWidth={sw} />
            <path d="M9.5 8h5l3.5 11H6L9.5 8Z" fill={fillSoft} stroke={color} strokeWidth={sw} strokeLinejoin="round" />
          </>
        );
      case 'airEngine': // 涡扇风扇叶片
        return (
          <>
            <circle cx="12" cy="12" r="8" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <circle cx="12" cy="12" r="2" fill={color} />
            <path d="M12 4v6M12 14v6M4 12h6M14 12h6M6.4 6.4l4.2 4.2M13.4 13.4l4.2 4.2" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
          </>
        );
      case 'solid': // 细长分段固体助推器
        return (
          <>
            <path d="M12 3l3.5 4v10h-7V7L12 3Z" fill={fillSoft} stroke={color} strokeWidth={sw} strokeLinejoin="round" />
            <path d="M8.5 11h7M8.5 14h7M10 17l-1.5 3.5h7L14 17" stroke={color} strokeWidth={sw} strokeLinejoin="round" />
          </>
        );
      case 'decoupler': // 分离环+上下分离箭头
        return (
          <>
            <rect x="5" y="10" width="14" height="4" rx="1" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <path d="M12 3v4M9.5 5.2L12 3l2.5 2.2M12 21v-4M9.5 18.8L12 21l2.5-2.2" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'structural': // 交叉斜撑桁架
        return (
          <>
            <rect x="6" y="4" width="12" height="16" rx="1.5" stroke={color} strokeWidth={sw} />
            <path d="M6 12h12M6 4l12 8M18 4L6 12M6 12l12 8M18 12L6 20" stroke={color} strokeWidth={1.5} />
          </>
        );
      case 'adapter': // 锥形转接器与鼻锥
        return (
          <>
            <path d="M9 5h6l4 14H5L9 5Z" fill={fillSoft} stroke={color} strokeWidth={sw} strokeLinejoin="round" />
            <path d="M9 5h6M5 19h14" stroke={color} strokeWidth={sw} strokeLinecap="round" />
          </>
        );
      case 'aero': // 后掠三角机翼
        return (
          <path d="M6 4v16h13L9 6.5 6 4Z" fill={fillSoft} stroke={color} strokeWidth={sw} strokeLinejoin="round" />
        );
      case 'landing': // 着陆器支架与脚垫+伞意象
        return (
          <>
            <path d="M9 5h6v6H9z" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <path d="M9 10L4.5 18M15 10l4.5 8M3 18h4M17 18h4" stroke={color} strokeWidth={sw} strokeLinecap="round" />
          </>
        );
      case 'control': // 反作用飞轮+双向姿态弧箭头
        return (
          <>
            <circle cx="12" cy="12" r="3.2" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <path d="M5.5 9A7.5 7.5 0 0 1 18.5 9M18.5 15A7.5 7.5 0 0 1 5.5 15" stroke={color} strokeWidth={sw} strokeLinecap="round" />
            <path d="M16.2 9.3l2.5-.2-.6-2.4M7.8 14.7l-2.5.2.6 2.4" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'power': // 太阳能翼+闪电
        return (
          <>
            <rect x="3" y="8" width="6.5" height="8" rx="1" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <rect x="14.5" y="8" width="6.5" height="8" rx="1" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <path d="M12.6 5L10 12h3.8l-2.4 7" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'comm': // 抛物面高增益碟形天线+电波
        return (
          <>
            <path d="M6 18c-2.5-3.5-2-9 1.8-12.2L17.2 15.2C14 19 8.5 19.5 6 18Z" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <path d="M12.5 10.5L17 6M15.5 4.5a6 6 0 0 1 4 4" stroke={color} strokeWidth={sw} strokeLinecap="round" />
          </>
        );
      case 'science': // 科学烧瓶/观测传感器
        return (
          <>
            <path d="M9.5 4h5M10.5 4v5.2L5.8 17.5A2 2 0 0 0 7.5 20h9a2 2 0 0 0 1.7-2.5L13.5 9.2V4" fill={fillSoft} stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
            <path d="M7.5 15.5h9" stroke={color} strokeWidth={sw} />
          </>
        );
      case 'resource': // 钻头+散热器矿石
        return (
          <>
            <rect x="7" y="4" width="10" height="5" rx="1" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <path d="M9 9l3 11 3-11M9.8 12.5h4.4M10.6 16h2.8" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'utility': // 聚光灯+梯子工具
        return (
          <>
            <path d="M6 9.5a4 4 0 0 1 4-4h2v8h-2a4 4 0 0 1-4-4Z" fill={fillSoft} stroke={color} strokeWidth={sw} />
            <path d="M15 7.5l5-2.5M15 9.5h5.5M15 11.5l5 2.5M8 13.5v6.5" stroke={color} strokeWidth={sw} strokeLinecap="round" />
          </>
        );
    }
  };

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {renderPaths()}
    </svg>
  );
};

/** 01 文档 1.2 节：资源图标（色盲友好，每种资源独特形状） */
export const ResourceIcon: React.FC<{ type: ResourceType; size?: number; color?: string }> = ({
  type,
  size = 18,
  color,
}) => {
  const c =
    color ??
    {
      liquidFuel: '#cfcfcf',
      oxidizer: '#cbcbcb',
      monoprop: '#e6e6e6',
      electric: '#d9d9d9',
      xenon: '#d3d3d3',
      solidFuel: '#e4e4e4',
      ore: '#bababa',
      intakeAir: '#ededed',
      ablator: '#a3a3a3',
    }[type];

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
      {type === 'liquidFuel' && (
        <path d="M12 3.5C12 3.5 6 10.5 6 15a6 6 0 0 0 12 0c0-4.5-6-11.5-6-11.5Z" fill={c} fillOpacity="0.25" stroke={c} strokeWidth="1.8" />
      )}
      {type === 'oxidizer' && (
        <>
          <path d="M12 3.5C12 3.5 6 10.5 6 15a6 6 0 0 0 12 0c0-4.5-6-11.5-6-11.5Z" stroke={c} strokeWidth="1.8" />
          <circle cx="12" cy="15" r="2.4" stroke={c} strokeWidth="1.6" />
        </>
      )}
      {type === 'monoprop' && (
        <>
          <path d="M12 4L3.5 19h17L12 4Z" fill={c} fillOpacity="0.2" stroke={c} strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="12" cy="14.5" r="2" fill={c} />
        </>
      )}
      {type === 'electric' && (
        <path d="M13.5 3L6.5 13h5.2l-1.2 8 7-10h-5.2L13.5 3Z" fill={c} fillOpacity="0.28" stroke={c} strokeWidth="1.75" strokeLinejoin="round" />
      )}
      {type === 'xenon' && (
        <>
          <circle cx="12" cy="12" r="2.2" fill={c} />
          <ellipse cx="12" cy="12" rx="8.5" ry="3.6" transform="rotate(30 12 12)" stroke={c} strokeWidth="1.6" />
          <ellipse cx="12" cy="12" rx="8.5" ry="3.6" transform="rotate(-30 12 12)" stroke={c} strokeWidth="1.6" />
        </>
      )}
      {type === 'solidFuel' && (
        <rect x="5" y="5" width="14" height="14" rx="2.5" fill={c} fillOpacity="0.35" stroke={c} strokeWidth="1.8" />
      )}
      {type === 'ore' && (
        <path d="M8 5l7-1 4 6-3 8-8 1-4-6 4-8Z" fill={c} fillOpacity="0.3" stroke={c} strokeWidth="1.8" strokeLinejoin="round" />
      )}
      {type === 'intakeAir' && (
        <path d="M4 9h11a2.5 2.5 0 1 0-2.5-2.5M4 13h14a2.5 2.5 0 1 1-2.5 2.5M4 17h8" stroke={c} strokeWidth="1.8" strokeLinecap="round" />
      )}
      {type === 'ablator' && (
        <path d="M4 10h16c0 4.5-3.6 8-8 8s-8-3.5-8-8Z" fill={c} fillOpacity="0.3" stroke={c} strokeWidth="1.8" />
      )}
    </svg>
  );
};

/** 06 文档第 1 节：生涯三种货币图标（资金金星币 / 科学原子烧瓶 / 声望紫月桂环） */
export const CurrencyIcon: React.FC<{ kind: 'funds' | 'science' | 'reputation'; size?: number }> = ({
  kind,
  size = 20,
}) => {
  if (kind === 'funds') {
    const c = UI_COLORS.milestoneGold;
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="8.5" fill={c} fillOpacity="0.18" stroke={c} strokeWidth="1.8" />
        <path d="M12 6.5l1.6 3.9 3.9 1.6-3.9 1.6-1.6 3.9-1.6-3.9-3.9-1.6 3.9-1.6L12 6.5Z" fill={c} />
      </svg>
    );
  }
  if (kind === 'science') {
    const c = UI_COLORS.scienceBlue;
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <path d="M9.5 3.5h5M10.5 3.5v4.5L5.5 17.5A2 2 0 0 0 7.3 20h9.4a2 2 0 0 0 1.8-2.5L13.5 8V3.5" fill={c} fillOpacity="0.18" stroke={c} strokeWidth="1.75" strokeLinecap="round" />
        <circle cx="12" cy="15" r="2.2" stroke={c} strokeWidth="1.5" />
      </svg>
    );
  }
  const c = UI_COLORS.reputationPurple;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M8.5 19C5 16.5 4 11.5 6.5 6.5M15.5 19c3.5-2.5 4.5-7.5 2-12.5M9.5 19.5h5" stroke={c} strokeWidth="1.85" strokeLinecap="round" />
      <path d="M12 7l1.3 2.7 3 .4-2.1 2.1.5 3-2.7-1.4-2.7 1.4.5-3-2.1-2.1 3-.4L12 7Z" fill={c} fillOpacity="0.35" stroke={c} strokeWidth="1.4" />
    </svg>
  );
};

/** 06 文档 6.1 节：7 家虚构机构 48px 单色线形标志 */
export const AgencyLogo: React.FC<{ agencyId: string; size?: number; color?: string }> = ({
  agencyId,
  size = 44,
  color,
}) => {
  const defaultColors: Record<string, string> = {
    starward: '#b9b9b9',
    dome_elec: '#d3d3d3',
    redflame: '#c1c1c1',
    farview: '#c8c8c8',
    galaxy_tour: '#dcdcdc',
    bedrock: '#bababa',
    northstar: '#b6b6b6',
  };
  const c = color ?? defaultColors[agencyId] ?? '#b9b9b9';

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" style={{ flexShrink: 0 }}>
      {agencyId === 'starward' && (
        <>
          <circle cx="24" cy="24" r="17" stroke={c} strokeWidth="2.2" />
          <circle cx="24" cy="15" r="3" fill={c} />
          <circle cx="17" cy="28" r="2.3" fill={c} />
          <circle cx="31" cy="28" r="2.3" fill={c} />
        </>
      )}
      {agencyId === 'dome_elec' && (
        <>
          <path d="M24 6l15.6 9v18L24 42 8.4 33V15L24 6Z" stroke={c} strokeWidth="2.2" />
          <path d="M15 29c2.5-6 15.5-6 18 0" stroke={c} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M24 25v-8m-4 3a6 6 0 0 1 8 0" stroke={c} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {agencyId === 'redflame' && (
        <>
          <path d="M24 7L41 38H7L24 7Z" stroke={c} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M24 18c3.5 4.5 5 8 5 11a5 5 0 0 1-10 0c0-3 1.5-6.5 5-11Z" fill={c} fillOpacity="0.28" stroke={c} strokeWidth="2" />
        </>
      )}
      {agencyId === 'farview' && (
        <>
          <path d="M8 24c4.5-7 11-10 16-10s11.5 3 16 10c-4.5 7-11 10-16 10S12.5 31 8 24Z" stroke={c} strokeWidth="2.2" />
          <circle cx="24" cy="24" r="4.5" fill={c} />
          <ellipse cx="24" cy="24" rx="20" ry="7" transform="rotate(-24 24 24)" stroke={c} strokeWidth="1.6" strokeDasharray="3 3" />
        </>
      )}
      {agencyId === 'galaxy_tour' && (
        <>
          <path d="M7 31c5-5 11-5 17 0s12 5 17 0" stroke={c} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M24 10l2.2 5.3 5.3 2.2-5.3 2.2-2.2 5.3-2.2-5.3-5.3-2.2 5.3-2.2L24 10Z" fill={c} />
        </>
      )}
      {agencyId === 'bedrock' && (
        <>
          <path d="M8 36L19 16l6 10 5-7 10 17H8Z" stroke={c} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M15 39h18" stroke={c} strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {agencyId === 'northstar' && (
        <>
          <path d="M20 9h8v11h11v8H28v11h-8V28H9v-8h11V9Z" stroke={c} strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="24" cy="24" r="3" fill={c} />
        </>
      )}
    </svg>
  );
};

/** 01 文档 7.3 节：SAS 姿态模式专业标记（逆行和径向内用同色加叉号区分） */
export const SASModeIcon: React.FC<{ mode: SASMode; size?: number }> = ({ mode, size = 20 }) => {
  const getCol = () => {
    if (mode === 'prograde' || mode === 'retrograde') return UI_COLORS.attitudePrograde;
    if (mode === 'radialOut' || mode === 'radialIn') return UI_COLORS.attitudeRadial;
    if (mode === 'target') return UI_COLORS.orbitTarget;
    if (mode === 'maneuver') return UI_COLORS.accentBlue;
    return UI_COLORS.textPrimary;
  };
  const c = getCol();

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {mode === 'stability' && (
        <>
          <circle cx="12" cy="12" r="7.5" stroke={c} strokeWidth="1.8" />
          <circle cx="12" cy="12" r="2" fill={c} />
        </>
      )}
      {mode === 'prograde' && (
        <>
          <circle cx="12" cy="13" r="5" stroke={c} strokeWidth="1.8" />
          <path d="M12 3v5M4 13h3M17 13h3" stroke={c} strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {mode === 'retrograde' && (
        <>
          <circle cx="12" cy="13" r="5" stroke={c} strokeWidth="1.8" />
          <path d="M12 3v5M9.2 10.2l5.6 5.6M14.8 10.2l-5.6 5.6" stroke={c} strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {mode === 'radialOut' && (
        <>
          <circle cx="12" cy="12" r="4.5" stroke={c} strokeWidth="1.8" />
          <path d="M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21" stroke={c} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="12" r="1.5" fill={c} />
        </>
      )}
      {mode === 'radialIn' && (
        <>
          <circle cx="12" cy="12" r="4.5" stroke={c} strokeWidth="1.8" />
          <path d="M9 9l6 6M15 9l-6 6" stroke={c} strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {mode === 'target' && (
        <>
          <circle cx="12" cy="12" r="7" stroke={c} strokeWidth="1.8" strokeDasharray="3 2.5" />
          <circle cx="12" cy="12" r="2.2" fill={c} />
        </>
      )}
      {mode === 'maneuver' && (
        <path d="M12 3l3 6.5L21 12l-6 2.5L12 21l-3-6.5L3 12l6-2.5L12 3Z" stroke={c} strokeWidth="1.8" strokeLinejoin="round" />
      )}
    </svg>
  );
};

export type ActionIconName =
  | 'undo'
  | 'redo'
  | 'symmetry'
  | 'angleSnap'
  | 'centers'
  | 'nodes'
  | 'save'
  | 'load'
  | 'launch'
  | 'map'
  | 'pause'
  | 'play'
  | 'settings'
  | 'search'
  | 'trash'
  | 'rotateLeft'
  | 'rotateRight'
  | 'chevronLeft'
  | 'chevronRight'
  | 'lock'
  | 'warning'
  | 'check'
  | 'close'
  | 'info'
  | 'flag'
  | 'astronaut'
  | 'ipadRotate'
  | 'shareIos'
  | 'hangar'
  | 'teleport'
  | 'star'
  | 'bolt'
  | 'link'
  | 'copy';

/** 通用工具栏与系统操作原创 SVG 图标（24px 网格，1.75px 线宽） */
export const ActionIcon: React.FC<{ name: ActionIconName; size?: number; color?: string }> = ({
  name,
  size = 20,
  color = 'currentColor',
}) => {
  const sw = 1.75;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
      {name === 'undo' && <path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'redo' && <path d="M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h2" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'symmetry' && (
        <>
          <path d="M12 3v18" stroke={color} strokeWidth={sw} strokeDasharray="2.5 2.5" strokeLinecap="round" />
          <path d="M9 7L4 12l5 5V7ZM15 7l5 5-5 5V7Z" stroke={color} strokeWidth={sw} strokeLinejoin="round" />
        </>
      )}
      {name === 'angleSnap' && (
        <>
          <path d="M19 19H5L16 6" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M13 19a7 7 0 0 0-2.5-5.3" stroke={color} strokeWidth={sw} />
        </>
      )}
      {name === 'centers' && (
        <>
          <circle cx="12" cy="12" r="7" stroke={color} strokeWidth={sw} />
          <path d="M12 5v14M5 12h14" stroke={color} strokeWidth={sw} />
          <path d="M12 12a7 7 0 0 1 7-7v7h-7Z" fill={color} fillOpacity="0.4" />
        </>
      )}
      {name === 'nodes' && (
        <>
          <circle cx="7" cy="12" r="3" stroke={color} strokeWidth={sw} />
          <circle cx="17" cy="12" r="3" stroke={color} strokeWidth={sw} />
          <path d="M10 12h4" stroke={color} strokeWidth={sw} strokeDasharray="2 2" />
        </>
      )}
      {name === 'save' && (
        <>
          <path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4Z" stroke={color} strokeWidth={sw} strokeLinejoin="round" />
          <path d="M8 4v5h7V4M8 20v-6h8v6" stroke={color} strokeWidth={sw} />
        </>
      )}
      {name === 'load' && (
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" stroke={color} strokeWidth={sw} strokeLinejoin="round" />
      )}
      {name === 'launch' && (
        <path d="M12 3c3.5 3.5 4.5 7.5 4.5 11.5H7.5C7.5 10.5 8.5 6.5 12 3Zm-4.5 9.5L4.5 16h3m9-3.5l3 3.5h-3M10 17.5l2 3.5 2-3.5" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
      )}
      {name === 'map' && (
        <>
          <circle cx="12" cy="12" r="5" stroke={color} strokeWidth={sw} />
          <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-25 12 12)" stroke={color} strokeWidth={sw} />
        </>
      )}
      {name === 'pause' && <path d="M8 5v14M16 5v14" stroke={color} strokeWidth={2.2} strokeLinecap="round" />}
      {name === 'play' && <path d="M7 5l12 7-12 7V5Z" fill={color} />}
      {name === 'settings' && (
        <>
          <circle cx="12" cy="12" r="3.2" stroke={color} strokeWidth={sw} />
          <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </>
      )}
      {name === 'search' && (
        <>
          <circle cx="10.5" cy="10.5" r="6" stroke={color} strokeWidth={sw} />
          <path d="M15.2 15.2L20 20" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </>
      )}
      {name === 'trash' && <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'rotateLeft' && <path d="M6 9a7.5 7.5 0 1 1-.4 6M5 5v4.5h4.5" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'rotateRight' && <path d="M18 9a7.5 7.5 0 1 0 .4 6M19 5v4.5h-4.5" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'chevronLeft' && <path d="M15 6l-6 6 6 6" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'chevronRight' && <path d="M9 6l6 6-6 6" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'lock' && (
        <>
          <rect x="6" y="11" width="12" height="9" rx="2" stroke={color} strokeWidth={sw} />
          <path d="M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11" stroke={color} strokeWidth={sw} />
        </>
      )}
      {name === 'warning' && (
        <>
          <path d="M12 4L2.8 19.5h18.4L12 4Z" stroke={color} strokeWidth={sw} strokeLinejoin="round" />
          <path d="M12 10v4.5M12 17.2h.01" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {name === 'check' && <path d="M5 12.5l4.5 4.5L19 7.5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'close' && <path d="M6 6l12 12M18 6L6 18" stroke={color} strokeWidth={sw} strokeLinecap="round" />}
      {name === 'info' && (
        <>
          <circle cx="12" cy="12" r="8.5" stroke={color} strokeWidth={sw} />
          <path d="M12 11v5.5M12 8h.01" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {name === 'flag' && <path d="M6 21V4m0 1h12l-2.5 4L18 13H6" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'astronaut' && (
        <>
          <circle cx="12" cy="9" r="5" stroke={color} strokeWidth={sw} />
          <ellipse cx="12.6" cy="9" rx="3" ry="2.3" fill={color} fillOpacity="0.3" stroke={color} strokeWidth="1.4" />
          <path d="M6.5 20a5.5 5.5 0 0 1 11 0" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </>
      )}
      {name === 'ipadRotate' && (
        <>
          <rect x="6" y="3" width="12" height="18" rx="2" stroke={color} strokeWidth={sw} />
          <circle cx="12" cy="18.5" r="0.8" fill={color} />
        </>
      )}
      {name === 'shareIos' && <path d="M12 3v11M8.5 6.5L12 3l3.5 3.5M6 11v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-8" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
      {name === 'hangar' && <path d="M3 19V11c0-4 4-7 9-7s9 3 9 7v8H3Zm4 0v-6h10v6" stroke={color} strokeWidth={sw} strokeLinejoin="round" />}
      {name === 'teleport' && <path d="M12 3v3m0 12v3M3 12h3m12 0h3m-3.5-5.5l-2 2m-7 7l-2 2m0-11l2 2m7 7l2 2" stroke={color} strokeWidth={sw} strokeLinecap="round" />}
      {name === 'star' && (
        <path
          d="M12 3.5l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.5l-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.5Z"
          fill={color}
          fillOpacity="0.24"
          stroke={color}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {name === 'bolt' && (
        <path
          d="M13.5 3L6.5 13h5.2l-1.2 8 7-10h-5.2L13.5 3Z"
          fill={color}
          fillOpacity="0.28"
          stroke={color}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {name === 'link' && (
        <path
          d="M10 14a4.5 4.5 0 0 0 6.4 0l2.8-2.8a4.5 4.5 0 0 0-6.4-6.4L11.2 6.4M14 10a4.5 4.5 0 0 0-6.4 0l-2.8 2.8a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6"
          stroke={color}
          strokeWidth={sw}
          strokeLinecap="round"
        />
      )}
      {name === 'copy' && (
        <>
          <rect x="9" y="9" width="11" height="11" rx="2" stroke={color} strokeWidth={sw} />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke={color} strokeWidth={sw} />
        </>
      )}
    </svg>
  );
};
