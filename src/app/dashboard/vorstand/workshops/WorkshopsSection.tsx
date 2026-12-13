'use client';
import {useEffect, useState} from 'react';
import s from '../vorstand.module.css';
import {api, formatEuro, formatDate} from '../vorstand-shared';
import {WORKSHOP_STATUSES, type WorkshopStatusValue} from '@/lib/vorstand-categories';

type WorkshopItem = {id: string; text: string; done: boolean};
type FundingRef = {id: string; title: string; status: string};
type Workshop = {id: string; title: string; description: string; status: string; dateProposed: string; dateConfirmed: string; location: string; leader: string; capacity: number | null; costEstimate: number | null; fundingProgramId: string | null; items: WorkshopItem[]; fundingProgram: FundingRef | null};

const statusEntries = Object.entries(WORKSHOP_STATUSES) as [WorkshopStatusValue, string][];
const emptyForm = {title: '', description: '', status: 'IDEA', dateProposed: '', dateConfirmed: '', location: '', leader: '', capacity: '', costEstimate: '', fundingProgramId: ''};

export default function WorkshopsSection() {
 const [workshops, setWorkshops] = useState<Workshop[]>([]);
 const [programs, setPrograms] = useState<FundingRef[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [busy, setBusy] = useState(false);
 const [showForm, setShowForm] = useState(false);
 const [editing, setEditing] = useState<Workshop | null>(null);
 const [form, setForm] = useState(emptyForm);
 const [itemDrafts, setItemDrafts] = useState<Record<string, string>>({});

 async function refresh() {
  const [workshopData, programData] = await Promise.all([api('/api/vorstand/workshops'), api('/api/vorstand/foerderprogramme')]);
  setWorkshops(workshopData.workshops);
  setPrograms(programData.programs.map((program: FundingRef) => ({id: program.id, title: program.title, status: program.status})));
 }
 useEffect(() => {
  let active = true;
  refresh().catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, []);

 function openCreate() { setForm(emptyForm); setEditing(null); setShowForm(true); setError(''); setNotice(''); }
 function openEdit(workshop: Workshop) {
  setForm({title: workshop.title, description: workshop.description, status: workshop.status, dateProposed: workshop.dateProposed, dateConfirmed: workshop.dateConfirmed, location: workshop.location, leader: workshop.leader, capacity: workshop.capacity == null ? '' : String(workshop.capacity), costEstimate: workshop.costEstimate == null ? '' : String(workshop.costEstimate), fundingProgramId: workshop.fundingProgramId ?? ''});
  setEditing(workshop); setShowForm(true); setError(''); setNotice('');
 }
 async function save(submitEvent: React.FormEvent) {
  submitEvent.preventDefault();
  if (busy) return;
  setBusy(true); setError('');
  try {
   const body = {...form, fundingProgramId: form.fundingProgramId || null};
   if (editing) await api('/api/vorstand/workshops/' + editing.id, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
   else await api('/api/vorstand/workshops', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
   setShowForm(false); setEditing(null); setNotice(editing ? 'Workshop gespeichert.' : 'Workshop angelegt.');
   await refresh();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }
 async function remove(workshop: Workshop) {
  if (!confirm(`„${workshop.title}" wirklich löschen? Die Planungs-Punkte verschwinden mit.`)) return;
  setBusy(true); setError('');
  try { await api('/api/vorstand/workshops/' + workshop.id, {method: 'DELETE'}); setNotice('Workshop gelöscht.'); await refresh(); }
  catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }
 async function toggleItem(workshopId: string, item: WorkshopItem) {
  setError('');
  try { await api(`/api/vorstand/workshops/${workshopId}/items/${item.id}`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({done: !item.done})}); await refresh(); }
  catch (e) { setError((e as Error).message); }
 }
 async function removeItem(workshopId: string, item: WorkshopItem) {
  setError('');
  try { await api(`/api/vorstand/workshops/${workshopId}/items/${item.id}`, {method: 'DELETE'}); await refresh(); }
  catch (e) { setError((e as Error).message); }
 }
 async function addItem(workshopId: string) {
  const text = (itemDrafts[workshopId] ?? '').trim();
  if (!text || busy) return;
  setBusy(true); setError('');
  try { await api(`/api/vorstand/workshops/${workshopId}/items`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text})}); setItemDrafts({...itemDrafts, [workshopId]: ''}); await refresh(); }
  catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 if (loading) return <p role="status">Lädt …</p>;
 return (
  <>
   {error && <p className={s.error} role="alert">{error}</p>}
   {notice && <p className={s.notice} role="status">{notice}</p>}
   <div className={s.btnRow} style={{marginBottom: 14}}>
    <button type="button" className={`${s.btn} ${s.btnPrimary}`} onClick={openCreate}>Neuer Workshop</button>
   </div>
   {showForm && (
    <form className={s.form} onSubmit={save}>
     <strong>{editing ? 'Workshop bearbeiten' : 'Neuer Workshop'}</strong>
     <label>Titel *<input value={form.title} maxLength={160} required onChange={e => setForm({...form, title: e.target.value})} /></label>
     <div className={s.formRow}>
      <label>Status<select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>{statusEntries.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Förderprogramm
       <select value={form.fundingProgramId} onChange={e => setForm({...form, fundingProgramId: e.target.value})}>
        <option value="">Keines</option>
        {programs.map(program => <option key={program.id} value={program.id}>{program.title}</option>)}
       </select>
      </label>
     </div>
     <div className={s.formRow}>
      <label>Vorschlagstermin<input type="date" value={form.dateProposed} onChange={e => setForm({...form, dateProposed: e.target.value})} /></label>
      <label>Bestätigter Termin<input type="date" value={form.dateConfirmed} onChange={e => setForm({...form, dateConfirmed: e.target.value})} /></label>
     </div>
     <div className={s.formRow}>
      <label>Ort<input value={form.location} maxLength={160} onChange={e => setForm({...form, location: e.target.value})} /></label>
      <label>Leitung<input value={form.leader} maxLength={160} onChange={e => setForm({...form, leader: e.target.value})} /></label>
     </div>
     <div className={s.formRow}>
      <label>Teilnehmer max.<input type="number" min="0" step="1" value={form.capacity} onChange={e => setForm({...form, capacity: e.target.value})} /></label>
      <label>Kostenschätzung (€)<input type="number" min="0" step="0.01" value={form.costEstimate} onChange={e => setForm({...form, costEstimate: e.target.value})} /></label>
     </div>
     <label>Beschreibung<textarea rows={3} maxLength={5000} value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></label>
     <div className={s.btnRow}>
      <button type="submit" className={`${s.btn} ${s.btnPrimary}`} disabled={busy}>{editing ? 'Speichern' : 'Anlegen'}</button>
      <button type="button" className={`${s.btn} ${s.btnGhost}`} onClick={() => { setShowForm(false); setEditing(null); }}>Abbrechen</button>
     </div>
    </form>
   )}
   {workshops.length === 0 && !showForm ? <p className={s.muted}>Noch keine Workshops geplant.</p> : (
    <div className={s.grid}>
     {workshops.map(workshop => (
      <article className={s.card} key={workshop.id}>
       <div className={s.cardHead}>
        <h3>{workshop.title}</h3>
        <span className={`${s.badge} ${s['badge--workshops']}`}>{WORKSHOP_STATUSES[workshop.status as WorkshopStatusValue] ?? workshop.status}</span>
       </div>
       <div className={s.meta}>
        {workshop.dateConfirmed && <span>Termin: <strong>{formatDate(workshop.dateConfirmed)}</strong></span>}
        {!workshop.dateConfirmed && workshop.dateProposed && <span>Vorschlag: <strong>{formatDate(workshop.dateProposed)}</strong></span>}
        {workshop.leader && <span>Leitung: <strong>{workshop.leader}</strong></span>}
        {workshop.location && <span>Ort: <strong>{workshop.location}</strong></span>}
        {workshop.capacity != null && <span>Max.: <strong>{workshop.capacity}</strong> Teile</span>}
        {workshop.costEstimate != null && <span>Kosten: <strong>{formatEuro(workshop.costEstimate)}</strong></span>}
        {workshop.fundingProgram && <span>Förderungsprogramm: <strong>{workshop.fundingProgram.title}</strong></span>}
       </div>
       {workshop.description && <p className={s.text}>{workshop.description}</p>}
       <div className={s.list} style={{marginTop: 10}}>
        {workshop.items.map(item => (
         <div className={s.itemRow} key={item.id}>
          <input type="checkbox" checked={item.done} onChange={() => toggleItem(workshop.id, item)} aria-label={`${item.text} als erledigt markieren`} />
          <span className={item.done ? s.itemDone : undefined} style={{flex: 1}}>{item.text}</span>
          <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => removeItem(workshop.id, item)} disabled={busy}>×</button>
         </div>
        ))}
       </div>
       <form className={s.inlineForm} onSubmit={submitEvent => { submitEvent.preventDefault(); addItem(workshop.id); }}>
        <input placeholder="Planungs-Punkt hinzufügen" value={itemDrafts[workshop.id] ?? ''} maxLength={500} onChange={e => setItemDrafts({...itemDrafts, [workshop.id]: e.target.value})} />
        <button type="submit" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} disabled={busy || !(itemDrafts[workshop.id] ?? '').trim()}>+</button>
       </form>
       <div className={s.btnRow} style={{marginTop: 10}}>
        <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => openEdit(workshop)}>Bearbeiten</button>
        <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => remove(workshop)} disabled={busy}>Löschen</button>
       </div>
      </article>
     ))}
    </div>
   )}
  </>
 );
}