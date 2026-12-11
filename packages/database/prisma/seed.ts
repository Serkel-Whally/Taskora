import dotenv from "dotenv";
dotenv.config({ path: "../backend/.env" });
import { PrismaClient, AdminRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!email || !password || password.length < 12) {
    throw new Error("Set ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD (minimum 12 characters) before seeding.");
  }
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.adminUser.upsert({
    where: { email },
    update: { passwordHash, active: true },
    create: { email, passwordHash, fullName: "Taskora Super Admin", role: AdminRole.SUPER_ADMIN },
  });
  const categories = [
    ["Surveys", "surveys"],
    ["App testing", "app-testing"],
    ["Website testing", "website-testing"],
    ["Data tasks", "data-tasks"],
    ["Research", "research"],
  ] as const;
  for (const [name, slug] of categories) {
    await prisma.taskCategory.upsert({ where: { slug }, update: { name }, create: { name, slug } });
  }
  console.log(`Bootstrap administrator ready: ${email}`);
  console.log("Default Taskora task categories are ready.");
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
