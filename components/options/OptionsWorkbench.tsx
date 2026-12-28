'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Database,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Table2,
  TrendingUp,
  X,
} from 'lucide-react';
import OptionsChartSuite from './OptionsChartSuite';
import IndicatorPanel from './IndicatorPanel';
import SessionCalendarPicker from './SessionCalendarPicker';
import WorkspaceCustomizer, {
  DEFAULT_WORKSPACE,
  loadWorkspaceConfig,
  saveWorkspaceConfig,
  type WorkspaceConfig,
} from './WorkspaceCustomizer';
import './optionslab.css';
import type {
  CombinedOHLCBar,
  IndicatorConfig,
  OHLCBar,
  OptionsMetaResponse,
  OptionType,
  SyncReport,
  Timeframe,
} from '@/lib/options/types';

type ActiveView = 'studio' | 'overview' | 'historical' | 'settings';

const STORAGE_KEY = 'tm_optionslab_indicators_v2';

/** Deterministic initial indicators (OptionsLab palette, safe for Next.js 16 prerender) */
function getInitialIndicators(): IndicatorConfig[] {
  return [
    {
      id: 'ol-ema-20',
      type: 'EMA',
      visible: true,
      targets: ['comb'],
      params: { period: 20, source: 'close', color: '#e3c37a', lineWidth: 2 },
    },
    {
      id: 'ol-ema-50',
      type: 'EMA',
      visible: true,
      targets: ['comb'],
      params: { period: 50, source: 'close', color: '#6cc4cd', lineWidth: 2 },
    },
    {
      id: 'ol-st-10',
      type: 'SUPERTREND',
      visible: true,
      targets: ['comb'],
      params: {
        atrPeriod: 10,
        multiplier: 3,
        source: 'hl2',
        upColor: '#9abf78',
        downColor: '#e6956e',
        lineWidth: 2,
      },
    },
    {
      id: 'ol-bb-20',
      type: 'BB',
      visible: false,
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
    },
    {
      id: 'ol-rsi-14',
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
    },
    {
      id: 'ol-cci-20',
      type: 'CCI',
      visible: false,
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
    },
  ];
}

const VIEW_TITLES: Record<ActiveView, string> = {
  studio: 'Backtesting studio',
  overview: 'Overview',
  historical: 'Historical data',
  settings: 'Data & settings',
};

export default function OptionsWorkbench() {
  const [view, setView] = useState<ActiveView>('studio');
  const [slim, setSlim] = useState(false);
  const [showSide, setShowSide] = useState(true);
  const [showCustomizer, setShowCustomizer] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceConfig>(DEFAULT_WORKSPACE);
  const [viewportH, setViewportH] = useState<number>(860);
  const [focusCombined, setFocusCombined] = useState(false);
  const [ceOpen, setCeOpen] = useState(true);
  const [peOpen, setPeOpen] = useState(true);
  const [linkStrikes, setLinkStrikes] = useState(false);

  const [meta, setMeta] = useState<OptionsMetaResponse | null>(null);
  const [underlying, setUnderlying] = useState('NIFTY');
  const [expiry, setExpiry] = useState('');
  const [timeframe, setTimeframe] = useState<Timeframe>('5m');
  const [selectedDate, setSelectedDate] = useState('ALL');
  const [ceStrike, setCeStrike] = useState<number | null>(null);
  const [peStrike, setPeStrike] = useState<number | null>(null);
  const [ceRelStrike, setCeRelStrike] = useState<string>('ATM');
  const [peRelStrike, setPeRelStrike] = useState<string>('ATM');
  const [strikeMode, setStrikeMode] = useState<'relative' | 'exact'>('relative');
  const [ceExactInput, setCeExactInput] = useState<string>('25500');
  const [peExactInput, setPeExactInput] = useState<string>('25000');
  const [availableStrikesForDate, setAvailableStrikesForDate] = useState<number[]>([]);
  const [chartStyle, setChartStyle] = useState<'candles' | 'line'>('candles');
  const [rangeMode, setRangeMode] = useState<'day' | 'to_expiry'>('day');
  const [sharedHoverTime, setSharedHoverTime] = useState<number | null>(null);
  const [activeDataSource, setActiveDataSource] = useState<string>('');
  const fetchSeqRef = React.useRef(0);
  const isSupabaseMode = meta?.dataSource === 'supabase';

  const [combinedCandles, setCombinedCandles] = useState<CombinedOHLCBar[]>([]);
  const [ceCandles, setCeCandles] = useState<OHLCBar[]>([]);
  const [peCandles, setPeCandles] = useState<OHLCBar[]>([]);
  const [niftyCandles, setNiftyCandles] = useState<OHLCBar[]>([]);
  const [syncReport, setSyncReport] = useState<SyncReport | null>(null);

  const [indicators, setIndicators] = useState<IndicatorConfig[]>(getInitialIndicators);
  const [hydrated, setHydrated] = useState(false);

  const [loadingMeta, setLoadingMeta] = useState(true);
  const [loadingCandles, setLoadingCandles] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState('');

  // Historical Data tab filters & drawer
  const [histType, setHistType] = useState<'' | OptionType>('');
  const [histQuery, setHistQuery] = useState('');
  const [drawerContract, setDrawerContract] = useState<{
    strike: number;
    type: OptionType;
    candles: OHLCBar[];
    loading: boolean;
  } | null>(null);

  // Hydrate persisted indicators & workspace layout
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setIndicators(parsed);
      }
      setWorkspace(loadWorkspaceConfig());
      setViewportH(window.innerHeight);
    } catch {
      // ignore
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    const onResize = () => setViewportH(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveWorkspaceConfig(workspace);
  }, [workspace, hydrated]);

  const updateWorkspace = useCallback((patch: Partial<WorkspaceConfig>) => {
    setWorkspace((prev) => ({ ...prev, ...patch }));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(indicators));
    } catch {
      // ignore
    }
  }, [indicators, hydrated]);

  const fetchMeta = useCallback(
    async (opts?: { underlying?: string; expiry?: string; timeframe?: Timeframe }) => {
      setLoadingMeta(true);
      setError('');
      try {
        const qs = new URLSearchParams();
        if (opts?.underlying) qs.set('underlying', opts.underlying);
        if (opts?.expiry) qs.set('expiry', opts.expiry);
        if (opts?.timeframe) qs.set('timeframe', opts.timeframe);

        const res = await fetch(`/api/options/meta?${qs.toString()}`);
        const data: OptionsMetaResponse = await res.json();
        if (!data.success) {
          setError(data.error || 'Failed to load options metadata');
          return;
        }
        setMeta(data);
        setUnderlying(data.selectedUnderlying);
        if (data.selectedExpiry) setExpiry(data.selectedExpiry);
        setTimeframe(data.selectedTimeframe);

        if (data.dataSource === 'supabase') {
          const rels = data.relativeStrikes && data.relativeStrikes.length > 0 ? data.relativeStrikes : ['ATM'];
          setCeRelStrike((prev) => (rels.includes(prev) ? prev : rels.includes('ATM') ? 'ATM' : rels[0]));
          setPeRelStrike((prev) => (rels.includes(prev) ? prev : rels.includes('ATM') ? 'ATM' : rels[0]));
          setSelectedDate((prev) =>
            prev !== 'ALL' && data.dates.includes(prev)
              ? prev
              : data.expiryDates && data.expiryDates.length > 0
                ? data.expiryDates[data.expiryDates.length - 1]
                : data.dates[data.dates.length - 1] || 'ALL'
          );
        } else {
          if (data.strikes.length > 0) {
            setCeStrike((prev) =>
              prev && data.strikes.includes(prev)
                ? prev
                : data.strikes.includes(26000)
                  ? 26000
                  : data.strikes[Math.min(data.strikes.length - 1, Math.floor(data.strikes.length * 0.78))]
            );
            setPeStrike((prev) =>
              prev && data.strikes.includes(prev)
                ? prev
                : data.strikes.includes(24500)
                  ? 24500
                  : data.strikes[Math.max(0, Math.floor(data.strikes.length * 0.22))]
            );
          } else {
            setCeStrike(null);
            setPeStrike(null);
          }

          setSelectedDate((prev) =>
            prev === 'ALL' || data.dates.includes(prev) ? prev : 'ALL'
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Network error loading metadata');
      } finally {
        setLoadingMeta(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchMeta();
  }, [fetchMeta]);

  const fetchCombined = useCallback(async () => {
    if (isSupabaseMode) {
      const useExpiryRange =
        rangeMode === 'to_expiry' && selectedDate !== 'ALL' && Boolean(expiry) && expiry >= selectedDate;
      const qs = new URLSearchParams({
        underlying,
        timeframe,
        date: useExpiryRange ? 'ALL' : selectedDate,
        warmupBars: '100',
      });
      if (expiry) qs.set('expiry', expiry);
      if (useExpiryRange) {
        qs.set('from', selectedDate);
        qs.set('to', expiry);
      }

      if (strikeMode === 'exact') {
        const ceVal = Number(ceExactInput);
        const peVal = Number(peExactInput);
        if (!Number.isFinite(ceVal) || ceVal <= 0 || !Number.isFinite(peVal) || peVal <= 0) {
          return;
        }
        qs.set('ceStrike', String(ceVal));
        qs.set('peStrike', String(peVal));
      } else {
        if (!ceRelStrike || !peRelStrike) {
          setCombinedCandles([]);
          setCeCandles([]);
          setPeCandles([]);
          setNiftyCandles([]);
          setSyncReport(null);
          return;
        }
        qs.set('ceRelativeStrike', ceRelStrike);
        qs.set('peRelativeStrike', peRelStrike);
      }

      const seq = ++fetchSeqRef.current;
      setLoadingCandles(true);
      setError('');
      try {
        const res = await fetch(`/api/options/combined?${qs.toString()}`);
        const data = await res.json();
        if (seq !== fetchSeqRef.current) return;
        if (!data.success) {
          setError(data.error || 'Failed to load combined candles');
          return;
        }
        setCombinedCandles(data.combined || []);
        setCeCandles(data.ceCandles || []);
        setPeCandles(data.peCandles || []);
        setNiftyCandles(Array.isArray(data.niftyCandles) ? data.niftyCandles : []);
        setSyncReport(data.syncReport || null);
        setActiveDataSource(String(data.dataSource || ''));
        setAvailableStrikesForDate(Array.isArray(data.availableStrikes) ? data.availableStrikes : []);
        if (data.liveError) setError(`Upstox: ${data.liveError}`);
        if (typeof data.ceStrike === 'number' && data.ceStrike > 0) {
          setCeStrike(data.ceStrike);
          if (strikeMode === 'relative') setCeExactInput(String(data.ceStrike));
        }
        if (typeof data.peStrike === 'number' && data.peStrike > 0) {
          setPeStrike(data.peStrike);
          if (strikeMode === 'relative') setPeExactInput(String(data.peStrike));
        }
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Failed to fetch candles');
      } finally {
        if (seq === fetchSeqRef.current) setLoadingCandles(false);
      }
      return;
    }

    if (!expiry || ceStrike === null || peStrike === null) {
      setCombinedCandles([]);
      setCeCandles([]);
      setPeCandles([]);
      setNiftyCandles([]);
      setSyncReport(null);
      return;
    }

    setLoadingCandles(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        underlying,
        expiry,
        ceStrike: String(ceStrike),
        peStrike: String(peStrike),
        timeframe,
        date: selectedDate,
      });
      const res = await fetch(`/api/options/combined?${qs.toString()}`);
      const data = await res.json();
      if (!data.success) {
        setError(data.error || 'Failed to load combined candles');
        return;
      }
      setCombinedCandles(data.combined || []);
      setCeCandles(data.ceCandles || []);
      setPeCandles(data.peCandles || []);
      setNiftyCandles(Array.isArray(data.niftyCandles) ? data.niftyCandles : []);
      setSyncReport(data.syncReport || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch candles');
    } finally {
      setLoadingCandles(false);
    }
  }, [isSupabaseMode, rangeMode, strikeMode, ceExactInput, peExactInput, ceRelStrike, peRelStrike, underlying, expiry, ceStrike, peStrike, timeframe, selectedDate]);

  useEffect(() => {
    fetchCombined();
  }, [fetchCombined]);

  const handleSeed = async (reset = false) => {
    setSeeding(true);
    setError('');
    try {
      const res = await fetch('/api/options/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ underlying, timeframes: ['5m', '15m'], reset }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || 'Failed to sync/seed options data');
        return;
      }
      await fetchMeta({ underlying });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Seed error');
    } finally {
      setSeeding(false);
    }
  };

  // Strike stepping helpers
  const stepStrike = (leg: 'ce' | 'pe', dir: -1 | 1) => {
    if (isSupabaseMode && strikeMode === 'exact') {
      const step = dir * 50;
      if (leg === 'ce') {
        const next = Math.max(50, (Number(ceExactInput) || ceStrike || 25000) + step);
        setCeExactInput(String(next));
        if (linkStrikes) {
          const nextPe = Math.max(50, (Number(peExactInput) || peStrike || 25000) + step);
          setPeExactInput(String(nextPe));
        }
      } else {
        const next = Math.max(50, (Number(peExactInput) || peStrike || 25000) + step);
        setPeExactInput(String(next));
        if (linkStrikes) {
          const nextCe = Math.max(50, (Number(ceExactInput) || ceStrike || 25000) + step);
          setCeExactInput(String(nextCe));
        }
      }
      return;
    }

    if (isSupabaseMode) {
      const rels = meta?.relativeStrikes || ['ATM'];
      const shiftRel = (current: string, d: number) => {
        const idx = rels.indexOf(current);
        if (idx === -1) return rels[0];
        return rels[Math.max(0, Math.min(rels.length - 1, idx + d))];
      };
      if (leg === 'ce') {
        setCeRelStrike((prev) => shiftRel(prev, dir));
        if (linkStrikes) setPeRelStrike((prev) => shiftRel(prev, dir));
      } else {
        setPeRelStrike((prev) => shiftRel(prev, dir));
        if (linkStrikes) setCeRelStrike((prev) => shiftRel(prev, dir));
      }
      return;
    }

    const strikes = meta?.strikes || [];
    if (strikes.length === 0) return;

    const shift = (current: number | null, d: number) => {
      if (current === null) return strikes[0];
      const idx = strikes.indexOf(current);
      if (idx === -1) return strikes[0];
      return strikes[Math.max(0, Math.min(strikes.length - 1, idx + d))];
    };

    if (leg === 'ce') {
      setCeStrike((prev) => shift(prev, dir));
      if (linkStrikes) setPeStrike((prev) => shift(prev, dir));
    } else {
      setPeStrike((prev) => shift(prev, dir));
      if (linkStrikes) setCeStrike((prev) => shift(prev, dir));
    }
  };

  const setAtmStrikes = () => {
    if (isSupabaseMode) {
      setStrikeMode('relative');
      setCeRelStrike('ATM');
      setPeRelStrike('ATM');
      setAvailableStrikesForDate([]);
      return;
    }
    const strikes = meta?.strikes || [];
    if (strikes.length === 0) return;
    const mid = strikes.includes(25200)
      ? 25200
      : strikes[Math.floor(strikes.length / 2)];
    setCeStrike(mid);
    setPeStrike(mid);
  };

  // Filter indicators per target chart
  const combIndicators = useMemo(
    () => indicators.filter((i) => (i.targets && i.targets.length > 0 ? i.targets : ['comb']).includes('comb')),
    [indicators]
  );
  const ceIndicators = useMemo(
    () => indicators.filter((i) => (i.targets || []).includes('ce')),
    [indicators]
  );
  const peIndicators = useMemo(
    () => indicators.filter((i) => (i.targets || []).includes('pe')),
    [indicators]
  );

  // Historical Data drawer opener
  const inspectContract = async (strike: number, type: OptionType) => {
    setDrawerContract({ strike, type, candles: [], loading: true });
    try {
      const qs = new URLSearchParams({
        underlying,
        expiry,
        strike: String(strike),
        type,
        timeframe,
        date: selectedDate,
      });
      const res = await fetch(`/api/options/candles?${qs.toString()}`);
      const data = await res.json();
      setDrawerContract({
        strike,
        type,
        candles: data.success ? data.candles : [],
        loading: false,
      });
    } catch {
      setDrawerContract({ strike, type, candles: [], loading: false });
    }
  };

  // Historical contract rows
  const histRows = useMemo(() => {
    const strikes = meta?.strikes || [];
    const q = histQuery.toLowerCase().replace(/,/g, '').trim();
    const out: { strike: number; type: OptionType; symbol: string }[] = [];
    for (const strike of strikes) {
      for (const type of ['CE', 'PE'] as OptionType[]) {
        if (histType && histType !== type) continue;
        const symbol = `${underlying} ${expiry} ${strike} ${type}`;
        if (q && !symbol.toLowerCase().replace(/,/g, '').includes(q)) continue;
        out.push({ strike, type, symbol });
      }
    }
    return out;
  }, [meta?.strikes, underlying, expiry, histType, histQuery]);

  const hasMismatch = Boolean(
    syncReport && (syncReport.ceOnlyCount > 0 || syncReport.peOnlyCount > 0)
  );
  const latestCeClose = ceCandles.length > 0 ? ceCandles[ceCandles.length - 1].close : null;
  const latestPeClose = peCandles.length > 0 ? peCandles[peCandles.length - 1].close : null;
  const hasData = Boolean(meta && meta.totalCandles > 0);
  const latestDate = meta?.dates?.length ? meta.dates[meta.dates.length - 1] : '—';

  return (
    <div className={`ol-root ${slim ? 'slim' : ''}`}>
      {/* Left Navigation Rail */}
      <aside className="ol-rail">
        <div className="ol-brand">
          <svg viewBox="0 0 22 22" fill="none" aria-hidden="true">
            <path d="M2 5c5 0 6 6 10 6h8" stroke="#7ea9e6" strokeWidth="2" />
            <path d="M2 17c5 0 6-6 10-6h8" stroke="#c99ade" strokeWidth="2" />
            <path d="M12 11h8" stroke="#ece8df" strokeWidth="2.6" />
          </svg>
          <span>OptionsLab</span>
        </div>

        <nav className="ol-nav" aria-label="Main navigation">
          <button
            type="button"
            aria-current={view === 'overview' ? 'page' : undefined}
            onClick={() => setView('overview')}
          >
            <LayoutDashboard size={16} strokeWidth={1.5} />
            <span>Overview</span>
          </button>
          <button
            type="button"
            aria-current={view === 'historical' ? 'page' : undefined}
            onClick={() => setView('historical')}
          >
            <Table2 size={16} strokeWidth={1.5} />
            <span>Historical data</span>
          </button>
          <button
            type="button"
            aria-current={view === 'studio' ? 'page' : undefined}
            onClick={() => setView('studio')}
          >
            <TrendingUp size={16} strokeWidth={1.5} />
            <span>Backtesting studio</span>
          </button>
          <button
            type="button"
            aria-current={view === 'settings' ? 'page' : undefined}
            onClick={() => setView('settings')}
          >
            <Settings2 size={16} strokeWidth={1.5} />
            <span>Data &amp; settings</span>
          </button>
          <Link href="/backtest" style={{ marginTop: 8, opacity: 0.78 }}>
            <ArrowLeft size={16} strokeWidth={1.5} />
            <span>Backtest hub</span>
          </Link>
        </nav>

        <div className="ol-rail-foot">
          <p className="ol-notice">
            <b>{meta?.providerMode === 'external-api' ? 'External API' : 'Demo chain'}</b>
            {meta?.providerMode === 'external-api'
              ? 'Connected to your configured market data endpoint.'
              : 'Synthetic NIFTY option prices stored in SQLite. Ready for your live API.'}
          </p>
          <button
            type="button"
            className="ol-ico"
            onClick={() => setSlim((s) => !s)}
            aria-label={slim ? 'Expand sidebar' : 'Collapse sidebar'}
            title={slim ? 'Expand sidebar' : 'Collapse sidebar'}
            style={{ marginLeft: 6 }}
          >
            <PanelLeft size={16} strokeWidth={1.5} />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="ol-main">

        {/* Empty State (before first seed) */}
        {!loadingMeta && !hasData && view !== 'settings' ? (
          <div className="ol-view-scroll">
            <div className="ol-pad" style={{ maxWidth: 640, paddingTop: 64 }}>
              <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>
                No historical options chain loaded yet
              </h2>
              <p style={{ color: '#aeb7c2', marginBottom: 20 }}>
                Load a synthetic NIFTY options chain (strikes 24,000 – 26,200 CE/PE across
                multiple expiries and timeframes) into SQLite to start backtesting immediately.
                When your live API is ready, plug it in under Data &amp; settings.
              </p>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="ol-btn primary"
                  disabled={seeding}
                  onClick={() => handleSeed(false)}
                >
                  <RefreshCw size={14} className={seeding ? 'animate-spin' : ''} />
                  {seeding ? 'Seeding chain...' : 'Seed NIFTY options chain'}
                </button>
                <button
                  type="button"
                  className="ol-btn"
                  onClick={() => setView('settings')}
                >
                  Configure API
                </button>
              </div>
            </div>
          </div>
        ) : view === 'studio' ? (
          /* ===================== BACKTESTING STUDIO ===================== */
          <section className="ol-studio">
            {/* Compact Top Bar (when user minimizes controls for maximum chart view) */}
            {workspace.compactTopBar ? (
              <div className="ol-compact-bar" role="group" aria-label="Compact workspace summary">
                <div className="ol-compact-summary">
                  <strong>{underlying}</strong>
                  <span>{selectedDate}</span>
                  <span>·</span>
                  <span>Exp {expiry || '—'}</span>
                  <span>·</span>
                  <span>{timeframe}</span>
                  <span>·</span>
                  <span style={{ color: '#7ea9e6' }}>{ceStrike ?? '—'} CE</span>
                  <span>+</span>
                  <span style={{ color: '#c99ade' }}>{peStrike ?? '—'} PE</span>
                  {loadingCandles && <span style={{ color: '#f1dca8' }}>· Loading…</span>}
                </div>
                <div className="ol-compact-actions">
                  <button
                    type="button"
                    className="ol-btn"
                    style={{ height: 26, fontSize: 11, padding: '0 8px' }}
                    onClick={() => updateWorkspace({ compactTopBar: false })}
                    title="Expand full controls bar"
                  >
                    Controls
                  </button>
                  <button
                    type="button"
                    className="ol-btn"
                    style={{
                      height: 26,
                      fontSize: 11,
                      padding: '0 8px',
                      color: showCustomizer ? '#f1dca8' : undefined,
                      borderColor: showCustomizer ? 'rgba(214,181,116,0.45)' : undefined,
                    }}
                    onClick={() => setShowCustomizer((c) => !c)}
                  >
                    <LayoutGrid size={12} />
                    Customize
                  </button>
                  <button
                    type="button"
                    className="ol-btn"
                    style={{ height: 26, fontSize: 11, padding: '0 8px' }}
                    onClick={() => {
                      setSlim(false);
                      setShowSide(true);
                      updateWorkspace({ compactTopBar: false });
                    }}
                    title="Exit full screen view"
                  >
                    <Minimize2 size={12} />
                    Exit
                  </button>
                </div>
              </div>
            ) : (
            <div className="ol-bar" role="group" aria-label="Workspace controls">
              <label className="ol-field" style={{ width: 104 }}>
                <span>Underlying</span>
                <select
                  className="ol-select"
                  value={underlying}
                  onChange={(e) => {
                    setUnderlying(e.target.value);
                    fetchMeta({ underlying: e.target.value });
                  }}
                >
                  {(meta?.underlyings || ['NIFTY']).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>

              <div className="ol-field" style={{ width: 'auto' }}>
                <span>Session</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="ol-step"
                    style={{ height: 32, width: 28, borderRadius: 6, border: '1px solid #2b3340' }}
                    title="Previous trading day"
                    aria-label="Previous trading day"
                    onClick={() => {
                      const dates = meta?.dates || [];
                      if (dates.length === 0) return;
                      const idx = selectedDate === 'ALL' ? dates.length : dates.indexOf(selectedDate);
                      const prevIdx = idx <= 0 ? 0 : idx - 1;
                      const nextDate = dates[prevIdx];
                      setSelectedDate(nextDate);
                      if (meta?.expiries?.length) {
                        const nearest = meta.expiries.find((exp) => exp >= nextDate);
                        if (nearest) setExpiry(nearest);
                      }
                    }}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <div style={{ width: 150 }}>
                    <SessionCalendarPicker
                      value={selectedDate}
                      dates={meta?.dates || []}
                      expiryDates={meta?.expiryDates || meta?.expiries || []}
                      onChange={(nextDate) => {
                        setSelectedDate(nextDate);
                        if (nextDate !== 'ALL' && meta?.expiries?.length) {
                          const nearest = meta.expiries.find((exp) => exp >= nextDate);
                          if (nearest) setExpiry(nearest);
                        }
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    className="ol-step"
                    style={{ height: 32, width: 28, borderRadius: 6, border: '1px solid #2b3340' }}
                    title="Next trading day"
                    aria-label="Next trading day"
                    onClick={() => {
                      const dates = meta?.dates || [];
                      if (dates.length === 0) return;
                      const idx = selectedDate === 'ALL' ? dates.length - 1 : dates.indexOf(selectedDate);
                      const nextIdx = idx === -1 ? dates.length - 1 : Math.min(dates.length - 1, idx + 1);
                      const nextDate = dates[nextIdx];
                      setSelectedDate(nextDate);
                      if (meta?.expiries?.length) {
                        const nearest = meta.expiries.find((exp) => exp >= nextDate);
                        if (nearest) setExpiry(nearest);
                      }
                    }}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>

              <label className="ol-field" style={{ width: 138 }}>
                <span>Expiry</span>
                <select
                  className="ol-select"
                  value={expiry}
                  onChange={(e) => {
                    setExpiry(e.target.value);
                    fetchMeta({ underlying, expiry: e.target.value, timeframe });
                  }}
                >
                  {(meta?.expiries || []).map((exp) => (
                    <option key={exp} value={exp}>
                      {exp}
                    </option>
                  ))}
                </select>
              </label>

              <div className="ol-field">
                <span>Timeframe</span>
                <div className="ol-seg">
                  {(meta?.timeframes || ['5m', '15m']).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      aria-pressed={timeframe === tf}
                      onClick={() => {
                        setTimeframe(tf);
                        fetchMeta({ underlying, expiry, timeframe: tf });
                      }}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ol-field">
                <label htmlFor="ol-ce">
                  <span className="ol-leg-dot ce" /> CE strike
                </label>
                <div className="ol-group">
                  <button
                    type="button"
                    className="ol-step"
                    onClick={() => stepStrike('ce', -1)}
                    aria-label="Lower CE strike"
                  >
                    <Minus size={13} />
                  </button>
                  {isSupabaseMode && strikeMode === 'exact' ? (
                    <input
                      id="ol-ce"
                      type="number"
                      step={50}
                      className="ol-select"
                      style={{ width: 96, textAlign: 'center', fontWeight: 500 }}
                      value={ceExactInput}
                      onChange={(e) => setCeExactInput(e.target.value)}
                      placeholder="25500"
                    />
                  ) : (
                    <select
                      id="ol-ce"
                      className="ol-select"
                      style={{ width: 96, textAlign: 'center', fontWeight: 500 }}
                      value={isSupabaseMode ? ceRelStrike : (ceStrike ?? '')}
                      onChange={(e) => {
                        if (isSupabaseMode) setCeRelStrike(e.target.value);
                        else setCeStrike(Number(e.target.value));
                      }}
                    >
                      {isSupabaseMode
                        ? (meta?.relativeStrikes || ['ATM']).map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))
                        : (meta?.strikes || []).map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className="ol-step"
                    onClick={() => stepStrike('ce', 1)}
                    aria-label="Higher CE strike"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              </div>

              <div className="ol-field">
                <label htmlFor="ol-pe">
                  <span className="ol-leg-dot pe" /> PE strike
                </label>
                <div className="ol-group">
                  <button
                    type="button"
                    className="ol-step"
                    onClick={() => stepStrike('pe', -1)}
                    aria-label="Lower PE strike"
                  >
                    <Minus size={13} />
                  </button>
                  {isSupabaseMode && strikeMode === 'exact' ? (
                    <input
                      id="ol-pe"
                      type="number"
                      step={50}
                      className="ol-select"
                      style={{ width: 96, textAlign: 'center', fontWeight: 500 }}
                      value={peExactInput}
                      onChange={(e) => setPeExactInput(e.target.value)}
                      placeholder="25000"
                    />
                  ) : (
                    <select
                      id="ol-pe"
                      className="ol-select"
                      style={{ width: 96, textAlign: 'center', fontWeight: 500 }}
                      value={isSupabaseMode ? peRelStrike : (peStrike ?? '')}
                      onChange={(e) => {
                        if (isSupabaseMode) setPeRelStrike(e.target.value);
                        else setPeStrike(Number(e.target.value));
                      }}
                    >
                      {isSupabaseMode
                        ? (meta?.relativeStrikes || ['ATM']).map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))
                        : (meta?.strikes || []).map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className="ol-step"
                    onClick={() => stepStrike('pe', 1)}
                    aria-label="Higher PE strike"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {isSupabaseMode && (
                  <button
                    type="button"
                    className="ol-btn"
                    onClick={() => {
                      if (strikeMode === 'relative') {
                        if (ceStrike) setCeExactInput(String(ceStrike));
                        else if (!ceExactInput) setCeExactInput('25500');
                        if (peStrike) setPeExactInput(String(peStrike));
                        else if (!peExactInput) setPeExactInput('25000');
                        setStrikeMode('exact');
                      } else {
                        setStrikeMode('relative');
                      }
                    }}
                    title="Toggle between relative ATM±N strikes and exact numeric strike input"
                    style={{
                      fontSize: 11,
                      padding: '0 9px',
                      color: strikeMode === 'exact' ? '#f1dca8' : undefined,
                      borderColor: strikeMode === 'exact' ? 'rgba(214,181,116,0.45)' : undefined,
                    }}
                  >
                    {strikeMode === 'exact' ? 'Exact' : 'ATM±'}
                  </button>
                )}
                <button
                  type="button"
                  className="ol-btn"
                  style={{ padding: '0 8px' }}
                  aria-pressed={linkStrikes}
                  onClick={() => setLinkStrikes((l) => !l)}
                  title="Step both CE and PE strikes together"
                >
                  <Link2 size={15} />
                </button>
                <button
                  type="button"
                  className="ol-btn"
                  onClick={setAtmStrikes}
                  title="Set both strikes to ATM"
                >
                  ATM
                </button>
                <button
                  type="button"
                  className="ol-btn"
                  onClick={() => setShowCustomizer((c) => !c)}
                  aria-pressed={showCustomizer}
                  title="Customize workspace layout, chart visibility, split ratio, and heights"
                  style={{
                    padding: '0 10px',
                    fontSize: 11.5,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    color: showCustomizer ? '#f1dca8' : undefined,
                    borderColor: showCustomizer ? 'rgba(214,181,116,0.45)' : undefined,
                  }}
                >
                  <LayoutGrid size={13} />
                  <span>Customize</span>
                </button>
                <button
                  type="button"
                  className="ol-btn"
                  onClick={() => {
                    const isFull = slim && !showSide;
                    if (isFull) {
                      setSlim(false);
                      setShowSide(true);
                      updateWorkspace({ compactTopBar: false });
                    } else {
                      setSlim(true);
                      setShowSide(false);
                      updateWorkspace({ compactTopBar: true });
                    }
                  }}
                  aria-pressed={slim && !showSide}
                  title={slim && !showSide ? 'Show sidebars and top bar' : 'Collapse sidebars and top bar for maximum chart view'}
                  style={{
                    padding: '0 10px',
                    fontSize: 11.5,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    color: slim && !showSide ? '#f1dca8' : undefined,
                    borderColor: slim && !showSide ? 'rgba(214,181,116,0.45)' : undefined,
                  }}
                >
                  {slim && !showSide ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  <span>{slim && !showSide ? 'Exit' : 'Full screen'}</span>
                </button>
              </div>
            </div>
            )}

            {error && (
              <div
                style={{
                  padding: '8px 16px',
                  background: 'rgba(220, 116, 114, 0.12)',
                  borderBottom: '1px solid rgba(220, 116, 114, 0.35)',
                  color: '#eb9a98',
                  fontSize: 12,
                }}
              >
                {error}
              </div>
            )}

            {isSupabaseMode &&
              strikeMode === 'exact' &&
              !loadingMeta &&
              !loadingCandles &&
              combinedCandles.length === 0 && (
                <div
                  style={{
                    padding: '9px 16px',
                    background: 'rgba(217, 168, 87, 0.1)',
                    borderBottom: '1px solid rgba(217, 168, 87, 0.35)',
                    color: '#f1dca8',
                    fontSize: 12,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <span>
                    <strong>{ceExactInput || '—'} CE / {peExactInput || '—'} PE</strong>{' '}
                    not in synced range for <strong>{selectedDate}</strong>
                    {availableStrikesForDate.length > 0
                      ? ` — available strikes: ${availableStrikesForDate[0]} to ${availableStrikesForDate[availableStrikesForDate.length - 1]} (step 50)`
                      : '.'}
                  </span>
                  <button
                    type="button"
                    className="ol-btn"
                    style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                    onClick={setAtmStrikes}
                  >
                    Reset to ATM
                  </button>
                </div>
              )}

            {/* Main Studio Workspace */}
            <div className={`ol-work ${showSide ? '' : 'noside'}`}>
              <div className="ol-canvas-col">
                {(() => {
                  const hoverVal = workspace.syncCrosshair ? sharedHoverTime : undefined;
                  const onHover = workspace.syncCrosshair ? setSharedHoverTime : undefined;

                  const hasLegs =
                    !focusCombined && (workspace.showCe || workspace.showPe) && workspace.layout !== 'focus';
                  const topBarEst = workspace.compactTopBar ? 42 : 84;
                  const availH = Math.max(420, viewportH - topBarEst);

                  let primaryH = workspace.primaryHeight;
                  let legH = workspace.legHeight;
                  if (workspace.autoFit) {
                    if (workspace.layout === 'focus' || focusCombined) {
                      primaryH = Math.max(380, availH - 96);
                      legH = Math.max(280, availH - 96);
                    } else if (workspace.layout === 'quad') {
                      const rows = hasLegs ? 2 : 1;
                      const perRow = Math.max(230, Math.floor((availH - rows * 78) / rows));
                      primaryH = perRow;
                      legH = perRow;
                    } else if (workspace.layout === 'stack') {
                      primaryH = 380;
                      legH = 260;
                    } else {
                      if (hasLegs) {
                        primaryH = Math.max(300, Math.floor((availH - 135) * 0.62));
                        legH = Math.max(175, Math.floor((availH - 135) * 0.34));
                      } else {
                        primaryH = Math.max(380, availH - 96);
                      }
                    }
                  } else if (focusCombined) {
                    primaryH = Math.max(540, workspace.primaryHeight);
                  }

                  const splitStyle: React.CSSProperties = {
                    gridTemplateColumns: `${workspace.splitRatio}fr ${100 - workspace.splitRatio}fr`,
                  };

                  const combinedPanel = (
                    <section key="comb" className="ol-pnl" aria-label="Combined premium">
                      <header className="ol-pnl-header">
                        <h2>
                          Combined premium
                          <span>
                            {ceStrike ?? '—'} CE + {peStrike ?? '—'} PE, {expiry} expiry
                          </span>
                        </h2>

                        <div className="ol-tools">
                          <button
                            type="button"
                            className="ol-btn quiet"
                            style={{
                              height: 28,
                              padding: '0 8px',
                              fontSize: 11.5,
                              color: workspace.showNifty ? '#9de2cf' : undefined,
                              borderColor: workspace.showNifty ? 'rgba(82, 182, 156, 0.35)' : undefined,
                              background: workspace.showNifty ? 'rgba(82, 182, 156, 0.14)' : undefined,
                            }}
                            aria-pressed={workspace.showNifty}
                            onClick={() => updateWorkspace({ showNifty: !workspace.showNifty })}
                            title={
                              workspace.showNifty
                                ? 'Hide parallel NIFTY 50 chart'
                                : 'Show NIFTY 50 chart parallel to Combined chart'
                            }
                          >
                            <Columns2 size={13} strokeWidth={1.6} />
                            NIFTY
                          </button>
                          <span className="ol-tools-sep" />
                          <div
                            style={{
                              display: 'inline-flex',
                              border: '1px solid rgba(255,255,255,0.1)',
                              borderRadius: 6,
                              overflow: 'hidden',
                              height: 28,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setRangeMode('day')}
                              aria-pressed={rangeMode === 'day'}
                              title="Show selected session day only"
                              style={{
                                padding: '0 8px',
                                fontSize: 11,
                                fontWeight: 500,
                                background: rangeMode === 'day' ? 'rgba(82, 182, 156, 0.2)' : 'transparent',
                                color: rangeMode === 'day' ? '#9de2cf' : '#8691a0',
                                border: 'none',
                                cursor: 'pointer',
                              }}
                            >
                              1 Day
                            </button>
                            <button
                              type="button"
                              onClick={() => setRangeMode('to_expiry')}
                              aria-pressed={rangeMode === 'to_expiry'}
                              title="Show full continuous chart from selected Session date through Expiry"
                              style={{
                                padding: '0 8px',
                                fontSize: 11,
                                fontWeight: 500,
                                background: rangeMode === 'to_expiry' ? 'rgba(82, 182, 156, 0.2)' : 'transparent',
                                color: rangeMode === 'to_expiry' ? '#9de2cf' : '#8691a0',
                                border: 'none',
                                borderLeft: '1px solid rgba(255,255,255,0.1)',
                                cursor: 'pointer',
                              }}
                            >
                              To Expiry
                            </button>
                          </div>
                          <div
                            style={{
                              display: 'inline-flex',
                              border: '1px solid rgba(255,255,255,0.1)',
                              borderRadius: 6,
                              overflow: 'hidden',
                              height: 28,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setChartStyle('candles')}
                              aria-pressed={chartStyle === 'candles'}
                              style={{
                                padding: '0 9px',
                                fontSize: 11,
                                fontWeight: 500,
                                background: chartStyle === 'candles' ? 'rgba(214, 181, 116, 0.2)' : 'transparent',
                                color: chartStyle === 'candles' ? '#f1dca8' : '#8691a0',
                                border: 'none',
                                cursor: 'pointer',
                              }}
                            >
                              Candles
                            </button>
                            <button
                              type="button"
                              onClick={() => setChartStyle('line')}
                              aria-pressed={chartStyle === 'line'}
                              style={{
                                padding: '0 9px',
                                fontSize: 11,
                                fontWeight: 500,
                                background: chartStyle === 'line' ? 'rgba(214, 181, 116, 0.2)' : 'transparent',
                                color: chartStyle === 'line' ? '#f1dca8' : '#8691a0',
                                border: 'none',
                                borderLeft: '1px solid rgba(255,255,255,0.1)',
                                cursor: 'pointer',
                              }}
                            >
                              Line
                            </button>
                          </div>
                          <span className="ol-tools-sep" />
                          <button
                            type="button"
                            className="ol-ico"
                            aria-pressed={focusCombined}
                            onClick={() => {
                              const next = !focusCombined;
                              setFocusCombined(next);
                              if (next) setShowSide(false);
                              else setShowSide(true);
                            }}
                            title="Expand primary row"
                          >
                            <Maximize2 size={14} strokeWidth={1.6} />
                          </button>
                          <span className="ol-tools-sep" />
                          <button
                            type="button"
                            className="ol-btn quiet"
                            style={{ height: 28, padding: '0 9px', fontSize: 12 }}
                            aria-expanded={showSide}
                            onClick={() => setShowSide((s) => !s)}
                          >
                            <SlidersHorizontal size={14} strokeWidth={1.6} />
                            Indicators
                          </button>
                        </div>
                      </header>

                      {/* Calc / Sync Integrity Strip */}
                      <div className="ol-calc">
                        {(() => {
                          const hoveredComb =
                            sharedHoverTime !== null
                              ? combinedCandles.find((c) => c.timestamp === sharedHoverTime)
                              : combinedCandles[combinedCandles.length - 1];
                          if (!hoveredComb) return null;
                          const istStr = new Intl.DateTimeFormat('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          }).format(new Date(hoveredComb.timestamp * 1000));
                          return (
                            <span style={{ color: '#ece8df', fontWeight: 500 }}>
                              {istStr} · <span style={{ color: '#6cc4cd' }}>CE {hoveredComb.ceClose.toFixed(2)}</span> +{' '}
                              <span style={{ color: '#c99ade' }}>PE {hoveredComb.peClose.toFixed(2)}</span> ={' '}
                              <span style={{ color: '#f1dca8' }}>{hoveredComb.close.toFixed(2)}</span>
                            </span>
                          );
                        })()}
                        {syncReport && (
                          <span style={{ color: hasMismatch ? '#d9a857' : '#aeb7c2' }}>
                            {syncReport.matchedCount} matched candles ({syncReport.syncRatio.toFixed(1)}%
                            synced)
                            {hasMismatch
                              ? ` · ${syncReport.ceOnlyCount} CE-only, ${syncReport.peOnlyCount} PE-only dropped`
                              : ''}
                          </span>
                        )}
                        {loadingCandles && <span style={{ color: '#ece8df' }}>Updating…</span>}
                        <button
                          type="button"
                          className="ol-link"
                          onClick={() => setView('settings')}
                        >
                          Change source
                        </button>
                      </div>

                      <div style={{ position: 'relative' }}>
                        {(loadingMeta || loadingCandles) && (
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              zIndex: 20,
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 10,
                              background: 'rgba(20, 24, 30, 0.78)',
                              backdropFilter: 'blur(3px)',
                              color: '#ece8df',
                              fontSize: 13,
                            }}
                          >
                            <RefreshCw size={20} className="animate-spin" style={{ color: '#d6b574' }} />
                            <span>
                              {loadingMeta
                                ? 'Loading 3-year NIFTY options metadata from Supabase…'
                                : `Loading ${underlying} ${ceRelStrike} CE + ${peRelStrike} PE candles…`}
                            </span>
                          </div>
                        )}
                        <OptionsChartSuite
                          candles={combinedCandles}
                          indicators={combIndicators}
                          height={primaryH}
                          showHeader={false}
                          chartStyle={chartStyle}
                          externalHoveredTime={hoverVal}
                          onHoverTime={onHover}
                        />
                      </div>
                    </section>
                  );

                  const niftyPanel = (
                    <section key="nifty" className="ol-pnl" aria-label="NIFTY 50 spot chart">
                      <header className="ol-pnl-header">
                        <h2>
                          NIFTY 50
                          <span>
                            Spot · {timeframe}
                            {rangeMode === 'to_expiry' && selectedDate !== 'ALL' && expiry
                              ? ` · ${selectedDate} → ${expiry}`
                              : selectedDate !== 'ALL'
                                ? ` · ${selectedDate}`
                                : ''}
                          </span>
                        </h2>

                        <div className="ol-tools">
                          <button
                            type="button"
                            className="ol-ico"
                            onClick={() =>
                              updateWorkspace(
                                workspace.layout === 'focus'
                                  ? { focusTarget: 'comb' }
                                  : { showNifty: false }
                              )
                            }
                            title="Hide NIFTY 50 chart"
                            aria-label="Hide NIFTY 50 chart"
                          >
                            <X size={14} strokeWidth={1.6} />
                          </button>
                        </div>
                      </header>

                      <div className="ol-calc">
                        {(() => {
                          const firstBar = niftyCandles[0];
                          const activeBar =
                            sharedHoverTime !== null
                              ? niftyCandles.find((c) => c.timestamp === sharedHoverTime) ||
                                niftyCandles[niftyCandles.length - 1]
                              : niftyCandles[niftyCandles.length - 1];
                          if (!activeBar || !firstBar) {
                            return (
                              <span style={{ color: '#8691a0' }}>
                                {loadingCandles
                                  ? 'Loading NIFTY 50 spot candles…'
                                  : 'No NIFTY 50 spot data for this session'}
                              </span>
                            );
                          }
                          const istStr = new Intl.DateTimeFormat('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          }).format(new Date(activeBar.timestamp * 1000));
                          const diff = activeBar.close - firstBar.open;
                          const pct = firstBar.open > 0 ? (diff / firstBar.open) * 100 : 0;
                          const up = diff >= 0;
                          return (
                            <>
                              <span style={{ color: '#ece8df', fontWeight: 500 }}>
                                {istStr} · Spot{' '}
                                <span style={{ color: '#f1dca8' }}>{activeBar.close.toFixed(2)}</span>
                              </span>
                              <span style={{ color: up ? '#52b69c' : '#dc7472', fontWeight: 500 }}>
                                {up ? '+' : ''}
                                {diff.toFixed(2)} ({up ? '+' : ''}
                                {pct.toFixed(2)}%)
                              </span>
                              <span>
                                O {activeBar.open.toFixed(1)} · H {activeBar.high.toFixed(1)} · L{' '}
                                {activeBar.low.toFixed(1)}
                              </span>
                            </>
                          );
                        })()}
                        {loadingCandles && <span style={{ color: '#ece8df' }}>Updating…</span>}
                      </div>

                      <div style={{ position: 'relative' }}>
                        {(loadingMeta || loadingCandles) && (
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              zIndex: 20,
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 10,
                              background: 'rgba(20, 24, 30, 0.78)',
                              backdropFilter: 'blur(3px)',
                              color: '#ece8df',
                              fontSize: 13,
                            }}
                          >
                            <RefreshCw size={20} className="animate-spin" style={{ color: '#52b69c' }} />
                            <span>Loading NIFTY 50 spot candles…</span>
                          </div>
                        )}
                        {!loadingMeta && !loadingCandles && niftyCandles.length === 0 ? (
                          <div
                            style={{
                              height: primaryH,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#8691a0',
                              fontSize: 13,
                              background: '#14181e',
                            }}
                          >
                            NIFTY 50 spot candles unavailable (requires Upstox token &amp; valid session date).
                          </div>
                        ) : (
                          <OptionsChartSuite
                            candles={niftyCandles}
                            indicators={[]}
                            height={primaryH}
                            showVolume={false}
                            showHeader={false}
                            chartStyle={chartStyle}
                            externalHoveredTime={hoverVal}
                            onHoverTime={onHover}
                          />
                        )}
                      </div>
                    </section>
                  );

                  const cePanel = (
                    <section key="ce" className="ol-pnl">
                      <header className="ol-pnl-header" style={{ height: 36 }}>
                        <button
                          type="button"
                          onClick={() => setCeOpen((o) => !o)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            color: '#e6eaef',
                            fontWeight: 500,
                            fontSize: 13,
                            flex: 1,
                          }}
                        >
                          <ChevronDown
                            size={14}
                            style={{
                              color: '#8691a0',
                              transform: ceOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                              transition: 'transform 0.15s',
                            }}
                          />
                          <span className="ol-leg-dot ce" />
                          {underlying} {ceStrike ?? '—'} CE
                        </button>
                        <span style={{ fontSize: 12, color: '#aeb7c2', paddingRight: 8 }}>
                          {latestCeClose !== null ? latestCeClose.toFixed(2) : '—'}
                        </span>
                      </header>
                      {ceOpen && (
                        <OptionsChartSuite
                          candles={ceCandles}
                          indicators={ceIndicators}
                          height={legH}
                          compact={workspace.layout === 'parallel'}
                          showVolume={false}
                          showHeader={false}
                          chartStyle={chartStyle}
                          externalHoveredTime={hoverVal}
                          onHoverTime={onHover}
                        />
                      )}
                    </section>
                  );

                  const pePanel = (
                    <section key="pe" className="ol-pnl">
                      <header className="ol-pnl-header" style={{ height: 36 }}>
                        <button
                          type="button"
                          onClick={() => setPeOpen((o) => !o)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            color: '#e6eaef',
                            fontWeight: 500,
                            fontSize: 13,
                            flex: 1,
                          }}
                        >
                          <ChevronDown
                            size={14}
                            style={{
                              color: '#8691a0',
                              transform: peOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                              transition: 'transform 0.15s',
                            }}
                          />
                          <span className="ol-leg-dot pe" />
                          {underlying} {peStrike ?? '—'} PE
                        </button>
                        <span style={{ fontSize: 12, color: '#aeb7c2', paddingRight: 8 }}>
                          {latestPeClose !== null ? latestPeClose.toFixed(2) : '—'}
                        </span>
                      </header>
                      {peOpen && (
                        <OptionsChartSuite
                          candles={peCandles}
                          indicators={peIndicators}
                          height={legH}
                          compact={workspace.layout === 'parallel'}
                          showVolume={false}
                          showHeader={false}
                          chartStyle={chartStyle}
                          externalHoveredTime={hoverVal}
                          onHoverTime={onHover}
                        />
                      )}
                    </section>
                  );

                  if (workspace.layout === 'focus') {
                    if (workspace.focusTarget === 'nifty') return niftyPanel;
                    if (workspace.focusTarget === 'ce') return cePanel;
                    if (workspace.focusTarget === 'pe') return pePanel;
                    return combinedPanel;
                  }

                  const primaryPanels = workspace.swapPrimary
                    ? [workspace.showNifty ? niftyPanel : null, workspace.showCombined ? combinedPanel : null]
                    : [workspace.showCombined ? combinedPanel : null, workspace.showNifty ? niftyPanel : null];
                  const activePrimary = primaryPanels.filter(Boolean);
                  const activeLegs = [
                    !focusCombined && workspace.showCe ? cePanel : null,
                    !focusCombined && workspace.showPe ? pePanel : null,
                  ].filter(Boolean);

                  if (workspace.layout === 'quad') {
                    const allPanels = [...activePrimary, ...activeLegs];
                    return (
                      <div className="ol-quad-grid" style={splitStyle}>
                        {allPanels}
                      </div>
                    );
                  }

                  if (workspace.layout === 'stack') {
                    return (
                      <div className="ol-stack-col">
                        {activePrimary}
                        {activeLegs}
                      </div>
                    );
                  }

                  // Default: parallel
                  return (
                    <>
                      {activePrimary.length > 0 && (
                        <div
                          className={activePrimary.length === 2 ? 'ol-primary-split' : undefined}
                          style={activePrimary.length === 2 ? splitStyle : undefined}
                        >
                          {activePrimary}
                        </div>
                      )}
                      {activeLegs.length > 0 && (
                        <div
                          className={activeLegs.length === 2 ? 'ol-legs' : undefined}
                        >
                          {activeLegs}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Right Indicator Panel */}
              {showSide && (
                <IndicatorPanel indicators={indicators} onChange={setIndicators} />
              )}
            </div>

            {/* Slide-over Customizable Workspace Drawer */}
            {showCustomizer && (
              <div
                className="ol-ws-backdrop"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setShowCustomizer(false);
                }}
              >
                <WorkspaceCustomizer
                  config={workspace}
                  slim={slim}
                  showSide={showSide}
                  onChange={setWorkspace}
                  onToggleSlim={() => setSlim((s) => !s)}
                  onToggleSide={() => setShowSide((s) => !s)}
                  onClose={() => setShowCustomizer(false)}
                />
              </div>
            )}
          </section>
        ) : view === 'overview' ? (
          /* ===================== OVERVIEW ===================== */
          <section className="ol-view-scroll">
            <div className="ol-pad">
              <dl className="ol-figures">
                <div>
                  <dt>Latest data</dt>
                  <dd>
                    {latestDate}
                    <small>Active expiry {expiry || '—'}</small>
                  </dd>
                </div>
                <div>
                  <dt>Sessions</dt>
                  <dd>
                    {meta?.dates?.length ?? 0}
                    <small>Loaded in {timeframe}</small>
                  </dd>
                </div>
                <div>
                  <dt>Expiries</dt>
                  <dd>
                    {meta?.expiries?.length ?? 0}
                    <small>{underlying} contracts</small>
                  </dd>
                </div>
                <div>
                  <dt>Strikes</dt>
                  <dd>
                    {meta?.strikes?.length ?? 0}
                    <small>CE &amp; PE pairs</small>
                  </dd>
                </div>
                <div>
                  <dt>Stored rows</dt>
                  <dd>
                    {(meta?.totalCandles ?? 0).toLocaleString()}
                    <small>SQLite options_ohlc</small>
                  </dd>
                </div>
              </dl>

              <div className="ol-jump">
                <div>
                  <h2>Continue in the backtesting studio</h2>
                  <p>
                    {ceStrike ?? '—'} CE + {peStrike ?? '—'} PE · {timeframe} combined premium chart
                  </p>
                  <button
                    type="button"
                    className="ol-btn primary"
                    style={{ gridRow: '1 / 3', gridColumn: 2 }}
                    onClick={() => setView('studio')}
                  >
                    Open studio
                  </button>
                </div>
                <div>
                  <h2>Browse contracts</h2>
                  <p>Inspect every individual CE and PE strike candle series for gaps.</p>
                  <button
                    type="button"
                    className="ol-btn"
                    style={{ gridRow: '1 / 3', gridColumn: 2 }}
                    onClick={() => setView('historical')}
                  >
                    Open historical data
                  </button>
                </div>
              </div>

              <div style={{ marginTop: 32 }}>
                <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>
                  Available expiries
                </h2>
                <table className="ol-table">
                  <thead>
                    <tr>
                      <th style={{ paddingLeft: 0 }}>Expiry</th>
                      <th>Underlying</th>
                      <th className="n">Strikes</th>
                      <th>Timeframes</th>
                      <th className="n">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(meta?.expiries || []).map((exp) => (
                      <tr key={exp}>
                        <td style={{ paddingLeft: 0, fontWeight: 500 }}>{exp}</td>
                        <td style={{ color: '#aeb7c2' }}>{underlying}</td>
                        <td className="n">{meta?.strikes?.length ?? 0}</td>
                        <td style={{ color: '#aeb7c2' }}>
                          {(meta?.timeframes || []).join(', ')}
                        </td>
                        <td className="n">
                          <button
                            type="button"
                            className="ol-link"
                            onClick={() => {
                              setExpiry(exp);
                              fetchMeta({ underlying, expiry: exp, timeframe });
                              setView('historical');
                            }}
                          >
                            Open chain
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : view === 'historical' ? (
          /* ===================== HISTORICAL DATA ===================== */
          <section className="ol-studio">
            <div className="ol-bar">
              <label className="ol-field" style={{ width: 140 }}>
                <span>Expiry</span>
                <select
                  className="ol-select"
                  value={expiry}
                  onChange={(e) => {
                    setExpiry(e.target.value);
                    fetchMeta({ underlying, expiry: e.target.value, timeframe });
                  }}
                >
                  {(meta?.expiries || []).map((exp) => (
                    <option key={exp} value={exp}>
                      {exp}
                    </option>
                  ))}
                </select>
              </label>

              <div className="ol-field" style={{ width: 'auto' }}>
                <span>Session</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="ol-step"
                    style={{ height: 32, width: 28, borderRadius: 6, border: '1px solid #2b3340' }}
                    title="Previous trading day"
                    aria-label="Previous trading day"
                    onClick={() => {
                      const dates = meta?.dates || [];
                      if (dates.length === 0) return;
                      const idx = selectedDate === 'ALL' ? dates.length : dates.indexOf(selectedDate);
                      const prevIdx = idx <= 0 ? 0 : idx - 1;
                      const nextDate = dates[prevIdx];
                      setSelectedDate(nextDate);
                      if (meta?.expiries?.length) {
                        const nearest = meta.expiries.find((exp) => exp >= nextDate);
                        if (nearest) setExpiry(nearest);
                      }
                    }}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <div style={{ width: 150 }}>
                    <SessionCalendarPicker
                      value={selectedDate}
                      dates={meta?.dates || []}
                      expiryDates={meta?.expiryDates || meta?.expiries || []}
                      onChange={(nextDate) => {
                        setSelectedDate(nextDate);
                        if (nextDate !== 'ALL' && meta?.expiries?.length) {
                          const nearest = meta.expiries.find((exp) => exp >= nextDate);
                          if (nearest) setExpiry(nearest);
                        }
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    className="ol-step"
                    style={{ height: 32, width: 28, borderRadius: 6, border: '1px solid #2b3340' }}
                    title="Next trading day"
                    aria-label="Next trading day"
                    onClick={() => {
                      const dates = meta?.dates || [];
                      if (dates.length === 0) return;
                      const idx = selectedDate === 'ALL' ? dates.length - 1 : dates.indexOf(selectedDate);
                      const nextIdx = idx === -1 ? dates.length - 1 : Math.min(dates.length - 1, idx + 1);
                      const nextDate = dates[nextIdx];
                      setSelectedDate(nextDate);
                      if (meta?.expiries?.length) {
                        const nearest = meta.expiries.find((exp) => exp >= nextDate);
                        if (nearest) setExpiry(nearest);
                      }
                    }}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>

              <div className="ol-field">
                <span>Option type</span>
                <div className="ol-seg">
                  {(
                    [
                      ['', 'Both'],
                      ['CE', 'CE'],
                      ['PE', 'PE'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={histType === val}
                      onClick={() => setHistType(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ol-field" style={{ width: 220 }}>
                <span>Search</span>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: 9,
                      color: '#8691a0',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    type="search"
                    className="ol-input"
                    style={{ paddingLeft: 32 }}
                    placeholder="Strike or symbol"
                    value={histQuery}
                    onChange={(e) => setHistQuery(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="ol-view-scroll">
              <table className="ol-table">
                <thead>
                  <tr>
                    <th style={{ paddingLeft: 20 }}>Instrument</th>
                    <th className="n">Strike</th>
                    <th>Type</th>
                    <th>Expiry</th>
                    <th>09:15 to 15:30</th>
                    <th>Status</th>
                    <th className="n" style={{ paddingRight: 20 }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {histRows.map((row) => (
                    <tr key={`${row.strike}-${row.type}`}>
                      <td style={{ paddingLeft: 20 }}>
                        <span className={`ol-inst ${row.type.toLowerCase()}`}>{row.symbol}</span>
                      </td>
                      <td className="n">{row.strike.toLocaleString('en-IN')}</td>
                      <td style={{ color: row.type === 'CE' ? '#7ea9e6' : '#c99ade' }}>
                        {row.type}
                      </td>
                      <td style={{ color: '#aeb7c2' }}>{expiry}</td>
                      <td style={{ width: '18%' }}>
                        <span className="ol-strip" />
                      </td>
                      <td>
                        <span className="ol-tag ok">Complete</span>
                      </td>
                      <td className="n" style={{ paddingRight: 20 }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="ol-btn"
                            style={{ height: 26, fontSize: 12, padding: '0 9px' }}
                            onClick={() => inspectContract(row.strike, row.type)}
                          >
                            Inspect chart
                          </button>
                          <button
                            type="button"
                            className="ol-btn quiet"
                            style={{ height: 26, fontSize: 12, padding: '0 9px' }}
                            onClick={() => {
                              if (row.type === 'CE') setCeStrike(row.strike);
                              else setPeStrike(row.strike);
                              setView('studio');
                            }}
                          >
                            Use in studio
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          /* ===================== DATA & SETTINGS ===================== */
          <section className="ol-view-scroll">
            <div className="ol-pad" style={{ maxWidth: 1020 }}>
              <div className="ol-sec">
                <div>
                  <h2>Data source</h2>
                  <p>
                    Switch between the built-in synthetic chain and your own live REST API via{' '}
                    <code>.env.local</code>.
                  </p>
                </div>
                <div className="ol-adp">
                  <div
                    className={`ol-adp-item ${meta?.providerMode !== 'external-api' ? 'active' : ''}`}
                  >
                    <Database size={16} color="#8691a0" />
                    <div>
                      <div style={{ fontWeight: 500 }}>Built-in demo chain (SQLite)</div>
                      <div style={{ fontSize: 12, color: '#8691a0' }}>
                        Realistic multi-strike NIFTY option prices for testing all charts &amp;
                        indicators.
                      </div>
                    </div>
                    <span className="ol-tag ok">
                      {meta?.providerMode !== 'external-api' ? 'Active' : 'Fallback'}
                    </span>
                  </div>
                  <div
                    className={`ol-adp-item ${meta?.providerMode === 'external-api' ? 'active' : ''}`}
                  >
                    <ChevronRight size={16} color="#8691a0" />
                    <div>
                      <div style={{ fontWeight: 500 }}>External REST API</div>
                      <div style={{ fontSize: 12, color: '#8691a0' }}>
                        Set <code>OPTIONS_API_BASE_URL</code> and <code>OPTIONS_API_KEY</code> in{' '}
                        <code>.env.local</code>, then map fields inside{' '}
                        <code>lib/options/provider.ts</code>.
                      </div>
                    </div>
                    <span className={`ol-tag ${meta?.providerMode === 'external-api' ? 'ok' : ''}`}>
                      {meta?.providerMode === 'external-api' ? 'Connected' : 'Not configured'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="ol-sec">
                <div>
                  <h2>Sync &amp; storage</h2>
                  <p>Populate or refresh historical option candles inside SQLite.</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="ol-btn primary"
                    disabled={seeding}
                    onClick={() => handleSeed(false)}
                  >
                    <RefreshCw size={14} className={seeding ? 'animate-spin' : ''} />
                    {seeding ? 'Syncing...' : meta?.providerMode === 'external-api' ? 'Sync API data' : 'Refresh demo chain'}
                  </button>
                  <span style={{ color: '#8691a0', fontSize: 12 }}>
                    {(meta?.totalCandles ?? 0).toLocaleString()} candles currently stored
                  </span>
                </div>
              </div>

              <div className="ol-sec">
                <div>
                  <h2>Combined OHLC method</h2>
                  <p>How CE and PE candles are combined before indicators run.</p>
                </div>
                <div style={{ color: '#aeb7c2', fontSize: 13, lineHeight: 1.6 }}>
                  <p style={{ margin: '0 0 8px' }}>
                    Strict timestamp synchronization: candles are matched by exact Unix timestamp
                    only. Mismatched or single-leg candles are excluded and reported explicitly.
                  </p>
                  <div style={{ fontFamily: 'monospace', fontSize: 12, color: '#e6eaef' }}>
                    Open = CE Open + PE Open · High = CE High + PE High · Low = CE Low + PE Low ·
                    Close = CE Close + PE Close
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Contract Inspector Slide-Over Drawer */}
      {drawerContract && (
        <div
          className="ol-drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerContract(null);
          }}
        >
          <div className="ol-drawer" role="dialog" aria-label="Contract chart inspector">
            <div className="ol-drawer-head">
              <span className={`ol-inst ${drawerContract.type.toLowerCase()}`}>
                {underlying} {expiry} {drawerContract.strike} {drawerContract.type}
              </span>
              <span style={{ color: '#8691a0', fontSize: 12 }}>{timeframe}</span>
              <button
                type="button"
                className="ol-ico"
                style={{ marginLeft: 'auto' }}
                onClick={() => setDrawerContract(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <dl className="ol-drawer-facts">
              <div>
                <dt>Candles</dt>
                <dd>{drawerContract.candles.length}</dd>
              </div>
              <div>
                <dt>Latest close</dt>
                <dd>
                  {drawerContract.candles.length
                    ? drawerContract.candles[drawerContract.candles.length - 1].close.toFixed(2)
                    : '—'}
                </dd>
              </div>
            </dl>

            <div style={{ padding: 12, overflow: 'hidden' }}>
              {drawerContract.loading ? (
                <div
                  style={{
                    height: 360,
                    display: 'grid',
                    placeItems: 'center',
                    color: '#8691a0',
                  }}
                >
                  Loading candles…
                </div>
              ) : (
                <OptionsChartSuite
                  candles={drawerContract.candles}
                  height={380}
                  showHeader={false}
                  chartStyle={chartStyle}
                />
              )}
            </div>

            <div className="ol-drawer-foot">
              <span className="ol-tag ok">Exact timestamp OHLC</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="ol-btn primary"
                  onClick={() => {
                    if (drawerContract.type === 'CE') setCeStrike(drawerContract.strike);
                    else setPeStrike(drawerContract.strike);
                    setDrawerContract(null);
                    setView('studio');
                  }}
                >
                  Use as {drawerContract.type} leg in studio
                </button>
                <button
                  type="button"
                  className="ol-btn"
                  onClick={() => setDrawerContract(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
