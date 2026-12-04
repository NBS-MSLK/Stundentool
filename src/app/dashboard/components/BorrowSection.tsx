'use client';
import { useEffect, useState } from 'react';
import WeekCalendar from './WeekCalendar';
import { isUVCategory, memberRatePerHour } from '@/lib/rates';

type Machine = { id: string; title: string; imageUrl: string | null; inventoryNumber: number | null; categoryName: string | null; locationName: string | null; locked?: boolean };
type Booking = { id: string; suggestionId: string; userId: string; userName: string; machineTitle: string; inventoryNumber: number | null; startTime: string; endTime: string; note: string | null; status: string };

function formatRange(startTime: string, endTime: string) {
  const start = new Date(startTime); const end = new Date(endTime);
  const fmt = (d: Date) => d.toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return `${fmt(start)} – ${fmt(end)}`;
}

const MACHINE_COLORS: Record<string, string> = {
  '3D-Drucker': '#2a9d8f',
  'Resin 3D-Drucker': '#7b5ea7',
  'Große CNC-Maschine': '#e07a2f',
  'Kleine CNC-Maschine': '#3a86ff',
  'Handgeführte CNC': '#e93270',
  'Lasercutter': '#d64550',
  'UV-Drucker': '#38a169',
};
const CATEGORY_LABELS: Record<string, string> = {
  '3D-Drucker': '3D-Drucker',
  'Resin 3D-Drucker': 'Resin-Drucker',
  'Große CNC-Maschine': 'große CNC',
  'Kleine CNC-Maschine': 'Desktop CNC',
  'Handgeführte CNC': 'Handgeführte CNC',
  'Lasercutter': 'Laser',
  'EufyMake e1 UV Drucker': 'UV-Drucker',
};
function machineColor(categoryName: string | null) {
  return (categoryName && MACHINE_COLORS[categoryName]) || '#6b7280';
}
function machineLabel(categoryName: string | null) {
  return (categoryName && CATEGORY_LABELS[categoryName]) || categoryName || '';
}
function priceLabel(categoryName: string | null) {
  if (isUVCategory(categoryName)) return 'Tinte: 10 ml = 5 €';
  const rate = memberRatePerHour(categoryName);
  return rate > 0 ? `${rate} €/Std.` : '';
}

export default function BorrowSection({ user }: { user: { id: string; name: string; role: string } }) {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [myActiveCount, setMyActiveCount] = useState(0);
  const [maxActive, setMaxActive] = useState(2);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState({ suggestionId: '', date: '', start: '', end: '', note: '' });

  async function load() {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/bookings', { cache: 'no-store' });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Buchungsdaten konnten nicht geladen werden.');
      const data = await response.json();
      setMachines(data.machines || []); setBookings(data.bookings || []);
      setMyActiveCount(data.myActiveCount || 0); setMaxActive(data.maxActive || 2);
      if (!form.suggestionId && data.machines?.length) setForm(f => ({ ...f, suggestionId: (data.machines.find((m: any) => !m.locked) || data.machines[0]).id }));
    } catch (err: any) {
      setError(err.message || 'Fehler beim Laden.');
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(''); setSuccess('');
    if (!form.suggestionId || !form.date || !form.start || !form.end) { setError('Bitte Gerät, Datum und Uhrzeiten auswählen.'); return; }
    const start = new Date(`${form.date}T${form.start}`);
    const end = new Date(`${form.date}T${form.end}`);
    if (!(end > start)) { setError('Die Endzeit muss nach der Startzeit liegen.'); return; }
    setSaving(true);
    try {
      const response = await fetch('/api/bookings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suggestionId: form.suggestionId, startTime: start.toISOString(), endTime: end.toISOString(), note: form.note || undefined }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Buchung fehlgeschlagen.');
      setSuccess('Buchung angelegt – das Gerät ist jetzt reserviert.');
      setForm(f => ({ ...f, date: '', start: '', end: '', note: '' }));
      await load();
    } catch (err: any) { setError(err.message || 'Buchung fehlgeschlagen.'); }
    finally { setSaving(false); }
  }

  async function cancelBooking(id: string) {
    setError(''); setSuccess('');
    try {
      const response = await fetch('/api/bookings', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Stornierung fehlgeschlagen.');
      setSuccess('Buchung storniert.');
      await load();
    } catch (err: any) { setError(err.message || 'Stornierung fehlgeschlagen.'); }
  }

  const myBookings = bookings.filter(b => b.userId === user.id);

  function machineImage(machine: Machine, variant: 'full' | 'small') {
    if (machine.imageUrl && !failedImages[machine.id]) {
      if (variant === 'full') return <img src={machine.imageUrl} alt={machine.title} className="borrow-thumb borrow-thumb-full" loading="lazy" onError={() => setFailedImages(prev => ({ ...prev, [machine.id]: true }))} />;
      return <img src={machine.imageUrl} alt={machine.title} className="borrow-thumb" style={{ width: '48px', height: '48px' }} loading="lazy" onError={() => setFailedImages(prev => ({ ...prev, [machine.id]: true }))} />;
    }
    if (variant === 'full') return <span className="borrow-thumb borrow-thumb-fallback borrow-thumb-full">⚙</span>;
    return <span className="borrow-thumb borrow-thumb-fallback" style={{ width: '48px', height: '48px' }}>⚙</span>;
  }

  return <section className="maker-borrow">
    <div className="glass-card">
      <span className="maker-eyebrow">Buchung anlegen</span>
      <h2>Gerät reservieren</h2>
      <p className="borrow-hint">Max. 2 Wochen im Voraus buchen. Du kannst maximal {maxActive} Zeiten gleichzeitig haben – aktuell {myActiveCount}.</p>
      {error && <p className="borrow-error" role="alert">{error}</p>}
      {success && <p className="borrow-success">{success}</p>}
      <form onSubmit={submit} className="borrow-form">
        <fieldset className="borrow-field borrow-machine-picker">
          <legend>Gerät</legend>
          <div className="borrow-machine-grid" role="radiogroup" aria-label="Gerät wählen">
            {machines.map(machine => <button
              key={machine.id}
              type="button"
              role="radio"
              aria-checked={form.suggestionId === machine.id}
              className={`borrow-machine-card${form.suggestionId === machine.id ? ' is-selected' : ''}${machine.locked ? ' is-locked' : ''}`}
              style={{ '--machine-color': machineColor(machine.categoryName) } as React.CSSProperties}
              aria-disabled={machine.locked}
              onClick={() => { if (machine.locked) return; setForm(f => ({ ...f, suggestionId: machine.id })); setError(''); setSuccess(''); }}
            >
              {machineImage(machine, 'full')}
              <span className="borrow-machine-cat">{machineLabel(machine.categoryName)}</span>
              <span className="borrow-machine-name"><span className="machine-dot" aria-hidden="true" />{machine.title}</span>
              {machine.inventoryNumber != null && <span className="borrow-machine-inv">INV-{String(machine.inventoryNumber).padStart(4, '0')}</span>}
              <span className="borrow-machine-price">{priceLabel(machine.categoryName)}</span>
              {machine.locked && <span className="borrow-machine-lock">🔒 Verriegelt</span>}
              {machine.locked && <span className="borrow-machine-tooltip" role="tooltip">Frage deine Einweisung in diese Maschine an <span className="borrow-machine-tooltip-badge">in Arbeit</span></span>}
            </button>)}
          </div>
        </fieldset>
        <div className="borrow-datetime-row">
          <label className="borrow-field">Datum
            <input type="date" value={form.date} onChange={event => setForm(f => ({ ...f, date: event.target.value }))} min={new Date().toISOString().slice(0, 10)} required />
          </label>
          <label className="borrow-field">Von
            <input type="time" value={form.start} onChange={event => setForm(f => ({ ...f, start: event.target.value }))} required />
          </label>
          <label className="borrow-field">Bis
            <input type="time" value={form.end} onChange={event => setForm(f => ({ ...f, end: event.target.value }))} required />
          </label>
        </div>
        <label className="borrow-field borrow-note">Notiz (optional)
          <input type="text" value={form.note} onChange={event => setForm(f => ({ ...f, note: event.target.value }))} maxLength={500} placeholder="z.B. 3D-Druck: Gehäuse für …" />
        </label>
        <button type="submit" className="btn-primary" disabled={saving || myActiveCount >= maxActive || loading || !machines.length}>{saving ? 'Speichern …' : 'Jetzt buchen'}</button>
      </form>
      {myActiveCount >= maxActive && <p className="borrow-hint">Du hast bereits {maxActive} aktive Buchungen. Storniere eine, bevor du eine neue anlegst.</p>}
    </div>

    <div className="glass-card">
      <WeekCalendar bookings={bookings} machineColors={Object.fromEntries(machines.map(m => [m.id, machineColor(m.categoryName)]))} />
    </div>

    <div className="glass-card">
      <span className="maker-eyebrow">Meine Buchungen</span>
      <h2>{myBookings.length ? `${myBookings.length} aktive Buchung${myBookings.length === 1 ? '' : 'en'}` : 'Keine aktiven Buchungen'}</h2>
      {myBookings.length === 0 && <p className="borrow-hint">Keine Buchungen – lege oben eine neue an.</p>}
      <div className="borrow-list">
        {myBookings.map(booking => <div key={booking.id} className="borrow-item">
          <div className="borrow-item-main"><strong>{booking.machineTitle}</strong><span>{formatRange(booking.startTime, booking.endTime)}</span>{booking.note && <em>{booking.note}</em>}</div>
          <button type="button" className="btn-danger btn-compact" onClick={() => cancelBooking(booking.id)}>Stornieren</button>
        </div>)}
      </div>
    </div>

    <div className="glass-card">
      <span className="maker-eyebrow">Verfügbarkeit</span>
      <h2>Geräte & Buchungen</h2>
      {loading ? <p className="borrow-hint">Lade …</p> : <div className="borrow-list">
        {machines.map(machine => {
          const machineBookings = bookings.filter(b => b.suggestionId === machine.id);
          return <div key={machine.id} className="borrow-item" style={{ '--machine-color': machineColor(machine.categoryName) } as React.CSSProperties}>
            <div className="borrow-item-main borrow-machine-line">
              {machineImage(machine, 'small')}
              <div><strong><span className="machine-dot" aria-hidden="true" />{machine.title}</strong><span>{machineLabel(machine.categoryName)}{machine.locationName ? ` · ${machine.locationName}` : ''}</span></div>
            </div>
            {machineBookings.length ? <div className="borrow-booked">{machineBookings.map(b => <span key={b.id}>{b.userName}: {formatRange(b.startTime, b.endTime)}</span>)}</div> : <span className="borrow-free">Frei</span>}
          </div>;
        })}
      </div>}
    </div>
  </section>;
}
