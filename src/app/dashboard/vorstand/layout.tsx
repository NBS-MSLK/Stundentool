import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';

// Server-Gate für den Vorstandsbereich: nur ADMIN und VORSTAND (entspricht
// dem API-Guard in api-access.ts, der /api/vorstand strikt absichert).
export default async function VorstandLayout({ children }: { children: React.ReactNode }) {
 const session = await getSession();
 if (!session) redirect('/');
 if (session.user.role !== 'ADMIN' && session.user.role !== 'VORSTAND') redirect('/dashboard');
 // maker-main wie auf der Startseite: Abstand zur Sidebar + zentrierte Breite,
 // responsive über globals.css (26px ab ≤1200px).
 return <main className="maker-main">{children}</main>;
}