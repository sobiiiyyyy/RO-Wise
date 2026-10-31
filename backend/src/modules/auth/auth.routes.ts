import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env.ts';
import { requestId } from '../../middleware/requestId.ts';
import { authenticate } from '../../middleware/authenticate.ts';
import { validateBody } from '../../middleware/validate.ts';
import { bootstrapSchema, changePasswordSchema, loginSchema } from '@ro-wise/shared';
import {
  bootstrapHandler,
  changePasswordHandler,
  loginHandler,
  logoutHandler,
  meHandler,
  refreshHandler,
} from './auth.controller.ts';

/**
 * Authentication routes.
 *
 * The credential endpoints get their own rate limiter, far stricter than the global
 * one: 10 attempts per minute per IP is generous for a human and useless for a
 * password-spraying script. Account lockout in the service is the second layer —
 * rate limiting stops the flood, lockout stops the slow drip.
 */
const credentialLimiter = rateLimit({
  windowMs: 60_000,
  // Tests legitimately hammer this endpoint; a low limit would make them flaky
  // while testing something else entirely.
  limit: env.isTest ? 100_000 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts, try again in a minute',
    },
  },
});

export const authRoutes: Router = Router();

authRoutes.use(requestId);

authRoutes.post('/bootstrap', credentialLimiter, validateBody(bootstrapSchema), bootstrapHandler);
authRoutes.post('/login', credentialLimiter, validateBody(loginSchema), loginHandler);
authRoutes.post('/refresh', credentialLimiter, refreshHandler);
authRoutes.post('/logout', authenticate, logoutHandler);

authRoutes.get('/me', authenticate, meHandler);
authRoutes.patch('/password', authenticate, validateBody(changePasswordSchema), changePasswordHandler);
