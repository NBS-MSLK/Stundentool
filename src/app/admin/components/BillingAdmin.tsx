'use client';
import { useState, useEffect, useCallback } from 'react';

type PastEntry = {
  id: string;
  suggestionId: string;
  userId: string;
  userName: string;
  machineTitle: string;
  isUV: boolean;
  minutes: number;
  cost: number;
  status: string;
  billedAt: string | null;
  actualEndTime: string | null;
  inkMl: number | null;
  note: string | null;
  startTime: string;
  endTime: string;
};

const toLocalInputValue = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function BillingAdmin({ user }: { user: any }) {
  const [entries, setEntries] = useState<PastEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editActualEnd, setEditActualEnd] = useState('');
  const [editInkMl, setEditInkMl] = useState('');
  const [editNote, setEditNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/bookings/past', { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Laden fehlgeschlagen.');
      setEntries(data.entries || []);
    } catch (err: any) {
      setError(err.message || 'Fehler beim Laden.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const byUser = new Map<string, { name: string; total: number; unbilled: number; unbilledCount: number }>();
  for (const e of entries) {
    if (e.status === 'CANCELLED') continue;
    const cur = byUser.get(e.userId) || { name: e.userName, total: 0, unbilled: 0, unbilledCount: 0 };
    cur.total += e.cost;
    if (!e.billedAt) { cur.unbilled += e.cost; cur.unbilledCount += 1; }
    byUser.set(e.userId, cur);
  }
  const rows = [...byUser.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name, 'de-DE'));
  const grandTotal = rows.reduce((s, [, r]) => s + r.total, 0);
  const grandUnbilled = rows.reduce((s, [, r]) => s + r.unbilled, 0);

  const fmtEuro = (n: number) => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  const fmtDate = (iso: string) => new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  async function markBilled(userId: string) {
    setBusyId(userId); setError(''); setNotice('');
    try {
      const response = await fetch('/api/bookings/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Abrechnung fehlgeschlagen.');
      setNotice(`${data.userName}: ${data.updated} Buchung(en) als abgerechnet markiert.`);
      await load();
    } catch (err: any) { setError(err.message || 'Abrechnung fehlgeschlagen.'); }
    finally { setBusyId(null); }
  }

  async function toggleBilled(entry: PastEntry) {
    setBusyId(entry.id); setError(''); setNotice('');
    try {
      const response = await fetch('/api/bookings/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId: entry.id, billed: !entry.billedAt }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Abrechnung fehlgeschlagen.');
      setNotice(entry.billedAt ? 'Buchung wieder offen.' : 'Buchung als abgerechnet markiert.');
      await load();
    } catch (err: any) { setError(err.message || 'Abrechnung fehlgeschlagen.'); }
    finally { setBusyId(null); }
  }

  function startEdit(entry: PastEntry) {
    setEditingId(entry.id);
    setEditActualEnd(toLocalInputValue(entry.actualEndTime || entry.endTime));
    setEditInkMl(entry.inkMl != null ? String(entry.inkMl) : '');
    setEditNote(entry.note || '');
    setError(''); setNotice('');
  }

  async function saveEdit(entry: PastEntry) {
    setBusyId(entry.id); setError(''); setNotice('');
    try {
      const body: any = {};
      if (editActualEnd) body.actualEndTime = new Date(editActualEnd).toISOString();
      if (entry.isUV) body.inkMl = editInkMl === '' ? null : Number(editInkMl);
      body.note = editNote.trim() || null;
      const response = await fetch(`/api/bookings/${entry.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Speichern fehlgeschlagen.');
      setNotice('Buchung aktualisiert.');
      setEditingId(null);
      await load();
    } catch (err: any) { setError(err.message || 'Speichern fehlgeschlagen.'); }
    finally { setBusyId(null); }
  }

  async function deleteEntry(entry: PastEntry) {
    if (!confirm(`Buchung „${entry.machineTitle}" (${entry.userName}, ${fmtDate(entry.startTime)}) wirklich löschen?`)) return;
    setBusyId(entry.id); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/bookings/${entry.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Löschen fehlgeschlagen.');
      setNotice('Buchung gelöscht.');
      await load();
    } catch (err: any) { setError(err.message || 'Löschen fehlgeschlagen.'); }
    finally { setBusyId(null); }
  }

  if (!user) return null;

  return (
    <div className="glass-card" style={{ overflowX: 'auto' }}>
      <h2 style={{ marginTop: 0 }}>Abrechnung nach Mitglied</h2>
      <p className="borrow-hint">
        Vergangene Buchungen je Mitglied – einzeln als abgerechnet markieren (nach der SEPA-Abbuchung).
      </p>
      {loading ? (
        <p className="borrow-hint">Lade …</p>
      ) : (
        <>
          <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                <th style={{ padding: '0.75rem 1rem' }}>Mitglied</th>
                <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Gesamt</th>
                <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Offen</th>
                <th style={{ padding: '0.75rem 1rem' }}></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([userId, r]) => (
                <tr key={userId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>{r.name}</td>
                  <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>{fmtEuro(r.total)}</td>
                  <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 700 }}>{r.unbilledCount > 0 ? fmtEuro(r.unbilled) : <em style={{ fontWeight: 400, color: 'var(--text-secondary)' }}>abgerechnet</em>}</td>
                  <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ whiteSpace: 'nowrap' }}
                      disabled={busyId === userId || r.unbilledCount === 0}
                      onClick={() => markBilled(userId)}
                    >
                      {busyId === userId ? 'Markiere …' : `Als abgerechnet markieren (${r.unbilledCount})`}
                    </button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={4} style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Noch keine vergangenen Buchungen.</td></tr>
              )}
            </tbody>
          </table>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1rem', paddingTop: '1rem', borderTop: '2px solid var(--border-color)' }}>
            <strong>Gesamt</strong>
            <strong>{fmtEuro(grandTotal)}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
            <span>Offen zur SEPA-Abrechnung</span>
            <span>{fmtEuro(grandUnbilled)}</span>
          </div>
        </>
      )}

      {/* Einzelbuchungen: Admin kann alles ändern oder löschen */}
      <h2 style={{ marginTop: '2rem', marginBottom: '0.5rem' }}>Einzelbuchungen</h2>
      <p className="borrow-hint">
        Admin: jede Buchung einzeln bearbeiten (Endzeit, Tinte, Notiz), als abgerechnet markieren/wieder offen setzen oder löschen.
      </p>

      {loading ? null : entries.length === 0 ? (
        <p className="borrow-hint">Keine vergangenen Buchungen.</p>
      ) : (
        <div className="past-list">
          {entries.map(entry => {
            const cancelled = entry.status === 'CANCELLED';
            const isEditing = editingId === entry.id;
            return (
              <div key={entry.id} className="past-entry">
                <div className="past-entry-head">
                  <div className="past-entry-title">
                    <span className="past-machine">{entry.machineTitle}</span>
                    <span className="past-user">{entry.userName}</span>
                  </div>
                  <div className="past-entry-cost">
                    {cancelled ? <em>storniert</em> : fmtEuro(entry.cost)}
                  </div>
                </div>
                <div className="past-entry-meta">
                  {fmtDate(entry.startTime)} · {entry.minutes} Min · {entry.billedAt ? 'abgerechnet' : 'offen'}
                  {entry.isUV && entry.inkMl != null ? ` · ${entry.inkMl} ml Tinte` : ''}
                  {entry.note ? ` · ${entry.note}` : ''}
                </div>

                {isEditing ? (
                  <div className="past-edit">
                    <label>
                      Tatsächliche Endzeit
                      <input type="datetime-local" className="input-field" value={editActualEnd} onChange={e => setEditActualEnd(e.target.value)} />
                    </label>
                    {entry.isUV && (
                      <label>
                        Tinte (ml)
                        <input type="number" min="0" step="0.5" className="input-field" value={editInkMl} onChange={e => setEditInkMl(e.target.value)} />
                      </label>
                    )}
                    <label>
                      Notiz
                      <input type="text" className="input-field" maxLength={500} value={editNote} onChange={e => setEditNote(e.target.value)} />
                    </label>
                    <div className="past-edit-actions">
                      <button type="button" className="btn-primary" disabled={busyId === entry.id} onClick={() => saveEdit(entry)}>
                        {busyId === entry.id ? 'Speichern …' : 'Speichern'}
                      </button>
                      <button type="button" className="btn-secondary" disabled={busyId === entry.id} onClick={() => setEditingId(null)}>Abbrechen</button>
                    </div>
                  </div>
                ) : (
                  <div className="past-edit-actions">
                    {!cancelled && (
                      <button type="button" className="btn-secondary" disabled={busyId === entry.id} onClick={() => startEdit(entry)}>Bearbeiten</button>
                    )}
                    {!cancelled && (
                      <button type="button" className="btn-secondary" disabled={busyId === entry.id} onClick={() => toggleBilled(entry)}>
                        {entry.billedAt ? 'Wieder offen' : 'Abrechnen'}
                      </button>
                    )}
                    <button type="button" className="btn-danger" disabled={busyId === entry.id} onClick={() => deleteEntry(entry)}>Löschen</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="borrow-error" role="alert">{error}</p>}
      {notice && <p className="borrow-success">{notice}</p>}
    </div>
  );
}
