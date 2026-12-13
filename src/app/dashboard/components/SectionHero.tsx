import type { ReactNode } from 'react';
import styles from './SectionHero.module.css';

// Wiederverwendbares Header-Banner für die Dashboard-Rubriken – gleiche
// Designsprache wie die Vorstand-Heroes: Foto, Farbverlauf, Badge, Titel.
// Foto decoration-only (alt=""), Titel trägt die Information.
export default function SectionHero({ image, badge, title, subtitle, action }: {
  image: string;
  badge?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <header className={styles.hero}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" className={styles.heroImage} />
      <div className={styles.heroOverlay} />
      <div className={styles.heroContent}>
        {badge ? <span className={styles.heroBadge}>{badge}</span> : null}
        <div className={styles.heroBody}>
          <div>
            <h1>{title}</h1>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {action ? <div className={styles.heroAction}>{action}</div> : null}
        </div>
      </div>
    </header>
  );
}