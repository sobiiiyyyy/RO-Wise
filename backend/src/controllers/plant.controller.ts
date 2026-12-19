import type { Request, Response } from 'express';
import type { AddMemberInput, PlantListQuery, UpdateMemberInput, UpdatePlantInput } from '@ro-wise/shared';
import * as plantService from '../services/plant.service.ts';
import { actorOf, paramOf } from '../utils/request.ts';
import { sendCreated, sendNoContent, sendOk } from '../utils/response.ts';

/**
 * Plant controller — HTTP in, HTTP out. Reads the actor and inputs from the request,
 * delegates every decision to the plant service, and shapes the response.
 */

export async function listPlants(req: Request, res: Response): Promise<void> {
  const query = (res.locals.query ?? { page: 1, pageSize: 20 }) as PlantListQuery;
  const { items, meta } = await plantService.listPlants(actorOf(req), query);
  sendOk(res, items, meta);
}

export async function getPlant(req: Request, res: Response): Promise<void> {
  sendOk(res, await plantService.getPlant(actorOf(req), paramOf(req, 'id')));
}

export async function createPlant(req: Request, res: Response): Promise<void> {
  const plant = await plantService.createPlant(actorOf(req), req.body as plantService.CreatePlantInput);
  sendCreated(res, plant);
}

export async function updatePlant(req: Request, res: Response): Promise<void> {
  const plant = await plantService.updatePlant(actorOf(req), paramOf(req, 'id'), req.body as UpdatePlantInput);
  sendOk(res, plant);
}

export async function archivePlant(req: Request, res: Response): Promise<void> {
  await plantService.archivePlant(actorOf(req), paramOf(req, 'id'));
  sendNoContent(res);
}

export async function listMembers(req: Request, res: Response): Promise<void> {
  sendOk(res, await plantService.listMembers(actorOf(req), paramOf(req, 'id')));
}

export async function addMember(req: Request, res: Response): Promise<void> {
  const members = await plantService.addMember(actorOf(req), paramOf(req, 'id'), req.body as AddMemberInput);
  sendCreated(res, members);
}

export async function updateMember(req: Request, res: Response): Promise<void> {
  const members = await plantService.updateMemberRole(
    actorOf(req),
    paramOf(req, 'id'),
    paramOf(req, 'userId'),
    (req.body as UpdateMemberInput).role
  );
  sendOk(res, members);
}

export async function removeMember(req: Request, res: Response): Promise<void> {
  const members = await plantService.removeMember(actorOf(req), paramOf(req, 'id'), paramOf(req, 'userId'));
  sendOk(res, members);
}
