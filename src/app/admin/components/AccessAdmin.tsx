'use client';
import { useState, useEffect, useCallback } from 'react';

type Machine = { id: string; title: string; categoryName: string | null };
type Member = { id: string; name: string };
type AccessRow = { userId: string; suggestionId: string };

export default function AccessAdmin({ user }: { user: any }) {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [access, setAccess] = useState<AccessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/access', { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Laden fehlgeschlagen.');
      setMachines(data.machines || []);
      setMembers(data.members || []);
      setAccess(data.access || []);
    } catch (err: any) {
      setError(err.message || 'Fehler beim Laden.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const accessSet = new Set(access.map(a => `${a.userId}|${a.suggestionId}`));

  async function toggle(member: Member, machine: Machine) {
    const key = `${member.id}|${machine.id}`;
    const has = accessSet.has(key);
    setBusyKey(key); setError(''); setNotice('');
    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: member.id, suggestionId: machine.id, action: has ? 'revoke' : 'grant' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Änderung fehlgeschlagen.');
      setNotice(`${member.name} ↔ ${machine.title}: ${has ? 'Zugriff entzogen' : 'Zugriff freigeschaltet'}`);
      await load();
    } catch (err: any) { setError(err.message || 'Änderung fehlgeschlagen.'); }
    finally { setBusyKey(null); }
  }

  if (loading) return <p className="borrow-hint">Lade …</p>;

  return <div className="access-admin">
    <span className="maker-eyebrow">Zugriff</span>
    <h2>Maschinenzugriff</h2>
    <p className="borrow-hint">Nur Mitglieder mit freigeschalteter Maschine sehen sie als buchbar. Admins haben automatisch Zugriff auf alles.</p>
    {error && <p className="borrow-error" role="alert">{error}</p>}
    {notice && <p className="borrow-success">{notice}</p>}
    {!machines.length ? <p className="borrow-hint">Keine buchbaren Maschinen vorhanden.</p> : (
      <div className="access-matrix">
        <div className="access-matrix-head">
          <span>Maschine</span>
          {members.map(m => <span key={m.id} title={m.name}>{m.name}</span>)}
        </div>
        {machines.map(machine => (
          <div key={machine.id} className="access-matrix-row">
            <span className="access-machine"><strong>{machine.title}</strong>{machine.categoryName && <small>{machine.categoryName}</small>}</span>
            {members.map(member => {
              const key = `${member.id}|${machine.id}`;
              const has = accessSet.has(key);
              const busy = busyKey === key;
              return <button
                key={member.id}
                type="button"
                className={`access-toggle${has ? ' is-on' : ''}`}
                disabled={busy}
                aria-pressed={has}
                title={`${member.name} ↔ ${machine.title}`}
                onClick={() => toggle(member, machine)}
              >{busy ? '…' : (has ? '✓ frei' : '🔒')}</button>;
            })}
          </div>
        ))}
      </div>
    )}
  </div>;
}
