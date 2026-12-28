import { NextResponse } from 'next/server';
import {
  getAvailableDates,
  getAvailableExpiries,
  getAvailableStrikes,
  getAvailableTimeframes,
  getAvailableUnderlyings,
  getTotalOptionCandles,
} from '@/lib/options/db';
import { isExternalApiConfigured } from '@/lib/options/provider';
import {
  getSupabaseOptionsSummary,
  getSupabaseTotalOptionCandles,
  isSupabaseOptionsConfigured,
} from '@/lib/options/supabase-db';
import {
  getUpstoxExpiriesAndDates,
  isUpstoxOnDemandConfigured,
} from '@/lib/options/upstox-on-demand';
import type { OptionsMetaResponse, Timeframe } from '@/lib/options/types';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedUnderlying = (searchParams.get('underlying') || 'NIFTY').toUpperCase();
    const requestedExpiry = searchParams.get('expiry') || '';
    const requestedTimeframe = (searchParams.get('timeframe') || '5m') as Timeframe;
    const expiryOnly = searchParams.get('expiryOnly') === 'true';

    if (isSupabaseOptionsConfigured()) {
      try {
        const [totalCandles, summary] = await Promise.all([
          getSupabaseTotalOptionCandles(),
          getSupabaseOptionsSummary(requestedUnderlying, requestedTimeframe),
        ]);

        if (summary.dates.length > 0) {
          const dates = expiryOnly ? summary.expiryDates : summary.dates;
          const expiries = summary.expiryDates;
          const selectedExpiry =
            requestedExpiry && expiries.includes(requestedExpiry)
              ? requestedExpiry
              : expiries[expiries.length - 1] || null;

          return NextResponse.json({
            success: true,
            providerMode: 'external-api',
            dataSource: 'supabase',
            externalApiConfigured: true,
            totalCandles,
            underlyings: ['NIFTY'],
            selectedUnderlying: requestedUnderlying,
            expiries,
            selectedExpiry,
            timeframes: ['5m'] as Timeframe[],
            selectedTimeframe: requestedTimeframe,
            relativeStrikes: summary.relativeStrikes,
            strikes: [],
            dates,
            expiryDates: summary.expiryDates,
          });
        }
      } catch {
        // Supabase is unhealthy / recovering — fall through seamlessly to Upstox live metadata!
      }
    }

    if (isUpstoxOnDemandConfigured()) {
      const { expiries, dates } = await getUpstoxExpiriesAndDates();
      const selectedExpiry =
        requestedExpiry && expiries.includes(requestedExpiry)
          ? requestedExpiry
          : expiries[expiries.length - 1] || null;

      return NextResponse.json({
        success: true,
        providerMode: 'external-api',
        dataSource: 'supabase', // keeps Exact/ATM UI mode active seamlessly
        externalApiConfigured: true,
        totalCandles: dates.length * 75,
        underlyings: ['NIFTY'],
        selectedUnderlying: requestedUnderlying,
        expiries,
        selectedExpiry,
        timeframes: ['5m'] as Timeframe[],
        selectedTimeframe: requestedTimeframe,
        relativeStrikes: [
          'ATM-10','ATM-9','ATM-8','ATM-7','ATM-6','ATM-5','ATM-4','ATM-3','ATM-2','ATM-1',
          'ATM',
          'ATM+1','ATM+2','ATM+3','ATM+4','ATM+5','ATM+6','ATM+7','ATM+8','ATM+9','ATM+10',
        ],
        strikes: [],
        dates: expiryOnly ? expiries : dates,
        expiryDates: expiries,
      });
    }

    // Fallback to local SQLite if Supabase is not configured
    const totalCandles = getTotalOptionCandles();
    const underlyings = getAvailableUnderlyings();
    const selectedUnderlying =
      requestedUnderlying && underlyings.includes(requestedUnderlying)
        ? requestedUnderlying
        : underlyings[0] || 'NIFTY';

    const expiries = totalCandles > 0 ? getAvailableExpiries(selectedUnderlying) : [];
    const selectedExpiry =
      requestedExpiry && expiries.includes(requestedExpiry)
        ? requestedExpiry
        : expiries[0] || null;

    const timeframes =
      selectedExpiry ? getAvailableTimeframes(selectedUnderlying, selectedExpiry) : [];
    const selectedTimeframe: Timeframe =
      requestedTimeframe && timeframes.includes(requestedTimeframe)
        ? requestedTimeframe
        : timeframes.includes('5m')
          ? '5m'
          : timeframes[0] || '5m';

    const strikes =
      selectedExpiry
        ? getAvailableStrikes(selectedUnderlying, selectedExpiry, selectedTimeframe)
        : [];
    const dates =
      selectedExpiry
        ? getAvailableDates(selectedUnderlying, selectedExpiry, selectedTimeframe)
        : [];

    const externalApiConfigured = isExternalApiConfigured();
    const payload: OptionsMetaResponse = {
      success: true,
      providerMode: externalApiConfigured ? 'external-api' : 'mock',
      externalApiConfigured,
      totalCandles,
      underlyings: underlyings.length > 0 ? underlyings : ['NIFTY'],
      selectedUnderlying,
      expiries,
      selectedExpiry,
      timeframes: timeframes.length > 0 ? timeframes : ['5m'],
      selectedTimeframe,
      strikes,
      dates,
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load options metadata';
    console.error('GET /api/options/meta error:', err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
