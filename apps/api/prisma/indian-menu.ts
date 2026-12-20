import { PrismaClient } from "@prisma/client";

export async function seedIndianMenu(prisma: PrismaClient, restaurantId: string) {
  // Modifier Groups & Modifiers
  const spiceLevelGroup = await prisma.modifierGroup.create({
    data: {
      name: "Spice Level",
      required: true,
      minSelections: 1,
      maxSelections: 1,
      displayOrder: 1,
      modifiers: {
        create: [
          { name: "Mild", priceAdjustment: 0, displayOrder: 1 },
          { name: "Medium", priceAdjustment: 0, displayOrder: 2 },
          { name: "Spicy", priceAdjustment: 0, displayOrder: 3 },
          { name: "Extra Spicy (Desi Hot)", priceAdjustment: 0, displayOrder: 4 },
        ],
      },
    },
  });

  const addOnsGroup = await prisma.modifierGroup.create({
    data: {
      name: "Add-Ons",
      required: false,
      minSelections: 0,
      maxSelections: 4,
      displayOrder: 2,
      modifiers: {
        create: [
          { name: "Extra Butter", priceAdjustment: 30, displayOrder: 1 },
          { name: "Extra Paneer", priceAdjustment: 70, displayOrder: 2 },
          { name: "Boondi Raita", priceAdjustment: 60, displayOrder: 3 },
          { name: "Roasted Papad (2 pcs)", priceAdjustment: 40, displayOrder: 4 },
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
          { name: "Regular (300mL)", priceAdjustment: 0, displayOrder: 1 },
          { name: "Large (500mL)", priceAdjustment: 40, displayOrder: 2 },
        ],
      },
    },
  });

  // Categories (7)
  const catStarters = await prisma.category.create({
    data: { restaurantId, name: "Starters & Tandoor", displayOrder: 1 },
  });

  const catVegMains = await prisma.category.create({
    data: { restaurantId, name: "Veg Main Course", displayOrder: 2 },
  });

  const catNonVegMains = await prisma.category.create({
    data: { restaurantId, name: "Non-Veg Main Course", displayOrder: 3 },
  });

  const catBiryani = await prisma.category.create({
    data: { restaurantId, name: "Biryani & Rice", displayOrder: 4 },
  });

  const catBreads = await prisma.category.create({
    data: { restaurantId, name: "Indian Breads (Tandoor)", displayOrder: 5 },
  });

  const catBeverages = await prisma.category.create({
    data: { restaurantId, name: "Beverages", displayOrder: 6 },
  });

  const catDesserts = await prisma.category.create({
    data: { restaurantId, name: "Indian Desserts", displayOrder: 7 },
  });

  // Menu Items (39 authentic Indian dishes priced in INR)
  const itemsData = [
    // Starters & Tandoor (7 items)
    {
      categoryId: catStarters.id,
      name: "Punjabi Samosa (2 pcs)",
      price: 90,
      description: "Crispy hand-folded pastry stuffed with spiced potatoes and green peas, served with mint & tamarind chutney.",
      displayOrder: 1,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catStarters.id,
      name: "Paneer Tikka",
      price: 280,
      description: "Cottage cheese cubes marinated in hung curd and Kashmiri spices, charred in a clay tandoor.",
      displayOrder: 2,
      modifierGroupIds: [spiceLevelGroup.id],
    },
    {
      categoryId: catStarters.id,
      name: "Hara Bhara Kabab (6 pcs)",
      price: 240,
      description: "Pan-seared spinach, green pea, and potato patties topped with roasted cashew.",
      displayOrder: 3,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catStarters.id,
      name: "Crispy Veg Pakora Platter",
      price: 180,
      description: "Assorted onion, potato, and spinach fritters in spiced gram flour batter.",
      displayOrder: 4,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catStarters.id,
      name: "Tandoori Chicken (Half)",
      price: 340,
      description: "Bone-in chicken marinated overnight in yogurt, ginger-garlic, and tandoori masala, roasted over charcoal.",
      displayOrder: 5,
      modifierGroupIds: [spiceLevelGroup.id],
    },
    {
      categoryId: catStarters.id,
      name: "Chicken Tikka",
      price: 360,
      description: "Tender boneless chicken thighs char-grilled in the tandoor with smoky red spices.",
      displayOrder: 6,
      modifierGroupIds: [spiceLevelGroup.id],
    },
    {
      categoryId: catStarters.id,
      name: "Mutton Seekh Kabab",
      price: 410,
      description: "Minced spiced lamb skewers roasted in the tandoor, served with laccha onion and mint chutney.",
      displayOrder: 7,
      modifierGroupIds: [spiceLevelGroup.id],
    },

    // Veg Main Course (7 items)
    {
      categoryId: catVegMains.id,
      name: "Paneer Butter Masala",
      price: 310,
      description: "Soft cottage cheese simmered in a rich, creamy tomato-cashew gravy finished with butter and kasuri methi.",
      displayOrder: 1,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catVegMains.id,
      name: "Kadai Paneer",
      price: 320,
      description: "Cottage cheese tossed with bell peppers, onions, and freshly pounded coriander-red chilli masala.",
      displayOrder: 2,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catVegMains.id,
      name: "Palak Paneer",
      price: 300,
      description: "Fresh paneer cubes folded into slow-cooked velvety spinach tempered with roasted garlic.",
      displayOrder: 3,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catVegMains.id,
      name: "Dal Makhani",
      price: 270,
      description: "Whole black urad lentils slow-simmered overnight with tomatoes, cream, and white butter.",
      displayOrder: 4,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catVegMains.id,
      name: "Dal Tadka",
      price: 220,
      description: "Yellow toor and moong lentils tempered with ghee, cumin, garlic, and whole red chillies.",
      displayOrder: 5,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catVegMains.id,
      name: "Chole Masala",
      price: 240,
      description: "Amritsari-style chickpeas cooked in an aromatic onion-tomato gravy with roasted pomegranate and garam masala.",
      displayOrder: 6,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catVegMains.id,
      name: "Malai Kofta",
      price: 330,
      description: "Golden paneer and potato dumplings served in a silky saffron-cashew cream sauce.",
      displayOrder: 7,
      modifierGroupIds: [addOnsGroup.id],
    },

    // Non-Veg Main Course (5 items)
    {
      categoryId: catNonVegMains.id,
      name: "Butter Chicken (Murgh Makhani)",
      price: 380,
      description: "Tandoor-roasted chicken tikka simmered in a velvety spiced tomato and butter gravy.",
      displayOrder: 1,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catNonVegMains.id,
      name: "Chicken Tikka Masala",
      price: 390,
      description: "Char-grilled chicken pieces folded into a robust, spiced onion-tomato masala.",
      displayOrder: 2,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catNonVegMains.id,
      name: "Kadai Chicken",
      price: 380,
      description: "Succulent chicken cooked in a traditional iron wok with capsicum, tomatoes, and crushed whole spices.",
      displayOrder: 3,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catNonVegMains.id,
      name: "Kashmiri Rogan Josh",
      price: 480,
      description: "Slow-braised tender lamb cooked in Kashmiri red chilli, fennel, and aromatic whole-spice gravy.",
      displayOrder: 4,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catNonVegMains.id,
      name: "Goan Fish Curry",
      price: 440,
      description: "Fresh coastal fish simmered in tangy coconut, kokum, and roasted red chilli curry.",
      displayOrder: 5,
      modifierGroupIds: [spiceLevelGroup.id],
    },

    // Biryani & Rice (5 items)
    {
      categoryId: catBiryani.id,
      name: "Hyderabadi Chicken Dum Biryani",
      price: 360,
      description: "Long-grain aged basmati rice and spiced chicken slow-cooked on dum with saffron, mint, and caramelized onions; served with raita.",
      displayOrder: 1,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catBiryani.id,
      name: "Lucknowi Mutton Biryani",
      price: 460,
      description: "Aromatic Awadhi-style slow-cooked mutton layered with saffron-infused basmati rice and whole spices; served with raita.",
      displayOrder: 2,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catBiryani.id,
      name: "Subz Veg Dum Biryani",
      price: 280,
      description: "Seasonal vegetables and paneer layered with fragrant basmati rice, fried onions, and fresh mint; served with raita.",
      displayOrder: 3,
      modifierGroupIds: [spiceLevelGroup.id, addOnsGroup.id],
    },
    {
      categoryId: catBiryani.id,
      name: "Jeera Rice",
      price: 160,
      description: "Steamed basmati rice tempered with desi ghee and roasted cumin seeds.",
      displayOrder: 4,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catBiryani.id,
      name: "Steamed Basmati Rice",
      price: 130,
      description: "Fluffy aromatic long-grain basmati rice.",
      displayOrder: 5,
      modifierGroupIds: [] as string[],
    },

    // Indian Breads (Tandoor) (6 items)
    {
      categoryId: catBreads.id,
      name: "Butter Naan",
      price: 65,
      description: "Soft tandoor-baked leavened flatbread brushed generously with melted butter.",
      displayOrder: 1,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catBreads.id,
      name: "Garlic Naan",
      price: 80,
      description: "Crisp tandoori naan topped with freshly minced roasted garlic, butter, and coriander.",
      displayOrder: 2,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catBreads.id,
      name: "Plain Tandoori Roti",
      price: 35,
      description: "Traditional whole-wheat flatbread baked crisp on the tandoor wall.",
      displayOrder: 3,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catBreads.id,
      name: "Butter Tandoori Roti",
      price: 45,
      description: "Whole-wheat tandoori roti finished with salted butter.",
      displayOrder: 4,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catBreads.id,
      name: "Laccha Paratha",
      price: 75,
      description: "Multi-layered flaky whole-wheat paratha brushed with desi ghee.",
      displayOrder: 5,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catBreads.id,
      name: "Stuffed Aloo Kulcha",
      price: 110,
      description: "Tandoori flatbread stuffed with spiced mashed potato and fresh herbs, served with butter.",
      displayOrder: 6,
      modifierGroupIds: [] as string[],
    },

    // Beverages (5 items)
    {
      categoryId: catBeverages.id,
      name: "Mango Lassi",
      price: 140,
      description: "Thick chilled yogurt blended with Alphonso mango pulp and a hint of cardamom.",
      displayOrder: 1,
      modifierGroupIds: [drinkSizeGroup.id],
    },
    {
      categoryId: catBeverages.id,
      name: "Sweet Punjabi Lassi",
      price: 110,
      description: "Traditional churned sweet yogurt topped with malai and crushed pistachios.",
      displayOrder: 2,
      modifierGroupIds: [drinkSizeGroup.id],
    },
    {
      categoryId: catBeverages.id,
      name: "Masala Chaas",
      price: 80,
      description: "Cooling spiced buttermilk with roasted cumin, mint, ginger, and black salt.",
      displayOrder: 3,
      modifierGroupIds: [drinkSizeGroup.id],
    },
    {
      categoryId: catBeverages.id,
      name: "Fresh Lime Soda",
      price: 90,
      description: "Sparkling freshly squeezed lime with your choice of sweet or salted masala twist.",
      displayOrder: 4,
      modifierGroupIds: [drinkSizeGroup.id],
    },
    {
      categoryId: catBeverages.id,
      name: "Kulhad Masala Chai",
      price: 60,
      description: "Assam tea brewed with fresh ginger, green cardamom, and creamy milk.",
      displayOrder: 5,
      modifierGroupIds: [] as string[],
    },

    // Indian Desserts (4 items)
    {
      categoryId: catDesserts.id,
      name: "Gulab Jamun (2 pcs)",
      price: 110,
      description: "Warm golden khoya dumplings soaked in rose and cardamom sugar syrup.",
      displayOrder: 1,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catDesserts.id,
      name: "Rasmalai (2 pcs)",
      price: 140,
      description: "Soft cottage cheese patties steeped in chilled saffron-pistachio sweetened milk.",
      displayOrder: 2,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catDesserts.id,
      name: "Gajar Ka Halwa",
      price: 160,
      description: "Slow-cooked red winter carrots in milk, desi ghee, khoya, and toasted cashews.",
      displayOrder: 3,
      modifierGroupIds: [] as string[],
    },
    {
      categoryId: catDesserts.id,
      name: "Kesar Pista Kulfi",
      price: 130,
      description: "Traditional dense Indian ice cream infused with Kashmiri saffron and chopped pistachios.",
      displayOrder: 4,
      modifierGroupIds: [] as string[],
    },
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

  return {
    categories: 7,
    items: itemsData.length,
    modifierGroups: 3,
  };
}

export async function replaceRestaurantMenu(prisma: PrismaClient, restaurantId: string) {
  await prisma.menuItemModifierGroup.deleteMany();
  await prisma.modifier.deleteMany();
  await prisma.modifierGroup.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.category.deleteMany();

  return seedIndianMenu(prisma, restaurantId);
}
