import type { Request, Response } from 'express';
import type { CreateUserInput, UpdateUserInput, UserListQuery } from '@ro-wise/shared';
import * as userService from '../services/user.service.ts';
import { actorOf, paramOf } from '../utils/request.ts';
import { sendCreated, sendOk } from '../utils/response.ts';

/** Staff account administration controller. */

export async function listUsers(req: Request, res: Response): Promise<void> {
  const query = (res.locals.query ?? { page: 1, pageSize: 20 }) as UserListQuery;
  const { items, meta } = await userService.listUsers(actorOf(req), query);
  sendOk(res, items, meta);
}

export async function getUser(req: Request, res: Response): Promise<void> {
  sendOk(res, await userService.getUser(actorOf(req), paramOf(req, 'id')));
}

export async function createUser(req: Request, res: Response): Promise<void> {
  sendCreated(res, await userService.createUser(actorOf(req), req.body as CreateUserInput));
}

export async function updateUser(req: Request, res: Response): Promise<void> {
  sendOk(res, await userService.updateUser(actorOf(req), paramOf(req, 'id'), req.body as UpdateUserInput));
}

export async function resetCredentials(req: Request, res: Response): Promise<void> {
  sendOk(res, await userService.resetCredentials(actorOf(req), paramOf(req, 'id')));
}
