import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getSession } from '@/lib/session';
import { memberScene, tourRoot } from '@/lib/space';

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'same-origin',
};

function contentType(file: string) {
  if (file === 'index.html' || file === 'entwurf.html') return 'text/html; charset=utf-8';
  if (file === 'stil.css' || file === 'entwurf.css') return 'text/css; charset=utf-8';
  if (file === 'img/logo.webp') return 'image/webp';
  if (/^(?:js|vendor\/three)(?:\/[a-zA-Z0-9_-]+)*\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.js$/.test(file))
    return 'text/javascript; charset=utf-8';
}

export async function GET(request: Request, context: RouteContext<'/3d/[[...asset]]'>) {
  const { asset } = await context.params;
  const file = asset?.join('/') ?? 'index.html';
  const level = new URL(request.url).searchParams.get('q');
  const q = level && /^[123]$/.test(level) ? level : null;
  if (!await getSession()) {
    if (file !== 'index.html') return new Response(null, { status: 401, headers });
    // The browser carries the original fragment through this redirect.
    const location = '/?rundgang=1' + (q ? '&q=' + q : '');
    return new Response(null, { status: 303, headers: { ...headers, Location: location } });
  }
  // Old QR codes and direct document requests enter the dashboard. Only the frame loads the viewer.
  if (!asset || (file === 'index.html' && request.headers.get('sec-fetch-dest') === 'document')) {
    const location = '/dashboard/rundgang' + (q ? '?q=' + q : '');
    return new Response(null, { status: 303, headers: { ...headers, Location: location } });
  }
  try {
    if (file === 'space.json') return Response.json(await memberScene(), { headers });
    const type = contentType(file);
    if (!type) return new Response(null, { status: 404, headers });
    const path = join(/* turbopackIgnore: true */ tourRoot(), file);
    const bytes = await readFile(/* turbopackIgnore: true */ path);
    return new Response(new Uint8Array(bytes), { headers: { ...headers, 'Content-Type': type } });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404, headers });
    throw error;
  }
}
