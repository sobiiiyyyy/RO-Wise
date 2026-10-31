import type { Request, Response } from 'express';
import type { AddMemberInput, PlantListQuery, UpdateMemberInput, UpdatePlantInput } from '@ro-wise/shared';
import { unauthenticated } from '../../config/errors.ts';
import { sendCreated, sendOk } from '../../lib/http.ts';
import type { Actor } from './plants.service.ts';
import * as service from './plants.service.ts';

/**
 * HTTP layer for plants. Reads the actor from the request principal, delegates every
 * decision to the service, and shapes the response.
 */

function actorOf(req: Request): Actor {
  const principal = req.principal;
  if (!principal) throw unauthenticated('Authentication required');

  return {
    userId: principal.userId,
    globalRole: principal.globalRole,
    permissions: principal.permissions,
  };
}

export async function listHandler(req: Request, res: Response): Promise<void> {
  const query = (res.locals.query ?? { page: 1, pageSize: 20 }) as PlantListQuery;
  const { items, meta } = await service.listPlants(actorOf(req), query);
  sendOk(res, items, meta);
}

export async function getHandler(req: Request, res: Response): Promise<void> {
  const plant = await service.getPlant(actorOf(req), req.params.id as string);
  sendOk(res, plant);
}

export async function createHandler(req: Request, res: Response): Promise<void> {
  const plant = await service.createPlant(actorOf(req), req.body as UpdatePlantInput & { code: string; name: string });
  sendCreated(res, plant);
}

export async function updateHandler(req: Request, res: Response): Promise<void> {
  const plant = await service.updatePlant(
    actorOf(req),
    req.params.id as string,
    req.body as UpdatePlantInput
  );
  sendOk(res, plant);
}

export async function archiveHandler(req: Request, res: Response): Promise<void> {
  await service.archivePlant(actorOf(req), req.params.id as string);
  res.status(204).end();
}

export async function listMembersHandler(req: Request, res: Response): Promise<void> {
  const members = await service.listMembers(actorOf(req), req.params.id as string);
  sendOk(res, members);
}

export async function addMemberHandler(req: Request, res: Response): Promise<void> {
  const members = await service.addMember(
    actorOf(req),
    req.params.id as string,
    req.body as AddMemberInput
  );
  sendCreated(res, members);
}

export async function updateMemberHandler(req: Request, res: Response): Promise<void> {
  const members = await service.updateMemberRole(
    actorOf(req),
    req.params.id as string,
    req.params.userId as string,
    (req.body as UpdateMemberInput).role
  );
  sendOk(res, members);
}

export async function removeMemberHandler(req: Request, res: Response): Promise<void> {
  const members = await service.removeMember(
    actorOf(req),
    req.params.id as string,
    req.params.userId as string
  );
  sendOk(res, members);
}
