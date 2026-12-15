// Run once after switching to a new Firebase project:  npm run firebase:unlink
// Clears every stored Firebase link so each person's next verified sign-in re-links their existing account by email.
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
try {
  const { count } = await prisma.user.updateMany({ where: { firebaseUid: { not: null } }, data: { firebaseUid: null } });
  console.log(`Cleared ${count} Firebase link(s). Users re-link on their next sign-in with a verified email.`);
} finally { await prisma.$disconnect(); }
