import { randomUUID } from 'node:crypto';
import { AccessError, secureRoute } from '@/lib/api-access';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { validDraft } from '@/lib/space/draft';

export const GET = secureRoute("/api/space/draft", async () => {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  const userId = session.userId;
  const draft = await prisma.spaceDraft.findUnique({
    where: { userId }, include: { share: { select: { id: true, version: true } } },
  });
  return Response.json({
    share: draft?.share ?? null,
    userId, version: draft?.version ?? null, updatedAt: draft?.updatedAt ?? null,
    plan: draft ? JSON.parse(draft.plan) : null,
  });
});

export const PUT = secureRoute("/api/space/draft", async (request: Request) => {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  const { userId } = session;
  const { version, plan } = await request.json();
  if (!validDraft(plan) || (version !== null && typeof version !== 'string')) {
    throw new AccessError(400, 'Bitte Maße, Zuordnungen und Eingaben im Entwurf prüfen.');
  }
  const conflict = new AccessError(409, 'In einem anderen Fenster wurde gespeichert. Bitte lade den Entwurf neu.');
  const data = { version: randomUUID(), plan: JSON.stringify(plan), updatedAt: new Date() };
  if (version === null) {
    try {
      await prisma.spaceDraft.create({ data: { userId, ...data } });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw conflict;
      throw error;
    }
  } else {
    const result = await prisma.spaceDraft.updateMany({ where: { userId, version }, data });
    if (!result.count) throw conflict;
  }
  return Response.json({ version: data.version, updatedAt: data.updatedAt });
});
