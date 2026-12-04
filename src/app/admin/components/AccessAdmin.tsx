'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';

type Machine = { id: string; title: string; categoryName: string | null };
type Member = { id: string; name: string; role: string };
type AccessRow = { userId: string; suggestionId: string };

export default function AccessAdmin({ user }: { user: any }) {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [access, setAccess] = useState<AccessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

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

  useEffect(() => {
    if (!members.length) return;
    if (!selectedId || !members.some(m => m.id === selectedId)) setSelectedId(members[0].id);
  }, [members, selectedId]);

  const accessSet = useMemo(() => new Set(access.map(a => `${a.userId}|${a.suggestionId}`)), [access]);

  const grantedCount = useCallback((memberId: string) => access.filter(a => a.userId === memberId).length, [access]);

  const filteredMembers = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return members;
    return members.filter(m => m.name.toLowerCase().includes(q));
  }, [members, filter]);

  const selected = members.find(m => m.id === selectedId) ?? null;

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
      <div className="access-layout">
        <aside className="access-sidebar">
          <input
            type="text"
            className="access-search"
            placeholder="Mitglied suchen …"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            aria-label="Mitglied suchen"
          />
          <ul className="access-member-list">
            {filteredMembers.map(m => (
              <li key={m.id}>
                <button
                  type="button"
                  className={`access-member-btn${m.id === selectedId ? ' is-active' : ''}`}
                  onClick={() => { setSelectedId(m.id); setNotice(''); setError(''); }}
                  aria-pressed={m.id === selectedId}
                >
                  <span className="access-member-name">{m.name}</span>
                  {m.role === 'ADMIN' ? (
                    <span className="access-member-count">Admin</span>
                  ) : (
                    <span className="access-member-count">{grantedCount(m.id)}/{machines.length}</span>
                  )}
                </button>
              </li>
            ))}
            {!filteredMembers.length && <li className="access-empty">Kein Mitglied gefunden.</li>}
          </ul>
        </aside>
        <section className="access-panel">
          {selected ? (
            <>
              <div className="access-panel-head">
                <h3>{selected.name}</h3>
                <span className="access-panel-count">
                  {selected.role === 'ADMIN'
                    ? 'Admin — automatisch auf alle Maschinen'
                    : `${grantedCount(selected.id)} von ${machines.length} freigeschaltet`}
                </span>
              </div>
              <ul className="access-machine-list">
                {machines.map(machine => {
                  const key = `${selected.id}|${machine.id}`;
                  const has = accessSet.has(key);
                  const busy = busyKey === key;
                  const isAdmin = selected.role === 'ADMIN';
                  return (
                    <li key={machine.id} className="access-machine-row">
                      <span className="access-machine-info">
                        <strong>{machine.title}</strong>
                        {machine.categoryName && <small>{machine.categoryName}</small>}
                      </span>
                      <button
                        type="button"
                        className={`access-toggle${has || isAdmin ? ' is-on' : ''}`}
                        disabled={busy || isAdmin}
                        aria-pressed={has || isAdmin}
                        title={isAdmin ? `${selected.name} — Admin, automatisch Zugriff` : `${selected.name} ↔ ${machine.title}`}
                        onClick={isAdmin ? undefined : () => toggle(selected, machine)}
                      >{busy ? '…' : (isAdmin ? '✓ Automatisch' : (has ? '✓ Freigeschaltet' : '🔒 Gesperrt'))}</button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : <p className="borrow-hint">Wähle ein Mitglied.</p>}
        </section>
      </div>
    )}
  </div>;
}
