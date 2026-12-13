import {VorstandHero} from '../vorstand-shared';
import ProjectsSection from './ProjectsSection';

export default function ProjektePage() {
 return (
  <>
   <VorstandHero area="projekte" title="Projekte" subtitle="Interne Projekte mit Status, Budget und Zuständigkeit im Blick behalten." />
   <ProjectsSection />
  </>
 );
}