export type OptionType = 'CE' | 'PE';

export type Timeframe = '1m' | '5m' | '15m';

export type PriceSource = 'close' | 'open' | 'high' | 'low' | 'hl2' | 'hlc3' | 'ohlc4';

export interface OptionCandle {
  underlying: string;
  expiryDate: string; // YYYY-MM-DD
  strikePrice: number;
  optionType: OptionType;
  timeframe: Timeframe;
  /** Unix epoch timestamp in SECONDS (exact interval start, UTC-aligned for lightweight-charts) */
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  oi?: number;
}

export interface OHLCBar {
  /** Unix epoch seconds */
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CombinedOHLCBar extends OHLCBar {
  ceOpen: number;
  ceHigh: number;
  ceLow: number;
  ceClose: number;
  ceVolume: number;
  peOpen: number;
  peHigh: number;
  peLow: number;
  peClose: number;
  peVolume: number;
}

export interface SyncReport {
  ceTotal: number;
  peTotal: number;
  matchedCount: number;
  ceOnlyCount: number;
  peOnlyCount: number;
  /** Up to 100 sample dropped timestamps for inspection */
  ceOnlyTimestamps: number[];
  peOnlyTimestamps: number[];
  syncRatio: number; // 0..100 percentage
}

export interface CombinedSeriesResult {
  candles: CombinedOHLCBar[];
  syncReport: SyncReport;
}

export type IndicatorType = 'EMA' | 'SUPERTREND' | 'BB' | 'RSI' | 'CCI';

export type IndicatorTarget = 'comb' | 'ce' | 'pe';

export interface EMAIndicatorConfig {
  id: string;
  type: 'EMA';
  visible: boolean;
  label?: string;
  targets?: IndicatorTarget[];
  params: {
    period: number;
    source: PriceSource;
    color: string;
    lineWidth: number;
  };
}

export interface SupertrendIndicatorConfig {
  id: string;
  type: 'SUPERTREND';
  visible: boolean;
  label?: string;
  targets?: IndicatorTarget[];
  params: {
    atrPeriod: number;
    multiplier: number;
    source: PriceSource;
    upColor: string;
    downColor: string;
    lineWidth: number;
  };
}

export interface BollingerBandsIndicatorConfig {
  id: string;
  type: 'BB';
  visible: boolean;
  label?: string;
  targets?: IndicatorTarget[];
  params: {
    period: number;
    multiplier: number;
    source: PriceSource;
    middleColor: string;
    upperColor: string;
    lowerColor: string;
    showUpper: boolean;
    showMiddle: boolean;
    showLower: boolean;
    lineWidth: number;
  };
}

export interface RSIIndicatorConfig {
  id: string;
  type: 'RSI';
  visible: boolean;
  label?: string;
  targets?: IndicatorTarget[];
  params: {
    period: number;
    source: PriceSource;
    overbought: number;
    oversold: number;
    color: string;
    overboughtColor: string;
    oversoldColor: string;
    lineWidth: number;
  };
}

export interface CCIIndicatorConfig {
  id: string;
  type: 'CCI';
  visible: boolean;
  label?: string;
  targets?: IndicatorTarget[];
  params: {
    period: number;
    source: PriceSource;
    upperLevel: number;
    lowerLevel: number;
    constant: number;
    color: string;
    levelColor: string;
    lineWidth: number;
  };
}

export type IndicatorConfig =
  | EMAIndicatorConfig
  | SupertrendIndicatorConfig
  | BollingerBandsIndicatorConfig
  | RSIIndicatorConfig
  | CCIIndicatorConfig;

export interface OptionsMetaResponse {
  success: boolean;
  providerMode: 'mock' | 'external-api';
  dataSource?: 'supabase' | 'sqlite';
  externalApiConfigured: boolean;
  totalCandles: number;
  underlyings: string[];
  selectedUnderlying: string;
  expiries: string[];
  selectedExpiry: string | null;
  timeframes: Timeframe[];
  selectedTimeframe: Timeframe;
  strikes: number[];
  relativeStrikes?: string[];
  dates: string[]; // YYYY-MM-DD in IST
  expiryDates?: string[];
  error?: string;
}

export interface OptionsCombinedResponse {
  success: boolean;
  dataSource?: 'supabase' | 'sqlite';
  underlying: string;
  expiryDate: string;
  ceStrike: number;
  peStrike: number;
  ceRelativeStrike?: string | null;
  peRelativeStrike?: string | null;
  spotLatest?: number | null;
  ceIvLatest?: number | null;
  peIvLatest?: number | null;
  timeframe: Timeframe;
  date: string | null;
  combined: CombinedOHLCBar[];
  ceCandles: OHLCBar[];
  peCandles: OHLCBar[];
  syncReport: SyncReport;
  error?: string;
}
