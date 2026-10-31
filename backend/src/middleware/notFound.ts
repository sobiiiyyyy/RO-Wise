import type { RequestHandler } from 'express';
import { AppError } from '../config/errors.ts';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(
    new AppError({
      status: 404,
      code: 'ROUTE_NOT_FOUND',
      message: `Route not found: ${req.method} ${req.originalUrl}`,
    })
  );
};
