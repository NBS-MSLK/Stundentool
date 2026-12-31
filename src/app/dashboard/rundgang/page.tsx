'use client';

import { useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

export default function Rundgang() {
  const frame = useRef<HTMLIFrameElement>(null);
  const router = useRouter();
  const params = useSearchParams();
  const level = params.get('q');
  const plan = params.get('plan');
  const quality = level && /^[123]$/.test(level) ? '?q=' + level : '';

  useEffect(() => {
    const viewer = frame.current;
    if (!viewer) return;
    if (window.matchMedia('(max-width: 650px)').matches) {
      document.querySelector('.maker-navigation [aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    }
    const load = () => {
      const hash = /^#[a-z0-9-]+$/.test(location.hash) ? location.hash : '';
      const url = new URL('/3d/index.html' + quality, location.origin);
      if (plan && /^(me|[a-f0-9-]{36})$/.test(plan)) url.searchParams.set('plan', plan);
      viewer.contentWindow?.location.replace(url.href + hash);
    };
    load();
    // Dashboard links can unmount the iframe without triggering beforeunload.
    const guard = (event: MouseEvent) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
      const link = event.target.closest('a');
      if (!link || link.target === '_blank' || !viewer.contentDocument?.body?.hasAttribute('data-unsaved')) return;
      if (!window.confirm('Du hast ungespeicherte Änderungen am Entwurf. Trotzdem verlassen?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', guard, true);
    window.addEventListener('hashchange', load);
    return () => {
      document.removeEventListener('click', guard, true);
      window.removeEventListener('hashchange', load);
    };
  }, [quality, plan]);

  function connectViewer() {
    const doc = frame.current?.contentDocument;
    if (!doc || doc.URL === 'about:blank') return;
    // A session that expired while opening the viewer needs a top-level login.
    if (doc.location.pathname === '/') {
      window.location.replace('/3d' + quality + window.location.hash);
      return;
    }
    doc.addEventListener('click', event => {
      const link = (event.target as Element).closest('a');
      if (!link || link.origin !== location.origin || !link.pathname.startsWith('/dashboard')) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      router.push(link.pathname + link.search + link.hash);
    });
  }

  return (
    <main className="maker-tour">
      <iframe ref={frame} title="3D-Rundgang durch den MakerSpace" allow="clipboard-write" onLoad={connectViewer} />
    </main>
  );
}
