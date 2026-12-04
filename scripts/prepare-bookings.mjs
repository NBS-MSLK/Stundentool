import { PrismaClient } from '@prisma/client';

// Add only the booking table. Never synchronize or rebuild existing application tables on startup.
const prisma = new PrismaClient();
try {
  await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON');
  await prisma.$transaction([
    prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "Booking" ("id" TEXT PRIMARY KEY NOT NULL, "suggestionId" TEXT NOT NULL, "userId" TEXT NOT NULL, "startTime" DATETIME NOT NULL, "endTime" DATETIME NOT NULL, "note" TEXT, "status" TEXT NOT NULL DEFAULT \'ACTIVE\', "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "cancelledAt" DATETIME, CONSTRAINT "Booking_suggestionId_fkey" FOREIGN KEY ("suggestionId") REFERENCES "EquipmentSuggestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE)'),
    prisma.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "Booking_suggestionId_startTime_idx" ON "Booking"("suggestionId", "startTime")'),
    prisma.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "Booking_userId_idx" ON "Booking"("userId")'),
    prisma.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "Booking_status_idx" ON "Booking"("status")'),
  ]);
  await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "MachineAccess" ("id" TEXT PRIMARY KEY NOT NULL, "userId" TEXT NOT NULL, "suggestionId" TEXT NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "MachineAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT "MachineAccess_suggestionId_fkey" FOREIGN KEY ("suggestionId") REFERENCES "EquipmentSuggestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE)');
  await prisma.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "MachineAccess_userId_suggestionId_key" ON "MachineAccess"("userId", "suggestionId")');
  const info = await prisma.$queryRawUnsafe('PRAGMA table_info("Booking")');
  const cols = new Set(info.map(r => r.name));
  const additions = [
    ['actualEndTime', 'DATETIME'],
    ['inkMl', 'REAL'],
    ['editCount', 'INTEGER NOT NULL DEFAULT 0'],
    ['billedAt', 'DATETIME'],
  ];
  for (const [name, type] of additions) {
    if (!cols.has(name)) await prisma.$executeRawUnsafe(`ALTER TABLE "Booking" ADD COLUMN "${name}" ${type}`);
  }
  console.log('Booking table ready; existing application tables were not modified.');
} finally {
  await prisma.$disconnect();
}
