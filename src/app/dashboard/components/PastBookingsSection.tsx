'use client';
import { useCallback, useEffect, useState } from 'react';

type PastEntry = {
  id: string; suggestionId: string; userId: string; userName: string;
  machineTitle: string; imageUrl: string | null; categoryName: string | null; isUV: boolean;
  startTime: string; endTime: string; actualEndTime: string | null;
  minutes: number; cost: number; inkMl: number | null; note: string | null;
  status: string; editCount: number; billedAt: string | null; createdAt: string;
};

function fmtDateTime(iso: string | null) {
  if (!iso) return '–';
  const d = new Date(iso);
  return d.toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function fmtEuro(n: number) {
  return n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}

export default function PastBookingsSection({ user }: { user: { id: string; name: string; role: string } }) {
  const [entries, setEntries] = useState<PastEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [unbilledCount, setUnbilledCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ actualEndTime: '', inkMl: '', note: '' });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const isAdmin = user.role === 'ADMIN';

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/bookings/past', { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Vergangene Buchungen konnten nicht geladen werden.');
      setEntries(data.entries || []); setTotal(data.total || 0); setUnbilledCount(data.unbilledCount || 0);
    } catch (err: any) {
      setError(err.message || 'Fehler beim Laden.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  function openEdit(e: PastEntry) {
    setError(''); setNotice(''); setEditingId(e.id);
    const iso = e.actualEndTime || e.endTime;
    const d = new Date(iso);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setEditForm({ actualEndTime: local, inkMl: e.inkMl != null ? String(e.inkMl) : '', note: e.note || '' });
  }

  async function saveEdit(e: PastEntry) {
    setSavingId(e.id); setError('');
    try {
      const body: any = {};
      if (editForm.actualEndTime) body.actualEndTime = new Date(editForm.actualEndTime).toISOString();
      if (e.isUV) body.inkMl = editForm.inkMl.trim() ? Number(editForm.inkMl) : null;
      if (editForm.note.trim()) body.note = editForm.note.trim();
      const response = await fetch(`/api/bookings/${e.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Speichern fehlgeschlagen.');
      setNotice('Buchung korrigiert.');
      setEditingId(null);
      await load();
    } catch (err: any) { setError(err.message || 'Speichern fehlgeschlagen.'); }
    finally { setSavingId(null); }
  }

  async function resetAll() {
    setResetting(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/bookings/reset', { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Abrechnung fehlgeschlagen.');
      setNotice(`${data.updated} Buchung(en) als abgerechnet markiert.`);
      await load();
    } catch (err: any) { setError(err.message || 'Abrechnung fehlgeschlagen.'); }
    finally { setResetting(false); }
  }

  const editable = (e: PastEntry) => e.status !== 'CANCELLED' && (isAdmin || (e.userId === user.id && e.editCount < 1));

  return (
    <section className="maker-borrow">
      <div className="glass-card">
        <span className="maker-eyebrow">Abrechnung</span>
        <h2>Vergangene Buchungen</h2>
        <p className="borrow-hint">
          {isAdmin ? 'Alle vergangen gebuchten Zeiten.' : 'Deine vergangenen Buchungen – hier sieht man, was in der Abrechnung landet.'}
          {unbilledCount > 0 && isAdmin ? ` ${unbilledCount} unabgerechnet.` : ''}
        </p>

        {loading ? <p className="borrow-hint">Lade …</p> : (
          <>
            <div className="past-total-row">
              <div>
                <span className="past-total-label">Gesamtsumme</span>
                <strong className="past-total-value">{fmtEuro(total)}</strong>
              </div>
              {isAdmin && (
                <button type="button" className="borrow-cancel" onClick={resetAll} disabled={resetting || unbilledCount === 0}>
                  {resetting ? 'Markiere …' : 'Alle als abgerechnet markieren'}
                </button>
              )}
            </div>

            {error && <p className="borrow-error" role="alert">{error}</p>}
            {notice && <p className="borrow-success">{notice}</p>}

            {entries.length === 0 ? (
              <p className="borrow-hint">Noch keine vergangenen Buchungen.</p>
            ) : (
              <ul className="past-list">
                {entries.map(e => (
                  <li key={e.id} className="past-entry">
                    <div className="past-entry-head">
                      <div className="past-entry-title">
                        <span className="past-machine">{e.machineTitle}</span>
                        {isAdmin && <span className="past-user">{e.userName}</span>}
                      </div>
                      <div className="past-entry-cost">{e.status === 'CANCELLED' ? <em>storniert</em> : e.isUV && e.inkMl == null ? <em>Tinte fehlt</em> : fmtEuro(e.cost)}</div>
                    </div>
                    <div className="past-entry-meta">
                      {fmtDateTime(e.startTime)} → {fmtDateTime(e.actualEndTime || e.endTime)} · {e.minutes} Min
                      {e.isUV ? (e.inkMl != null ? ` · ${e.inkMl} ml Tinte` : ' · Tinte nicht gemeldet') : ''}
                      {e.status === 'CANCELLED' ? ' · storniert' : e.billedAt ? ` · abgerechnet ${new Date(e.billedAt).toLocaleDateString('de-DE')}` : ' · offen'}
                      {e.actualEndTime ? ' · korrigiert' : ''}
                    </div>
                    {editingId === e.id ? (
                      <div className="past-edit">
                        <label>
                          Tatsächliches Ende
                          <input type="datetime-local" value={editForm.actualEndTime} onChange={ev => setEditForm(f => ({ ...f, actualEndTime: ev.target.value }))} />
                        </label>
                        {e.isUV && (
                          <label>
                            Tinte (ml)
                            <input type="number" min="0" step="0.5" placeholder="z. B. 20" value={editForm.inkMl} onChange={ev => setEditForm(f => ({ ...f, inkMl: ev.target.value }))} />
                          </label>
                        )}
                        <label>
                          Notiz
                          <input type="text" maxLength={500} placeholder="optional" value={editForm.note} onChange={ev => setEditForm(f => ({ ...f, note: ev.target.value }))} />
                        </label>
                        <div className="past-edit-actions">
                          <button type="button" className="borrow-submit" onClick={() => saveEdit(e)} disabled={savingId === e.id}>
                            {savingId === e.id ? 'Speichere …' : 'Speichern'}
                          </button>
                          <button type="button" className="borrow-cancel" onClick={() => setEditingId(null)}>Abbrechen</button>
                        </div>
                      </div>
                    ) : (
                      editable(e) && (
                        <button type="button" className="past-edit-toggle" onClick={() => openEdit(e)}>
                          {isAdmin ? 'Bearbeiten' : e.editCount < 1 ? '1× korrigieren' : 'bearbeitet'}
                        </button>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
