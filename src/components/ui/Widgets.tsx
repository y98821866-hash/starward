import React, { useState } from 'react';
import {
  RESOURCES,
  ResourceType,
  SIZE_TIERS,
  SizeTier,
  UI_COLORS,
} from '../../types';
import { ActionIcon, ResourceIcon } from '../icons/StarwardIcons';
import { audioEngine } from '../../engine/audio';

/** 09 文档 2.11 节：尺寸档位胶囊徽章 */
export const SizeTierBadge: React.FC<{ tier: SizeTier }> = ({ tier }) => {
  const spec = SIZE_TIERS[tier];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: 18,
        padding: '0 7px',
        borderRadius: 9,
        backgroundColor: `${spec.badgeColor}33`,
        color: spec.badgeColor,
        fontSize: 11,
        fontWeight: 700,
        fontFamily: 'var(--font-label)',
        letterSpacing: '0.03em',
      }}
    >
      {tier}
    </span>
  );
};

/** 09 文档 2.2 节：44x26 开关 */
export const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
}> = ({ checked, onChange, label }) => {
  return (
    <button
      type="button"
      onClick={() => {
        audioEngine.playUiClick();
        onChange(!checked);
      }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        minHeight: 44,
        background: 'transparent',
        border: 'none',
        color: UI_COLORS.textPrimary,
        fontSize: 15,
        cursor: 'pointer',
        padding: '0 4px',
      }}
    >
      {label && <span>{label}</span>}
      <span
        style={{
          position: 'relative',
          width: 44,
          height: 26,
          borderRadius: 13,
          backgroundColor: checked ? UI_COLORS.accentBlue : UI_COLORS.border,
          transition: 'background-color 160ms var(--ease-out-std)',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: checked ? 20 : 2,
            width: 22,
            height: 22,
            borderRadius: '50%',
            backgroundColor: '#ffffff',
            transition: 'left 160ms var(--ease-out-std)',
          }}
        />
      </span>
    </button>
  );
};

/** 09 文档 2.3 节：带数值气泡与 44px 触控热区的滑块 */
export const SliderControl: React.FC<{
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  formatValue?: (v: number) => string;
  label?: string;
}> = ({ value, min, max, step, onChange, formatValue, label }) => {
  const [dragging, setDragging] = useState(false);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
      {label && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: UI_COLORS.textSecondary }}>
          <span>{label}</span>
          <span className="sw-tabular" style={{ color: UI_COLORS.textPrimary }}>
            {formatValue ? formatValue(value) : value}
          </span>
        </div>
      )}
      <div
        style={{
          position: 'relative',
          height: 44,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            height: 4,
            borderRadius: 2,
            backgroundColor: UI_COLORS.border,
          }}
        >
          <div
            style={{
              width: `${Math.max(0, Math.min(100, pct))}%`,
              height: '100%',
              borderRadius: 2,
              backgroundColor: UI_COLORS.accentBlue,
            }}
          />
        </div>
        {dragging && (
          <div
            className="sw-tabular"
            style={{
              position: 'absolute',
              left: `calc(${pct}% - 24px)`,
              top: -22,
              padding: '2px 8px',
              borderRadius: 6,
              backgroundColor: UI_COLORS.panelSecondary,
              border: `1px solid ${UI_COLORS.accentBlue}`,
              fontSize: 12,
              color: UI_COLORS.textPrimary,
              pointerEvents: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            {formatValue ? formatValue(value) : value}
          </div>
        )}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onPointerDown={() => setDragging(true)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{
            position: 'relative',
            width: '100%',
            height: 44,
            margin: 0,
            opacity: 0,
            cursor: 'pointer',
            zIndex: 2,
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: `calc(${Math.max(0, Math.min(100, pct))}% - 12px)`,
            width: 24,
            height: 24,
            borderRadius: '50%',
            backgroundColor: '#ffffff',
            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.45)',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
};

/** 09 文档 2.4 节：分段选择器 */
export function SegmentedSelect<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; locked?: boolean }[];
  value: T;
  onChange: (val: T) => void;
}) {
  return (
    <div
      style={{
        display: 'inline-flex',
        minHeight: 44,
        border: `1px solid ${UI_COLORS.border}`,
        borderRadius: 9,
        overflow: 'hidden',
        backgroundColor: UI_COLORS.panelInput,
      }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            disabled={opt.locked}
            onClick={() => {
              audioEngine.playUiClick();
              onChange(opt.value);
            }}
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '0 13px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              border: 'none',
              backgroundColor: active ? 'rgba(185, 185, 185, 0.22)' : 'transparent',
              color: opt.locked
                ? UI_COLORS.textDisabled
                : active
                  ? UI_COLORS.accentBlue
                  : UI_COLORS.textSecondary,
              fontWeight: active ? 700 : 500,
              fontSize: 13.5,
              cursor: opt.locked ? 'not-allowed' : 'pointer',
            }}
          >
            {opt.locked && <ActionIcon name="lock" size={13} />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 09 文档 2.12 节：横向资源条（高 32px，低于 10% 时整行 1Hz 闪红） */
export const ResourceBarRow: React.FC<{
  type: ResourceType;
  current: number;
  max: number;
  lang?: 'zh' | 'en';
}> = ({ type, current, max, lang = 'zh' }) => {
  const spec = RESOURCES[type];
  const ratio = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0;
  const isCriticalLow = max > 0 && ratio > 0 && ratio < 0.1;
  const isEmpty = max > 0 && current <= 0.01;

  return (
    <div
      className={isCriticalLow ? 'sw-flash-low' : undefined}
      style={{
        height: 32,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '0 8px',
        borderRadius: 6,
        backgroundColor: isCriticalLow || isEmpty ? 'rgba(182, 182, 182, 0.14)' : 'transparent',
      }}
    >
      <ResourceIcon type={type} size={18} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
          <span style={{ color: UI_COLORS.textSecondary }}>
            {lang === 'zh' ? spec.nameZh : spec.nameEn}
          </span>
          <span
            className="sw-tabular"
            style={{
              fontSize: 12.5,
              color: isEmpty ? UI_COLORS.danger : UI_COLORS.textPrimary,
            }}
          >
            {Math.round(current)} / {Math.round(max)}
          </span>
        </div>
        <div
          style={{
            height: 6,
            borderRadius: 3,
            backgroundColor: UI_COLORS.border,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${ratio * 100}%`,
              height: '100%',
              borderRadius: 3,
              backgroundColor: isCriticalLow ? UI_COLORS.danger : spec.color,
              transition: 'width 80ms linear',
            }}
          />
        </div>
      </div>
    </div>
  );
};

/** 09 文档第 3 节：标准模态对话框 */
export const ModalDialog: React.FC<{
  open: boolean;
  title: string;
  width?: number;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ open, title, width = 520, onClose, children, footer }) => {
  if (!open) return null;
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(2, 2, 2, 0.65)',
        backdropFilter: 'blur(5px)',
        WebkitBackdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        zIndex: 70,
      }}
    >
      <div
        className="sw-glass-panel sw-dialog-anim"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: width,
          maxHeight: '88vh',
          borderRadius: 16,
          padding: 22,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: UI_COLORS.textPrimary }}>
            {title}
          </h3>
          <button type="button" className="sw-btn sw-btn-icon" onClick={onClose} aria-label="Close">
            <ActionIcon name="close" size={18} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', paddingRight: 4 }}>{children}</div>
        {footer && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 6 }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
