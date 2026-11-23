import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service";

@Injectable()
export class CustomersRepository {
  constructor(private prisma: PrismaService) {}

  async create(data: {
    name: string;
    phone: string;
    email?: string;
  }) {
    return this.prisma.customer.create({ data });
  }

  async findById(id: string) {
    return this.prisma.customer.findUnique({
      where: { id },
    });
  }

  async findByPhone(phone: string) {
    return this.prisma.customer.findUnique({
      where: { phone },
    });
  }

  async findAll(page: number, limit: number) {
    const skip = (page - 1) * limit;
    const [data, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.customer.count(),
    ]);

    return { data, total };
  }

  async update(id: string, data: {
    name?: string;
    phone?: string;
    email?: string;
  }) {
    return this.prisma.customer.update({
      where: { id },
      data,
    });
  }

  async findByIds(ids: string[]) {
    return this.prisma.customer.findMany({
      where: { id: { in: ids } },
    });
  }

  async delete(id: string) {
    return this.prisma.customer.delete({
      where: { id },
    });
  }
}
