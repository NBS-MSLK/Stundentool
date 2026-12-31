import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
try {
  await prisma.$executeRaw`CREATE TABLE IF NOT EXISTS "SpaceDraft" (
    "userId" TEXT NOT NULL PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "version" TEXT NOT NULL, "plan" TEXT NOT NULL, "updatedAt" DATETIME NOT NULL
  )`;
  await prisma.spaceDraft.findFirst();
  await prisma.$executeRaw`CREATE TABLE IF NOT EXISTS "SpaceShare" (
    "userId" TEXT NOT NULL PRIMARY KEY REFERENCES "SpaceDraft"("userId") ON DELETE CASCADE ON UPDATE CASCADE,
    "id" TEXT NOT NULL UNIQUE, "version" TEXT NOT NULL, "plan" TEXT NOT NULL
  )`;
  await prisma.spaceShare.findFirst();
} finally {
  await prisma.$disconnect();
}
