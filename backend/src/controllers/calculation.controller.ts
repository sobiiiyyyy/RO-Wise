import type { Request, Response } from 'express';
import type { ConvertInput, DosingRequestInput, RoPerformanceInput } from '@ro-wise/shared';
import * as calculationService from '../services/calculation.service.ts';
import { actorOf } from '../utils/request.ts';
import { sendOk } from '../utils/response.ts';

/** Calculation engine controller: unit conversion, RO performance, dosing. */

export function listUnits(_req: Request, res: Response): void {
  sendOk(res, calculationService.listUnits());
}

export function convertUnits(req: Request, res: Response): void {
  sendOk(res, calculationService.convertUnits(actorOf(req), req.body as ConvertInput));
}

export function roPerformance(req: Request, res: Response): void {
  sendOk(res, calculationService.roPerformance(actorOf(req), req.body as RoPerformanceInput));
}

export async function dosing(req: Request, res: Response): Promise<void> {
  sendOk(res, await calculationService.dosing(actorOf(req), req.body as DosingRequestInput));
}
