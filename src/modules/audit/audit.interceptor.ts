import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { User } from '../users/users.entity';
import { AuditLogService } from './audit-log.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const ID_PATTERN =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;

const ACTION_SEGMENTS: Record<string, string> = {
  cancel: 'CANCEL',
  status: 'UPDATE_STATUS',
  payment: 'UPDATE_PAYMENT',
  'assign-courier': 'ASSIGN_COURIER',
  deliver: 'DELIVER',
  login: 'LOGIN',
  logout: 'LOGOUT',
  refresh: 'REFRESH_TOKEN',
  verify: 'VERIFY',
  'send-code': 'SEND_CODE',
  receipt: 'UPLOAD_RECEIPT',
  'upload-avatar': 'UPLOAD_AVATAR',
  upload: 'UPLOAD',
  'expire-receipt-orders': 'EXPIRE_RECEIPT_ORDERS',
  'mark-all-read': 'MARK_ALL_READ',
  read: 'MARK_READ',
};

const SENSITIVE_KEY_PATTERN =
  /pass(word)?|token|secret|otp|code|authorization|cookie|refresh/i;
const MAX_STRING_LENGTH = 300;
const MAX_DETAILS_LENGTH = 4000;

function deriveAction(method: string, segments: string[]): string {
  const known = ACTION_SEGMENTS[segments[segments.length - 1] ?? ''];
  if (known) return known;
  if (method === 'POST') return 'CREATE';
  if (method === 'PUT' || method === 'PATCH') return 'UPDATE';
  return 'DELETE';
}

function sanitizeDetails(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (depth > 3) return '[…]';
  if (Buffer.isBuffer(value)) return '[binary]';
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeDetails(item, depth + 1));
  }
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(
      value as Record<string, unknown>,
    ).slice(0, 40)) {
      result[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? '[redacted]'
        : sanitizeDetails(item, depth + 1);
    }
    return result;
  }
  if (typeof value === 'string' && value.length > MAX_STRING_LENGTH) {
    return `${value.slice(0, MAX_STRING_LENGTH)}…`;
  }
  return value;
}

function buildDetails(request: {
  body?: unknown;
  query?: Record<string, unknown>;
}): Record<string, unknown> | null {
  const details: Record<string, unknown> = {};

  if (
    request.body &&
    typeof request.body === 'object' &&
    !Buffer.isBuffer(request.body)
  ) {
    details.body = sanitizeDetails(request.body);
  }
  if (request.query && Object.keys(request.query).length > 0) {
    details.query = sanitizeDetails(request.query);
  }

  if (Object.keys(details).length === 0) return null;
  if (JSON.stringify(details).length > MAX_DETAILS_LENGTH) {
    return { note: 'جزییات بیش از حد بزرگ بود و ذخیره نشد' };
  }
  return details;
}

function errorStatus(error: unknown): number {
  const err = error as {
    getStatus?: () => unknown;
    status?: unknown;
  };
  const status =
    typeof err?.getStatus === 'function' ? err.getStatus() : err?.status;
  return typeof status === 'number' ? status : 500;
}

function errorMessage(error: unknown): string | null {
  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' ? message.slice(0, 500) : null;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditLogService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const method = (request?.method ?? '').toUpperCase();

    if (!MUTATING_METHODS.has(method)) {
      return next.handle();
    }

    const response = context.switchToHttp().getResponse();
    // `request.ip` respects the configured `trust proxy` setting, so a client
    // cannot spoof their address by prepending X-Forwarded-For entries.
    const ip = request?.ip ?? request?.socket?.remoteAddress ?? null;
    const originalUrl: string = request?.originalUrl ?? request?.url ?? '';
    const path = originalUrl.split('?')[0] || '/';
    const segments = path.split('/').filter(Boolean);
    const resource = segments[0] ?? null;
    const resourceId =
      segments.slice(1).find((segment) => ID_PATTERN.test(segment)) ?? null;
    const action = deriveAction(method, segments);

    const persist = (
      statusCode: number | null,
      responseBody: unknown,
      error?: unknown,
    ) => {
      const bodyUser =
        responseBody &&
        typeof responseBody === 'object' &&
        'user' in responseBody
          ? (responseBody as { user?: User }).user
          : null;
      const user: User | null = request?.user ?? bodyUser ?? null;

      void this.audit.record({
        userId: user?.id ?? null,
        userName: user
          ? [user.firstName, user.lastName].filter(Boolean).join(' ') || null
          : null,
        userPhone: user?.phone ?? null,
        userRole: user?.role ?? null,
        method,
        path,
        action,
        resource,
        resourceId,
        details: buildDetails(request),
        statusCode,
        errorMessage: error ? errorMessage(error) : null,
        ip,
      });
    };

    return next.handle().pipe(
      tap({
        next: (body) => {
          persist(response?.statusCode ?? 200, body);
        },
        error: (error) => {
          persist(errorStatus(error), null, error);
        },
      }),
    );
  }
}
