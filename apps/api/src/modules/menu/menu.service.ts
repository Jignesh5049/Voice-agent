import { Injectable, NotFoundException, BadRequestException, Logger } from "@nestjs/common";
import { MenuRepository } from "./menu.repository";
import { RedisService } from "../../infrastructure/redis/redis.service";
import { EventsGateway } from "../events/events.gateway";
import { parseMenuCsv, parseModifierCsv, findUndefinedGroups, MODIFIER_TODO_SENTINEL, buildImportPlan, ImportPlan, ExistingItem } from "./csv-import";
import { CreateCategoryDto } from "./dto/create-category.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";
import { CreateMenuItemDto } from "./dto/create-menu-item.dto";
import { UpdateMenuItemDto } from "./dto/update-menu-item.dto";
import { CreateModifierGroupDto } from "./dto/create-modifier-group.dto";
import { UpdateModifierGroupDto } from "./dto/update-modifier-group.dto";
import { CreateModifierDto } from "./dto/create-modifier.dto";
import { UpdateModifierDto } from "./dto/update-modifier.dto";

const MENU_CACHE_KEY = "cache:menu:full";
const MENU_CACHE_TTL = 3600; // 1 hour

@Injectable()
export class MenuService {
  private readonly logger = new Logger(MenuService.name);

  constructor(
    private repository: MenuRepository,
    private redis: RedisService,
    private eventsGateway: EventsGateway,
  ) {}

  async getPublicMenu() {
    // 1. Check Redis cache
    const cached = await this.redis.get<any[]>(MENU_CACHE_KEY);
    if (cached) {
      this.logger.log("[Cache HIT] Returned full menu structure from Redis cache");
      return cached;
    }

    // 2. Fetch from DB
    const raw = await this.repository.getPublicMenu();
    const result = this.transformPublicMenu(raw);

    // 3. Cache result
    await this.redis.set(MENU_CACHE_KEY, result, MENU_CACHE_TTL);
    this.logger.log("[Cache MISS] Fetched full menu from database and cached in Redis");

    return result;
  }

  private async invalidateMenuCache() {
    await this.redis.del(MENU_CACHE_KEY);
    this.logger.log("[Cache INVALIDATED] Cleared menu cache in Redis due to menu mutation");

    // Tell every connected client, chiefly the MCP server, which keeps its own
    // in-process copy of the menu. Clearing only OUR Redis key would leave the
    // voice agent offering an item that was just marked unavailable until its
    // cache happened to expire.
    this.eventsGateway.emitMenuChanged("menu_mutation");
  }

  async createCategory(dto: CreateCategoryDto) {
    const result = await this.repository.createCategory(dto);
    await this.invalidateMenuCache();
    return result;
  }

  async updateCategory(id: string, dto: UpdateCategoryDto) {
    await this.findCategoryById(id);
    const result = await this.repository.updateCategory(id, dto);
    await this.invalidateMenuCache();
    return result;
  }

  async listCategories() {
    return this.repository.listCategories();
  }

  async createMenuItem(dto: CreateMenuItemDto) {
    const result = await this.repository.createMenuItem(dto);
    await this.invalidateMenuCache();
    return result;
  }

  async updateMenuItem(id: string, dto: UpdateMenuItemDto) {
    await this.findMenuItemById(id);
    const result = await this.repository.updateMenuItem(id, dto);
    await this.invalidateMenuCache();
    return result;
  }

  async listMenuItems() {
    return this.repository.listMenuItems();
  }

  async getMenuItem(id: string) {
    const item = await this.repository.getMenuItem(id);
    if (!item) {
      throw new NotFoundException("Menu item not found");
    }
    return item;
  }

  async createModifierGroup(dto: CreateModifierGroupDto) {
    this.validateModifierGroupLimits(dto.minSelections, dto.maxSelections);
    const result = await this.repository.createModifierGroup(dto);
    await this.invalidateMenuCache();
    return result;
  }

  async updateModifierGroup(id: string, dto: UpdateModifierGroupDto) {
    await this.findModifierGroupById(id);
    if (dto.minSelections !== undefined && dto.maxSelections !== undefined) {
      this.validateModifierGroupLimits(dto.minSelections, dto.maxSelections);
    }
    const result = await this.repository.updateModifierGroup(id, dto);
    await this.invalidateMenuCache();
    return result;
  }

  async createModifier(dto: CreateModifierDto) {
    const result = await this.repository.createModifier(dto);
    await this.invalidateMenuCache();
    return result;
  }

  async updateModifier(id: string, dto: UpdateModifierDto) {
    await this.findModifierById(id);
    const result = await this.repository.updateModifier(id, dto);
    await this.invalidateMenuCache();
    return result;
  }

  async deleteCategory(id: string) {
    await this.findCategoryById(id);
    const result = await this.repository.deleteCategory(id);
    await this.invalidateMenuCache();
    return result;
  }

  async deleteMenuItem(id: string) {
    await this.findMenuItemById(id);
    const result = await this.repository.deleteMenuItem(id);
    await this.invalidateMenuCache();
    return result;
  }

  private async findCategoryById(id: string) {
    const categories = await this.repository.listCategories();
    const category = categories.find((c) => c.id === id);
    if (!category) {
      throw new NotFoundException("Category not found");
    }
  }

  private async findMenuItemById(id: string) {
    const item = await this.repository.getMenuItem(id);
    if (!item) {
      throw new NotFoundException("Menu item not found");
    }
  }

  private async findModifierGroupById(id: string) {
    const group = await this.repository.getModifierGroup(id);
    if (!group) {
      throw new NotFoundException("Modifier group not found");
    }
  }

  private async findModifierById(id: string) {
    const modifier = await this.repository.getModifier(id);
    if (!modifier) {
      throw new NotFoundException("Modifier not found");
    }
  }

  private validateModifierGroupLimits(min: number, max: number) {
    if (min > max) {
      throw new BadRequestException("minSelections cannot exceed maxSelections");
    }
  }

  private transformPublicMenu(raw: any[]) {
    return raw.map((category) => ({
      id: category.id,
      name: category.name,
      displayOrder: category.displayOrder,
      items: category.items.map((item: any) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        price: item.price,
        imageUrl: item.imageUrl,
        isAvailable: item.isAvailable,
        displayOrder: item.displayOrder,
        modifierGroups: item.modifierGroups
          .map((mg: any) => mg.modifierGroup)
          .filter(Boolean)
          .map((mg: any) => ({
            id: mg.id,
            name: mg.name,
            required: mg.required,
            minSelections: mg.minSelections,
            maxSelections: mg.maxSelections,
            modifiers: mg.modifiers.map((mod: any) => ({
              id: mod.id,
              name: mod.name,
              priceAdjustment: mod.priceAdjustment,
              isAvailable: mod.isAvailable,
            })),
          })),
      })),
    }));
  }

  /**
   * Imports a menu CSV.
   *
   * Two phases on purpose. The plan is computed identically for a dry run and
   * for a real apply, so the preview an operator confirms cannot disagree with
   * what actually happens.
   *
   * Rows that fail validation are reported and SKIPPED rather than fatal: one
   * bad price on line 14 should not stop the other 40 items importing, and
   * "line 14: price is not a number" is actionable in a way that
   * "import failed" is not.
   */
  async importMenuCsv(
    csv: string,
    options: { dryRun?: boolean; modifiersCsv?: string } = {},
  ): Promise<ImportPlan & { applied: boolean }> {
    const parsed = parseMenuCsv(csv);

    // Modifier groups, if supplied. Parsed up front so a bad modifier file
    // fails the whole import during the dry run rather than after the items
    // have already been written.
    const parsedModifiers = options.modifiersCsv
      ? parseModifierCsv(options.modifiersCsv)
      : { groups: [], errors: [] };
    parsed.errors.push(...parsedModifiers.errors);

    // The check that matters: checkout auto-selects the first option of a
    // required group, so an item pointing at a group that does not exist does
    // not fail loudly — it quietly sells every Signature Wrap as whichever protein
    // sorts first. Refuse the import instead.
    parsed.errors.push(...findUndefinedGroups(parsed.rows, parsedModifiers.groups));

    const menu = await this.repository.getPublicMenu();
    const existingCategories: string[] = menu.map((c: any) => c.name);
    const existingItems: ExistingItem[] = menu.flatMap((c: any) =>
      (c.items ?? []).map((i: any) => ({
        id: i.id,
        name: i.name,
        categoryName: c.name,
        price: Number(i.price),
        description: i.description,
        isAvailable: i.isAvailable,
        imageUrl: i.imageUrl,
      })),
    );

    const plan = buildImportPlan(parsed, existingItems, existingCategories);

    // Dry run unless the caller EXPLICITLY says otherwise. The default lives
    // here rather than only in the controller: a script, a job, or a second
    // controller calling importMenuCsv(csv) with no options would otherwise
    // write to the database because it forgot a flag. The safe outcome has to
    // be the one you get by accident.
    plan.errors.push(...parsed.errors.filter((e) => !plan.errors.includes(e)));

    if (options.dryRun !== false) {
      plan.summary.failed = plan.errors.length;
      return { ...plan, applied: false };
    }

    // A modifier problem invalidates the item rows too — an item written now
    // would be linked to nothing. Refuse the whole write rather than apply half.
    if (parsedModifiers.errors.length > 0 || parsed.errors.some((e) => e.column === "modifierGroups")) {
      plan.summary.failed = plan.errors.length;
      return { ...plan, applied: false };
    }

    // Groups and their options before items, because items reference them.
    // Skipped entirely when the file carries no modifiers — an import without
    // them should not touch modifier tables at all.
    const groupIdByName = new Map<string, string>();
    if (parsedModifiers.groups.length > 0) {
      const existingGroups = await this.repository.findAllModifierGroups();
      for (const g of existingGroups) {
        groupIdByName.set(String(g.name).trim().toLowerCase(), g.id);
      }
    }

    for (const group of parsedModifiers.groups) {
      const key = group.name.trim().toLowerCase();
      if (groupIdByName.has(key)) continue;
      try {
        const created = await this.repository.createModifierGroup({
          name: group.name,
          required: group.required,
          minSelections: group.minSelections,
          maxSelections: group.maxSelections,
          displayOrder: group.displayOrder,
        });
        groupIdByName.set(key, created.id);

        for (const mod of group.modifiers) {
          if (mod.name === MODIFIER_TODO_SENTINEL) continue;
          await this.repository.createModifier({
            modifierGroupId: created.id,
            name: mod.name,
            priceAdjustment: mod.priceAdjustment,
            isAvailable: true,
            displayOrder: mod.displayOrder,
          });
        }
      } catch (err: any) {
        plan.errors.push({ line: 0, message: `modifier group "${group.name}": ${err?.message}` });
      }
    }

    // Categories first — items reference them.
    const categoryIdByName = new Map<string, string>(
      menu.map((c: any) => [String(c.name).trim().toLowerCase(), c.id] as [string, string]),
    );

    for (const name of plan.categoriesToCreate) {
      const key = name.trim().toLowerCase();
      if (categoryIdByName.has(key)) continue;
      const created = await this.repository.createCategory({
        name,
        displayOrder: categoryIdByName.size,
        isActive: true,
      });
      categoryIdByName.set(key, created.id);
    }

    for (const row of plan.rows) {
      const source = parsed.rows.find((r) => r.line === row.line);
      if (!source) continue;

      // "Unchanged" is decided by comparing name, price, description and
      // availability — it knows nothing about modifier groups. Skipping those
      // rows outright meant a re-import that only adds modifiers created every
      // group and attached none of them, while reporting 0 failed.
      //
      // So an unchanged row is still updated when it carries group links, and
      // only genuinely skipped when it does not.
      const hasGroupLinks = (source.modifierGroups ?? []).length > 0;
      if (row.action === "unchanged" && !hasGroupLinks) continue;

      const categoryId = categoryIdByName.get(source.category.trim().toLowerCase());
      if (!categoryId) {
        plan.errors.push({ line: row.line, message: "category could not be resolved" });
        continue;
      }

      try {
        if (row.action === "create") {
          await this.repository.createMenuItem({
            categoryId,
            name: source.name,
            description: source.description,
            price: source.price,
            imageUrl: source.imageUrl,
            isAvailable: source.isAvailable,
            displayOrder: 0,
            modifierGroupIds: (source.modifierGroups ?? [])
              .map((n) => groupIdByName.get(n.trim().toLowerCase()))
              .filter((id): id is string => Boolean(id)),
          });
        } else {
          await this.repository.updateMenuItem(row.menuItemId!, {
            categoryId,
            name: source.name,
            // Only send what the file carried. A blank description column means
            // "not specified", not "clear the existing description".
            ...(source.description !== undefined ? { description: source.description } : {}),
            price: source.price,
            ...(source.imageUrl !== undefined ? { imageUrl: source.imageUrl } : {}),
            isAvailable: source.isAvailable,
            // Only sent when the file names groups. Passing [] for a file with
            // no modifier column would strip links an operator set by hand in
            // the menu editor.
            ...(hasGroupLinks
              ? {
                  modifierGroupIds: (source.modifierGroups ?? [])
                    .map((n) => groupIdByName.get(n.trim().toLowerCase()))
                    .filter((id): id is string => Boolean(id)),
                }
              : {}),
          });
        }
      } catch (err: any) {
        // One bad row must not abandon the rest, and must be reported rather
        // than swallowed.
        plan.errors.push({ line: row.line, message: err?.message ?? "failed to write row" });
      }
    }

    await this.invalidateMenuCache();

    plan.summary.failed = plan.errors.length;
    return { ...plan, applied: true };
  }
}
