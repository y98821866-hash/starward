import React, { useMemo } from 'react';
import {
  PartDefinition,
  PartVariantConfig,
  RESOURCES,
  ResourceType,
  TANK_SKINS,
  UI_COLORS,
} from '../types';
import { AGENCY_MAP } from '../data/career/contractsAndScience';
import { getPartResourceMassAndCost } from '../engine/blueprintCalc';
import { getPartThumbnailDataUrl } from '../renderer/partRenderer';
import { ActionIcon, CurrencyIcon, ResourceIcon } from './icons/StarwardIcons';
import { SizeTierBadge } from './ui/Widgets';

export const PartInspectorCard: React.FC<{
  part: PartDefinition;
  variantOverride?: PartVariantConfig;
  lang?: 'zh' | 'en';
  onClose?: () => void;
  compact?: boolean;
}> = ({ part, variantOverride, lang = 'zh', onClose, compact = false }) => {
  const variant = variantOverride ?? part.defaultVariant;
  const geo = useMemo(() => part.resolve(variant), [part, variant]);
  const thumbUrl = useMemo(() => getPartThumbnailDataUrl(part, variant, 140), [part, variant]);
  const { fuelMassKg, fuelCost, filled } = useMemo(
    () => getPartResourceMassAndCost(geo.resources, variant.fuelFillRatio ?? 1.0),
    [geo.resources, variant.fuelFillRatio]
  );

  const totalMassKg = geo.dryMassKg + fuelMassKg;
  const totalCost = geo.cost + Math.round(fuelCost);
  const cap = part.capabilities;
  const eng = geo.engine;
  const agency = AGENCY_MAP[part.manufacturerId];

  const formatMass = (kg: number) =>
    kg >= 1000 ? `${(kg / 1000).toFixed(2)} t` : `${Math.round(kg)} kg`;

  const specRows: { label: string; value: string; accent?: string }[] = [
    {
      label: lang === 'zh' ? '几何尺寸 (宽×高)' : 'Dimensions (W×H)',
      value: `${geo.width.toFixed(2)} m × ${geo.height.toFixed(2)} m`,
    },
    {
      label: lang === 'zh' ? '结构干重' : 'Dry Mass',
      value: formatMass(geo.dryMassKg),
    },
  ];

  if (fuelMassKg > 0.1) {
    specRows.push({
      label: lang === 'zh' ? '满载总质量' : 'Wet Mass',
      value: formatMass(totalMassKg),
      accent: UI_COLORS.accentBlue,
    });
  }

  specRows.push(
    {
      label: lang === 'zh' ? '耐冲击速度' : 'Impact Tolerance',
      value: `${part.crashToleranceMS} m/s`,
    },
    {
      label: lang === 'zh' ? '极限耐热温度' : 'Max Temperature',
      value: `${part.maxTempK} K`,
      accent: part.maxTempK >= 2800 ? UI_COLORS.warning : undefined,
    },
    {
      label: lang === 'zh' ? '气动阻力系数' : 'Drag Coefficient',
      value: `Cd ${part.dragCoeff.toFixed(2)}`,
    }
  );

  if (eng) {
    specRows.push(
      {
        label: lang === 'zh' ? '推力 (海平面 / 真空)' : 'Thrust (ASL / Vac)',
        value: `${eng.thrustSeaLevelKN.toFixed(0)} / ${eng.thrustVacuumKN.toFixed(0)} kN`,
        accent: UI_COLORS.warning,
      },
      {
        label: lang === 'zh' ? '比冲 Isp (海平面 / 真空)' : 'Specific Impulse (ASL / Vac)',
        value: `${eng.ispSeaLevel} / ${eng.ispVacuum} s`,
        accent: UI_COLORS.success,
      }
    );
    if (eng.gimbalMaxDeg > 0) {
      specRows.push({
        label: lang === 'zh' ? '喷管矢量摆角' : 'Gimbal Range',
        value: `±${eng.gimbalMaxDeg.toFixed(1)}°`,
      });
    }
    specRows.push({
      label: lang === 'zh' ? '节流调节范围' : 'Throttle Range',
      value: !eng.throttleable
        ? lang === 'zh'
          ? '不可节流 (100% 固推锁定)'
          : 'Locked (100% Solid)'
        : `${Math.round(eng.minThrottle * 100)}% ~ 100%`,
    });
    if (eng.dualModeClosed) {
      specRows.push({
        label: lang === 'zh' ? '闭式火箭模态 (真空)' : 'Closed-Cycle Mode',
        value: `${eng.dualModeClosed.thrustVacuumKN} kN / Isp ${eng.dualModeClosed.ispVacuum} s`,
        accent: UI_COLORS.scienceBlue,
      });
    }
  }

  if (cap.crewCapacity && cap.crewCapacity > 0) {
    specRows.push({
      label: lang === 'zh' ? '乘员编制容量' : 'Crew Capacity',
      value: lang === 'zh' ? `${cap.crewCapacity} 名宇航员` : `${cap.crewCapacity} Crew`,
      accent: UI_COLORS.success,
    });
  }
  if (cap.reactionWheelTorqueKNm) {
    specRows.push({
      label: lang === 'zh' ? '动量轮控制力矩' : 'Reaction Wheel Torque',
      value: `${cap.reactionWheelTorqueKNm} kN·m (${cap.reactionWheelEcPerSec ?? 0.2} EC/s)`,
    });
  }
  if (cap.rcsThrustKN) {
    specRows.push({
      label: lang === 'zh' ? 'RCS 姿态喷口推力' : 'RCS Thruster Power',
      value: `${cap.rcsThrustKN} kN (Isp ${cap.rcsIsp ?? 240} s)`,
    });
  }
  if (cap.solarPeakEcPerSec) {
    specRows.push({
      label: lang === 'zh' ? '光伏发电输出 (1 AU)' : 'Solar Output (1 AU)',
      value: `+${cap.solarPeakEcPerSec} EC/s${cap.solarSunTracking ? (lang === 'zh' ? ' · 自动追日' : ' · Tracking') : ''}`,
      accent: '#7CF27C',
    });
  }
  if (cap.generatorEcPerSec) {
    specRows.push({
      label: cap.fuelCellConsumesBiprop
        ? lang === 'zh'
          ? '燃料电池发电功率'
          : 'Fuel Cell Output'
        : lang === 'zh'
          ? '同位素/核能持续供电'
          : 'Generator Output',
      value: `+${cap.generatorEcPerSec} EC/s`,
      accent: '#7CF27C',
    });
  }
  if (cap.antenna) {
    const gm = cap.antenna.rangeMeters / 1e9;
    const rangeStr =
      gm >= 1
        ? `${gm.toFixed(gm >= 10 ? 0 : 1)} Gm`
        : `${(cap.antenna.rangeMeters / 1e6).toFixed(0)} Mm`;
    specRows.push({
      label: lang === 'zh' ? '深空通信有效距离' : 'Max Comm Range',
      value: `${rangeStr} (${cap.antenna.dataPerSecMits} Mit/s${cap.antenna.isRelay ? (lang === 'zh' ? ' · 中继' : ' · Relay') : ''})`,
      accent: UI_COLORS.scienceBlue,
    });
  }
  if (cap.decoupleForceKN) {
    specRows.push({
      label: lang === 'zh' ? '级间爆炸螺栓分离冲力' : 'Ejection Force',
      value: `${cap.decoupleForceKN} kN`,
    });
  }
  if (cap.parachute) {
    specRows.push({
      label: lang === 'zh' ? '伞衣直径 / 全开高度' : 'Canopy / Deploy Alt',
      value: `Ø${cap.parachute.canopyDiameterM} m · ${cap.parachute.fullDeployAltitudeM} m`,
    });
  }
  if (cap.isDockingPort && cap.dockingTier) {
    specRows.push({
      label: lang === 'zh' ? '磁吸交会对接口规格' : 'Docking Port Standard',
      value: cap.dockingTier,
      accent: UI_COLORS.accentBlue,
    });
  }
  if (cap.wingAreaM2) {
    specRows.push({
      label: lang === 'zh' ? '有效气动升力面积' : 'Wing Lift Area',
      value: `${cap.wingAreaM2} m²`,
    });
  }
  if (cap.radiatorCoolingKW) {
    specRows.push({
      label: lang === 'zh' ? '主动辐射散热功率' : 'Radiative Cooling',
      value: `${cap.radiatorCoolingKW} kW`,
    });
  }
  if (cap.isru) {
    specRows.push({
      label: lang === 'zh' ? '原位资源采集/精炼功耗' : 'ISRU Power Draw',
      value: `${cap.isru.ecPerSec} EC/s`,
    });
  }
  if (cap.science) {
    specRows.push({
      label: lang === 'zh' ? '科研实验基础分 / 传输率' : 'Base Science / Transmit',
      value: `${cap.science.baseScienceValue} 科研点 · ${Math.round(cap.science.transmitEfficiency * 100)}% 无线传输`,
      accent: UI_COLORS.scienceBlue,
    });
  }

  const resourceEntries = Object.entries(filled).filter(([, amt]) => (amt ?? 0) > 0) as [
    ResourceType,
    number,
  ][];

  return (
    <div
      className="sw-glass-panel"
      style={{
        borderRadius: 14,
        padding: compact ? 12 : 16,
        maxHeight: 'calc(100vh - var(--safe-top) - var(--safe-bottom) - 136px)',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        color: UI_COLORS.textPrimary,
      }}
    >
      {/* 头部：缩略图 + 名称 + 编号 + 制造商 + 造价 */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <div
          style={{
            width: compact ? 68 : 80,
            height: compact ? 68 : 80,
            borderRadius: 10,
            backgroundColor: 'rgba(9, 15, 26, 0.85)',
            border: `1px solid ${UI_COLORS.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {thumbUrl && (
            <img
              src={thumbUrl}
              alt={part.nameZh}
              style={{ width: '90%', height: '90%', objectFit: 'contain' }}
            />
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: compact ? 15.5 : 17, fontWeight: 700 }}>
              {lang === 'zh' ? part.nameZh : part.nameEn}
            </span>
            <SizeTierBadge tier={variant.tier} />
          </div>
          <div
            style={{
              fontSize: 12,
              color: UI_COLORS.textSecondary,
              marginTop: 2,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            <span className="sw-tabular" style={{ color: UI_COLORS.accentBlue, fontWeight: 600 }}>
              {part.id}
            </span>
            <span>·</span>
            <span>
              {agency
                ? lang === 'zh'
                  ? agency.nameZh
                  : agency.nameEn
                : lang === 'zh'
                  ? part.nameEn
                  : part.nameZh}
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              marginTop: 6,
              fontSize: 13,
              flexWrap: 'wrap',
            }}
          >
            <CurrencyIcon kind="funds" size={16} />
            <span className="sw-tabular" style={{ color: UI_COLORS.milestoneGold, fontWeight: 700 }}>
              {totalCost.toLocaleString()}
            </span>
            {part.adjustableLength && (
              <span
                style={{
                  marginLeft: 4,
                  fontSize: 11,
                  padding: '1px 7px',
                  borderRadius: 8,
                  backgroundColor: 'rgba(76, 216, 132, 0.16)',
                  color: UI_COLORS.success,
                  border: '1px solid rgba(76, 216, 132, 0.4)',
                }}
              >
                {lang === 'zh'
                  ? `可调长度 (${part.adjustableLength.min}~${part.adjustableLength.max}m)`
                  : `Adjustable (${part.adjustableLength.min}~${part.adjustableLength.max}m)`}
              </span>
            )}
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            className="sw-btn sw-btn-icon"
            onClick={onClose}
            aria-label="Close inspector"
            style={{ alignSelf: 'flex-start' }}
          >
            <ActionIcon name="close" size={16} />
          </button>
        )}
      </div>

      {/* 可调特性提示标签（针对 SFS 式可调燃料箱/转接器/整流罩） */}
      {((part.adjustableTopBottomTiers && part.adjustableTopBottomTiers.length > 1) ||
        (part.availableSkins && part.availableSkins.length > 1)) && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
            padding: '6px 10px',
            borderRadius: 8,
            backgroundColor: 'rgba(61, 165, 255, 0.1)',
            border: '1px solid rgba(61, 165, 255, 0.25)',
            fontSize: 12,
            color: UI_COLORS.scienceBlue,
          }}
        >
          {part.adjustableTopBottomTiers && part.adjustableTopBottomTiers.length > 1 && (
            <span>
              {lang === 'zh'
                ? '◆ 支持顶/底接口独立变径与平滑圆台过渡'
                : '◆ Independent Top/Bottom Diameter Taper'}
            </span>
          )}
          {part.availableSkins && part.availableSkins.length > 1 && (
            <span>
              {lang === 'zh'
                ? `◆ 内置 ${part.availableSkins.length} 种航天器涂装 (${part.availableSkins
                    .slice(0, 4)
                    .map((s) => TANK_SKINS.find((ts) => ts.id === s)?.nameZh ?? s)
                    .join('/')})`
                : `◆ ${part.availableSkins.length} Aerospace Liveries`}
            </span>
          )}
        </div>
      )}

      {/* 工程技术参数表 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr',
          gap: 4,
          backgroundColor: 'rgba(9, 15, 26, 0.55)',
          borderRadius: 10,
          padding: '8px 10px',
          border: `1px solid ${UI_COLORS.border}`,
        }}
      >
        {specRows.map((row) => (
          <div
            key={row.label}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              fontSize: 12.5,
              padding: '2px 0',
              borderBottom: '1px solid rgba(42, 58, 82, 0.35)',
            }}
          >
            <span style={{ color: UI_COLORS.textSecondary }}>{row.label}</span>
            <span
              className="sw-tabular"
              style={{
                color: row.accent ?? UI_COLORS.textPrimary,
                fontWeight: 600,
                textAlign: 'right',
              }}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>

      {/* 装载资源明细 */}
      {resourceEntries.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 12, color: UI_COLORS.textSecondary, fontWeight: 600 }}>
            {lang === 'zh' ? '内部容积与工质储备' : 'Internal Resource Capacity'}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {resourceEntries.map(([rType, amt]) => {
              const rSpec = RESOURCES[rType];
              return (
                <div
                  key={rType}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 9px',
                    borderRadius: 8,
                    backgroundColor: 'rgba(9, 15, 26, 0.7)',
                    border: `1px solid ${rSpec.color}55`,
                    fontSize: 12,
                  }}
                >
                  <ResourceIcon type={rType} size={15} />
                  <span style={{ color: UI_COLORS.textSecondary }}>
                    {lang === 'zh' ? rSpec.nameZh : rSpec.nameEn}
                  </span>
                  <span className="sw-tabular" style={{ fontWeight: 700, color: rSpec.color }}>
                    {Math.round(amt)} {rSpec.unit}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 航天工程背景与使用介绍 */}
      <div
        style={{
          fontSize: 12.5,
          lineHeight: 1.58,
          color: '#CBD6E6',
          padding: '8px 10px',
          borderLeft: `3px solid ${UI_COLORS.accentBlue}`,
          backgroundColor: 'rgba(22, 34, 54, 0.55)',
          borderRadius: '0 8px 8px 0',
        }}
      >
        {lang === 'zh' ? part.descriptionZh : part.descriptionEn}
      </div>
    </div>
  );
};
