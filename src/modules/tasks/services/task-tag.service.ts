import { BadRequestException, NotFoundException, Injectable } from '@nestjs/common';
import { CreateTaskTagDto } from '../dto/create-task-tag.dto';
import { PrismaService } from '../../../database/prisma.service';

@Injectable()
export class TaskTagService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Lists all existing task taxonomy tags.
   */
  async listTags() {
    return this.prisma.taskTag.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { tasks: true },
        },
      },
    });
  }

  /**
   * Creates or updates a taxonomy tag.
   */
  async createTag(dto: CreateTaskTagDto) {
    const cleanName = dto.name.trim().toLowerCase();
    if (!cleanName) {
      throw new BadRequestException('Tag name cannot be empty.');
    }

    return this.prisma.taskTag.upsert({
      where: { name: cleanName },
      update: {
        color: dto.color !== undefined ? dto.color : undefined,
      },
      create: {
        name: cleanName,
        color: dto.color,
      },
    });
  }

  /**
   * Deletes a taxonomy tag and cascade-removes its task mappings.
   */
  async deleteTag(tagId: string) {
    const tag = await this.prisma.taskTag.findUnique({
      where: { id: tagId },
    });

    if (!tag) {
      throw new NotFoundException('Tag not found.');
    }

    await this.prisma.taskTag.delete({
      where: { id: tagId },
    });

    return {
      success: true,
      message: 'Tag deleted successfully.',
    };
  }
}
