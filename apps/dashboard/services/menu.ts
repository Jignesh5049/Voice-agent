import { MenuItem } from "../types";
import { apiClient } from "../lib/api-client";
import { mapBackendMenuItemToUI } from "../lib/adapters";


export interface ImportRowError {
  line: number;
  column?: string;
  message: string;
}

export interface ImportPlannedRow {
  line: number;
  action: 'create' | 'update' | 'unchanged';
  category: string;
  name: string;
  price: number;
  createsCategory: boolean;
  changes: string[];
  menuItemId?: string;
}

export interface ImportPlan {
  rows: ImportPlannedRow[];
  errors: ImportRowError[];
  categoriesToCreate: string[];
  summary: { total: number; create: number; update: number; unchanged: number; failed: number };
  applied: boolean;
}
export const menuService = {
  async getMenuItems(): Promise<MenuItem[]> {
    const categories = await apiClient.get<any[]>("/menu");
    const itemsList: MenuItem[] = [];

    for (const cat of categories) {
      for (const item of cat.items || []) {
        itemsList.push(
          mapBackendMenuItemToUI({
            ...item,
            category: { name: cat.name },
          }),
        );
      }
    }

    return itemsList;
  },

  async getCategories(): Promise<any[]> {
    return apiClient.get<any[]>("/menu");
  },

  async ensureCategoryId(categoryName: string): Promise<string> {
    const categories = await this.getCategories();
    const match = categories.find((c) => c.name.toLowerCase() === categoryName.toLowerCase());
    if (match) {
      return match.id;
    }
    const created = await this.addCategory(categoryName);
    return created.id;
  },

  async addCategory(name: string, displayOrder = 0): Promise<any> {
    return apiClient.post("/menu/categories", { name, displayOrder });
  },

  async addMenuItem(payload: {
    categoryId?: string;
    categoryName?: string;
    name: string;
    description?: string;
    price: number;
    imageUrl?: string;
    isAvailable?: boolean;
    displayOrder?: number;
    modifierGroupIds?: string[];
  }): Promise<MenuItem> {
    let catId = payload.categoryId;
    if (!catId || catId === 'cat-1' || payload.categoryName) {
      catId = await this.ensureCategoryId(payload.categoryName || 'General');
    }
    const raw = await apiClient.post<any>("/menu/items", {
      categoryId: catId,
      name: payload.name,
      description: payload.description,
      price: payload.price,
      imageUrl: payload.imageUrl,
      isAvailable: payload.isAvailable ?? true,
      displayOrder: payload.displayOrder ?? 0,
      modifierGroupIds: payload.modifierGroupIds || [],
    });
    return mapBackendMenuItemToUI(raw);
  },

  async updateMenuItem(
    id: string,
    payload: {
      name?: string;
      description?: string;
      price?: number;
      imageUrl?: string;
      isAvailable?: boolean;
      displayOrder?: number;
      categoryId?: string;
      categoryName?: string;
    },
  ): Promise<MenuItem> {
    let catId = payload.categoryId;
    if (payload.categoryName) {
      catId = await this.ensureCategoryId(payload.categoryName);
    }
    const updateData: any = {
      name: payload.name,
      description: payload.description,
      price: payload.price,
      imageUrl: payload.imageUrl,
      isAvailable: payload.isAvailable,
      displayOrder: payload.displayOrder,
    };
    if (catId) updateData.categoryId = catId;

    const raw = await apiClient.patch<any>(`/menu/items/${id}`, updateData);
    return mapBackendMenuItemToUI(raw);
  },

  async toggleAvailability(itemId: string, currentStatus: string): Promise<MenuItem> {
    const isAvailable = currentStatus !== "Available";
    const raw = await apiClient.patch<any>(`/menu/items/${itemId}`, { isAvailable });
    return mapBackendMenuItemToUI(raw);
  },

  async deleteMenuItem(id: string): Promise<any> {
    return apiClient.delete(`/menu/items/${id}`);
  },

  /**
   * Imports a menu CSV.
   *
   * dryRun defaults to true on the server, so calling this without it
   * previews rather than writes. The preview and the apply run the same
   * planner, so what you confirm is what happens.
   */
  async importMenuCsv(csv: string, dryRun: boolean): Promise<ImportPlan> {
    return apiClient.post<ImportPlan>('/menu/import', { csv, dryRun });
  },
};
