import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';

const app = createApp();

describe('GET /api/v1/health', () => {
  it('reports liveness', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('ok');
    expect(response.body.data.service).toBe('RO-Wise');
    expect(typeof response.body.data.uptimeSeconds).toBe('number');
  });

  it('issues a request id when the caller does not supply one', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.headers['x-request-id']).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  });

  it('propagates a well-formed caller request id', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .set('x-request-id', 'trace-abc-123');

    expect(response.headers['x-request-id']).toBe('trace-abc-123');
  });

  it('rejects a malformed caller request id instead of echoing it', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .set('x-request-id', '<script>alert(1)</script>');

    expect(response.headers['x-request-id']).not.toContain('<script>');
  });

  it('does not advertise the framework', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('sets baseline security headers', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
  });
});

describe('error envelope', () => {
  it('returns a consistent shape for unknown routes', async () => {
    const response = await request(app).get('/api/v1/definitely-not-a-route');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('ROUTE_NOT_FOUND');
    expect(response.body.error.requestId).toBeTruthy();
  });

  it('returns a consistent shape for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .set('content-type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('MALFORMED_JSON');
  });
});
