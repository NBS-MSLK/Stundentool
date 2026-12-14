'use client';
import {useEffect, useState} from 'react';
import s from '../vorstand.module.css';
import {api} from '../vorstand-shared';

type EventEntry = {id: string; title: string; date: string; time: string; category: string; location: string; description: string};

// Vorstandsbereich: hier stehen nur Vorstandstermine, keine anderen Terminarten.
const emptyForm = {title: '', date: '', time: '', category: 'VORSTAND', location: '', description: ''};

export default function EventsSection() {
 const [events, setEvents] = useState<EventEntry[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [busy, setBusy] = useState(false);
 const [showForm, setShowForm] = useState(false);
 const [editing, setEditing] = useState<EventEntry | null>(null);
 const [form, setForm] = useState(emptyForm);
 const today = new Date().toISOString().slice(0, 10);

 async function refresh() {
  const all = (await api('/api/events')).events;
  setEvents(all.filter((eventEntry: EventEntry) => eventEntry.category === 'VORSTAND'));
 }
 useEffect(() => {
  let active = true;
  refresh().catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, []);

 function openCreate() { setForm(emptyForm); setEditing(null); setShowForm(true); setError(''); setNotice(''); }
 function openEdit(eventEntry: EventEntry) {
  setForm({title: eventEntry.title, date: eventEntry.date, time: eventEntry.time, category: eventEntry.category, location: eventEntry.location, description: eventEntry.description});
  setEditing(eventEntry); setShowForm(true); setError(''); setNotice('');
 }
 async function save(submitEvent: React.FormEvent) {
  submitEvent.preventDefault();
  if (busy) return;
  setBusy(true); setError('');
  try {
   if (editing) await api('/api/events', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id: editing.id, ...form})});
   else await api('/api/events', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(form)});
   setShowForm(false); setEditing(null); setNotice(editing ? 'Termin gespeichert.' : 'Termin angelegt.');
   await refresh();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }
 async function remove(eventEntry: EventEntry) {
  if (!confirm(`„${eventEntry.title}" am ${eventEntry.date} löschen?`)) return;
  setBusy(true); setError('');
  try { await api('/api/events', {method: 'DELETE', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id: eventEntry.id})}); setNotice('Termin gelöscht.'); await refresh(); }
  catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 if (loading) return <p role="status">Lädt …</p>;
 return (
  <>
   {error && <p className={s.error} role="alert">{error}</p>}
   {notice && <p className={s.notice} role="status">{notice}</p>}
   <div className={s.btnRow} style={{marginBottom: 14}}>
    <button type="button" className={`${s.btn} ${s.btnPrimary}`} onClick={openCreate}>Neuer Vorstandstermin</button>
   </div>
   {showForm && (
    <form className={s.form} onSubmit={save}>
     <strong>{editing ? 'Vorstandstermin bearbeiten' : 'Neuer Vorstandstermin'}</strong>
     <label>Titel *<input value={form.title} maxLength={160} required onChange={e => setForm({...form, title: e.target.value})} /></label>
     <div className={s.formRow}>
      <label>Datum *<input type="date" value={form.date} required onChange={e => setForm({...form, date: e.target.value})} /></label>
      <label>Uhrzeit *<input type="time" value={form.time} required onChange={e => setForm({...form, time: e.target.value})} /></label>
     </div>
     <label>Ort<input value={form.location} maxLength={250} onChange={e => setForm({...form, location: e.target.value})} /></label>
     <label>Beschreibung<textarea rows={3} maxLength={5000} value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></label>
     <div className={s.btnRow}>
      <button type="submit" className={`${s.btn} ${s.btnPrimary}`} disabled={busy}>{editing ? 'Speichern' : 'Anlegen'}</button>
      <button type="button" className={`${s.btn} ${s.btnGhost}`} onClick={() => { setShowForm(false); setEditing(null); }}>Abbrechen</button>
     </div>
    </form>
   )}
   {events.length === 0 && !showForm ? <p className={s.muted}>Noch keine Vorstandstermine angelegt.</p> : (
    <div className={s.list}>
     {events.map(eventEntry => {
      const past = eventEntry.date < today;
      return (
       <div className={s.card} key={eventEntry.id} style={past ? {opacity: 0.62} : undefined}>
        <div className={s.cardHead}>
         <h3>{eventEntry.title}</h3>
        </div>
        <div className={s.meta}>
         <span><strong>{new Date(eventEntry.date + 'T00:00:00').toLocaleDateString('de-DE', {weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric'})}</strong> · {eventEntry.time} Uhr</span>
         {eventEntry.location && <span>Ort: <strong>{eventEntry.location}</strong></span>}
         {past && <span className={s.muted}>vorbei</span>}
        </div>
        {eventEntry.description && <p className={s.text}>{eventEntry.description}</p>}
        <div className={s.btnRow}>
         <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => openEdit(eventEntry)}>Bearbeiten</button>
         <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => remove(eventEntry)} disabled={busy}>Löschen</button>
        </div>
       </div>
      );
     })}
    </div>
   )}
  </>
 );
}