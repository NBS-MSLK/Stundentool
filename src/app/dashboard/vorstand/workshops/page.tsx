import {VorstandHero} from '../vorstand-shared';
import WorkshopsSection from './WorkshopsSection';

export default function WorkshopsPage() {
 return (
  <>
   <VorstandHero area="workshops" title="Workshop-Planung" subtitle="Ideen, Termine, Leitung und Kosten je Workshop planen — direkt verknüpft mit Förderprogrammen." />
   <WorkshopsSection />
  </>
 );
}