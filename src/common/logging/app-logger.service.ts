import {
  ConsoleLogger,
  type LoggerService,
  type LogLevel,
} from '@nestjs/common';
import { join } from 'node:path';
import { FileLogWriter } from './file-log.writer';
import { sanitize, toLogMessage } from './log-sanitizer';
import { getRequestContext } from './request-context';

const SEVERITY: Record<LogLevel, number> = {
  verbose: 10,
  debug: 20,
  log: 30,
  warn: 40,
  error: 50,
  fatal: 60,
};

const VALID_LEVELS = new Set<string>(Object.keys(SEVERITY));
const MAX_LINE_LENGTH = 32_000;

function resolveLevel(raw: string | undefined, fallback: LogLevel): LogLevel {
  const candidate = raw?.trim().toLowerCase();
  return candidate && VALID_LEVELS.has(candidate)
    ? (candidate as LogLevel)
    : fallback;
}

interface ParsedArgs {
  context?: string;
  stack?: string;
  meta?: unknown[];
}

function parseArgs(level: LogLevel, optionalParams: unknown[]): ParsedArgs {
  const rest = [...optionalParams];

  let context: string | undefined;
  if (rest.length > 0 && typeof rest[rest.length - 1] === 'string') {
    context = rest.pop() as string;
  }

  let stack: string | undefined;
  if (level === 'error' || level === 'fatal') {
    const stackIndex = rest.findIndex(
      (value) => typeof value === 'string' && /\n\s+at\s/.test(value),
    );
    if (stackIndex >= 0) stack = rest.splice(stackIndex, 1)[0] as string;
  }

  return {
    context,
    stack,
    meta: rest.length ? rest.map((value) => sanitize(value)) : undefined,
  };
}

/**
 * Nest logger that keeps the colored console output for development and also
 * writes one structured JSON line per entry to `logs/app-YYYY-MM-DD.log`.
 * Every line carries the request id / user id from the active request context,
 * so a failure reported by a user can be traced to its exact request.
 */
export class AppLoggerService implements LoggerService {
  private readonly level: LogLevel;
  private readonly threshold: number;
  private readonly console: ConsoleLogger;
  private readonly file: FileLogWriter;

  constructor() {
    const isProduction = process.env.NODE_ENV === 'production';
    const isTest = process.env.NODE_ENV === 'test';

    this.level = resolveLevel(
      process.env.LOG_LEVEL,
      isProduction ? 'log' : 'debug',
    );
    this.threshold = SEVERITY[this.level];

    this.console = new ConsoleLogger({
      json: isProduction,
      colors: !isProduction,
      timestamp: true,
      prefix: 'api',
      forceConsole: isTest,
    });

    const retention = Number(process.env.LOG_RETENTION_DAYS);
    this.file = new FileLogWriter({
      enabled: !isTest && process.env.LOG_TO_FILE !== 'false',
      directory: process.env.LOG_DIR || join(process.cwd(), 'logs'),
      retentionDays:
        Number.isFinite(retention) && retention > 0 ? retention : 14,
    });
  }

  get currentLevel(): LogLevel {
    return this.level;
  }

  get logFilePath(): string | null {
    return this.file.filePath;
  }

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('log', message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('error', message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('warn', message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('debug', message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('verbose', message, optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('fatal', message, optionalParams);
  }

  private emit(
    level: LogLevel,
    message: unknown,
    optionalParams: unknown[],
  ): void {
    if (SEVERITY[level] < this.threshold) return;

    const { context, stack, meta } = parseArgs(level, optionalParams);
    const errorStack = message instanceof Error ? message.stack : undefined;
    const request = getRequestContext();

    const record: Record<string, unknown> = {
      ts: new Date().toISOString(),
      level,
      pid: process.pid,
    };
    if (request?.requestId) record.requestId = request.requestId;
    if (context) record.context = context;
    if (request?.method) record.method = request.method;
    if (request?.path) record.path = request.path;
    if (request?.ip) record.ip = request.ip;
    if (request?.userId) record.userId = request.userId;

    record.msg = toLogMessage(message);

    const finalStack = stack ?? errorStack;
    if (finalStack) record.stack = finalStack;

    if (meta) {
      record.meta = meta;
    } else if (typeof message === 'object' && message !== null) {
      record.meta = [sanitize(message)];
    }

    let line = JSON.stringify(record);
    if (line.length > MAX_LINE_LENGTH) {
      const cut = line.length - MAX_LINE_LENGTH;
      line = `${line.slice(0, MAX_LINE_LENGTH)}…(${cut} chars cut)`;
    }
    this.file.write(line);

    switch (level) {
      case 'error':
        this.console.error(message, ...(optionalParams as any[]));
        break;
      case 'warn':
        this.console.warn(message, ...(optionalParams as any[]));
        break;
      case 'debug':
        this.console.debug(message, ...(optionalParams as any[]));
        break;
      case 'verbose':
        this.console.verbose(message, ...(optionalParams as any[]));
        break;
      case 'fatal':
        this.console.fatal(message, ...(optionalParams as any[]));
        break;
      default:
        this.console.log(message, ...(optionalParams as any[]));
        break;
    }
  }
}
