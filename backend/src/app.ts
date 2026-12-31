import express, { type Express, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.ts';
import { requestQueries } from './config/database.ts';
import { logger } from './utils/logger.ts';
import { errorHandler } from './middlewares/errorHandler.ts';
import { notFoundHandler } from './middlewares/notFound.ts';
import { requestId } from './middlewares/requestId.ts';
import { apiRouter } from './routes/index.ts';

/**
 * Builds the Express application. Kept free of `listen()` so integration tests
 * can drive it with supertest without binding a port.
 */
export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Trust only the loopback reverse proxy (the Vite dev proxy); in production a
  // single hop in front of the API is assumed.
  app.set('trust proxy', env.isProduction ? 1 : 'loopback');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      referrerPolicy: { policy: 'no-referrer' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Same-origin and non-browser callers send no Origin header.
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        // Silently omit CORS headers: the browser blocks the response, and the
        // API reveals nothing about which origins are allowed.
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Ro-Client'],
      maxAge: 600,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestId);
  app.use((_req, res, next) => {
    res.locals.queries = { count: 0 };
    requestQueries.run(res.locals.queries, next);
  });

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as Request).id,
      customSuccessObject: (_req, res, value) => ({ ...value, queries: (res as Response).locals.queries.count }),
      customErrorObject: (_req, res, _error, value) => ({ ...value, queries: (res as Response).locals.queries.count }),
      autoLogging: { ignore: (req) => req.url === `${env.API_PREFIX}/health` },
    })
  );

  // Global safety net; authentication endpoints add their own stricter limit.
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    })
  );

  app.use(env.API_PREFIX, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
