import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service";

@Injectable()
export class MenuRepository {
  constructor(private prisma: PrismaService) {}

  async createCategory(data: {
    restaurantId?: string;
    name: string;
    displayOrder: number;
    isActive?: boolean;
  }) {
    return this.prisma.category.create({ data });
  }

  async updateCategory(id: string, data: {
    restaurantId?: string;
    name?: string;
    displayOrder?: number;
    isActive?: boolean;
  }) {
    return this.prisma.category.update({ where: { id }, data });
  }

  async listCategories() {
    return this.prisma.category.findMany({
      orderBy: { displayOrder: "asc" },
      include: { items: true },
    });
  }

  async createMenuItem(data: {
    categoryId: string;
    name: string;
    description?: string;
    price: number;
    imageUrl?: string;
    isAvailable: boolean;
    displayOrder: number;
    modifierGroupIds: string[];
  }) {
    return this.prisma.menuItem.create({
      data: {
        categoryId: data.categoryId,
        name: data.name,
        description: data.description,
        price: data.price,
        imageUrl: data.imageUrl,
        isAvailable: data.isAvailable,
        displayOrder: data.displayOrder,
        modifierGroups: {
          create: data.modifierGroupIds.map((gid) => ({
            modifierGroup: { connect: { id: gid } },
          })),
        },
      },
      include: {
        modifierGroups: { include: { modifierGroup: true } },
      },
    });
  }

  async updateMenuItem(id: string, data: {
    categoryId?: string;
    name?: string;
    description?: string;
    price?: number;
    imageUrl?: string;
    isAvailable?: boolean;
    displayOrder?: number;
    modifierGroupIds?: string[];
  }) {
    const { modifierGroupIds, ...rest } = data;
    return this.prisma.menuItem.update({
      where: { id },
      data: {
        ...rest,
        modifierGroups:
          modifierGroupIds !== undefined
            ? {
                deleteMany: {},
                create: modifierGroupIds.map((gid) => ({
                  modifierGroup: { connect: { id: gid } },
                })),
              }
            : undefined,
      },
      include: {
        modifierGroups: { include: { modifierGroup: true } },
      },
    });
  }

  async listMenuItems() {
    return this.prisma.menuItem.findMany({
      orderBy: { displayOrder: "asc" },
      include: {
        modifierGroups: { include: { modifierGroup: true } },
      },
    });
  }

  async getMenuItem(id: string) {
    return this.prisma.menuItem.findUnique({
      where: { id },
      include: {
        modifierGroups: { include: { modifierGroup: { include: { modifiers: true } } } },
      },
    });
  }

  async createModifierGroup(data: {
    name: string;
    required?: boolean;
    minSelections: number;
    maxSelections: number;
    displayOrder: number;
  }) {
    return this.prisma.modifierGroup.create({ data });
  }

  async getModifierGroup(id: string) {
    return this.prisma.modifierGroup.findUnique({
      where: { id },
      include: { modifiers: true },
    });
  }

  /** All groups, so an import can match by name and reuse rather than duplicate. */
  async findAllModifierGroups() {
    return this.prisma.modifierGroup.findMany({
      orderBy: { displayOrder: "asc" },
      include: { modifiers: true },
    });
  }

  async updateModifierGroup(id: string, data: {
    name?: string;
    required?: boolean;
    minSelections?: number;
    maxSelections?: number;
    displayOrder?: number;
  }) {
    return this.prisma.modifierGroup.update({ where: { id }, data });
  }

  async createModifier(data: {
    modifierGroupId: string;
    name: string;
    priceAdjustment: number;
    isAvailable?: boolean;
    displayOrder: number;
  }) {
    return this.prisma.modifier.create({ data });
  }

  async getModifier(id: string) {
    return this.prisma.modifier.findUnique({ where: { id } });
  }

  async updateModifier(id: string, data: {
    modifierGroupId?: string;
    name?: string;
    priceAdjustment?: number;
    isAvailable?: boolean;
    displayOrder?: number;
  }) {
    return this.prisma.modifier.update({ where: { id }, data });
  }

  async deleteMenuItem(id: string) {
    await this.prisma.menuItemModifierGroup.deleteMany({ where: { menuItemId: id } });
    return this.prisma.menuItem.delete({ where: { id } });
  }

  async deleteCategory(id: string) {
    await this.prisma.menuItem.deleteMany({ where: { categoryId: id } });
    return this.prisma.category.delete({ where: { id } });
  }

  async getPublicMenu() {
    return this.prisma.category.findMany({
      orderBy: { displayOrder: "asc" },
      include: {
        items: {
          orderBy: { displayOrder: "asc" },
          include: {
            modifierGroups: {
              include: {
                modifierGroup: {
                  include: {
                    modifiers: {
                      orderBy: { displayOrder: "asc" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
  }
}
