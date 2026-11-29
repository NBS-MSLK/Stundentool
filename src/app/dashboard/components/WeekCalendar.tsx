'use client';
import { useState } from 'react';

type Booking = { id: string; suggestionId: string; userId: string; userName: string; machineTitle: string; startTime: string; endTime: string; note: string | null; status: string };

const DAY_NAMES = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function startOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

export default function WeekCalendar({ bookings, machineColors = {} }: { bookings: Booking[]; machineColors?: Record<string, string> }) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const weekEnd = new Date(weekStart); weekEnd.setDate(weekEnd.getDate() + 7);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const weekBookings = bookings.filter(b => { const t = new Date(b.startTime); return t >= weekStart && t < weekEnd; });

  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(weekStart); day.setDate(day.getDate() + i);
    const dayStart = day.getTime(); const dayEnd = dayStart + 86400000;
    return { day, bookings: weekBookings.filter(b => { const t = new Date(b.startTime).getTime(); return t >= dayStart && t < dayEnd; }).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()) };
  });

  return <div className="week-calendar">
    <div className="week-calendar-head">
      <span className="maker-eyebrow">Kalender</span>
      <div className="week-calendar-nav">
        <button type="button" className="week-nav-btn" aria-label="Vorherige Woche" onClick={() => setWeekStart(new Date(weekStart.getTime() - 7 * 86400000))}>‹</button>
        <span className="week-label">KW {getWeekNumber(weekStart)} · {weekStart.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}. – {new Date(weekStart.getTime() + 6 * 86400000).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}</span>
        <button type="button" className="week-nav-btn" aria-label="Nächste Woche" onClick={() => setWeekStart(new Date(weekStart.getTime() + 7 * 86400000))}>›</button>
        <button type="button" className="week-nav-btn week-today-btn" onClick={() => setWeekStart(startOfWeek(new Date()))}>Heute</button>
      </div>
    </div>
    {weekBookings.length === 0 && <p className="week-empty">Diese Woche ist frei.</p>}
    <div className="week-grid">
      {days.map(({ day, bookings: dayBookings }, i) => {
        const isToday = day.getTime() === today.getTime();
        return <div key={day.getTime()} className={`week-day${isToday ? ' is-today' : ''}`}>
          <div className="week-day-head"><strong>{DAY_NAMES[i]}</strong><span>{day.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}.</span></div>
          <div className="week-day-slots">
            {dayBookings.length === 0 && <span className="week-free">frei</span>}
            {dayBookings.map(b => <div key={b.id} className="week-slot" style={{ '--machine-color': machineColors[b.suggestionId] || '#6b7280' } as React.CSSProperties}>
              <span className="week-slot-time">{formatTime(b.startTime)}–{formatTime(b.endTime)}</span>
              <span className="week-slot-machine">{b.machineTitle}</span>
              <span className="week-slot-user">{b.userName}</span>
            </div>)}
          </div>
        </div>;
      })}
    </div>
  </div>;
}

function getWeekNumber(date: Date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}
