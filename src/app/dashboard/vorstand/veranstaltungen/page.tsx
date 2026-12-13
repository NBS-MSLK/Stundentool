import {VorstandHero} from '../vorstand-shared';
import EventsSection from './EventsSection';

export default function VeranstaltungenPage() {
 return (
  <>
   <VorstandHero area="veranstaltungen" title="Veranstaltungen" subtitle="Termine pflegen — sie erscheinen direkt im Kalender für alle Mitglieder." />
   <EventsSection />
  </>
 );
}