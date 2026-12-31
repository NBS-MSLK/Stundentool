import { randomUUID } from 'node:crypto';
import { AccessError, secureRoute } from '@/lib/api-access';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { validDraft } from '@/lib/space/draft';

async function account() {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  return session.userId;
}

function title(name: string) {
  const first = name.trim().split(/\s+/)[0] || 'Mitglied';
  return first + (/[sßxz]$/i.test(first) ? '’' : 's') + ' Entwurf';
}

const author = { select: { user: { select: { name: true } } } };
export const GET = secureRoute("/api/space/shared", async (request: Request) => {
  const userId = await account();
  const id = new URL(request.url).searchParams.get('id');
  if (id !== null) {
    const share = await prisma.spaceShare.findUnique({
      where: { id }, select: { draft: author, plan: true },
    });
    if (!share) throw new AccessError(404, 'Diese Freigabe ist nicht mehr verfügbar.');
    return Response.json({ title: title(share.draft.user.name), plan: JSON.parse(share.plan) });
  }
  const shares = await prisma.spaceShare.findMany({
    where: { userId: { not: userId } }, select: { id: true, draft: author },
    orderBy: { draft: { user: { name: 'asc' } } },
  });
  const counts = new Map<string, number>();
  return Response.json(shares.map(share => {
    const label = title(share.draft.user.name);
    const number = (counts.get(label) ?? 0) + 1;
    counts.set(label, number);
    return { id: share.id, title: number === 1 ? label : label + ' (' + number + ')' };
  }));
});

const stale = () => new AccessError(409, 'Entwurf oder Freigabe wurde geändert. Bitte neu laden.');

export const PUT = secureRoute("/api/space/shared", async (request: Request) => {
  const userId = await account();
  const { version, previous } = await request.json();
  if (typeof version !== 'string' || (previous !== null && typeof previous !== 'string')) {
    throw new AccessError(400, 'Bitte zuerst den Entwurf speichern.');
  }
  const id = randomUUID();
  await prisma.$transaction(async tx => {
    const draft = await tx.spaceDraft.findUnique({
      where: { userId }, include: { share: { select: { id: true } } },
    });
    if (!draft || draft.version !== version || (draft.share?.id ?? null) !== previous) throw stale();
    // Only the saved snapshot can be released. Never copy private notes into shared storage.
    const plan = JSON.parse(draft.plan);
    if (!validDraft(plan)) throw new AccessError(400, 'Der Raumplan ist ungültig.');
    plan.placements = plan.placements.map((p: { id: string; in?: string }) => ({ id: p.id, in: p.in }));
    const data = { id, version, plan: JSON.stringify(plan) };
    if (previous === null) {
      await tx.spaceShare.create({ data: { userId, ...data } });
    } else {
      const result = await tx.spaceShare.updateMany({ where: { userId, id: previous }, data });
      if (!result.count) throw stale();
    }
  });
  return Response.json({ id, version });
});

export const DELETE = secureRoute("/api/space/shared", async (request: Request) => {
  const userId = await account();
  const { id } = await request.json();
  if (typeof id !== 'string') throw new AccessError(400, 'Freigabe fehlt.');
  const result = await prisma.spaceShare.deleteMany({ where: { userId, id } });
  if (!result.count) throw stale();
  return Response.json({ ok: true });
});
