import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AppLoggerService } from './app-logger.service';
import { runWithRequestContext } from './request-context';

const REQUEST_ID_HEADER = 'x-request-id';
const REQUEST_ID_PATTERN = /^[\w.-]{8,64}$/;

function slowThresholdMs(): number {
  const value = Number(process.env.LOG_SLOW_MS);
  return Number.isFinite(value) && value > 0 ? value : 1_500;
}

/**
 * Assigns every request a correlation id (reusing a sane incoming one), runs
 * the remaining pipeline inside the request context and logs a single access
 * line when the response finishes so latency and status are always visible.
 */
export class RequestLogMiddleware {
  private readonly slowMs = slowThresholdMs();

  constructor(private readonly logger: AppLoggerService) {}

  use = (request: Request, response: Response, next: NextFunction): void => {
    const startedAt = process.hrtime.bigint();
    const incoming = request.headers[REQUEST_ID_HEADER];
    const headerValue = Array.isArray(incoming) ? incoming[0] : incoming;
    const requestId =
      headerValue && REQUEST_ID_PATTERN.test(headerValue)
        ? headerValue
        : randomUUID();

    const path = (request.originalUrl || request.url).split('?')[0] || '/';
    const ip = request.ip ?? null;

    response.setHeader(REQUEST_ID_HEADER, requestId);

    runWithRequestContext(
      { requestId, method: request.method, path, ip },
      () => {
        const userAgent = request.get('user-agent');
        this.logger.debug(
          `→ ${request.method} ${path}`,
          userAgent ? { ua: userAgent.slice(0, 160) } : undefined,
          'HTTP',
        );

        response.once('finish', () => {
          const durationMs =
            Number(process.hrtime.bigint() - startedAt) / 1_000_000;
          const status = response.statusCode;
          const isSlow = durationMs >= this.slowMs;
          const line = `${request.method} ${path} ${status} ${durationMs.toFixed(1)}ms${isSlow ? ' (slow)' : ''}`;

          if (status >= 500) {
            this.logger.error(line, 'HTTP');
          } else if (status >= 400 || isSlow) {
            this.logger.warn(line, 'HTTP');
          } else {
            this.logger.log(line, 'HTTP');
          }
        });

        response.once('close', () => {
          if (response.writableEnded) return;
          const durationMs =
            Number(process.hrtime.bigint() - startedAt) / 1_000_000;
          this.logger.warn(
            `${request.method} ${path} aborted by client after ${durationMs.toFixed(1)}ms`,
            'HTTP',
          );
        });

        next();
      },
    );
  };
}
