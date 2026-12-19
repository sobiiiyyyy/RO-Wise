import type { Request, Response } from 'express';
import type {
  CreateReadingInput,
  ReadingListQuery,
  UpdateReadingInput,
  VoidReadingInput,
} from '@ro-wise/shared';
import * as readingService from '../services/reading.service.ts';
import { actorOf, paramOf } from '../utils/request.ts';
import { sendCreated, sendOk } from '../utils/response.ts';

/** Water-quality controller — translates HTTP to reading-service calls. */

export async function listParameters(_req: Request, res: Response): Promise<void> {
  sendOk(res, await readingService.listParameters());
}

export async function listReadings(req: Request, res: Response): Promise<void> {
  const query = (res.locals.query ?? { page: 1, pageSize: 20 }) as ReadingListQuery;
  const { items, meta } = await readingService.listReadings(actorOf(req), query);
  sendOk(res, items, meta);
}

export async function getReading(req: Request, res: Response): Promise<void> {
  sendOk(res, await readingService.getReading(actorOf(req), paramOf(req, 'id')));
}

export async function createReading(req: Request, res: Response): Promise<void> {
  sendCreated(res, await readingService.createReading(actorOf(req), req.body as CreateReadingInput));
}

export async function updateReading(req: Request, res: Response): Promise<void> {
  const reading = await readingService.updateReading(
    actorOf(req),
    paramOf(req, 'id'),
    req.body as UpdateReadingInput
  );
  sendOk(res, reading);
}

export async function voidReading(req: Request, res: Response): Promise<void> {
  const reading = await readingService.voidReading(actorOf(req), paramOf(req, 'id'), req.body as VoidReadingInput);
  sendOk(res, reading);
}
