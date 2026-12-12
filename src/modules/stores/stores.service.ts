import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Store } from './store.entity';
import { CreateStoreDto, UpdateStoreDto } from './dto/store.dto';

@Injectable()
export class StoresService {
  constructor(
    @InjectRepository(Store)
    private readonly storesRepository: Repository<Store>,
  ) {}

  async findAll(storeId?: string | null): Promise<Store[]> {
    return this.storesRepository.find({
      where: storeId ? { id: storeId } : {},
      order: { createdAt: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Store> {
    const store = await this.storesRepository.findOne({ where: { id } });
    if (!store) {
      throw new NotFoundException('مغازه یافت نشد');
    }
    return store;
  }

  async create(dto: CreateStoreDto): Promise<Store> {
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('نام مغازه الزامی است');
    }
    await this.assertNameAvailable(name);

    const code = dto.code?.trim() || null;
    if (code) {
      await this.assertCodeAvailable(code);
    }

    const store = this.storesRepository.create({
      name,
      code,
      phone: dto.phone?.trim() || null,
      address: dto.address?.trim() || null,
      isActive: dto.isActive ?? true,
    });

    return this.storesRepository.save(store);
  }

  async update(id: string, dto: UpdateStoreDto): Promise<Store> {
    const store = await this.findOne(id);

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) {
        throw new BadRequestException('نام مغازه الزامی است');
      }
      await this.assertNameAvailable(name, id);
      store.name = name;
    }

    if (dto.code !== undefined) {
      const code = dto.code.trim() || null;
      if (code) {
        await this.assertCodeAvailable(code, id);
      }
      store.code = code;
    }

    if (dto.phone !== undefined) store.phone = dto.phone.trim() || null;
    if (dto.address !== undefined) store.address = dto.address.trim() || null;
    if (dto.isActive !== undefined) store.isActive = dto.isActive;

    return this.storesRepository.save(store);
  }

  async getDefaultStoreId(): Promise<string> {
    const store = await this.storesRepository.findOne({
      where: { isActive: true },
      order: { createdAt: 'ASC' },
    });
    if (!store) {
      throw new BadRequestException(
        'هیچ مغازه فعالی وجود ندارد؛ ابتدا یک مغازه بسازید',
      );
    }
    return store.id;
  }

  private async assertNameAvailable(name: string, excludeId?: string) {
    const existing = await this.storesRepository.findOne({ where: { name } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('مغازه‌ای با این نام قبلاً ثبت شده است');
    }
  }

  private async assertCodeAvailable(code: string, excludeId?: string) {
    const existing = await this.storesRepository.findOne({ where: { code } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('این کد مغازه قبلاً ثبت شده است');
    }
  }
}
