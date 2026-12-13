'use client';
import {useEffect, useState} from 'react';
import s from '../vorstand.module.css';
import {api, formatEuro, formatDate} from '../vorstand-shared';
import {FUNDING_STATUSES, type FundingStatusValue} from '@/lib/vorstand-categories';

type FundingLink = {id: string; title: string; url: string; programId: string | null; program: {id: string; title: string} | null};
type FundingDocEntry = {id: string; title: string; pdfName: string; createdAt: string};
type Program = {id: string; title: string; funder: string; description: string; status: string; amount: number | null; deadline: string | null; links: FundingLink[]; docs: FundingDocEntry[]; _count: {workshops: number}};

const statusEntries = Object.entries(FUNDING_STATUSES) as [FundingStatusValue, string][];
const emptyProgram = {title: '', funder: '', description: '', status: 'IDEA', amount: '', deadline: ''};
const emptyLink = {title: '', url: '', programId: ''};

export default function FundingSection() {
 const [programs, setPrograms] = useState<Program[]>([]);
 const [links, setLinks] = useState<FundingLink[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [busy, setBusy] = useState(false);
 const [showForm, setShowForm] = useState(false);
 const [editing, setEditing] = useState<Program | null>(null);
 const [form, setForm] = useState(emptyProgram);
 const [uploadFor, setUploadFor] = useState<string | null>(null);
 const [uploadTitle, setUploadTitle] = useState('');
 const [uploadFile, setUploadFile] = useState<File | null>(null);
 const [showLinkForm, setShowLinkForm] = useState(false);
 const [editingLink, setEditingLink] = useState<FundingLink | null>(null);
 const [linkForm, setLinkForm] = useState(emptyLink);

 async function refresh() {
  const [programData, linkData] = await Promise.all([api('/api/vorstand/foerderprogramme'), api('/api/vorstand/links')]);
  setPrograms(programData.programs);
  setLinks(linkData.links);
 }
 useEffect(() => {
  let active = true;
  refresh().catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, []);

 function openCreate() { setForm(emptyProgram); setEditing(null); setShowForm(true); setError(''); setNotice(''); }
 function openEdit(program: Program) {
  setForm({title: program.title, funder: program.funder, description: program.description, status: program.status, amount: program.amount == null ? '' : String(program.amount), deadline: program.deadline ?? ''});
  setEditing(program); setShowForm(true); setError(''); setNotice('');
 }
 async function saveProgram(event: React.FormEvent) {
  event.preventDefault();
  if (busy) return;
  setBusy(true); setError('');
  try {
   if (editing) await api('/api/vorstand/foerderprogramme/' + editing.id, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(form)});
   else await api('/api/vorstand/foerderprogramme', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(form)});
   setShowForm(false); setEditing(null); setNotice(editing ? 'Förderprogramm gespeichert.' : 'Förderprogramm angelegt.');
   await refresh();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }
 async function removeProgram(program: Program) {
  if (!confirm(`„${program.title}" wirklich löschen? Links, PDFs und Workshop-Verknüpfungen verschwinden mit.`)) return;
  setBusy(true); setError('');
  try { await api('/api/vorstand/foerderprogramme/' + program.id, {method: 'DELETE'}); setNotice('Förderprogramm gelöscht.'); await refresh(); }
  catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }
 async function submitUpload(event: React.FormEvent) {
  event.preventDefault();
  if (!uploadFor || !uploadFile || busy) return;
  setBusy(true); setError('');
  try {
   const body = new FormData();
   body.set('title', uploadTitle || uploadFile.name.replace(/\.pdf$/i, ''));
   body.set('pdf', uploadFile);
   await api(`/api/vorstand/foerderprogramme/${uploadFor}/docs`, {method: 'POST', body});
   setUploadFor(null); setUploadTitle(''); setUploadFile(null);
   setNotice('PDF hinterlegt.'); await refresh();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }
 async function removeDoc(program: Program, doc: FundingDocEntry) {
  if (!confirm(`„${doc.title}" entfernen?`)) return;
  setBusy(true); setError('');
  try { await api(`/api/vorstand/foerderprogramme/${program.id}/docs/${doc.id}`, {method: 'DELETE'}); await refresh(); }
  catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }
 function openLinkCreate() { setLinkForm(emptyLink); setEditingLink(null); setShowLinkForm(true); setError(''); setNotice(''); }
 function openLinkEdit(link: FundingLink) { setLinkForm({title: link.title, url: link.url, programId: link.programId ?? ''}); setEditingLink(link); setShowLinkForm(true); setError(''); setNotice(''); }
 async function saveLink(event: React.FormEvent) {
  event.preventDefault();
  if (busy) return;
  setBusy(true); setError('');
  try {
   const body = {title: linkForm.title, url: linkForm.url, programId: linkForm.programId || null};
   if (editingLink) await api('/api/vorstand/links/' + editingLink.id, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
   else await api('/api/vorstand/links', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
   setShowLinkForm(false); setEditingLink(null); setNotice(editingLink ? 'Link gespeichert.' : 'Link angelegt.');
   await refresh();
  } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }
 async function removeLink(link: FundingLink) {
  if (!confirm(`„${link.title}" löschen?`)) return;
  setBusy(true); setError('');
  try { await api('/api/vorstand/links/' + link.id, {method: 'DELETE'}); await refresh(); }
  catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
 }

 if (loading) return <p role="status">Lädt …</p>;
 return (
  <>
   {error && <p className={s.error} role="alert">{error}</p>}
   {notice && <p className={s.notice} role="status">{notice}</p>}
   <div className={s.btnRow} style={{marginBottom: 14}}>
    <button type="button" className={`${s.btn} ${s.btnPrimary}`} onClick={openCreate}>Neues Förderprogramm</button>
   </div>
   {showForm && (
    <form className={s.form} onSubmit={saveProgram}>
     <strong>{editing ? 'Förderprogramm bearbeiten' : 'Neues Förderprogramm'}</strong>
     <label>Titel *<input value={form.title} maxLength={160} required onChange={e => setForm({...form, title: e.target.value})} /></label>
     <div className={s.formRow}>
      <label>Förderer<input value={form.funder} maxLength={160} onChange={e => setForm({...form, funder: e.target.value})} /></label>
      <label>Status<select value={form.status} onChange={e => setForm({...form, status: e.target.value})}>{statusEntries.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
     </div>
     <div className={s.formRow}>
      <label>Fördersumme (€)<input type="number" min="0" step="0.01" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></label>
      <label>Deadline<input type="date" value={form.deadline} onChange={e => setForm({...form, deadline: e.target.value})} /></label>
     </div>
     <label>Beschreibung<textarea rows={4} maxLength={5000} value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></label>
     <div className={s.btnRow}>
      <button type="submit" className={`${s.btn} ${s.btnPrimary}`} disabled={busy}>{editing ? 'Speichern' : 'Anlegen'}</button>
      <button type="button" className={`${s.btn} ${s.btnGhost}`} onClick={() => { setShowForm(false); setEditing(null); }}>Abbrechen</button>
     </div>
    </form>
   )}
   {programs.length === 0 && !showForm ? <p className={s.muted}>Noch keine Förderprogramme angelegt.</p> : (
    <div className={s.grid}>
     {programs.map(program => (
      <article className={s.card} key={program.id}>
       <div className={s.cardHead}>
        <h3>{program.title}</h3>
        <span className={`${s.badge} ${s['badge--foerder']}`}>{FUNDING_STATUSES[program.status as FundingStatusValue] ?? program.status}</span>
       </div>
       <div className={s.meta}>
        {program.funder && <span>Förderer: <strong>{program.funder}</strong></span>}
        <span>Summe: <strong>{formatEuro(program.amount)}</strong></span>
        <span>Deadline: <strong>{formatDate(program.deadline)}</strong></span>
        {program._count.workshops > 0 && <span>Workshops: <strong>{program._count.workshops}</strong></span>}
       </div>
       {program.description && <p className={s.text}>{program.description}</p>}
       <div className={s.btnRow}>
        <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => openEdit(program)}>Bearbeiten</button>
        <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => { setUploadFor(uploadFor === program.id ? null : program.id); setUploadTitle(''); setUploadFile(null); }}>PDF hochladen</button>
        <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => removeProgram(program)} disabled={busy}>Löschen</button>
       </div>
       {program.docs.length > 0 && (
        <div className={s.list} style={{marginTop: 10}}>
         {program.docs.map(doc => (
          <div className={s.docRow} key={doc.id}>
           <a href={`/api/vorstand/docs/${doc.id}/pdf`} target="_blank" rel="noreferrer">{doc.title}</a>
           <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => removeDoc(program, doc)} disabled={busy}>Entfernen</button>
          </div>
         ))}
        </div>
       )}
       {uploadFor === program.id && (
        <form className={s.inlineForm} onSubmit={submitUpload}>
         <input placeholder="Titel des Dokuments" value={uploadTitle} maxLength={160} onChange={e => setUploadTitle(e.target.value)} />
         <input type="file" accept="application/pdf" required onChange={e => setUploadFile(e.target.files?.[0] ?? null)} />
         <button type="submit" className={`${s.btn} ${s.btnPrimary} ${s.btnSm}`} disabled={busy || !uploadFile}>Hochladen</button>
        </form>
       )}
      </article>
     ))}
    </div>
   )}
   <h2 className={s.sectionTitle}>Wichtige Links</h2>
   <div className={s.btnRow} style={{marginBottom: 12}}>
    <button type="button" className={`${s.btn} ${s.btnPrimary}`} onClick={openLinkCreate}>Link hinzufügen</button>
   </div>
   {showLinkForm && (
    <form className={s.form} onSubmit={saveLink}>
     <strong>{editingLink ? 'Link bearbeiten' : 'Neuer Link'}</strong>
     <label>Titel *<input value={linkForm.title} maxLength={160} required onChange={e => setLinkForm({...linkForm, title: e.target.value})} /></label>
     <label>URL *<input value={linkForm.url} required placeholder="https://…" onChange={e => setLinkForm({...linkForm, url: e.target.value})} /></label>
     <label>Förderprogramm
      <select value={linkForm.programId} onChange={e => setLinkForm({...linkForm, programId: e.target.value})}>
       <option value="">Allgemein (ohne Programm)</option>
       {programs.map(program => <option key={program.id} value={program.id}>{program.title}</option>)}
      </select>
     </label>
     <div className={s.btnRow}>
      <button type="submit" className={`${s.btn} ${s.btnPrimary}`} disabled={busy}>{editingLink ? 'Speichern' : 'Anlegen'}</button>
      <button type="button" className={`${s.btn} ${s.btnGhost}`} onClick={() => { setShowLinkForm(false); setEditingLink(null); }}>Abbrechen</button>
     </div>
    </form>
   )}
   {links.length === 0 ? <p className={s.muted}>Noch keine Links hinterlegt.</p> : (
    <div className={s.list}>
     {links.map(link => (
      <div className={s.docRow} key={link.id}>
       <span><a href={link.url} target="_blank" rel="noreferrer">{link.title}</a> <span className={s.muted}>· {link.program?.title ?? 'Allgemein'}</span></span>
       <span className={s.btnRow}>
        <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => openLinkEdit(link)}>Bearbeiten</button>
        <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => removeLink(link)} disabled={busy}>Löschen</button>
       </span>
      </div>
     ))}
    </div>
   )}
  </>
 );
}