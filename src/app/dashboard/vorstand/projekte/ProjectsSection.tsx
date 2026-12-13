'use client';
import {useEffect, useState} from 'react';
import s from '../vorstand.module.css';
import {api, formatEuro, formatDate} from '../vorstand-shared';
import {PROJECT_STATUSES, type ProjectStatusValue} from '@/lib/vorstand-categories';

type Project = {id: string; title: string; description: string; status: string; budget: number | null; responsible: string; deadline: string | null; notes: string};

const statusEntries = Object.entries(PROJECT_STATUSES) as [ProjectStatusValue, string][];
const emptyForm = {title: '', description: '', status: 'PLANNING', budget: '', responsible: '', deadline: '', notes: ''};

export default function ProjectsSection() {
 const [projects, setProjects] = useState<Project[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [busy, setBusy] = useState(false);
 const [showForm, setShowForm] = useState(false);
 const [editing, setEditing] = useState<Project | null>(null);
 const [form, setForm] = useState(emptyForm);

 async function refresh() { setProjects((await api('/api/vorstand/projekte')).projects); }
 useEffect(() => {
  let active = true;
  refresh().catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, []);

 function openCreate() { setForm(emptyForm); setEditing(null); setShowForm(true); setError(''); setNotice(''); }
 function openEdit(project: Project) {
  setForm({title: project.title, description: project.description, status: project.status, budget: project.budget == null ? '' : String(project.budget), responsible: project.responsible, deadline: project.deadline ?? '', notes: project.notes});
  setEditing(project); setShowForm(true); setError(''); setNotice('');
 }
 async function save(event: React.FormEvent) {
  event.preventDefault();
  if (busy) return;
  setBusy(true); setError('');
  try {
   if (editing) await api('/api/vorstand/projekte/' + editing.id, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(form)});
   else await api('/api/vorstand/projekte', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(form)});
   setShowForm(false); setEditing(null); setNotice(editing ? 'Projekt gespeichert.' : 'Projekt angelegt.');
   await refresh();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }
 async function remove(project: Project) {
  if (!confirm(`„${project.title}" wirklich löschen?`)) return;
  setBusy(true); setError('');
  try { await api('/api/vorstand/projekte/' + project.id, {method: 'DELETE'}); setNotice('Projekt gelöscht.'); await refresh(); }
  catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 if (loading) return <p role="status">Lädt …</p>;
 return (
  <>
   {error && <p className={s.error} role="alert">{error}</p>}
   {notice && <p className={s.notice} role="status">{notice}</p>}
   <div className={s.btnRow} style={{marginBottom: 14}}>
    <button type="button" className={`${s.btn} ${s.btnPrimary}`} onClick={openCreate}>Neues Projekt</button>
   </div>
   {showForm && (
    <form className={s.form} onSubmit={save}>
     <strong>{editing ? 'Projekt bearbeiten' : 'Neues Projekt'}</strong>
     <label>Titel *<input value={form.title} maxLength={160} required onChange={e => setForm({...form, title: e.target.value})} /></label>
     <div className={s.formRow}>
      <label>Status<select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>{statusEntries.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Budget (€)<input type="number" min="0" step="0.01" value={form.budget} onChange={e => setForm({...form, budget: e.target.value})} /></label>
     </div>
     <div className={s.formRow}>
      <label>Zuständig<input value={form.responsible} maxLength={160} onChange={e => setForm({...form, responsible: e.target.value})} /></label>
      <label>Deadline<input type="date" value={form.deadline} onChange={e => setForm({...form, deadline: e.target.value})} /></label>
     </div>
     <label>Beschreibung<textarea rows={3} maxLength={5000} value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></label>
     <label>Notizen<textarea rows={3} maxLength={5000} value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} /></label>
     <div className={s.btnRow}>
      <button type="submit" className={`${s.btn} ${s.btnPrimary}`} disabled={busy}>{editing ? 'Speichern' : 'Anlegen'}</button>
      <button type="button" className={`${s.btn} ${s.btnGhost}`} onClick={() => { setShowForm(false); setEditing(null); }}>Abbrechen</button>
     </div>
    </form>
   )}
   {projects.length === 0 && !showForm ? <p className={s.muted}>Noch keine Projekte angelegt.</p> : (
    <div className={s.grid}>
     {projects.map(project => (
      <article className={s.card} key={project.id}>
       <div className={s.cardHead}>
        <h3>{project.title}</h3>
        <span className={`${s.badge} ${s['badge--projekte']}`}>{PROJECT_STATUSES[project.status as ProjectStatusValue] ?? project.status}</span>
       </div>
       <div className={s.meta}>
        <span>Budget: <strong>{formatEuro(project.budget)}</strong></span>
        {project.responsible && <span>Zuständig: <strong>{project.responsible}</strong></span>}
        <span>Bis: <strong>{formatDate(project.deadline)}</strong></span>
       </div>
       {project.description && <p className={s.text}>{project.description}</p>}
       {project.notes && <p className={s.text} style={{borderLeft: '3px solid #ffa632', paddingLeft: 10}}>Notizen: {project.notes}</p>}
       <div className={s.btnRow}>
        <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => openEdit(project)}>Bearbeiten</button>
        <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => remove(project)} disabled={busy}>Löschen</button>
       </div>
      </article>
     ))}
    </div>
   )}
  </>
 );
}