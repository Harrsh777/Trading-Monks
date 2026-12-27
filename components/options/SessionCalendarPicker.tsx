'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';

interface SessionCalendarPickerProps {
  value: string; // 'ALL' or 'YYYY-MM-DD'
  dates: string[]; // sorted available trading dates ('YYYY-MM-DD')
  expiryDates?: string[]; // sorted expiry dates ('YYYY-MM-DD')
  onChange: (nextDate: string) => void;
  allowAll?: boolean;
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export default function SessionCalendarPicker({
  value,
  dates,
  expiryDates = [],
  onChange,
  allowAll = true,
}: SessionCalendarPickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const availableSet = useMemo(() => new Set(dates), [dates]);
  const expirySet = useMemo(() => new Set(expiryDates), [expiryDates]);

  const years = useMemo(() => {
    const s = new Set<number>();
    for (const d of dates) {
      const y = Number(d.slice(0, 4));
      if (Number.isFinite(y)) s.add(y);
    }
    return Array.from(s).sort((a, b) => a - b);
  }, [dates]);

  const latestDate = dates[dates.length - 1] || '';

  const [viewMonth, setViewMonth] = useState<Date>(() => {
    if (value && value !== 'ALL') {
      try {
        return startOfMonth(parseISO(value));
      } catch {
        // fallback below
      }
    }
    if (latestDate) {
      try {
        return startOfMonth(parseISO(latestDate));
      } catch {
        // fallback below
      }
    }
    // Deterministic fallback for Next.js 16 prerender; synced to value/latestDate on mount.
    return startOfMonth(new Date(2026, 11, 1));
  });

  // Sync displayed month when value changes externally
  useEffect(() => {
    if (value && value !== 'ALL') {
      try {
        setViewMonth(startOfMonth(parseISO(value)));
      } catch {
        // ignore
      }
    }
  }, [value]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(viewMonth);
    const monthEnd = endOfMonth(viewMonth);
    const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: gridStart, end: gridEnd });
  }, [viewMonth]);

  const displayLabel = useMemo(() => {
    if (!value || value === 'ALL') return 'All sessions';
    try {
      return format(parseISO(value), 'dd MMM yyyy');
    } catch {
      return value;
    }
  }, [value]);

  const isSelectedExpiry = value !== 'ALL' && expirySet.has(value);

  const handleSelect = (d: string) => {
    onChange(d);
    setOpen(false);
  };

  return (
    <div ref={rootRef} style={{ position: 'relative', width: '100%' }}>
      <button
        type="button"
        className="ol-select"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          paddingRight: 8,
          cursor: 'pointer',
          borderColor: open ? 'rgba(214, 181, 116, 0.6)' : undefined,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, overflow: 'hidden', whiteSpace: 'nowrap' }}>
          <CalendarIcon size={12} style={{ color: '#d6b574', flexShrink: 0 }} />
          <span>{displayLabel}</span>
        </span>
        {isSelectedExpiry && (
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: '#d6b574',
              flexShrink: 0,
            }}
            title="Expiry day"
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Select trading session"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 80,
            width: 288,
            background: '#14181e',
            border: '1px solid #303946',
            borderRadius: 10,
            padding: 12,
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
          }}
        >
          {/* Header: Month / Year selectors + Prev/Next */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 10 }}>
            <button
              type="button"
              onClick={() => setViewMonth((m) => subMonths(m, 1))}
              style={{
                width: 26,
                height: 26,
                display: 'grid',
                placeItems: 'center',
                borderRadius: 6,
                border: '1px solid #2b3340',
                background: '#1a2029',
                color: '#cfd5de',
                cursor: 'pointer',
              }}
              aria-label="Previous month"
            >
              <ChevronLeft size={14} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <select
                value={viewMonth.getMonth()}
                onChange={(e) => {
                  const next = new Date(viewMonth);
                  next.setMonth(Number(e.target.value));
                  setViewMonth(startOfMonth(next));
                }}
                style={{
                  background: '#1a2029',
                  border: '1px solid #2b3340',
                  borderRadius: 6,
                  color: '#ece8df',
                  fontSize: 12,
                  padding: '3px 6px',
                  cursor: 'pointer',
                }}
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={i}>
                    {m.slice(0, 3)}
                  </option>
                ))}
              </select>

              <select
                value={viewMonth.getFullYear()}
                onChange={(e) => {
                  const next = new Date(viewMonth);
                  next.setFullYear(Number(e.target.value));
                  setViewMonth(startOfMonth(next));
                }}
                style={{
                  background: '#1a2029',
                  border: '1px solid #2b3340',
                  borderRadius: 6,
                  color: '#ece8df',
                  fontSize: 12,
                  padding: '3px 6px',
                  cursor: 'pointer',
                }}
              >
                {(years.length > 0 ? years : [viewMonth.getFullYear()]).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setViewMonth((m) => addMonths(m, 1))}
              style={{
                width: 26,
                height: 26,
                display: 'grid',
                placeItems: 'center',
                borderRadius: 6,
                border: '1px solid #2b3340',
                background: '#1a2029',
                color: '#cfd5de',
                cursor: 'pointer',
              }}
              aria-label="Next month"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Weekday row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                style={{
                  textAlign: 'center',
                  fontSize: 10,
                  fontWeight: 500,
                  color: '#737f8f',
                  padding: '2px 0',
                  textTransform: 'uppercase',
                }}
              >
                {w}
              </div>
            ))}
          </div>

          {/* Days grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
            {calendarDays.map((day) => {
              const iso = format(day, 'yyyy-MM-dd');
              const inMonth = isSameMonth(day, viewMonth);
              const isAvailable = availableSet.has(iso);
              const isSelected = value === iso;
              const isExpiry = expirySet.has(iso);

              return (
                <button
                  key={iso}
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => handleSelect(iso)}
                  title={
                    isExpiry
                      ? `${iso} · Weekly Expiry`
                      : isAvailable
                        ? iso
                        : `${iso} · Market closed`
                  }
                  style={{
                    position: 'relative',
                    height: 32,
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: isSelected ? 600 : isExpiry ? 600 : 400,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: isAvailable ? 'pointer' : 'not-allowed',
                    border: isSelected
                      ? '1px solid #d6b574'
                      : isExpiry && inMonth
                        ? '1px solid rgba(214, 181, 116, 0.35)'
                        : '1px solid transparent',
                    background: isSelected
                      ? 'rgba(214, 181, 116, 0.22)'
                      : isExpiry && inMonth
                        ? 'rgba(214, 181, 116, 0.08)'
                        : 'transparent',
                    color: isSelected
                      ? '#f1dca8'
                      : !inMonth
                        ? '#38414e'
                        : isAvailable
                          ? '#e6eaef'
                          : '#4a5564',
                    opacity: !inMonth && !isAvailable ? 0.5 : 1,
                    transition: 'background 0.12s',
                  }}
                >
                  <span>{format(day, 'd')}</span>
                  {isExpiry && inMonth && (
                    <span
                      style={{
                        position: 'absolute',
                        bottom: 3,
                        width: 4,
                        height: 4,
                        borderRadius: '50%',
                        background: '#d6b574',
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Legend & Quick actions */}
          <div
            style={{
              marginTop: 10,
              paddingTop: 8,
              borderTop: '1px solid #242c37',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              fontSize: 11,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#8691a0' }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#d6b574' }} />
              Expiry day
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              {allowAll && (
                <button
                  type="button"
                  onClick={() => handleSelect('ALL')}
                  style={{
                    fontSize: 11,
                    padding: '3px 7px',
                    borderRadius: 5,
                    border: '1px solid #2b3340',
                    background: value === 'ALL' ? 'rgba(214,181,116,0.18)' : '#1a2029',
                    color: value === 'ALL' ? '#f1dca8' : '#cfd5de',
                    cursor: 'pointer',
                  }}
                >
                  All
                </button>
              )}
              {latestDate && (
                <button
                  type="button"
                  onClick={() => handleSelect(latestDate)}
                  style={{
                    fontSize: 11,
                    padding: '3px 7px',
                    borderRadius: 5,
                    border: '1px solid #2b3340',
                    background: '#1a2029',
                    color: '#52b69c',
                    cursor: 'pointer',
                  }}
                >
                  Latest
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
