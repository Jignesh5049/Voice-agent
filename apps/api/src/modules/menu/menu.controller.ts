import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from "@nestjs/swagger";
import { Public } from "../../common/decorators/public.decorator";
import { MenuService } from "./menu.service";
import { CreateCategoryDto } from "./dto/create-category.dto";
import { ImportMenuDto } from "./dto/import-menu.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";
import { CreateMenuItemDto } from "./dto/create-menu-item.dto";
import { UpdateMenuItemDto } from "./dto/update-menu-item.dto";
import { CreateModifierGroupDto } from "./dto/create-modifier-group.dto";
import { UpdateModifierGroupDto } from "./dto/update-modifier-group.dto";
import { CreateModifierDto } from "./dto/create-modifier.dto";
import { UpdateModifierDto } from "./dto/update-modifier.dto";

@ApiTags("Menu")
@Controller("menu")
export class MenuController {
  constructor(private service: MenuService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "Get public menu" })
  @ApiResponse({ status: 200, description: "Categories with items and modifier groups" })
  getPublicMenu() {
    return this.service.getPublicMenu();
  }

  /**
   * CSV import. Defaults to a DRY RUN — the caller must ask for a real write.
   *
   * Same reasoning as the agent provisioner: an operation that creates
   * categories and repricess items should show you the diff before doing it,
   * and the safe outcome should be the one you get by accident.
   */
  @Post("import")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Import a menu CSV. Dry run unless dryRun is explicitly false.",
  })
  @ApiResponse({ status: 200, description: "Import plan, applied or previewed" })
  @HttpCode(HttpStatus.OK)
  importMenu(@Body() dto: ImportMenuDto) {
    // Passed straight through: the service itself treats anything other than an
    // explicit false as a dry run, so the safe default does not depend on this
    // controller remembering to apply it.
    return this.service.importMenuCsv(dto.csv, { dryRun: dto.dryRun, modifiersCsv: dto.modifiersCsv });
  }

  @Post("categories")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a category" })
  @ApiResponse({ status: 201, description: "Category created" })
  @ApiResponse({ status: 400, description: "Invalid input" })
  @HttpCode(HttpStatus.CREATED)
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.service.createCategory(dto);
  }

  @Patch("categories/:id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update a category" })
  @ApiResponse({ status: 200, description: "Category updated" })
  @ApiResponse({ status: 404, description: "Category not found" })
  updateCategory(@Param("id") id: string, @Body() dto: UpdateCategoryDto) {
    return this.service.updateCategory(id, dto);
  }

  @Post("items")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a menu item" })
  @ApiResponse({ status: 201, description: "Menu item created" })
  @ApiResponse({ status: 400, description: "Invalid input" })
  @HttpCode(HttpStatus.CREATED)
  createMenuItem(@Body() dto: CreateMenuItemDto) {
    return this.service.createMenuItem(dto);
  }

  @Patch("items/:id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update a menu item" })
  @ApiResponse({ status: 200, description: "Menu item updated" })
  @ApiResponse({ status: 404, description: "Menu item not found" })
  updateMenuItem(@Param("id") id: string, @Body() dto: UpdateMenuItemDto) {
    return this.service.updateMenuItem(id, dto);
  }

  @Delete("items/:id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Delete a menu item" })
  @ApiResponse({ status: 200, description: "Menu item deleted" })
  @ApiResponse({ status: 404, description: "Menu item not found" })
  deleteMenuItem(@Param("id") id: string) {
    return this.service.deleteMenuItem(id);
  }

  @Delete("categories/:id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Delete a category" })
  @ApiResponse({ status: 200, description: "Category deleted" })
  @ApiResponse({ status: 404, description: "Category not found" })
  deleteCategory(@Param("id") id: string) {
    return this.service.deleteCategory(id);
  }

  @Post("modifier-groups")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a modifier group" })
  @ApiResponse({ status: 201, description: "Modifier group created" })
  @ApiResponse({ status: 400, description: "Invalid input" })
  @HttpCode(HttpStatus.CREATED)
  createModifierGroup(@Body() dto: CreateModifierGroupDto) {
    return this.service.createModifierGroup(dto);
  }

  @Patch("modifier-groups/:id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update a modifier group" })
  @ApiResponse({ status: 200, description: "Modifier group updated" })
  @ApiResponse({ status: 404, description: "Modifier group not found" })
  updateModifierGroup(@Param("id") id: string, @Body() dto: UpdateModifierGroupDto) {
    return this.service.updateModifierGroup(id, dto);
  }

  @Post("modifiers")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a modifier" })
  @ApiResponse({ status: 201, description: "Modifier created" })
  @ApiResponse({ status: 400, description: "Invalid input" })
  @HttpCode(HttpStatus.CREATED)
  createModifier(@Body() dto: CreateModifierDto) {
    return this.service.createModifier(dto);
  }

  @Patch("modifiers/:id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update a modifier" })
  @ApiResponse({ status: 200, description: "Modifier updated" })
  @ApiResponse({ status: 404, description: "Modifier not found" })
  updateModifier(@Param("id") id: string, @Body() dto: UpdateModifierDto) {
    return this.service.updateModifier(id, dto);
  }
}
