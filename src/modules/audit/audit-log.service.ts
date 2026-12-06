import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './audit-log.entity';
import { PaginatedResponse } from '../../common/dto/pagination.dto';
import {
  buildPaginatedResponse,
  resolvePagination,
} from '../../common/utils/pagination.util';

export interface AuditLogQuery {
  page?: number;
  limit?: number;
  userId?: string;
  search?: string;
  action?: string;
  resource?: string;
  from?: string;
  to?: string;
}

@Injectable()
export class AuditLogService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly repo: Repository<AuditLog>,
  ) {}

  async record(entry: {
    userId?: string | null;
    userName?: string | null;
    userPhone?: string | null;
    userRole?: string | null;
    method: string;
    path: string;
    action?: string | null;
    resource?: string | null;
    resourceId?: string | null;
    details?: Record<string, unknown> | null;
    statusCode?: number | null;
    errorMessage?: string | null;
    ip?: string | null;
  }): Promise<void> {
    try {
      const log = this.repo.create({
        userId: entry.userId ?? null,
        userName: entry.userName ?? null,
        userPhone: entry.userPhone ?? null,
        userRole: entry.userRole ?? null,
        method: entry.method,
        path: entry.path,
        action: entry.action ?? null,
        resource: entry.resource ?? null,
        resourceId: entry.resourceId ?? null,
        details: entry.details ?? null,
        statusCode: entry.statusCode ?? null,
        errorMessage: entry.errorMessage ?? null,
        ip: entry.ip ?? null,
      });
      await this.repo.save(log);
    } catch {
      // never block the request on audit failures
    }
  }

  async findAll(query: AuditLogQuery): Promise<PaginatedResponse<AuditLog>> {
    const pagination = resolvePagination(query);
    const qb = this.repo.createQueryBuilder('log');

    if (query.userId) {
      qb.andWhere('log.userId = :userId', { userId: query.userId });
    }
    if (query.action) {
      qb.andWhere('log.action = :action', { action: query.action });
    }
    if (query.resource) {
      qb.andWhere('log.resource = :resource', { resource: query.resource });
    }
    const from = parseDate(query.from);
    if (from) {
      qb.andWhere('log.createdAt >= :from', { from });
    }
    const to = parseDate(query.to);
    if (to) {
      qb.andWhere('log.createdAt <= :to', { to });
    }
    const search = query.search?.trim();
    if (search) {
      qb.andWhere(
        '(log.userName LIKE :s OR log.userPhone LIKE :s OR log.path LIKE :s OR log.resourceId LIKE :s)',
        { s: `%${search}%` },
      );
    }

    const [data, total] = await qb
      .orderBy('log.createdAt', 'DESC')
      .skip(pagination.skip)
      .take(pagination.limit)
      .getManyAndCount();

    return buildPaginatedResponse(data, total, pagination);
  }
}

function parseDate(value?: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
