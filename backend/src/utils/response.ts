import type { Response } from 'express';

/** Response envelope helpers — one shape everywhere keeps client code simple. */
export function sendOk<T>(res: Response, data: T, meta?: unknown): void {
  res.status(200).json(meta === undefined ? { data } : { data, meta });
}

export function sendCreated<T>(res: Response, data: T, meta?: unknown): void {
  res.status(201).json(meta === undefined ? { data } : { data, meta });
}

export function sendNoContent(res: Response): void {
  res.status(204).end();
}
