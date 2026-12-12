import type { User, UserRole } from './users.entity';
import type { Store } from '../stores/store.entity';

/**
 * Public representation of a user. Never expose entity internals such as
 * tokenVersion, refresh tokens or raw permission join rows to clients.
 */
export interface PublicUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  nationalId: string | null;
  avatarUrl: string | null;
  phoneVerifiedAt: Date | null;
  passwordSetAt: Date | null;
  role: UserRole;
  storeId: string | null;
  store?: Store | null;
  isActive: boolean;
  referralCode: string | null;
  referredBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  permissions: string[];
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName ?? null,
    lastName: user.lastName ?? null,
    phone: user.phone ?? null,
    nationalId: user.nationalId ?? null,
    avatarUrl: user.avatarUrl ?? null,
    phoneVerifiedAt: user.phoneVerifiedAt ?? null,
    passwordSetAt: user.passwordSetAt ?? null,
    role: user.role,
    storeId: user.storeId ?? null,
    store: user.store ?? null,
    isActive: user.isActive,
    referralCode: user.referralCode ?? null,
    referredBy: user.referredBy ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    permissions: (user.permissions ?? [])
      .map((item) => item.permission?.key)
      .filter((key): key is string => Boolean(key)),
  };
}
