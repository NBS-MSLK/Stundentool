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

export default function FundingSection() {
 const [programs, setPrograms] = useState<Program[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [busy, setBusy] = useState(false);
 const [showForm, setShowForm] = useState(false);
 const [editing, setEditing] = useState<Program | null>(null);
 const [form, setForm] = useState(emptyProgram);
 const [createPdf, setCreatePdf] = useState<File | null>(null);
 const [uploadFor, setUploadFor] = useState<string | null>(null);
 const [uploadTitle, setUploadTitle] = useState('');
 const [uploadFile, setUploadFile] = useState<File | null>(null);
 // Links gehören jeweils zu einem Programm (keine globalen Links mehr)
 const [linkFormFor, setLinkFormFor] = useState<string | null>(null);
 const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
 const [linkForm, setLinkForm] = useState({title: '', url: ''});

 async function refresh() {
  const programData = await api('/api/vorstand/foerderprogramme');
  setPrograms(programData.programs);
 }
 useEffect(() => {
  let active = true;
  refresh().catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, []);

 function openCreate() { setForm(emptyProgram); setCreatePdf(null); setEditing(null); setShowForm(true); setError(''); setNotice(''); }
 function openEdit(program: Program) {
  setForm({title: program.title, funder: program.funder, description: program.description, status: program.status, amount: program.amount == null ? '' : String(program.amount), deadline: program.deadline ?? ''});
  setCreatePdf(null);
  setEditing(program); setShowForm(true); setError(''); setNotice('');
 }
 async function saveProgram(event: React.FormEvent) {
  event.preventDefault();
  if (busy) return;
  setBusy(true); setError('');
  try {
   let created: {id: string} | null = null;
   if (editing) {
    await api('/api/vorstand/foerderprogramme/' + editing.id, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(form)});
   } else {
    const res = await api('/api/vorstand/foerderprogramme', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(form)});
    created = res.program;
   }
   const hadPdf = !!createPdf;
   if (created && createPdf) {
    const body = new FormData();
    body.set('title', createPdf.name.replace(/\.pdf$/i, ''));
    body.set('pdf', createPdf);
    await api(`/api/vorstand/foerderprogramme/${created.id}/docs`, {method: 'POST', body});
   }
   setShowForm(false); setEditing(null); setCreatePdf(null);
   setNotice(editing ? 'Förderprogramm gespeichert.' : (hadPdf ? 'Förderprogramm angelegt – PDF hinterlegt.' : 'Förderprogramm angelegt.'));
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
 function openLinkCreate(program: Program) { setLinkForm({title: '', url: ''}); setEditingLinkId(null); setLinkFormFor(program.id); setError(''); setNotice(''); }
 function openLinkEdit(link: FundingLink) { setLinkForm({title: link.title, url: link.url}); setEditingLinkId(link.id); setLinkFormFor(link.programId); setError(''); setNotice(''); }
 function cancelLinkForm() { setLinkFormFor(null); setEditingLinkId(null); setLinkForm({title: '', url: ''}); }
 async function saveLink(event: React.FormEvent) {
  event.preventDefault();
  if (!linkFormFor || busy) return;
  setBusy(true); setError('');
  try {
   const body = JSON.stringify({title: linkForm.title, url: linkForm.url, programId: linkFormFor});
   const wasEditing = !!editingLinkId;
   if (wasEditing && editingLinkId) await api('/api/vorstand/links/' + editingLinkId, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body});
   else await api('/api/vorstand/links', {method: 'POST', headers: {'Content-Type': 'application/json'}, body});
   cancelLinkForm(); setNotice(wasEditing ? 'Link gespeichert.' : 'Link angelegt.');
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
     {!editing && (
      <label>PDF hochladen (optional)
       <input type="file" accept="application/pdf" onChange={e => setCreatePdf(e.target.files?.[0] ?? null)} />
      </label>
     )}
     <div className={s.btnRow}>
      <button type="submit" className={`${s.btn} ${s.btnPrimary}`} disabled={busy}>{editing ? 'Speichern' : 'Anlegen'}</button>
      <button type="button" className={`${s.btn} ${s.btnGhost}`} onClick={() => { setShowForm(false); setEditing(null); setCreatePdf(null); }}>Abbrechen</button>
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
       <div className={s.list} style={{marginTop: 12}}>
        <span className={s.muted} style={{fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em'}}>Links</span>
        {program.links.length === 0 && <span className={s.muted}>Noch keine Links für dieses Programm.</span>}
        {program.links.map(link => (
         <div className={s.docRow} key={link.id}>
          <span><a href={link.url} target="_blank" rel="noreferrer">{link.title}</a></span>
          <span className={s.btnRow}>
           <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => openLinkEdit(link)}>Bearbeiten</button>
           <button type="button" className={`${s.btn} ${s.btnDanger} ${s.btnSm}`} onClick={() => removeLink(link)} disabled={busy}>Löschen</button>
          </span>
         </div>
        ))}
       </div>
       {linkFormFor === program.id ? (
        <form className={s.inlineForm} onSubmit={saveLink}>
         <input placeholder="Link-Titel" value={linkForm.title} maxLength={160} required onChange={e => setLinkForm({...linkForm, title: e.target.value})} />
         <input placeholder="https://…" value={linkForm.url} required onChange={e => setLinkForm({...linkForm, url: e.target.value})} />
         <button type="submit" className={`${s.btn} ${s.btnPrimary} ${s.btnSm}`} disabled={busy}>{editingLinkId ? 'Speichern' : 'Hinzufügen'}</button>
         <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={cancelLinkForm}>Abbrechen</button>
        </form>
       ) : (
        <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} style={{marginTop: 8}} onClick={() => openLinkCreate(program)}>＋ Link hinzufügen</button>
       )}
      </article>
     ))}
    </div>
   )}
  </>
 );
}