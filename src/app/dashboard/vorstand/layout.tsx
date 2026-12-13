import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';

// Server-Gate für den Vorstandsbereich: nur ADMIN und VORSTAND (entspricht
// dem API-Guard in api-access.ts, der /api/vorstand strikt absichert).
export default async function VorstandLayout({ children }: { children: React.ReactNode }) {
 const session = await getSession();
 if (!session) redirect('/');
 if (session.user.role !== 'ADMIN' && session.user.role !== 'VORSTAND') redirect('/dashboard');
 return <>{children}</>;
}