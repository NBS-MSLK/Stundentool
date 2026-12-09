import {PrismaClient} from '@prisma/client';
const prisma=new PrismaClient();
try { await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON');
 await prisma.$transaction(async tx=>{
 await tx.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "Document" ("id" TEXT PRIMARY KEY NOT NULL, "title" TEXT NOT NULL, "category" TEXT NOT NULL, "description" TEXT NOT NULL, "authorId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE, "pdfKey" TEXT NOT NULL, "pdfName" TEXT NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL)');
 }); console.log('Dokumente vorbereitet.');
} finally {await prisma.$disconnect();}