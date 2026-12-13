'use client';
import {useEffect,useState,FormEvent} from 'react';
import Link from 'next/link';
import s from './documents.module.css';
import {DOCUMENT_CATEGORIES,DOCUMENT_CATEGORY_LABELS,type DocumentCategory} from '@/lib/document-categories';
import SectionHero from '../components/SectionHero';
type User={id:string;name:string;role:string};
type DocEntry={id:string;title:string;category:DocumentCategory;description:string;pdfName:string;createdAt:string;updatedAt:string;authorName:string};
type DocAction='create'|'edit'|'replace-pdf';
const actionLabels:Record<DocAction,string>={create:'Neues Dokument',edit:'Dokument bearbeiten','replace-pdf':'PDF ersetzen'};
const filterOptions:Array<'ALLE'|DocumentCategory>=['ALLE',...DOCUMENT_CATEGORIES];
async function api(url:string,options?:RequestInit){
 const response=await fetch(url,options);
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data){
  throw new Error(data?.error||(response.status===413?'Die Datei ist zu groß für den Upload.':'Anfrage fehlgeschlagen.'));
 }
 return data;
}
export default function Documents(){
 const [user,setUser]=useState<User|null>(null);
 const [documents,setDocuments]=useState<DocEntry[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 const [filter,setFilter]=useState<'ALLE'|DocumentCategory>('ALLE');
 const [docAction,setDocAction]=useState<DocAction|null>(null);
 const [editing,setEditing]=useState<DocEntry|null>(null);
 const [formError,setFormError]=useState('');
 const isAdmin=user?.role==='ADMIN';
 useEffect(()=>{
  let active=true;
  Promise.all([api('/api/auth'),api('/api/documents')])
   .then(([auth,data])=>{
    if(!active)return;
    setUser(auth.user);
    setDocuments(data.documents);
   })
   .catch(e=>{if(active)setError(e.message);})
   .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[]);
 async function refresh(){
  const data=await api('/api/documents');
  setDocuments(data.documents);
 }
 function openAction(action:DocAction,doc:DocEntry|null=null){
  setFormError('');
  setNotice('');
  setEditing(doc);
  setDocAction(action);
 }
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!docAction||busy)return;
  const form=new FormData(event.currentTarget);
  const file=form.get('pdf');
  if(file instanceof File&&file.size>10*1024*1024){
   setFormError('PDF darf höchstens 10 MB groß sein.');
   return;
  }
  setBusy(true);
  setFormError('');
  try{
   if(docAction==='create'){
    await api('/api/documents',{method:'POST',body:form});
    setDocAction(null);
    setEditing(null);
    setNotice('Dokument wurde angelegt.');
   }else{
    await api('/api/documents/'+editing!.id,{method:'PUT',body:form});
    setNotice(docAction==='replace-pdf'?'PDF wurde ersetzt.':'Änderungen gespeichert.');
    setDocAction(null);
   }
   await refresh().catch(()=>setError('Änderungen wurden gespeichert. Bitte lade die Seite neu, um sie zu sehen.'));
  }catch(e){
   setFormError((e as Error).message);
  }finally{
   setBusy(false);
  }
 }
 async function remove(doc:DocEntry){
  if(!isAdmin||busy)return;
  if(!confirm(`„${doc.title}“ endgültig löschen? Die PDF-Datei wird ebenfalls entfernt.`))return;
  setBusy(true);
  setError('');
  setNotice('');
  try{
   await api('/api/documents/'+doc.id,{method:'DELETE'});
   setNotice('Dokument wurde gelöscht.');
   await refresh();
  }catch(e){
   setError((e as Error).message);
  }finally{
   setBusy(false);
  }
 }
 const visible=filter==='ALLE'?documents:documents.filter(doc=>doc.category===filter);
 const countOf=(option:'ALLE'|DocumentCategory)=>option==='ALLE'?documents.length:documents.filter(doc=>doc.category===option).length;
 return (
  <main className={s.shell}>
   <SectionHero image="/dashboard/heroes/dokumente.jpg" badge="MAKERSPACE LÜBBECKE" title="Dokumente" subtitle="Wichtige Unterlagen für unseren MakerSpace – übersichtlich sortiert und jederzeit verfügbar." />
   <header className={s.header}>
    <div>
     <Link href="/dashboard">← Dashboard</Link>
    </div>
    {isAdmin&&!docAction&&<div className={s.actions}><button type="button" onClick={()=>openAction('create')}>Neues Dokument</button></div>}
   </header>
   {error&&<p className={s.error} role="alert">{error}</p>}
   {notice&&<p role="status">{notice}</p>}
   {docAction&&<section className={s.card}>
    <h2>{actionLabels[docAction]}</h2>
    <form key={docAction+(editing?.id??'')} className={s.form} onSubmit={save}>
     {docAction==='replace-pdf'&&<input type="hidden" name="pdfOnly" value="true" />}
     {docAction!=='replace-pdf'&&<>
      <label>Titel<input name="title" required maxLength={160} defaultValue={editing?.title??''} readOnly={busy} /></label>
      <label>Kategorie
       <select name="category" required defaultValue={editing?.category??'ORDUNGEN'}>
        {DOCUMENT_CATEGORIES.map(category=><option key={category} value={category}>{DOCUMENT_CATEGORY_LABELS[category]}</option>)}
       </select>
      </label>
      <label>Beschreibung (optional)<textarea name="description" maxLength={2000} defaultValue={editing?.description??''} readOnly={busy} /></label>
     </>}
     {docAction!=='create'&&editing?.pdfName&&<p className={s.muted}>Aktuelles Dokument · {editing.pdfName}</p>}
     <label>
      {docAction==='create'?'PDF-Datei':'Neue PDF-Datei'} · maximal 10 MB
      <input name="pdf" type="file" accept=".pdf,application/pdf" required={docAction!=='edit'} disabled={busy} />
     </label>
     {docAction==='edit'&&<p className={s.muted}>Ohne neue Datei bleibt das bisherige PDF erhalten.</p>}
     {formError&&<p className={s.error} role="alert">{formError}</p>}
     <div className={s.actions}>
      <button className={s.primary} disabled={busy}>{busy?'Wird gespeichert …':'Speichern'}</button>
      <button type="button" disabled={busy} onClick={()=>{setDocAction(null);setEditing(null);}}>Abbrechen</button>
     </div>
    </form>
   </section>}
   {loading&&<p role="status">Dokumente werden geladen …</p>}
   {!loading&&!docAction&&<>
    <nav className={s.filters} aria-label="Kategorien">
     {filterOptions.map(option=><button key={option} type="button" aria-pressed={filter===option} className={filter===option?s.chipActive:undefined} onClick={()=>setFilter(option)}>{option==='ALLE'?'Alle':DOCUMENT_CATEGORY_LABELS[option]} ({countOf(option)})</button>)}
    </nav>
    {visible.length===0&&<section className={s.card}>{documents.length===0?'Noch keine Dokumente. Admins können hier das erste Dokument anlegen.':'Keine Dokumente in dieser Kategorie.'}</section>}
    {visible.map(doc=><section key={doc.id} className={s.card}>
     <div className={s.cardHeader}>
      <h2>{doc.title}</h2>
      <span className={s.badge}>{DOCUMENT_CATEGORY_LABELS[doc.category]}</span>
     </div>
     {doc.description&&<p className={s.description}>{doc.description}</p>}
     <p className={s.muted}>PDF · {doc.pdfName} · {new Date(doc.createdAt).toLocaleDateString('de-DE')} · von {doc.authorName}</p>
     <div className={s.actions}>
      <a className={s.action} href={'/api/documents/'+doc.id+'/pdf?v='+encodeURIComponent(doc.updatedAt)} target="_blank" rel="noreferrer">PDF öffnen</a>
      <a className={s.action} href={'/api/documents/'+doc.id+'/pdf?v='+encodeURIComponent(doc.updatedAt)+'&download=1'}>Herunterladen</a>
      {isAdmin&&<>
       <button type="button" disabled={busy} onClick={()=>openAction('edit',doc)}>Bearbeiten</button>
       <button type="button" disabled={busy} onClick={()=>openAction('replace-pdf',doc)}>PDF ersetzen</button>
       <button type="button" className={s.dangerAction} disabled={busy} onClick={()=>remove(doc)}>Löschen</button>
      </>}
     </div>
    </section>)}
   </>}
  </main>
 );
}