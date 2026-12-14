import Link from 'next/link';
import prisma from '@/lib/prisma';
import s from './vorstand.module.css';

// Zähler kommen aus der Live-Datenbank; die Tabellen legt prepare-vorstand
// erst beim Start an – die Seite darf also nicht zur Build-Zeit vorgerendert
// werden.
export const dynamic = 'force-dynamic';

export default async function VorstandOverview() {
 const [programs, links, projects, workshops, events] = await Promise.all([
  prisma.fundingProgram.count(),
  prisma.fundingLink.count(),
  prisma.project.count(),
  prisma.workshop.count(),
  prisma.event.count({ where: { category: 'VORSTAND' } }),
 ]);
 const cards = [
  { href: '/dashboard/vorstand/foerderprogramme', area: 'foerder', title: 'Förderprogramme', desc: 'Anträge, Förderer, Beträge, Deadlines — plus Link-Sammlung und PDF-Uploads.', count: `${programs} Programme · ${links} Links` },
  { href: '/dashboard/vorstand/projekte', area: 'projekte', title: 'Projekte', desc: 'Interne Projekte mit Status, Budget, Zuständigkeit und Notizen.', count: `${projects} Projekte` },
  { href: '/dashboard/vorstand/veranstaltungen', area: 'veranstaltungen', title: 'Vorstandstermine', desc: 'Nur die Termine des Vorstands verwalten — keine anderen Veranstaltungen.', count: `${events} Termine` },
  { href: '/dashboard/vorstand/workshops', area: 'workshops', title: 'Workshop-Planung', desc: 'Planungs-Board je Workshop: Termine, Leitung, Kosten, checkliste — verknüpft mit Förderprogrammen.', count: `${workshops} Workshops` },
 ];
 return (
  <>
   <header className={`${s.hero} ${s['hero--workshops']}`} style={{ backgroundImage: `linear-gradient(105deg, rgba(16,13,32,0.9) 0%, rgba(16,13,32,0.62) 55%, rgba(16,13,32,0.28) 100%), url('/vorstand/uebersicht.jpg')` }}>
    <span className={s.heroEyebrow}>Vorstandsbereich</span>
    <h1>Vorstand</h1>
    <p>Förderprogramme, Projekte, Veranstaltungen und Workshop-Planung — nur für Vorstand und Admin sichtbar.</p>
   </header>
   <div className={s.overviewGrid}>
    {cards.map(card => (
     <Link key={card.href} href={card.href} className={`${s.overviewCard} ${s['overviewCard--' + card.area]}`}>
      <h2>{card.title}</h2>
      <p>{card.desc}</p>
      <span className={s.countChip}>{card.count}</span>
     </Link>
    ))}
   </div>
  </>
 );
}