import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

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

  // 3. Modifier Groups & Modifiers
  const sizeGroup = await prisma.modifierGroup.create({
    data: {
      name: "Patty Size",
      required: true,
      minSelections: 1,
      maxSelections: 1,
      displayOrder: 1,
      modifiers: {
        create: [
          { name: "Single Patty (1/4 lb)", priceAdjustment: 0.0, displayOrder: 1 },
          { name: "Double Patty (1/2 lb)", priceAdjustment: 3.5, displayOrder: 2 },
          { name: "Triple Monster (3/4 lb)", priceAdjustment: 6.0, displayOrder: 3 },
        ],
      },
    },
  });

  const toppingsGroup = await prisma.modifierGroup.create({
    data: {
      name: "Extra Toppings",
      required: false,
      minSelections: 0,
      maxSelections: 4,
      displayOrder: 2,
      modifiers: {
        create: [
          { name: "Aged Cheddar", priceAdjustment: 1.5, displayOrder: 1 },
          { name: "Crispy Bacon", priceAdjustment: 2.0, displayOrder: 2 },
          { name: "Caramelized Onions", priceAdjustment: 1.0, displayOrder: 3 },
          { name: "Truffle Aioli", priceAdjustment: 1.75, displayOrder: 4 },
        ],
      },
    },
  });

  const drinkSizeGroup = await prisma.modifierGroup.create({
    data: {
      name: "Drink Size",
      required: true,
      minSelections: 1,
      maxSelections: 1,
      displayOrder: 1,
      modifiers: {
        create: [
          { name: "Regular (16oz)", priceAdjustment: 0.0, displayOrder: 1 },
          { name: "Large (24oz)", priceAdjustment: 1.25, displayOrder: 2 },
          { name: "Jumbo (32oz)", priceAdjustment: 2.0, displayOrder: 3 },
        ],
      },
    },
  });

  // 4. Categories
  const catBurgers = await prisma.category.create({
    data: { restaurantId: restaurant.id, name: "Signature Burgers", displayOrder: 1 },
  });

  const catSides = await prisma.category.create({
    data: { restaurantId: restaurant.id, name: "Sides & Starters", displayOrder: 2 },
  });

  const catDrinks = await prisma.category.create({
    data: { restaurantId: restaurant.id, name: "Craft Beverages", displayOrder: 3 },
  });

  const catDesserts = await prisma.category.create({
    data: { restaurantId: restaurant.id, name: "Decadent Desserts", displayOrder: 4 },
  });

  // 5. 30 Menu Items
  const itemsData = [
    // Burgers (8 items)
    { categoryId: catBurgers.id, name: "The Classic Cheeseburger", price: 11.99, description: "Angus beef, cheddar, lettuce, tomato, house sauce.", displayOrder: 1, modifierGroupIds: [sizeGroup.id, toppingsGroup.id] },
    { categoryId: catBurgers.id, name: "Smoky Bacon BBQ Burger", price: 14.49, description: "Smoked bacon, onion rings, BBQ sauce, Swiss cheese.", displayOrder: 2, modifierGroupIds: [sizeGroup.id, toppingsGroup.id] },
    { categoryId: catBurgers.id, name: "Truffle Mushroom Swiss", price: 15.99, description: "Sautéed wild mushrooms, truffle mayo, Swiss cheese.", displayOrder: 3, modifierGroupIds: [sizeGroup.id, toppingsGroup.id] },
    { categoryId: catBurgers.id, name: "Fiery Jalapeño Crunch", price: 13.99, description: "Jalapeño poppers, pepper jack cheese, spicy chipotle mayo.", displayOrder: 4, modifierGroupIds: [sizeGroup.id, toppingsGroup.id] },
    { categoryId: catBurgers.id, name: "Plant-Power Beyond Burger", price: 14.99, description: "100% plant-based patty, vegan cheddar, avocado, alfalfa.", displayOrder: 5, modifierGroupIds: [toppingsGroup.id] },
    { categoryId: catBurgers.id, name: "The Breakfast Beast Burger", price: 16.49, description: "Fried egg, hash brown, bacon, maple glaze.", displayOrder: 6, modifierGroupIds: [sizeGroup.id, toppingsGroup.id] },
    { categoryId: catBurgers.id, name: "Blue Cheese & Fig Jam Burger", price: 15.49, description: "Crumbled Stilton blue cheese, sweet fig spread, arugula.", displayOrder: 7, modifierGroupIds: [sizeGroup.id, toppingsGroup.id] },
    { categoryId: catBurgers.id, name: "Triple Bypass Monster", price: 18.99, description: "Triple beef patty, quad cheese, triple bacon, mayo.", displayOrder: 8, modifierGroupIds: [toppingsGroup.id] },

    // Sides (8 items)
    { categoryId: catSides.id, name: "Golden Sea Salt Fries", price: 4.99, description: "Crispy cut potatoes tossed in Maldon sea salt.", displayOrder: 1, modifierGroupIds: [] },
    { categoryId: catSides.id, name: "Truffle Parmesan Fries", price: 7.49, description: "Tossed in white truffle oil, fresh parsley, shredded parmesan.", displayOrder: 2, modifierGroupIds: [] },
    { categoryId: catSides.id, name: "Crispy Beer-Battered Onion Rings", price: 6.49, description: "Served with smoked paprika aioli.", displayOrder: 3, modifierGroupIds: [] },
    { categoryId: catSides.id, name: "Loaded Chili Cheese Fries", price: 8.99, description: "House beef chili, melted cheddar, scallions, sour cream.", displayOrder: 4, modifierGroupIds: [] },
    { categoryId: catSides.id, name: "Sweet Potato Wedges", price: 5.99, description: "Served with honey mustard dipping sauce.", displayOrder: 5, modifierGroupIds: [] },
    { categoryId: catSides.id, name: "Mozzarella Stuffed Sticks", price: 7.99, description: "6 golden sticks served with warm marinara.", displayOrder: 6, modifierGroupIds: [] },
    { categoryId: catSides.id, name: "Spicy Buffalo Wings (8pcs)", price: 11.99, description: "Tossed in classic hot sauce with ranch dip.", displayOrder: 7, modifierGroupIds: [] },
    { categoryId: catSides.id, name: "Garlic Butter Pretzel Bites", price: 6.99, description: "Warm pretzel bites with warm beer cheese dip.", displayOrder: 8, modifierGroupIds: [] },

    // Drinks (8 items)
    { categoryId: catDrinks.id, name: "Fountain Cola", price: 2.99, description: "Crispy, refreshing soda.", displayOrder: 1, modifierGroupIds: [drinkSizeGroup.id] },
    { categoryId: catDrinks.id, name: "Zero Sugar Cola", price: 2.99, description: "Zero sugar, maximum taste.", displayOrder: 2, modifierGroupIds: [drinkSizeGroup.id] },
    { categoryId: catDrinks.id, name: "House-Brewed Iced Tea", price: 3.49, description: "Sweetened or unsweetened fresh black tea.", displayOrder: 3, modifierGroupIds: [drinkSizeGroup.id] },
    { categoryId: catDrinks.id, name: "Handcrafted Lemonade", price: 3.99, description: "Freshly squeezed lemons, cane sugar.", displayOrder: 4, modifierGroupIds: [drinkSizeGroup.id] },
    { categoryId: catDrinks.id, name: "Strawberry Basil Tonic", price: 4.99, description: "Muddled strawberries, fresh basil, sparkling water.", displayOrder: 5, modifierGroupIds: [drinkSizeGroup.id] },
    { categoryId: catDrinks.id, name: "Classic Vanilla Milkshake", price: 5.99, description: "Real Madagascar vanilla bean ice cream.", displayOrder: 6, modifierGroupIds: [] },
    { categoryId: catDrinks.id, name: "Double Chocolate Fudge Shake", price: 6.49, description: "Rich chocolate syrup, cocoa nibs, whipped cream.", displayOrder: 7, modifierGroupIds: [] },
    { categoryId: catDrinks.id, name: "Salted Caramel Shake", price: 6.49, description: "Caramel drizzle, sea salt, vanilla crunch.", displayOrder: 8, modifierGroupIds: [] },

    // Desserts (6 items)
    { categoryId: catDesserts.id, name: "Warm Chocolate Lava Cake", price: 7.99, description: "Molten chocolate center served with vanilla scoop.", displayOrder: 1, modifierGroupIds: [] },
    { categoryId: catDesserts.id, name: "New York Style Cheesecake", price: 6.99, description: "Creamy cheesecake with strawberry coulis.", displayOrder: 2, modifierGroupIds: [] },
    { categoryId: catDesserts.id, name: "Cinnamon Sugar Churros", price: 5.99, description: "Served with warm dulce de leche dip.", displayOrder: 3, modifierGroupIds: [] },
    { categoryId: catDesserts.id, name: "Fudge Brownie Sundae", price: 7.49, description: "Warm brownie, 2 scoops vanilla ice cream, hot fudge.", displayOrder: 4, modifierGroupIds: [] },
    { categoryId: catDesserts.id, name: "Key Lime Pie Slice", price: 6.49, description: "Tangy Key lime custard in graham cracker crust.", displayOrder: 5, modifierGroupIds: [] },
    { categoryId: catDesserts.id, name: "Apple Cinnamon Cobbler", price: 6.99, description: "Warm spiced apples, oat crumble topping.", displayOrder: 6, modifierGroupIds: [] },
  ];

  for (const item of itemsData) {
    const { modifierGroupIds, ...itemFields } = item;
    const createdItem = await prisma.menuItem.create({
      data: itemFields,
    });

    if (modifierGroupIds.length > 0) {
      await prisma.menuItemModifierGroup.createMany({
        data: modifierGroupIds.map((groupId) => ({
          menuItemId: createdItem.id,
          modifierGroupId: groupId,
        })),
      });
    }
  }

  // 6. Customers & Loyalty Accounts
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
