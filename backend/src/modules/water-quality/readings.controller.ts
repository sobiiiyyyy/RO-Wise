import type { Request, Response } from 'express';
import type {
  CreateReadingInput,
  ReadingListQuery,
  UpdateReadingInput,
  VoidReadingInput,
} from '@ro-wise/shared';
import { sendCreated, sendOk } from '../../lib/http.ts';
import { unauthenticated } from '../../config/errors.ts';
import type { Actor } from './readings.service.ts';
import * as service from './readings.service.ts';

function actorOf(req: Request): Actor {
  const principal = req.principal;
  if (!principal) throw unauthenticated('Authentication required');

  return {
    userId: principal.userId,
    globalRole: principal.globalRole,
    permissions: principal.permissions,
  };
}

export async function listParametersHandler(_req: Request, res: Response): Promise<void> {
  sendOk(res, await service.listParameters());
}

export async function listReadingsHandler(req: Request, res: Response): Promise<void> {
  const query = (res.locals.query ?? { page: 1, pageSize: 20 }) as ReadingListQuery;
  const { items, meta } = await service.listReadings(actorOf(req), query);
  sendOk(res, items, meta);
}

export async function getReadingHandler(req: Request, res: Response): Promise<void> {
  sendOk(res, await service.getReading(actorOf(req), req.params.id as string));
}

export async function createReadingHandler(req: Request, res: Response): Promise<void> {
  const reading = await service.createReading(actorOf(req), req.body as CreateReadingInput);
  sendCreated(res, reading);
}

export async function updateReadingHandler(req: Request, res: Response): Promise<void> {
  const reading = await service.updateReading(
    actorOf(req),
    req.params.id as string,
    req.body as UpdateReadingInput
  );
  sendOk(res, reading);
}

export async function voidReadingHandler(req: Request, res: Response): Promise<void> {
  const reading = await service.voidReading(
    actorOf(req),
    req.params.id as string,
    req.body as VoidReadingInput
  );
  sendOk(res, reading);
}
