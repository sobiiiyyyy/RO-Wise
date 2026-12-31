import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { LoginInput } from '@ro-wise/shared';
import { env } from '../config/env.ts';
import * as authController from '../controllers/auth.controller.ts';
import { authenticate } from '../middlewares/authenticate.ts';
import { requestId } from '../middlewares/requestId.ts';
import { validateBody } from '../middlewares/validate.ts';
import {
  bootstrapSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  verifyLoginSchema,
  verifyResetCodeSchema,
} from '../validators/auth.validator.ts';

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

/**
 * A correct password e-mails a code, and `credentialLimiter` ignores successes, so codes get their
 * own budget per account. Failures do not count: nobody can use this to lock a person out.
 */
const loginCodeLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.isTest ? 100_000 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipFailedRequests: true,
  keyGenerator: (req) => (req.body as LoginInput).email,
  message: {
    error: { code: 'RATE_LIMITED', message: 'Too many sign-in codes sent. Use the newest one, or try again in 15 minutes.' },
  },
});

/**
 * Recovery endpoints get their own, tighter budgets per IP. The service adds a
 * per-account cooldown and hourly quota on top, so neither a single address nor a
 * single account can be used to flood mailboxes or brute-force codes.
 */
const recoveryLimiter = (limit: number) =>
  rateLimit({
    windowMs: 15 * 60_000,
    limit: env.isTest ? 100_000 : limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: { code: 'RATE_LIMITED', message: 'Too many attempts from this network. Try again in 15 minutes.' },
    },
  });

export const authRoutes: Router = Router();

authRoutes.use(requestId);

// Credentials and tokens must never be stored by a browser or proxy cache.
authRoutes.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('Pragma', 'no-cache');
  next();
});

authRoutes.post('/bootstrap', credentialLimiter, validateBody(bootstrapSchema), authController.bootstrap);
authRoutes.post('/login', credentialLimiter, validateBody(loginSchema), loginCodeLimiter, authController.login);
authRoutes.post('/login/verify', credentialLimiter, validateBody(verifyLoginSchema), authController.verifyLogin);
authRoutes.post('/refresh', credentialLimiter, authController.refresh);
authRoutes.post('/logout', authenticate, authController.logout);
authRoutes.post('/logout-all', authenticate, authController.logoutAll);

authRoutes.post('/forgot-password', recoveryLimiter(5), validateBody(forgotPasswordSchema), authController.forgotPassword);
authRoutes.post(
  '/forgot-password/verify',
  recoveryLimiter(10),
  validateBody(verifyResetCodeSchema),
  authController.verifyResetCode
);
authRoutes.post('/reset-password', recoveryLimiter(10), validateBody(resetPasswordSchema), authController.resetPassword);

authRoutes.get('/me', authenticate, authController.me);
authRoutes.patch('/password', authenticate, validateBody(changePasswordSchema), authController.changePassword);
