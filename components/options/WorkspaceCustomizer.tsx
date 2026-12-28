'use client';

import React from 'react';
import {
  ArrowLeftRight,
  Columns2,
  Grid2x2,
  Maximize2,
  RotateCcw,
  Rows2,
  X,
} from 'lucide-react';

export type WorkspaceLayout = 'parallel' | 'quad' | 'stack' | 'focus';

export interface WorkspaceConfig {
  layout: WorkspaceLayout;
  showCombined: boolean;
  showNifty: boolean;
  showCe: boolean;
  showPe: boolean;
  swapPrimary: boolean;
  splitRatio: number; // 30..70
  primaryHeight: number; // 260..820
  legHeight: number; // 160..460
  autoFit: boolean;
  syncCrosshair: boolean;
  compactTopBar: boolean;
  focusTarget: 'comb' | 'nifty' | 'ce' | 'pe';
}

export const WORKSPACE_STORAGE_KEY = 'tm_optionslab_workspace_v1';

export const DEFAULT_WORKSPACE: WorkspaceConfig = {
  layout: 'parallel',
  showCombined: true,
  showNifty: true,
  showCe: true,
  showPe: true,
  swapPrimary: false,
  splitRatio: 50,
  primaryHeight: 410,
  legHeight: 210,
  autoFit: true,
  syncCrosshair: true,
  compactTopBar: false,
  focusTarget: 'comb',
};

export function loadWorkspaceConfig(): WorkspaceConfig {
  if (typeof window === 'undefined') return DEFAULT_WORKSPACE;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return DEFAULT_WORKSPACE;
    const parsed = JSON.parse(raw) as Partial<WorkspaceConfig>;
    return {
      ...DEFAULT_WORKSPACE,
      ...parsed,
      splitRatio: Math.min(70, Math.max(30, Number(parsed.splitRatio) || 50)),
      primaryHeight: Math.min(820, Math.max(260, Number(parsed.primaryHeight) || 410)),
      legHeight: Math.min(460, Math.max(160, Number(parsed.legHeight) || 210)),
    };
  } catch {
    return DEFAULT_WORKSPACE;
  }
}

export function saveWorkspaceConfig(cfg: WorkspaceConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

interface WorkspaceCustomizerProps {
  config: WorkspaceConfig;
  slim: boolean;
  showSide: boolean;
  onChange: (next: WorkspaceConfig) => void;
  onToggleSlim: () => void;
  onToggleSide: () => void;
  onClose: () => void;
}

const LAYOUT_PRESETS: {
  id: WorkspaceLayout;
  label: string;
  desc: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'parallel',
    label: 'Parallel',
    desc: 'Combined + NIFTY split',
    icon: <Columns2 size={15} strokeWidth={1.6} />,
  },
  {
    id: 'quad',
    label: '2×2 Grid',
    desc: 'All 4 charts equal',
    icon: <Grid2x2 size={15} strokeWidth={1.6} />,
  },
  {
    id: 'stack',
    label: 'Stacked',
    desc: 'Full-width vertical',
    icon: <Rows2 size={15} strokeWidth={1.6} />,
  },
  {
    id: 'focus',
    label: 'Focus',
    desc: 'One hero chart',
    icon: <Maximize2 size={15} strokeWidth={1.6} />,
  },
];

export default function WorkspaceCustomizer({
  config,
  slim,
  showSide,
  onChange,
  onToggleSlim,
  onToggleSide,
  onClose,
}: WorkspaceCustomizerProps) {
  const update = (patch: Partial<WorkspaceConfig>) => onChange({ ...config, ...patch });

  const applyPreset = (layout: WorkspaceLayout) => {
    if (layout === 'quad') {
      update({
        layout: 'quad',
        showCombined: true,
        showNifty: true,
        showCe: true,
        showPe: true,
        autoFit: true,
      });
    } else if (layout === 'parallel') {
      update({
        layout: 'parallel',
        showCombined: true,
        showNifty: true,
      });
    } else if (layout === 'stack') {
      update({
        layout: 'stack',
        showCombined: true,
        showNifty: true,
      });
    } else {
      update({ layout: 'focus' });
    }
  };

  return (
    <aside className="ol-ws-drawer" aria-label="Customize workspace">
      <header className="ol-ws-header">
        <div>
          <h3>Workspace layout</h3>
          <p>Auto-saved to this browser</p>
        </div>
        <button
          type="button"
          className="ol-ico"
          onClick={onClose}
          aria-label="Close workspace customizer"
        >
          <X size={15} />
        </button>
      </header>

      <div className="ol-ws-body">
        {/* Layout Presets */}
        <div className="ol-ws-section">
          <div className="ol-ws-label">Screen layout</div>
          <div className="ol-ws-presets">
            {LAYOUT_PRESETS.map((p) => {
              const active = config.layout === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`ol-ws-preset ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => applyPreset(p.id)}
                >
                  <span className="ol-ws-preset-ico">{p.icon}</span>
                  <span className="ol-ws-preset-txt">
                    <b>{p.label}</b>
                    <small>{p.desc}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Focus Target Picker */}
        {config.layout === 'focus' && (
          <div className="ol-ws-section">
            <div className="ol-ws-label">Focused chart</div>
            <div className="ol-seg" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)' }}>
              {(
                [
                  ['comb', 'Comb'],
                  ['nifty', 'NIFTY'],
                  ['ce', 'CE'],
                  ['pe', 'PE'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={config.focusTarget === id}
                  onClick={() => update({ focusTarget: id })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Visible Charts */}
        {config.layout !== 'focus' && (
          <div className="ol-ws-section">
            <div className="ol-ws-label">Visible charts</div>
            <div className="ol-ws-chips">
              <button
                type="button"
                className={`ol-ws-chip ${config.showCombined ? 'on' : ''}`}
                aria-pressed={config.showCombined}
                onClick={() => update({ showCombined: !config.showCombined })}
              >
                <span className="ol-ws-dot" style={{ background: '#e3c37a' }} />
                Combined
              </button>
              <button
                type="button"
                className={`ol-ws-chip ${config.showNifty ? 'on' : ''}`}
                aria-pressed={config.showNifty}
                onClick={() => update({ showNifty: !config.showNifty })}
              >
                <span className="ol-ws-dot" style={{ background: '#52b69c' }} />
                NIFTY 50
              </button>
              <button
                type="button"
                className={`ol-ws-chip ${config.showCe ? 'on' : ''}`}
                aria-pressed={config.showCe}
                onClick={() => update({ showCe: !config.showCe })}
              >
                <span className="ol-ws-dot" style={{ background: '#7ea9e6' }} />
                CE leg
              </button>
              <button
                type="button"
                className={`ol-ws-chip ${config.showPe ? 'on' : ''}`}
                aria-pressed={config.showPe}
                onClick={() => update({ showPe: !config.showPe })}
              >
                <span className="ol-ws-dot" style={{ background: '#c99ade' }} />
                PE leg
              </button>
            </div>
          </div>
        )}

        {/* Split Ratio & Swap (Parallel / Quad) */}
        {(config.layout === 'parallel' || config.layout === 'quad') && (
          <div className="ol-ws-section">
            <div className="ol-ws-label-row">
              <span className="ol-ws-label">Left / Right split</span>
              <span className="ol-ws-val">
                {config.splitRatio}% / {100 - config.splitRatio}%
              </span>
            </div>
            <input
              type="range"
              min={30}
              max={70}
              step={2}
              className="ol-ws-range"
              value={config.splitRatio}
              onChange={(e) => update({ splitRatio: Number(e.target.value) })}
            />
            <button
              type="button"
              className="ol-btn"
              style={{ width: '100%', height: 30, fontSize: 12, marginTop: 8 }}
              onClick={() => update({ swapPrimary: !config.swapPrimary })}
            >
              <ArrowLeftRight size={13} />
              Swap Combined ↔ NIFTY
            </button>
          </div>
        )}

        {/* Height & Auto-fit */}
        <div className="ol-ws-section">
          <div className="ol-ws-label">Chart sizing</div>
          <label className="ol-check" style={{ marginBottom: 10 }}>
            <input
              type="checkbox"
              checked={config.autoFit}
              onChange={(e) => update({ autoFit: e.target.checked })}
            />
            <span>Auto-fit to fill screen height</span>
          </label>

          {!config.autoFit && (
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <div className="ol-ws-label-row">
                  <span className="ol-ws-label">Primary chart height</span>
                  <span className="ol-ws-val">{config.primaryHeight}px</span>
                </div>
                <input
                  type="range"
                  min={260}
                  max={820}
                  step={10}
                  className="ol-ws-range"
                  value={config.primaryHeight}
                  onChange={(e) => update({ primaryHeight: Number(e.target.value) })}
                />
              </div>
              {config.layout !== 'focus' && (config.showCe || config.showPe) && (
                <div>
                  <div className="ol-ws-label-row">
                    <span className="ol-ws-label">CE / PE leg height</span>
                    <span className="ol-ws-val">{config.legHeight}px</span>
                  </div>
                  <input
                    type="range"
                    min={160}
                    max={460}
                    step={10}
                    className="ol-ws-range"
                    value={config.legHeight}
                    onChange={(e) => update({ legHeight: Number(e.target.value) })}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Chrome / Maximize View */}
        <div className="ol-ws-section">
          <div className="ol-ws-label">Maximize view</div>
          <div style={{ display: 'grid', gap: 9 }}>
            <label className="ol-check">
              <input
                type="checkbox"
                checked={config.compactTopBar}
                onChange={(e) => update({ compactTopBar: e.target.checked })}
              />
              <span>Compact top controls bar</span>
            </label>
            <label className="ol-check">
              <input
                type="checkbox"
                checked={slim}
                onChange={onToggleSlim}
              />
              <span>Collapse left navigation rail</span>
            </label>
            <label className="ol-check">
              <input
                type="checkbox"
                checked={!showSide}
                onChange={onToggleSide}
              />
              <span>Hide indicators sidebar</span>
            </label>
            <label className="ol-check">
              <input
                type="checkbox"
                checked={config.syncCrosshair}
                onChange={(e) => update({ syncCrosshair: e.target.checked })}
              />
              <span>Sync crosshair across all charts</span>
            </label>
          </div>
        </div>
      </div>

      <footer className="ol-ws-footer">
        <button
          type="button"
          className="ol-btn"
          style={{ width: '100%', fontSize: 12 }}
          onClick={() => onChange(DEFAULT_WORKSPACE)}
        >
          <RotateCcw size={13} />
          Reset default layout
        </button>
      </footer>
    </aside>
  );
}
