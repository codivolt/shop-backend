interface DriverError {
  code?: string;
}

export function getDriverErrorCode(error: unknown): string | null {
  return (
    (error as { driverError?: DriverError } | null | undefined)?.driverError
      ?.code ?? null
  );
}

export function isDuplicateEntryError(error: unknown): boolean {
  return getDriverErrorCode(error) === 'ER_DUP_ENTRY';
}

const LOCK_ERROR_CODES = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);

export function isLockError(error: unknown): boolean {
  const code = getDriverErrorCode(error);
  return Boolean(code && LOCK_ERROR_CODES.has(code));
}
