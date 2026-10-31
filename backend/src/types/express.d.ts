import type { Principal } from '../modules/auth/auth.service.ts';

/**
 * Express request augmentation.
 *
 * `id` is required (set by the requestId middleware before anything else runs);
 * `principal` is populated by the authenticate middleware and is therefore only
 * guaranteed on routes that use it.
 */
declare module 'express-serve-static-core' {
  interface Request {
    id: string;
    principal?: Principal;
  }
}

export type { Principal };
