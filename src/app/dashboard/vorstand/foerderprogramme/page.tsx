import {VorstandHero} from '../vorstand-shared';
import FundingSection from './FundingSection';

export default function FoerderprogrammePage() {
 return (
  <>
   <VorstandHero area="foerder" title="Förderprogramme" subtitle="Anträge dokumentieren, PDFs hinterlegen und Links direkt beim jeweiligen Programm sammeln." />
   <FundingSection />
  </>
 );
}