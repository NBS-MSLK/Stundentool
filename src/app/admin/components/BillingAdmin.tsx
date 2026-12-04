'use client';
import { useState, useEffect, useCallback } from 'react';

type PastEntry = {
  id: string;
  userId: string;
  userName: string;
  machineTitle: string;
  cost: number;
  status: string;
  billedAt: string | null;
};

export default function BillingAdmin({ user }: { user: any }) {
  const [entries, setEntries] = useState<PastEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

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

  const fmtEuro = (n: number) => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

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
      {error && <p className="borrow-error" role="alert">{error}</p>}
      {notice && <p className="borrow-success">{notice}</p>}
    </div>
  );
}
