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
  console.log('Booking table ready; existing application tables were not modified.');
} finally {
  await prisma.$disconnect();
}
