import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2] || process.env.USER_EMAIL;
  const password = process.argv[3] || process.env.USER_PASSWORD;
  const role = process.argv[4] || process.env.USER_ROLE || "admin";

  if (!email || !password) {
    console.log("Usage: npx tsx scripts/create-user.ts <email> <password> [role]");
    console.log("Example: npx tsx scripts/create-user.ts admin@example.com MySecurePassword123 admin");
    process.exit(1);
  }

  console.log(`🔑 Creating/Updating user: ${email} with role "${role}"...`);

  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      passwordHash,
      role,
    },
    create: {
      email,
      passwordHash,
      role,
    },
  });

  console.log(`✅ User successfully saved!`);
  console.log(`   ID: ${user.id}`);
  console.log(`   Email: ${user.email}`);
  console.log(`   Role: ${user.role}`);
}

main()
  .catch((err) => {
    console.error("❌ Failed to create user:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
