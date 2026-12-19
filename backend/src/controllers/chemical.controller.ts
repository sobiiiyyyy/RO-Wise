import type { Request, Response } from 'express';
import type { ChemicalListQuery, CreateChemicalInput, UpdateChemicalInput } from '@ro-wise/shared';
import * as chemicalService from '../services/chemical.service.ts';
import { actorOf, paramOf } from '../utils/request.ts';
import { sendCreated, sendOk } from '../utils/response.ts';

/** Chemical master-data controller. */

export async function listChemicals(req: Request, res: Response): Promise<void> {
  const query = (res.locals.query ?? { page: 1, pageSize: 20 }) as ChemicalListQuery;
  const { items, meta } = await chemicalService.listChemicals(actorOf(req), query);
  sendOk(res, items, meta);
}

export async function getChemical(req: Request, res: Response): Promise<void> {
  sendOk(res, await chemicalService.getChemical(actorOf(req), paramOf(req, 'id')));
}

export async function createChemical(req: Request, res: Response): Promise<void> {
  sendCreated(res, await chemicalService.createChemical(actorOf(req), req.body as CreateChemicalInput));
}

export async function updateChemical(req: Request, res: Response): Promise<void> {
  sendOk(
    res,
    await chemicalService.updateChemical(actorOf(req), paramOf(req, 'id'), req.body as UpdateChemicalInput)
  );
}

export async function deactivateChemical(req: Request, res: Response): Promise<void> {
  sendOk(res, await chemicalService.deactivateChemical(actorOf(req), paramOf(req, 'id')));
}
