import s from './vorstand.module.css';

export type VorstandArea = 'foerder' | 'projekte' | 'veranstaltungen' | 'workshops';

// Headerfotos pro Bereich (frei lizenziert, nicht-kommerzieller Einsatz).
// Fehlt eine Datei, zeigt der Farbverlauf der Akzentklasse — der Hero
// funktioniert also immer.
const heroImages: Record<VorstandArea, string> = {
 foerder: '/vorstand/foerderprogramme.jpg',
 projekte: '/vorstand/projekte.jpg',
 veranstaltungen: '/vorstand/veranstaltungen.jpg',
 workshops: '/vorstand/workshops.jpg',
};

export function VorstandHero({ area, title, subtitle }: { area: VorstandArea; title: string; subtitle: string }) {
 return (
  <header className={`${s.hero} ${s['hero--' + area]}`} style={{ backgroundImage: `linear-gradient(105deg, rgba(16,13,32,0.9) 0%, rgba(16,13,32,0.62) 55%, rgba(16,13,32,0.28) 100%), url('${heroImages[area]}')` }}>
   <span className={s.heroEyebrow}>Vorstandsbereich</span>
   <h1>{title}</h1>
   <p>{subtitle}</p>
  </header>
 );
}

// Gemeinsame Clientside-Helfer für die Vorstandssektionen.
export async function api(url: string, options?: RequestInit) {
 const response = await fetch(url, options);
 const data = await response.json().catch(() => null);
 if (!response.ok || !data) {
  throw new Error(data?.error || (response.status === 413 ? 'Die Datei ist zu groß für den Upload.' : 'Anfrage fehlgeschlagen.'));
 }
 return data;
}

export const formatEuro = (value: number | null | undefined) =>
 value == null ? '—' : new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value);

export const formatDate = (value: string | null | undefined) =>
 value ? new Date(value + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';