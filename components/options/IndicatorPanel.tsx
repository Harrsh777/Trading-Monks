'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, Trash2, X } from 'lucide-react';
import { validateFormula } from '@/lib/options/custom-formula';
import type {
  IndicatorConfig,
  IndicatorTarget,
  IndicatorType,
  PriceSource,
} from '@/lib/options/types';

interface IndicatorPanelProps {
  indicators: IndicatorConfig[];
  onChange: (next: IndicatorConfig[]) => void;
  onClose?: () => void;
}

/** Exact OptionsLab indicator hue palette */
export const OL_PALETTE = [
  '#e3c37a', // warm gold
  '#6cc4cd', // cyan
  '#b7a0ec', // lavender
  '#9abf78', // sage green
  '#e6956e', // peach
  '#7ea9e6', // sky blue
  '#c99ade', // orchid
];

const PRICE_SOURCES: { value: PriceSource; label: string }[] = [
  { value: 'close', label: 'Close' },
  { value: 'open', label: 'Open' },
  { value: 'high', label: 'High' },
  { value: 'low', label: 'Low' },
  { value: 'hl2', label: 'HL/2' },
  { value: 'hlc3', label: 'HLC/3' },
  { value: 'ohlc4', label: 'OHLC/4' },
];

const INDICATOR_META: Record<IndicatorType, { name: string; desc: string; pane: 'main' | 'osc' }> = {
  EMA: { name: 'EMA', desc: 'Exponential moving average on price', pane: 'main' },
  SUPERTREND: { name: 'Supertrend', desc: 'ATR trailing trend line on price', pane: 'main' },
  BB: { name: 'Bollinger Bands', desc: 'SMA with std dev bands on price', pane: 'main' },
  VWAP: { name: 'VWAP', desc: 'Session-anchored volume weighted price', pane: 'main' },
  RSI: { name: 'RSI', desc: 'Relative strength index in own pane', pane: 'osc' },
  CCI: { name: 'CCI', desc: 'Commodity channel index in own pane', pane: 'osc' },
  MACD: { name: 'MACD', desc: 'Trend momentum + signal + histogram', pane: 'osc' },
  ADX: { name: 'ADX / DMI', desc: 'Trend strength with +DI / -DI lines', pane: 'osc' },
  CUSTOM: { name: 'Custom Formula', desc: 'Build any formula (e.g. Dark 50 Band)', pane: 'main' },
};

const CUSTOM_PRESETS = [
  { name: 'Dark 50 Mid', formula: 'ema(hlc3, 50)', placement: 'overlay' as const },
  { name: 'Spread (CE-PE)', formula: 'abs(ce_close - pe_close)', placement: 'panel' as const },
  { name: 'EMA20 Dist %', formula: '(close - ema(close, 20)) / ema(close, 20) * 100', placement: 'panel' as const },
  { name: 'ATR(14) x 2', formula: 'atr(14) * 2', placement: 'panel' as const },
];

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultIndicator(type: IndicatorType, existingCount: number): IndicatorConfig {
  switch (type) {
    case 'EMA': {
      const periods = [20, 50, 9, 200];
      const colors = ['#e3c37a', '#6cc4cd', '#7ea9e6', '#e6956e'];
      return {
        id: uid('ema'),
        type: 'EMA',
        visible: true,
        targets: ['comb'],
        params: {
          period: periods[existingCount % periods.length],
          source: 'close',
          color: colors[existingCount % colors.length],
          lineWidth: 2,
        },
      };
    }
    case 'SUPERTREND':
      return {
        id: uid('st'),
        type: 'SUPERTREND',
        visible: true,
        targets: ['comb'],
        params: {
          atrPeriod: existingCount === 0 ? 10 : 7,
          multiplier: existingCount === 0 ? 3 : 2,
          source: 'hl2',
          upColor: '#9abf78',
          downColor: '#e6956e',
          lineWidth: 2,
        },
      };
    case 'BB':
      return {
        id: uid('bb'),
        type: 'BB',
        visible: true,
        targets: ['comb'],
        params: {
          period: 20,
          multiplier: 2,
          source: 'close',
          upperColor: '#b7a0ec',
          middleColor: '#b7a0ec',
          lowerColor: '#b7a0ec',
          showUpper: true,
          showMiddle: true,
          showLower: true,
          lineWidth: 1,
        },
      };
    case 'RSI':
      return {
        id: uid('rsi'),
        type: 'RSI',
        visible: true,
        targets: ['comb'],
        params: {
          period: 14,
          source: 'close',
          overbought: 70,
          oversold: 30,
          color: '#b7a0ec',
          overboughtColor: '#dc7472',
          oversoldColor: '#52b69c',
          lineWidth: 2,
        },
      };
    case 'CCI':
      return {
        id: uid('cci'),
        type: 'CCI',
        visible: true,
        targets: ['comb'],
        params: {
          period: 20,
          source: 'hlc3',
          upperLevel: 100,
          lowerLevel: -100,
          constant: 0.015,
          color: '#7ea9e6',
          levelColor: '#d9a857',
          lineWidth: 2,
        },
      };
    case 'VWAP':
      return {
        id: uid('vwap'),
        type: 'VWAP',
        visible: true,
        targets: ['comb'],
        params: {
          source: 'hlc3',
          color: '#f1dca8',
          lineWidth: 2,
        },
      };
    case 'MACD':
      return {
        id: uid('macd'),
        type: 'MACD',
        visible: true,
        targets: ['comb'],
        params: {
          fastPeriod: 12,
          slowPeriod: 26,
          signalPeriod: 9,
          source: 'close',
          macdColor: '#6cc4cd',
          signalColor: '#e6956e',
          histUpColor: 'rgba(82, 182, 156, 0.55)',
          histDownColor: 'rgba(220, 116, 114, 0.55)',
          lineWidth: 2,
        },
      };
    case 'ADX':
      return {
        id: uid('adx'),
        type: 'ADX',
        visible: true,
        targets: ['comb'],
        params: {
          period: 14,
          adxColor: '#e3c37a',
          plusDiColor: '#52b69c',
          minusDiColor: '#dc7472',
          threshold: 25,
          lineWidth: 2,
        },
      };
    case 'CUSTOM':
      return {
        id: uid('custom'),
        type: 'CUSTOM',
        visible: true,
        targets: ['comb'],
        params: {
          name: 'Dark 50 Mid',
          formula: 'ema(hlc3, 50)',
          placement: 'overlay',
          color: '#c99ade',
          lineWidth: 2,
          upperLevel: null,
          lowerLevel: null,
          levelColor: '#d9a857',
        },
      };
  }
}

function getIndLabel(ind: IndicatorConfig): string {
  switch (ind.type) {
    case 'EMA':
      return `EMA ${ind.params.period}`;
    case 'SUPERTREND':
      return `Supertrend ${ind.params.atrPeriod}, ${ind.params.multiplier}`;
    case 'BB':
      return `Bollinger ${ind.params.period}, ${ind.params.multiplier}`;
    case 'RSI':
      return `RSI ${ind.params.period}`;
    case 'CCI':
      return `CCI ${ind.params.period}`;
    case 'VWAP':
      return `VWAP (${ind.params.source})`;
    case 'MACD':
      return `MACD ${ind.params.fastPeriod},${ind.params.slowPeriod},${ind.params.signalPeriod}`;
    case 'ADX':
      return `ADX ${ind.params.period}`;
    case 'CUSTOM':
      return ind.params.name || 'Custom Formula';
  }
}

function getTargetsLabel(targets?: IndicatorTarget[]): string {
  const t = targets && targets.length > 0 ? targets : ['comb'];
  return t.map((k) => (k === 'comb' ? 'Combined' : k.toUpperCase())).join(', ');
}

export default function IndicatorPanel({ indicators, onChange, onClose }: IndicatorPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const isMainPane = (i: IndicatorConfig) =>
    i.type === 'CUSTOM' ? i.params.placement === 'overlay' : INDICATOR_META[i.type].pane === 'main';
  const mainInds = indicators.filter(isMainPane);
  const oscInds = indicators.filter((i) => !isMainPane(i));

  const addIndicator = (type: IndicatorType) => {
    const count = indicators.filter((i) => i.type === type).length;
    const next = createDefaultIndicator(type, count);
    onChange([...indicators, next]);
    setMenuOpen(false);
    setEditingId(next.id);
  };

  const toggleVisibility = (id: string) => {
    onChange(indicators.map((i) => (i.id === id ? { ...i, visible: !i.visible } : i)));
  };

  const removeIndicator = (id: string) => {
    onChange(indicators.filter((i) => i.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const updateParams = (id: string, patch: Record<string, unknown>) => {
    onChange(
      indicators.map((i) =>
        i.id === id ? ({ ...i, params: { ...i.params, ...patch } } as IndicatorConfig) : i
      )
    );
  };

  const toggleTarget = (id: string, target: IndicatorTarget) => {
    onChange(
      indicators.map((i) => {
        if (i.id !== id) return i;
        const curr = i.targets && i.targets.length > 0 ? i.targets : ['comb'];
        const has = curr.includes(target);
        const next = has ? curr.filter((t) => t !== target) : [...curr, target];
        return { ...i, targets: next } as IndicatorConfig;
      })
    );
  };

  const renderRow = (ind: IndicatorConfig) => {
    const isOpen = editingId === ind.id;
    const swatchBg =
      ind.type === 'SUPERTREND'
        ? `linear-gradient(135deg, ${ind.params.upColor} 50%, ${ind.params.downColor} 50%)`
        : ind.type === 'EMA' || ind.type === 'VWAP' || ind.type === 'CUSTOM'
          ? ind.params.color
          : ind.type === 'BB'
            ? ind.params.middleColor
            : ind.type === 'MACD'
              ? ind.params.macdColor
              : ind.type === 'ADX'
                ? ind.params.adxColor
                : ind.params.color;

    const currentTargets = ind.targets && ind.targets.length > 0 ? ind.targets : ['comb'];

    return (
      <div
        key={ind.id}
        className={`ol-ind ${ind.visible ? '' : 'off'} ${isOpen ? 'open' : ''}`}
      >
        <div className="ol-ind-row">
          <span className="ol-ind-sw" style={{ background: swatchBg }} />
          <div className="ol-ind-nm">
            <b>{getIndLabel(ind)}</b>
            <small>{getTargetsLabel(ind.targets)}</small>
          </div>
          <button
            type="button"
            className="ol-ico"
            onClick={() => toggleVisibility(ind.id)}
            aria-pressed={ind.visible}
            title={ind.visible ? 'Hide' : 'Show'}
          >
            {ind.visible ? <Eye size={14} strokeWidth={1.6} /> : <EyeOff size={14} strokeWidth={1.6} />}
          </button>
          <button
            type="button"
            className="ol-ico"
            onClick={() => setEditingId(isOpen ? null : ind.id)}
            aria-expanded={isOpen}
            title="Edit settings"
          >
            <Pencil size={13} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className="ol-ico"
            onClick={() => removeIndicator(ind.id)}
            title="Remove"
          >
            <Trash2 size={13} strokeWidth={1.6} />
          </button>
        </div>

        {isOpen && (
          <div className="ol-iform">
            <div className="ol-iform-two">
              {ind.type === 'EMA' && (
                <NumField
                  label="Period"
                  value={ind.params.period}
                  min={1}
                  max={300}
                  step={1}
                  onChange={(v) => updateParams(ind.id, { period: v })}
                />
              )}

              {ind.type === 'SUPERTREND' && (
                <>
                  <NumField
                    label="ATR length"
                    value={ind.params.atrPeriod}
                    min={1}
                    max={100}
                    step={1}
                    onChange={(v) => updateParams(ind.id, { atrPeriod: v })}
                  />
                  <NumField
                    label="Multiplier"
                    value={ind.params.multiplier}
                    min={0.1}
                    max={10}
                    step={0.1}
                    onChange={(v) => updateParams(ind.id, { multiplier: v })}
                  />
                </>
              )}

              {ind.type === 'BB' && (
                <>
                  <NumField
                    label="Length"
                    value={ind.params.period}
                    min={2}
                    max={200}
                    step={1}
                    onChange={(v) => updateParams(ind.id, { period: v })}
                  />
                  <NumField
                    label="Std dev"
                    value={ind.params.multiplier}
                    min={0.1}
                    max={6}
                    step={0.1}
                    onChange={(v) => updateParams(ind.id, { multiplier: v })}
                  />
                </>
              )}

              {ind.type === 'RSI' && (
                <>
                  <NumField
                    label="Period"
                    value={ind.params.period}
                    min={2}
                    max={100}
                    step={1}
                    onChange={(v) => updateParams(ind.id, { period: v })}
                  />
                  <NumField
                    label="Overbought"
                    value={ind.params.overbought}
                    min={50}
                    max={95}
                    step={1}
                    onChange={(v) => updateParams(ind.id, { overbought: v })}
                  />
                  <NumField
                    label="Oversold"
                    value={ind.params.oversold}
                    min={5}
                    max={50}
                    step={1}
                    onChange={(v) => updateParams(ind.id, { oversold: v })}
                  />
                </>
              )}

              {ind.type === 'CCI' && (
                <>
                  <NumField
                    label="Period"
                    value={ind.params.period}
                    min={2}
                    max={100}
                    step={1}
                    onChange={(v) => updateParams(ind.id, { period: v })}
                  />
                  <NumField
                    label="Upper level"
                    value={ind.params.upperLevel}
                    min={20}
                    max={400}
                    step={10}
                    onChange={(v) => updateParams(ind.id, { upperLevel: v })}
                  />
                  <NumField
                    label="Lower level"
                    value={ind.params.lowerLevel}
                    min={-400}
                    max={-20}
                    step={10}
                    onChange={(v) => updateParams(ind.id, { lowerLevel: v })}
                  />
                </>
              )}

              {'source' in ind.params && (
                <label className="ol-field">
                  <span>Source</span>
                  <select
                    className="ol-select"
                    value={ind.params.source}
                    onChange={(e) => updateParams(ind.id, { source: e.target.value })}
                  >
                    {PRICE_SOURCES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="ol-field">
                <span>Line width</span>
                <select
                  className="ol-select"
                  value={ind.params.lineWidth}
                  onChange={(e) => updateParams(ind.id, { lineWidth: Number(e.target.value) })}
                >
                  <option value={1}>1 px</option>
                  <option value={2}>2 px</option>
                  <option value={3}>3 px</option>
                </select>
              </label>
            </div>

            {/* Color Swatches */}
            {ind.type === 'MACD' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                <NumField
                  label="Fast"
                  value={ind.params.fastPeriod}
                  min={2}
                  max={100}
                  step={1}
                  onChange={(v) => updateParams(ind.id, { fastPeriod: v })}
                />
                <NumField
                  label="Slow"
                  value={ind.params.slowPeriod}
                  min={3}
                  max={200}
                  step={1}
                  onChange={(v) => updateParams(ind.id, { slowPeriod: v })}
                />
                <NumField
                  label="Signal"
                  value={ind.params.signalPeriod}
                  min={2}
                  max={100}
                  step={1}
                  onChange={(v) => updateParams(ind.id, { signalPeriod: v })}
                />
              </div>
            )}

            {ind.type === 'ADX' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <NumField
                  label="ADX Period"
                  value={ind.params.period}
                  min={2}
                  max={100}
                  step={1}
                  onChange={(v) => updateParams(ind.id, { period: v })}
                />
                <NumField
                  label="Threshold"
                  value={ind.params.threshold}
                  min={5}
                  max={80}
                  step={1}
                  onChange={(v) => updateParams(ind.id, { threshold: v })}
                />
              </div>
            )}

            {ind.type === 'CUSTOM' && (() => {
              const check = validateFormula(ind.params.formula);
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label className="ol-field">
                    <span>Name</span>
                    <input
                      type="text"
                      className="ol-select"
                      value={ind.params.name}
                      onChange={(e) => updateParams(ind.id, { name: e.target.value })}
                      placeholder="My Indicator"
                    />
                  </label>
                  <label className="ol-field">
                    <span>Formula (safe math)</span>
                    <input
                      type="text"
                      className="ol-select"
                      style={{ fontFamily: 'monospace', fontSize: 11 }}
                      value={ind.params.formula}
                      onChange={(e) => updateParams(ind.id, { formula: e.target.value })}
                      placeholder="ema(hlc3, 50)"
                    />
                  </label>
                  {!check.valid && (
                    <div style={{ fontSize: 11, color: '#eb9a98', background: 'rgba(220,116,114,0.12)', padding: '5px 8px', borderRadius: 4 }}>
                      {check.error}
                    </div>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {CUSTOM_PRESETS.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => updateParams(ind.id, { name: p.name, formula: p.formula, placement: p.placement })}
                        style={{
                          fontSize: 10,
                          padding: '3px 6px',
                          borderRadius: 4,
                          border: '1px solid #36404c',
                          background: '#1a2029',
                          color: '#cfd5de',
                          cursor: 'pointer',
                        }}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <label className="ol-field">
                      <span>Placement</span>
                      <select
                        className="ol-select"
                        value={ind.params.placement}
                        onChange={(e) => updateParams(ind.id, { placement: e.target.value })}
                      >
                        <option value="overlay">Overlay on price</option>
                        <option value="panel">Separate panel</option>
                      </select>
                    </label>
                    <label className="ol-field">
                      <span>Ref line (optional)</span>
                      <input
                        type="number"
                        className="ol-select"
                        value={ind.params.upperLevel ?? ''}
                        onChange={(e) =>
                          updateParams(ind.id, {
                            upperLevel: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="e.g. 0"
                      />
                    </label>
                  </div>
                  <div style={{ fontSize: 10, color: '#8691a0', lineHeight: 1.4 }}>
                    Vars: <code>open high low close volume hl2 hlc3 ohlc4 ce_close pe_close</code> · Fns: <code>sma ema rma stdev atr rsi cci highest lowest abs sqrt log max min</code>
                  </div>
                </div>
              );
            })()}

            {ind.type === 'SUPERTREND' ? (
              <>
                <SwatchPicker
                  label="Uptrend colour"
                  value={ind.params.upColor}
                  onChange={(c) => updateParams(ind.id, { upColor: c })}
                />
                <SwatchPicker
                  label="Downtrend colour"
                  value={ind.params.downColor}
                  onChange={(c) => updateParams(ind.id, { downColor: c })}
                />
              </>
            ) : ind.type === 'BB' ? (
              <>
                <SwatchPicker
                  label="Band colour"
                  value={ind.params.middleColor}
                  onChange={(c) =>
                    updateParams(ind.id, { upperColor: c, middleColor: c, lowerColor: c })
                  }
                />
                <div style={{ display: 'flex', gap: 14 }}>
                  <label className="ol-check">
                    <input
                      type="checkbox"
                      checked={ind.params.showUpper}
                      onChange={(e) => updateParams(ind.id, { showUpper: e.target.checked })}
                    />
                    Upper
                  </label>
                  <label className="ol-check">
                    <input
                      type="checkbox"
                      checked={ind.params.showMiddle}
                      onChange={(e) => updateParams(ind.id, { showMiddle: e.target.checked })}
                    />
                    Mid
                  </label>
                  <label className="ol-check">
                    <input
                      type="checkbox"
                      checked={ind.params.showLower}
                      onChange={(e) => updateParams(ind.id, { showLower: e.target.checked })}
                    />
                    Lower
                  </label>
                </div>
              </>
            ) : ind.type === 'MACD' ? (
              <SwatchPicker
                label="MACD line colour"
                value={ind.params.macdColor}
                onChange={(c) => updateParams(ind.id, { macdColor: c })}
              />
            ) : ind.type === 'ADX' ? (
              <SwatchPicker
                label="ADX line colour"
                value={ind.params.adxColor}
                onChange={(c) => updateParams(ind.id, { adxColor: c })}
              />
            ) : (
              <SwatchPicker
                label="Colour"
                value={ind.params.color}
                onChange={(c) => updateParams(ind.id, { color: c })}
              />
            )}

            {/* Show on targets */}
            <div className="ol-field">
              <span>Show on</span>
              <div style={{ display: 'flex', gap: 14 }}>
                {(['comb', 'ce', 'pe'] as IndicatorTarget[]).map((t) => (
                  <label key={t} className="ol-check">
                    <input
                      type="checkbox"
                      checked={currentTargets.includes(t)}
                      onChange={() => toggleTarget(ind.id, t)}
                    />
                    {t === 'comb' ? 'Combined' : t.toUpperCase()}
                  </label>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="ol-btn primary"
                style={{ height: 30, fontSize: 12 }}
                onClick={() => setEditingId(null)}
              >
                Done
              </button>
              <button
                type="button"
                className="ol-btn quiet"
                style={{ height: 30, fontSize: 12 }}
                onClick={() => removeIndicator(ind.id)}
              >
                Remove
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="ol-side" aria-label="Indicators">
      <div className="ol-side-header">
        <h2>Indicators</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, position: 'relative' }}>
          <button
            type="button"
            className="ol-btn quiet"
            style={{ height: 28, padding: '0 9px', fontSize: 12 }}
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
          >
            <Plus size={14} strokeWidth={1.6} />
            Add
          </button>
          {onClose && (
            <button
              type="button"
              className="ol-ico"
              onClick={onClose}
              aria-label="Close indicators"
              title="Close"
            >
              <X size={15} strokeWidth={1.6} />
            </button>
          )}

          {menuOpen && (
            <div
              style={{
                position: 'absolute',
                right: 0,
                top: 34,
                width: 224,
                background: '#1e242d',
                border: '1px solid #36404c',
                borderRadius: 7,
                padding: 6,
                boxShadow: '0 14px 40px rgba(4,7,10,0.55)',
                zIndex: 40,
              }}
            >
              {(Object.keys(INDICATOR_META) as IndicatorType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => addIndicator(type)}
                  style={{
                    display: 'block',
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 4,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = '#262e38')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <div style={{ fontWeight: 500, color: '#e6eaef', fontSize: 13 }}>
                    {INDICATOR_META[type].name}
                  </div>
                  <div style={{ fontSize: 11, color: '#8691a0' }}>
                    {INDICATOR_META[type].desc}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {indicators.length === 0 ? (
        <p style={{ padding: '18px 16px', color: '#8691a0', fontSize: 12, margin: 0 }}>
          No indicators yet. Click Add to layer EMA, Supertrend, Bollinger Bands, RSI, or CCI.
        </p>
      ) : (
        <>
          {mainInds.length > 0 && (
            <>
              <div className="ol-side-group-title">On the price chart</div>
              {mainInds.map(renderRow)}
            </>
          )}
          {oscInds.length > 0 && (
            <>
              <div className="ol-side-group-title">In separate panes</div>
              {oscInds.map(renderRow)}
            </>
          )}
        </>
      )}
    </aside>
  );
}

function NumField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}) {
  return (
    <label className="ol-field">
      <span>{label}</span>
      <input
        type="number"
        className="ol-input"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            onChange(parsed);
          }
        }}
      />
    </label>
  );
}

function SwatchPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (c: string) => void;
}) {
  return (
    <div className="ol-field">
      <span>{label}</span>
      <div className="ol-sws">
        {OL_PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            style={{ background: c }}
            aria-pressed={value.toLowerCase() === c.toLowerCase()}
            aria-label={`Colour ${c}`}
            onClick={() => onChange(c)}
          />
        ))}
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Custom colour"
          title="Custom colour"
        />
      </div>
    </div>
  );
}
