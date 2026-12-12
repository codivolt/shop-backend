import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { User, UserRole } from '../../modules/users/users.entity';

/**
 * Returns the store an admin request is allowed to work with.
 * Super admins may pass `x-store-id`; other admins are fixed to their store.
 */
export function resolveStoreScope(
  user: User,
  requestedStoreId?: string | null,
  options: { required?: boolean } = {},
): string | null {
  const requested = requestedStoreId?.trim() || null;

  if (user.role === UserRole.SUPER_ADMIN) {
    if (options.required && !requested) {
      throw new BadRequestException('ابتدا مغازه را انتخاب کنید');
    }
    return requested;
  }

  if (!user.storeId) {
    throw new ForbiddenException('این حساب به هیچ مغازه‌ای متصل نیست');
  }

  return user.storeId;
}
