import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { seedIndianMenu } from "./indian-menu";

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_PRODUCTION_SEED !== "true") {
    throw new Error(
      "🚨 DANGER: Database seeding is disabled in production to prevent destructive data loss. Set ALLOW_PRODUCTION_SEED=true if you explicitly intend to execute this."
    );
  }

  console.log("🌱 Starting database seed...");

  // Clean existing data
  await prisma.orderItemModifier.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.orderEvent.deleteMany();
  await prisma.loyaltyTransaction.deleteMany();
  await prisma.loyaltyAccount.deleteMany();
  await prisma.order.deleteMany();
  await prisma.menuItemModifierGroup.deleteMany();
  await prisma.modifier.deleteMany();
  await prisma.modifierGroup.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.category.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.restaurant.deleteMany();
  await prisma.user.deleteMany();

  // 1. Restaurant & White-Label Branding
  const restaurant = await prisma.restaurant.create({
    data: {
      name: "Sample Bistro",
      slug: "default",
      timezone: "Asia/Kolkata",
      branding: {
        create: {
          businessName: "Sample Bistro",
          tagline: "Hospitality Operations",
          appTitle: "Sample Bistro — Restaurant Operations",
          primaryColor: "#914F59",
          primaryDarkColor: "#542B35",
          secondaryColor: "#D6BDA5",
          accentColor: "#B87950",
          backgroundColor: "#F5F0E9",
          surfaceColor: "#FFFFFF",
          textPrimaryColor: "#292725",
          textSecondaryColor: "#827A74",
          borderColor: "#E5DCD2",
          fontHeading: "Plus Jakarta Sans",
          fontBody: "Inter",
          footerText: "Sample Bistro Hospitality Group",
        },
      },
    },
  });

  // 2. Staff Users (scoped to restaurant)
  const passwordHash = await bcrypt.hash("password123", 10);
  await prisma.user.createMany({
    data: [
      { email: "admin@example.com", name: "Platform Admin", passwordHash, role: "admin", restaurantId: restaurant.id },
      { email: "staff@example.com", name: "Floor Staff", passwordHash, role: "staff", restaurantId: restaurant.id },
      { email: "test@test.com", name: "Test Operator", passwordHash, role: "staff", restaurantId: restaurant.id },
    ],
  });

  // 3. Indian Restaurant Menu (Modifier Groups, Categories & Items in INR)
  await seedIndianMenu(prisma, restaurant.id);

  // 4. Customers & Loyalty Accounts
  const customers = [
    { name: "Alice Smith", phone: "+15551000001", email: "alice@example.com", initialLoyalty: 150 },
    { name: "Bob Jones", phone: "+15551000002", email: "bob@example.com", initialLoyalty: 45 },
    { name: "Charlie Brown", phone: "+15551000003", email: "charlie@example.com", initialLoyalty: 320 },
    { name: "Diana Prince", phone: "+15551000004", email: "diana@example.com", initialLoyalty: 80 },
    { name: "Ethan Hunt", phone: "+15551000005", email: "ethan@example.com", initialLoyalty: 0 },
  ];

  for (const cust of customers) {
    const createdCustomer = await prisma.customer.create({
      data: {
        name: cust.name,
        phone: cust.phone,
        email: cust.email,
      },
    });

    if (cust.initialLoyalty > 0) {
      await prisma.loyaltyAccount.create({
        data: {
          customerId: createdCustomer.id,
          currentBalance: cust.initialLoyalty,
        },
      });

      await prisma.loyaltyTransaction.create({
        data: {
          customerId: createdCustomer.id,
          points: cust.initialLoyalty,
          type: "EARN",
          reason: "Initial signup welcome bonus",
        },
      });
    }
  }

  console.log("✅ Seed completed successfully!");
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
