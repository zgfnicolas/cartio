export type GlobalRole = 'customer' | 'admin';
export type MerchantRole = 'owner' | 'staff';

export type AuthenticatedUser = {
  id: string;
  role: GlobalRole;
  emailVerified: boolean;
  /** Familia de la sesión del access token (`sid`); la usa la lista de sesiones (#382). */
  familyId?: string;
};

export type AuthenticatedMembership = {
  merchantId: string;
  role: MerchantRole;
};

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthenticatedUser;
    membership?: AuthenticatedMembership;
  }
}
