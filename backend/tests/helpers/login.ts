import type { Express } from 'express';
import request from 'supertest';
import { expect } from 'vitest';
import { outbox } from '../../src/services/mail.service.ts';

export async function signIn(app: Express, credentials: { email: string; password: string }, mobile = false) {
  const start = await request(app).post('/api/v1/auth/login').send(credentials);
  if (start.status !== 200) return start;
  expect(start.body.data.accessToken).toBeUndefined();
  expect(start.headers['set-cookie']).toBeUndefined();
  const mail = outbox.slice().reverse().find(m => m.to === credentials.email.toLowerCase() && m.subject === 'RO-Wise sign-in code');
  const code = mail?.text.match(/verification code is: (\d{6})/)?.[1];
  if (!code) throw new Error('Missing sign-in email');
  const verify = request(app).post('/api/v1/auth/login/verify');
  if (mobile) verify.set('x-ro-client', 'mobile');
  return verify.send({ challengeId: start.body.data.challengeId, code });
}
