import {VorstandHero} from '../vorstand-shared';
import EventsSection from './EventsSection';

export default function VeranstaltungenPage() {
 return (
  <>
   <VorstandHero area="veranstaltungen" title="Vorstandstermine" subtitle="Hier stehen die Termine des Vorstands — keine anderen Veranstaltungen." />
   <EventsSection />
  </>
 );
}