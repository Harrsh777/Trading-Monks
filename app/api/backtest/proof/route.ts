import { NextResponse } from 'next/server';

function getConfig() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY || '').trim();
  return url && key ? { url, key } : null;
}

export async function GET() {
  try {
    const cfg = getConfig();
    if (!cfg) {
      return NextResponse.json({ success: false, error: 'Supabase not configured' }, { status: 500 });
    }

    const res = await fetch(
      `${cfg.url}/rest/v1/tm_backtest_runs?select=*&order=created_at.desc,net_pnl.desc`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          Accept: 'application/json',
        },
        cache: 'no-store',
      }
    );

    if (!res.ok) {
      const body = await res.text();
      return NextResponse.json({ success: false, error: `Supabase ${res.status}: ${body.slice(0, 200)}` }, { status: 500 });
    }

    const runs = await res.json();
    return NextResponse.json({ success: true, runs });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load proof backtest runs';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
