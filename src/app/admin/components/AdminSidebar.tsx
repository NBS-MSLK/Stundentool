'use client';
import Link from 'next/link';
import Image from 'next/image';

export type AdminTab = 'WEBHEIMAT' | 'AKTUELL' | 'ARCHIV' | 'BENUTZER' | 'LOGBUCH' | 'ABRECHNUNG' | 'ZUGANG';

const TABS: { id: AdminTab; label: string; icon: string }[] = [
  { id: 'WEBHEIMAT', label: 'Webheimat', icon: 'home' },
  { id: 'AKTUELL', label: 'Offene Einträge', icon: 'clock' },
  { id: 'ARCHIV', label: 'Archiv', icon: 'archive' },
  { id: 'BENUTZER', label: 'Benutzerverwaltung', icon: 'users' },
  { id: 'LOGBUCH', label: 'Logbuch', icon: 'list' },
  { id: 'ABRECHNUNG', label: 'Abrechnung', icon: 'money' },
  { id: 'ZUGANG', label: 'Zugriff', icon: 'key' },
];

function TabIcon({ icon }: { icon: string }) {
  if (icon === 'home') return <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1Z"/>;
  if (icon === 'clock') return <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>;
  if (icon === 'archive') return <><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/></>;
  if (icon === 'users') return <><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.5M17.5 14a6.5 6.5 0 0 1 4 6"/></>;
  if (icon === 'list') return <><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></>;
  if (icon === 'money') return <><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 9h2m10 6h2"/></>;
  return <><circle cx="8" cy="12" r="4"/><path d="m12 12 9-9M17 6l2 2M14 9l2 2"/></>;
}

export default function AdminSidebar({ user, activeTab, onSelect }: { user: { name: string; role: string }; activeTab: AdminTab; onSelect: (tab: AdminTab) => void }) {
  return (
    <aside className="maker-sidebar">
      <Link href="/dashboard" aria-label="MakerSpace Start"><Image src="/brand/makerspace.png" alt="MakerSpace Lübbecke e. V." className="maker-logo" width={938} height={530} sizes="(max-width: 650px) 135px, 196px" /></Link>
      <span className="maker-eyebrow sidebar-caption">Admin-Bereich</span>
      <nav className="maker-navigation" aria-label="Admin-Navigation">
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => onSelect(tab.id)} className={activeTab === tab.id ? 'maker-nav active' : 'maker-nav'} aria-current={activeTab === tab.id ? 'page' : undefined} style={{ width: '100%', border: 'none', cursor: 'pointer', background: 'transparent', font: 'inherit', textAlign: 'left' }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><TabIcon icon={tab.icon} /></svg>
            {tab.label}
          </button>
        ))}
      </nav>
      <Link href="/dashboard" className="maker-nav" style={{ width: '100%', border: 'none', cursor: 'pointer', textDecoration: 'none' }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M19 12H5m7-7-7 7 7 7"/></svg>
        Zurück zum Dashboard
      </Link>
      <div className="maker-profile"><span className="maker-avatar">{user.name.split(' ').map(part => part[0]).slice(0, 2).join('')}</span><div><strong>{user.name}</strong><p>Administrator</p></div></div>
    </aside>
  );
}
