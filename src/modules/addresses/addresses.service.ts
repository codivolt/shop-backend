import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Address } from './address.entity';
import { CreateAddressDto, UpdateAddressDto } from './dto/address.dto';
import {
  PaginatedResponse,
  PaginationDto,
} from '../../common/dto/pagination.dto';
import {
  buildPaginatedResponse,
  resolvePagination,
} from '../../common/utils/pagination.util';

@Injectable()
export class AddressesService {
  constructor(
    @InjectRepository(Address)
    private addressesRepository: Repository<Address>,
    private readonly dataSource: DataSource,
  ) {}

  async create(
    userId: string,
    createAddressDto: CreateAddressDto,
  ): Promise<Address> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Address);
      const existingCount = await repository.count({ where: { userId } });
      const shouldBeDefault = createAddressDto.isDefault ?? existingCount === 0;

      const address = repository.create({
        ...createAddressDto,
        userId,
        isDefault: false,
      });
      const saved = await repository.save(address);

      if (shouldBeDefault) {
        await this.setSingleDefault(manager, userId, saved.id);
        saved.isDefault = true;
      }

      return saved;
    });
  }

  async findAllByUser(
    userId: string,
    paginationDto: PaginationDto,
  ): Promise<PaginatedResponse<Address>> {
    const pagination = resolvePagination(paginationDto);

    const [data, total] = await this.addressesRepository.findAndCount({
      where: { userId },
      skip: pagination.skip,
      take: pagination.limit,
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });

    return buildPaginatedResponse(data, total, pagination);
  }

  async findById(id: string): Promise<Address | null> {
    return this.addressesRepository.findOne({ where: { id } });
  }

  async findByIdAndUser(id: string, userId: string): Promise<Address | null> {
    return this.addressesRepository.findOne({ where: { id, userId } });
  }

  async update(
    id: string,
    userId: string,
    updateAddressDto: UpdateAddressDto,
  ): Promise<Address> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Address);
      const address = await repository.findOne({ where: { id, userId } });
      if (!address) {
        throw new NotFoundException('آدرس یافت نشد');
      }

      const payload: Partial<Address> = {};
      for (const [key, value] of Object.entries(updateAddressDto)) {
        if (value !== undefined) {
          (payload as Record<string, unknown>)[key] = value;
        }
      }

      if (Object.keys(payload).length > 0) {
        await repository.update({ id, userId }, payload);
      }

      if (updateAddressDto.isDefault === true) {
        await this.setSingleDefault(manager, userId, id);
      }

      const saved = await repository.findOne({ where: { id, userId } });
      if (!saved) {
        throw new NotFoundException('آدرس یافت نشد');
      }
      return saved;
    });
  }

  async remove(id: string, userId: string): Promise<void> {
    const address = await this.findByIdAndUser(id, userId);
    if (!address) {
      throw new NotFoundException('آدرس یافت نشد');
    }

    const result = await this.addressesRepository.delete({ id, userId });
    if (result.affected === 0) {
      throw new NotFoundException('آدرس یافت نشد');
    }
  }

  async setDefault(id: string, userId: string): Promise<Address> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Address);
      const address = await repository.findOne({ where: { id, userId } });
      if (!address) {
        throw new NotFoundException('آدرس یافت نشد');
      }

      await this.setSingleDefault(manager, userId, id);
      address.isDefault = true;
      return address;
    });
  }

  /**
   * Makes exactly one default address atomically. The single UPDATE relies on
   * the `IDX_addresses_userId` index so it locks only this user's rows; two
   * concurrent set-default calls therefore serialize instead of leaving two
   * default addresses behind (or deadlocking on each other's target row).
   */
  private async setSingleDefault(
    manager: EntityManager,
    userId: string,
    addressId: string,
  ): Promise<void> {
    await manager.query(
      'UPDATE `addresses` SET `isDefault` = (`id` = ?) WHERE `userId` = ?',
      [addressId, userId],
    );
  }
}
