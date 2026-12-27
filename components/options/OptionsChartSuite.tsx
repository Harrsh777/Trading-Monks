'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type LogicalRange,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { Maximize2, Minus, Plus } from 'lucide-react';
import {
  calculateADX,
  calculateBollingerBands,
  calculateCCI,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSupertrend,
  calculateVWAP,
} from '@/lib/options/indicators';
import { calculateCustomFormula } from '@/lib/options/custom-formula';
import type {
  ADXIndicatorConfig,
  CCIIndicatorConfig,
  CombinedOHLCBar,
  CustomFormulaIndicatorConfig,
  IndicatorConfig,
  MACDIndicatorConfig,
  OHLCBar,
  RSIIndicatorConfig,
} from '@/lib/options/types';

interface OptionsChartSuiteProps {
  title?: string;
  subtitle?: string;
  candles: OHLCBar[] | CombinedOHLCBar[];
  indicators?: IndicatorConfig[];
  height?: number;
  compact?: boolean;
  showVolume?: boolean;
  showHeader?: boolean;
  accentColor?: string;
  chartStyle?: 'candles' | 'line';
  externalHoveredTime?: number | null;
  onHoverTime?: (time: number | null) => void;
}

function formatISTDateTime(unixSec: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(unixSec * 1000));
  } catch {
    return new Date(unixSec * 1000).toISOString().slice(11, 16);
  }
}

function formatISTAxisTime(unixSec: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(unixSec * 1000));
  } catch {
    return '';
  }
}

/**
 * Exact OptionsLab chart tokens:
 * Chrome is neutral slate (#14181e, #272f39, #8691a0) with ivory crosshair badges (#ece8df).
 * Data carries refined hue: up #52b69c, down #dc7472.
 */
function buildChartOptions(width: number, height: number, showTimeScale: boolean) {
  return {
    width,
    height,
    layout: {
      background: { type: ColorType.Solid, color: '#14181e' },
      textColor: '#8691a0',
      fontSize: 11,
      fontFamily: 'var(--font-geist-sans), "Geist", system-ui, -apple-system, sans-serif',
    },
    grid: {
      vertLines: { color: '#1e242d' },
      horzLines: { color: '#1e242d' },
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: {
        color: '#8a96a4',
        width: 1 as const,
        style: LineStyle.Dashed,
        labelBackgroundColor: '#ece8df',
      },
      horzLine: {
        color: '#8a96a4',
        width: 1 as const,
        style: LineStyle.Dashed,
        labelBackgroundColor: '#ece8df',
      },
    },
    rightPriceScale: {
      borderColor: '#272f39',
      scaleMargins: { top: 0.1, bottom: 0.08 },
    },
    timeScale: {
      visible: showTimeScale,
      borderColor: '#272f39',
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 6,
      minBarSpacing: 1.5,
      tickMarkFormatter: (time: Time) => {
        if (typeof time === 'number') return formatISTAxisTime(time);
        return '';
      },
    },
    localization: {
      timeFormatter: (time: Time) => {
        if (typeof time === 'number') return formatISTDateTime(time);
        return String(time);
      },
    },
    handleScroll: {
      mouseWheel: true,
      pressedMouseMove: true,
      horzTouchDrag: true,
      vertTouchDrag: false,
    },
    handleScale: {
      axisPressedMouseMove: true,
      mouseWheel: true,
      pinch: true,
    },
  };
}

function isCombinedBar(bar: OHLCBar | CombinedOHLCBar): bar is CombinedOHLCBar {
  return 'ceClose' in bar && 'peClose' in bar;
}

export default function OptionsChartSuite({
  title,
  subtitle,
  candles,
  indicators = [],
  height = 420,
  compact = false,
  showVolume = true,
  showHeader = true,
  chartStyle = 'candles',
  externalHoveredTime,
  onHoverTime,
}: OptionsChartSuiteProps) {
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const mainChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const overlaySeriesRef = useRef<ISeriesApi<SeriesType>[]>([]);

  const oscRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const oscChartsRef = useRef<Record<string, IChartApi>>({});
  const isSyncingRef = useRef(false);

  const [localHoveredTime, setLocalHoveredTime] = useState<number | null>(null);
  const hoveredTime = externalHoveredTime !== undefined ? externalHoveredTime : localHoveredTime;
  const onHoverTimeRef = useRef(onHoverTime);
  useEffect(() => {
    onHoverTimeRef.current = onHoverTime;
  }, [onHoverTime]);
  const setHoveredTime = (t: number | null) => {
    if (onHoverTimeRef.current) onHoverTimeRef.current(t);
    else setLocalHoveredTime(t);
  };

  const visibleIndicators = useMemo(
    () => indicators.filter((ind) => ind.visible),
    [indicators]
  );

  const overlayIndicators = useMemo(
    () =>
      visibleIndicators.filter(
        (i) =>
          i.type === 'EMA' ||
          i.type === 'SUPERTREND' ||
          i.type === 'BB' ||
          i.type === 'VWAP' ||
          (i.type === 'CUSTOM' && i.params.placement === 'overlay')
      ),
    [visibleIndicators]
  );

  const oscillatorIndicators = useMemo(
    () =>
      visibleIndicators.filter(
        (
          i
        ): i is
          | RSIIndicatorConfig
          | CCIIndicatorConfig
          | MACDIndicatorConfig
          | ADXIndicatorConfig
          | CustomFormulaIndicatorConfig =>
          i.type === 'RSI' ||
          i.type === 'CCI' ||
          i.type === 'MACD' ||
          i.type === 'ADX' ||
          (i.type === 'CUSTOM' && i.params.placement === 'panel')
      ),
    [visibleIndicators]
  );

  const barByTime = useMemo(() => {
    const map = new Map<number, OHLCBar | CombinedOHLCBar>();
    for (const c of candles) map.set(c.timestamp, c);
    return map;
  }, [candles]);

  const computedOverlays = useMemo(() => {
    const entries: {
      config: IndicatorConfig;
      legend: { id: string; label: string; color: string; valueByTime: Map<number, string> };
      ema?: ReturnType<typeof calculateEMA>;
      bb?: ReturnType<typeof calculateBollingerBands>;
      st?: ReturnType<typeof calculateSupertrend>;
      line?: ReturnType<typeof calculateEMA>;
    }[] = [];

    if (candles.length === 0) return entries;

    for (const ind of overlayIndicators) {
      if (ind.type === 'EMA') {
        const data = calculateEMA(candles, ind.params.period, ind.params.source);
        const valueByTime = new Map<number, string>();
        for (const p of data) valueByTime.set(p.time, p.value.toFixed(2));
        entries.push({
          config: ind,
          ema: data,
          legend: {
            id: ind.id,
            label: ind.label || `EMA ${ind.params.period}`,
            color: ind.params.color,
            valueByTime,
          },
        });
      } else if (ind.type === 'BB') {
        const data = calculateBollingerBands(
          candles,
          ind.params.period,
          ind.params.multiplier,
          ind.params.source
        );
        const valueByTime = new Map<number, string>();
        for (let i = 0; i < data.middle.length; i++) {
          const ts = data.middle[i].time;
          valueByTime.set(
            ts,
            `${data.upper[i].value.toFixed(1)} · ${data.middle[i].value.toFixed(1)} · ${data.lower[i].value.toFixed(1)}`
          );
        }
        entries.push({
          config: ind,
          bb: data,
          legend: {
            id: ind.id,
            label: ind.label || `BB ${ind.params.period}, ${ind.params.multiplier}`,
            color: ind.params.middleColor,
            valueByTime,
          },
        });
      } else if (ind.type === 'SUPERTREND') {
        const data = calculateSupertrend(
          candles,
          ind.params.atrPeriod,
          ind.params.multiplier,
          ind.params.source
        );
        const valueByTime = new Map<number, string>();
        for (const p of data) {
          valueByTime.set(p.time, `${p.value.toFixed(2)} ${p.direction === -1 ? '▲' : '▼'}`);
        }
        entries.push({
          config: ind,
          st: data,
          legend: {
            id: ind.id,
            label: ind.label || `Supertrend ${ind.params.atrPeriod}, ${ind.params.multiplier}`,
            color: ind.params.upColor,
            valueByTime,
          },
        });
      } else if (ind.type === 'VWAP') {
        const data = calculateVWAP(candles, ind.params.source);
        const valueByTime = new Map<number, string>();
        for (const p of data) valueByTime.set(p.time, p.value.toFixed(2));
        entries.push({
          config: ind,
          line: data,
          legend: {
            id: ind.id,
            label: ind.label || 'VWAP',
            color: ind.params.color,
            valueByTime,
          },
        });
      } else if (ind.type === 'CUSTOM' && ind.params.placement === 'overlay') {
        const { points, error } = calculateCustomFormula(candles, ind.params.formula);
        const valueByTime = new Map<number, string>();
        if (error) {
          for (const c of candles) valueByTime.set(c.timestamp, 'ERR');
        } else {
          for (const p of points) valueByTime.set(p.time, p.value.toFixed(2));
        }
        entries.push({
          config: ind,
          line: points,
          legend: {
            id: ind.id,
            label: ind.params.name || 'Custom',
            color: ind.params.color,
            valueByTime,
          },
        });
      }
    }

    return entries;
  }, [candles, overlayIndicators]);

  const computedOscillators = useMemo(() => {
    return oscillatorIndicators.map((ind) => {
      if (ind.type === 'RSI') {
        const data = calculateRSI(candles, ind.params.period, ind.params.source);
        const valueByTime = new Map<number, string>();
        for (const p of data) valueByTime.set(p.time, p.value.toFixed(2));
        return {
          config: ind,
          data,
          valueByTime,
          label: ind.label || `RSI ${ind.params.period}`,
        };
      } else if (ind.type === 'CCI') {
        const data = calculateCCI(
          candles,
          ind.params.period,
          ind.params.source,
          ind.params.constant
        );
        const valueByTime = new Map<number, string>();
        for (const p of data) valueByTime.set(p.time, p.value.toFixed(2));
        return {
          config: ind,
          data,
          valueByTime,
          label: ind.label || `CCI ${ind.params.period}`,
        };
      } else if (ind.type === 'MACD') {
        const res = calculateMACD(
          candles,
          ind.params.fastPeriod,
          ind.params.slowPeriod,
          ind.params.signalPeriod,
          ind.params.source
        );
        const valueByTime = new Map<number, string>();
        for (const p of res.macd) valueByTime.set(p.time, p.value.toFixed(2));
        return {
          config: ind,
          data: res.macd,
          macd: res,
          valueByTime,
          label: `MACD ${ind.params.fastPeriod},${ind.params.slowPeriod},${ind.params.signalPeriod}`,
        };
      } else if (ind.type === 'ADX') {
        const res = calculateADX(candles, ind.params.period);
        const valueByTime = new Map<number, string>();
        for (const p of res.adx) valueByTime.set(p.time, p.value.toFixed(2));
        return {
          config: ind,
          data: res.adx,
          adx: res,
          valueByTime,
          label: `ADX ${ind.params.period}`,
        };
      } else {
        const { points, error } = calculateCustomFormula(candles, ind.params.formula);
        const valueByTime = new Map<number, string>();
        if (error) {
          for (const c of candles) valueByTime.set(c.timestamp, 'ERR');
        } else {
          for (const p of points) valueByTime.set(p.time, p.value.toFixed(2));
        }
        return {
          config: ind,
          data: points,
          valueByTime,
          label: ind.params.name || 'Custom',
        };
      }
    });
  }, [candles, oscillatorIndicators]);

  const activeBar = useMemo(() => {
    if (candles.length === 0) return null;
    if (hoveredTime !== null) {
      return barByTime.get(hoveredTime) ?? candles[candles.length - 1];
    }
    return candles[candles.length - 1];
  }, [candles, hoveredTime, barByTime]);

  // Sync visual crosshair line when hovering another linked chart (Combined <-> CE <-> PE)
  useEffect(() => {
    const chart = mainChartRef.current;
    const series = candleSeriesRef.current;
    if (!chart || !series || externalHoveredTime === undefined) return;
    if (externalHoveredTime === null) {
      try {
        chart.clearCrosshairPosition();
      } catch {
        // ignore
      }
      return;
    }
    const bar = barByTime.get(externalHoveredTime);
    if (!bar) return;
    try {
      chart.setCrosshairPosition(bar.close, externalHoveredTime as UTCTimestamp, series);
    } catch {
      // ignore if outside visible range
    }
  }, [externalHoveredTime, barByTime]);

  const syncLogicalRange = (sourceChart: IChartApi, range: LogicalRange | null) => {
    if (!range || isSyncingRef.current) return;
    isSyncingRef.current = true;
    try {
      const allCharts: IChartApi[] = [];
      if (mainChartRef.current) allCharts.push(mainChartRef.current);
      for (const ch of Object.values(oscChartsRef.current)) allCharts.push(ch);
      for (const target of allCharts) {
        if (target !== sourceChart) {
          target.timeScale().setVisibleLogicalRange(range);
        }
      }
    } finally {
      isSyncingRef.current = false;
    }
  };

  useEffect(() => {
    if (!mainContainerRef.current) return;
    const container = mainContainerRef.current;
    const width = Math.max(container.clientWidth || 640, 200);

    const chart = createChart(
      container,
      buildChartOptions(width, height, oscillatorIndicators.length === 0)
    );
    mainChartRef.current = chart;

    const mainSeries =
      chartStyle === 'line'
        ? chart.addSeries(LineSeries, {
            color: '#d6b574',
            lineWidth: 2,
            priceLineVisible: true,
            lastValueVisible: true,
          })
        : chart.addSeries(CandlestickSeries, {
            upColor: '#52b69c',
            downColor: '#dc7472',
            borderVisible: false,
            wickUpColor: '#52b69c',
            wickDownColor: '#dc7472',
          });
    candleSeriesRef.current = mainSeries;

    if (showVolume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.85, bottom: 0 },
        visible: false,
      });
      volumeSeriesRef.current = volSeries;
    }

    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      syncLogicalRange(chart, range);
    });

    chart.subscribeCrosshairMove((param) => {
      if (typeof param.time === 'number') {
        setHoveredTime(param.time);
      } else {
        setHoveredTime(null);
      }
    });

    let lastWidth = Math.floor(container.clientWidth);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 100 && mainChartRef.current) {
          mainChartRef.current.applyOptions({ width: w });
          for (const ch of Object.values(oscChartsRef.current)) {
            ch.applyOptions({ width: w });
          }
          if (lastWidth <= 100) {
            mainChartRef.current.timeScale().fitContent();
          }
          lastWidth = w;
        }
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      overlaySeriesRef.current = [];
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      mainChartRef.current = null;
      chart.remove();
    };
  }, [height, showVolume, chartStyle]);

  useEffect(() => {
    if (!mainChartRef.current) return;
    mainChartRef.current.applyOptions({
      timeScale: { visible: oscillatorIndicators.length === 0 },
    });
  }, [oscillatorIndicators.length]);

  useEffect(() => {
    const chart = mainChartRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!chart || !candleSeries) return;

    for (const s of overlaySeriesRef.current) {
      try {
        chart.removeSeries(s);
      } catch {
        // ignore detached series
      }
    }
    overlaySeriesRef.current = [];

    if (candles.length === 0) {
      candleSeries.setData([]);
      volumeSeriesRef.current?.setData([]);
      return;
    }

    // Guarantee strictly ascending unique timestamps for lightweight-charts
    // (prevents blank canvas if any source returns duplicate/out-of-order bars).
    const dedupMap = new Map<number, OHLCBar | CombinedOHLCBar>();
    for (const c of candles) {
      if (Number.isFinite(c.timestamp)) dedupMap.set(c.timestamp, c);
    }
    const cleanCandles = Array.from(dedupMap.values()).sort((a, b) => a.timestamp - b.timestamp);

    if (chartStyle === 'line') {
      candleSeries.setData(
        cleanCandles.map((c) => ({
          time: c.timestamp as UTCTimestamp,
          value: c.close,
        }))
      );
    } else {
      candleSeries.setData(
        cleanCandles.map((c) => ({
          time: c.timestamp as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    }

    if (volumeSeriesRef.current) {
      volumeSeriesRef.current.setData(
        cleanCandles.map((c) => ({
          time: c.timestamp as UTCTimestamp,
          value: c.volume ?? 0,
          color:
            c.close >= c.open
              ? 'rgba(82, 182, 156, 0.2)'
              : 'rgba(220, 116, 114, 0.2)',
        }))
      );
    }

    const added: ISeriesApi<SeriesType>[] = [];
    for (const entry of computedOverlays) {
      const ind = entry.config;
      if (ind.type === 'EMA' && entry.ema) {
        const s = chart.addSeries(LineSeries, {
          color: ind.params.color,
          lineWidth: Math.min(4, Math.max(1, Math.round(ind.params.lineWidth))) as 1 | 2 | 3 | 4,
          priceLineVisible: false,
          lastValueVisible: true,
        });
        s.setData(entry.ema.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        added.push(s);
      } else if (ind.type === 'BB' && entry.bb) {
        const lw = Math.min(4, Math.max(1, Math.round(ind.params.lineWidth))) as 1 | 2 | 3 | 4;
        if (ind.params.showUpper) {
          const upper = chart.addSeries(LineSeries, {
            color: ind.params.upperColor,
            lineWidth: lw,
            priceLineVisible: false,
            lastValueVisible: false,
          });
          upper.setData(entry.bb.upper.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
          added.push(upper);
        }
        if (ind.params.showMiddle) {
          const mid = chart.addSeries(LineSeries, {
            color: ind.params.middleColor,
            lineWidth: lw,
            lineStyle: LineStyle.Dashed,
            priceLineVisible: false,
            lastValueVisible: false,
          });
          mid.setData(entry.bb.middle.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
          added.push(mid);
        }
        if (ind.params.showLower) {
          const lower = chart.addSeries(LineSeries, {
            color: ind.params.lowerColor,
            lineWidth: lw,
            priceLineVisible: false,
            lastValueVisible: false,
          });
          lower.setData(entry.bb.lower.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
          added.push(lower);
        }
      } else if (ind.type === 'SUPERTREND' && entry.st && entry.st.length > 0) {
        const lw = Math.min(4, Math.max(1, Math.round(ind.params.lineWidth))) as 1 | 2 | 3 | 4;
        const upData: LineData<Time>[] = [];
        const downData: LineData<Time>[] = [];

        for (let i = 0; i < entry.st.length; i++) {
          const pt = entry.st[i];
          const t = pt.time as UTCTimestamp;
          if (pt.direction === -1) {
            upData.push({ time: t, value: pt.value });
            downData.push({ time: t } as LineData<Time>);
          } else {
            downData.push({ time: t, value: pt.value });
            upData.push({ time: t } as LineData<Time>);
          }
        }

        const upSeries = chart.addSeries(LineSeries, {
          color: ind.params.upColor,
          lineWidth: lw,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: true,
        });
        upSeries.setData(upData);

        const downSeries = chart.addSeries(LineSeries, {
          color: ind.params.downColor,
          lineWidth: lw,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: true,
        });
        downSeries.setData(downData);

        added.push(upSeries, downSeries);
      } else if ((ind.type === 'VWAP' || ind.type === 'CUSTOM') && entry.line) {
        const lw = Math.min(4, Math.max(1, Math.round(ind.params.lineWidth))) as 1 | 2 | 3 | 4;
        const s = chart.addSeries(LineSeries, {
          color: ind.params.color,
          lineWidth: lw,
          priceLineVisible: false,
          lastValueVisible: true,
        });
        s.setData(entry.line.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        added.push(s);
      }
    }

    overlaySeriesRef.current = added;
    chart.timeScale().fitContent();

    const rafId = requestAnimationFrame(() => {
      const container = mainContainerRef.current;
      const activeChart = mainChartRef.current;
      if (!container || !activeChart) return;
      const w = Math.floor(container.clientWidth);
      if (w > 100) {
        activeChart.applyOptions({ width: w, height });
        for (const ch of Object.values(oscChartsRef.current)) {
          ch.applyOptions({ width: w });
        }
      }
      activeChart.priceScale('right').applyOptions({ autoScale: true });
      activeChart.timeScale().fitContent();
    });

    return () => cancelAnimationFrame(rafId);
  }, [candles, computedOverlays, chartStyle, height]);

  useEffect(() => {
    const activeIds = new Set(computedOscillators.map((o) => o.config.id));
    for (const [id, ch] of Object.entries(oscChartsRef.current)) {
      if (!activeIds.has(id)) {
        ch.remove();
        delete oscChartsRef.current[id];
      }
    }

    computedOscillators.forEach((osc, index) => {
      const el = oscRefs.current[osc.config.id];
      if (!el) return;
      const isLast = index === computedOscillators.length - 1;

      if (oscChartsRef.current[osc.config.id]) {
        oscChartsRef.current[osc.config.id].remove();
        delete oscChartsRef.current[osc.config.id];
      }

      const width = Math.max(el.clientWidth || mainContainerRef.current?.clientWidth || 640, 200);
      const oscChart = createChart(el, buildChartOptions(width, compact ? 92 : 124, isLast));
      oscChartsRef.current[osc.config.id] = oscChart;

      const ind = osc.config;
      const lw = Math.min(4, Math.max(1, Math.round(ind.params.lineWidth))) as 1 | 2 | 3 | 4;

      if (ind.type === 'MACD' && 'macd' in osc && osc.macd) {
        const hist = oscChart.addSeries(HistogramSeries, {
          priceLineVisible: false,
          lastValueVisible: false,
        });
        hist.setData(
          osc.macd.histogram.map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
            color: p.value >= 0 ? ind.params.histUpColor : ind.params.histDownColor,
          }))
        );
        const macdLine = oscChart.addSeries(LineSeries, {
          color: ind.params.macdColor,
          lineWidth: lw,
          priceLineVisible: false,
          lastValueVisible: true,
        });
        macdLine.setData(osc.macd.macd.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        const sigLine = oscChart.addSeries(LineSeries, {
          color: ind.params.signalColor,
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        sigLine.setData(osc.macd.signal.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        macdLine.createPriceLine({
          price: 0,
          color: 'rgba(134, 145, 160, 0.25)',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: false,
        });
        oscChart.timeScale().subscribeVisibleLogicalRangeChange((range) => syncLogicalRange(oscChart, range));
        oscChart.subscribeCrosshairMove((param) => setHoveredTime(typeof param.time === 'number' ? param.time : null));
        oscChart.timeScale().fitContent();
        return;
      }

      if (ind.type === 'ADX' && 'adx' in osc && osc.adx) {
        const adxLine = oscChart.addSeries(LineSeries, {
          color: ind.params.adxColor,
          lineWidth: lw,
          priceLineVisible: false,
          lastValueVisible: true,
        });
        adxLine.setData(osc.adx.adx.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        const plusLine = oscChart.addSeries(LineSeries, {
          color: ind.params.plusDiColor,
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        plusLine.setData(osc.adx.plusDI.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        const minusLine = oscChart.addSeries(LineSeries, {
          color: ind.params.minusDiColor,
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        minusLine.setData(osc.adx.minusDI.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        adxLine.createPriceLine({
          price: ind.params.threshold,
          color: 'rgba(214, 181, 116, 0.45)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: '',
        });
        oscChart.timeScale().subscribeVisibleLogicalRangeChange((range) => syncLogicalRange(oscChart, range));
        oscChart.subscribeCrosshairMove((param) => setHoveredTime(typeof param.time === 'number' ? param.time : null));
        oscChart.timeScale().fitContent();
        return;
      }

      const lineSeries = oscChart.addSeries(LineSeries, {
        color:
          ind.type === 'RSI' || ind.type === 'CCI' || ind.type === 'CUSTOM'
            ? ind.params.color
            : '#d6b574',
        lineWidth: lw,
        priceLineVisible: false,
        lastValueVisible: true,
      });

      if (ind.type === 'RSI') {
        lineSeries.createPriceLine({
          price: ind.params.overbought,
          color: ind.params.overboughtColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: '',
        });
        lineSeries.createPriceLine({
          price: 50,
          color: 'rgba(134, 145, 160, 0.25)',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: false,
        });
        lineSeries.createPriceLine({
          price: ind.params.oversold,
          color: ind.params.oversoldColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: '',
        });
      } else if (ind.type === 'CCI') {
        lineSeries.createPriceLine({
          price: ind.params.upperLevel,
          color: ind.params.levelColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: '',
        });
        lineSeries.createPriceLine({
          price: 0,
          color: 'rgba(134, 145, 160, 0.25)',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: false,
        });
        lineSeries.createPriceLine({
          price: ind.params.lowerLevel,
          color: ind.params.levelColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: '',
        });
      } else if (ind.type === 'CUSTOM') {
        if (ind.params.upperLevel != null && Number.isFinite(ind.params.upperLevel)) {
          lineSeries.createPriceLine({
            price: ind.params.upperLevel,
            color: ind.params.levelColor,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: '',
          });
        }
        if (ind.params.lowerLevel != null && Number.isFinite(ind.params.lowerLevel)) {
          lineSeries.createPriceLine({
            price: ind.params.lowerLevel,
            color: ind.params.levelColor,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: '',
          });
        }
      }

      if (osc.data.length > 0) {
        lineSeries.setData(
          osc.data.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        );
      }

      oscChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        syncLogicalRange(oscChart, range);
      });

      oscChart.subscribeCrosshairMove((param) => {
        if (typeof param.time === 'number') setHoveredTime(param.time);
      });

      const mainRange = mainChartRef.current?.timeScale().getVisibleLogicalRange();
      if (mainRange) {
        oscChart.timeScale().setVisibleLogicalRange(mainRange);
      } else {
        oscChart.timeScale().fitContent();
      }
    });

    return () => {
      for (const [id, ch] of Object.entries(oscChartsRef.current)) {
        ch.remove();
        delete oscChartsRef.current[id];
      }
    };
  }, [computedOscillators, compact]);

  const handleZoom = (direction: 'in' | 'out') => {
    const chart = mainChartRef.current;
    if (!chart) return;
    const range = chart.timeScale().getVisibleLogicalRange();
    if (!range) return;
    const span = range.to - range.from;
    const center = (range.from + range.to) / 2;
    const factor = direction === 'in' ? 0.72 : 1.38;
    const nextSpan = Math.max(8, span * factor);
    chart.timeScale().setVisibleLogicalRange({
      from: center - nextSpan / 2,
      to: center + nextSpan / 2,
    });
  };

  const handleFit = () => {
    mainChartRef.current?.timeScale().fitContent();
    for (const ch of Object.values(oscChartsRef.current)) {
      ch.timeScale().fitContent();
    }
  };

  const isUp = activeBar ? activeBar.close >= activeBar.open : true;
  const chg = activeBar ? activeBar.close - activeBar.open : 0;

  return (
    <div style={{ background: '#14181e', position: 'relative', width: '100%' }}>
      {showHeader && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '0 10px 0 16px',
            height: 40,
            borderBottom: '1px solid #272f39',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
            {title && (
              <span style={{ fontSize: 13, fontWeight: 600, color: '#e6eaef' }}>
                {title}
              </span>
            )}
            {subtitle && (
              <span style={{ fontSize: 12, color: '#8691a0' }}>{subtitle}</span>
            )}
          </div>

          <div className="ol-tools">
            <button
              type="button"
              className="ol-ico"
              onClick={() => handleZoom('out')}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus size={15} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              className="ol-ico"
              onClick={() => handleZoom('in')}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus size={15} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              className="ol-ico"
              onClick={handleFit}
              title="Fit all candles"
              aria-label="Fit all candles"
            >
              <Maximize2 size={14} strokeWidth={1.6} />
            </button>
          </div>
        </div>
      )}

      {/* Main Chart Container with Overlaid TradingView-style OHLC Legend */}
      <div style={{ position: 'relative', width: '100%' }}>
        {activeBar && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: 12,
              right: 84,
              zIndex: 5,
              pointerEvents: 'none',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '2px 12px',
              fontSize: 12,
              lineHeight: '18px',
            }}
          >
            <span style={{ color: '#aeb7c2', background: 'rgba(20,24,30,0.82)', padding: '0 3px', borderRadius: 2 }}>
              {formatISTDateTime(activeBar.timestamp)}
            </span>
            {(['open', 'high', 'low', 'close'] as const).map((k) => (
              <span
                key={k}
                style={{
                  background: 'rgba(20,24,30,0.82)',
                  padding: '0 2px',
                  borderRadius: 2,
                }}
              >
                <span style={{ color: '#8691a0', marginRight: 4 }}>{k[0].toUpperCase()}</span>
                <span style={{ color: isUp ? '#52b69c' : '#dc7472' }}>
                  {activeBar[k].toFixed(2)}
                </span>
              </span>
            ))}
            {!compact && (
              <span
                style={{
                  color: isUp ? '#52b69c' : '#dc7472',
                  background: 'rgba(20,24,30,0.82)',
                  padding: '0 2px',
                }}
              >
                {chg >= 0 ? '+' : '−'}
                {Math.abs(chg).toFixed(2)}
              </span>
            )}
            {!compact && isCombinedBar(activeBar) && (
              <span
                style={{
                  color: '#8691a0',
                  background: 'rgba(20,24,30,0.82)',
                  padding: '0 2px',
                }}
              >
                CE <span style={{ color: '#7ea9e6' }}>{activeBar.ceClose.toFixed(2)}</span> + PE{' '}
                <span style={{ color: '#c99ade' }}>{activeBar.peClose.toFixed(2)}</span>
              </span>
            )}

            {computedOverlays.length > 0 && <span style={{ flexBasis: '100%', height: 0 }} />}

            {computedOverlays.map((entry) => {
              const val = entry.legend.valueByTime.get(activeBar.timestamp) ?? '—';
              return (
                <span
                  key={entry.legend.id}
                  style={{
                    background: 'rgba(20,24,30,0.82)',
                    padding: '0 3px',
                    borderRadius: 2,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <span style={{ color: '#aeb7c2' }}>{entry.legend.label}</span>
                  <span style={{ color: entry.legend.color }}>{val}</span>
                </span>
              );
            })}
          </div>
        )}

      <div style={{ position: 'relative', width: '100%', height }}>
        {candles.length === 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#8691a0',
              fontSize: 13,
              background: '#14181e',
            }}
          >
            No candles available for this selection.
          </div>
        )}
        <div
          ref={mainContainerRef}
          style={{
            width: '100%',
            height,
            visibility: candles.length === 0 ? 'hidden' : 'visible',
          }}
        />
      </div>
      </div>

      {/* Synchronized Oscillator Sub-Panels (RSI & CCI) */}
      {computedOscillators.map((osc) => {
        const val = activeBar ? osc.valueByTime.get(activeBar.timestamp) ?? '—' : '—';
        return (
          <div
            key={osc.config.id}
            style={{
              borderTop: '1px solid #272f39',
              background: '#14181e',
              position: 'relative',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 6,
                left: 12,
                zIndex: 5,
                pointerEvents: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                background: 'rgba(20,24,30,0.82)',
                padding: '0 4px',
                borderRadius: 2,
              }}
            >
              <span style={{ color: '#aeb7c2' }}>{osc.label}</span>
              <span
                style={{
                  color:
                    osc.config.type === 'MACD'
                      ? osc.config.params.macdColor
                      : osc.config.type === 'ADX'
                        ? osc.config.params.adxColor
                        : osc.config.params.color,
                }}
              >
                {val}
              </span>
              <span style={{ color: '#8691a0', fontSize: 11 }}>
                {osc.config.type === 'RSI'
                  ? `(${osc.config.params.oversold} / ${osc.config.params.overbought})`
                  : osc.config.type === 'CCI'
                    ? `(${osc.config.params.lowerLevel} / +${osc.config.params.upperLevel})`
                    : osc.config.type === 'ADX'
                      ? `(min ${osc.config.params.threshold})`
                      : osc.config.type === 'MACD'
                        ? '(hist · sig)'
                        : '(custom)'}
              </span>
            </div>
            <div
              ref={(el) => {
                oscRefs.current[osc.config.id] = el;
              }}
              style={{ width: '100%', height: compact ? 92 : 124 }}
            />
          </div>
        );
      })}
    </div>
  );
}
