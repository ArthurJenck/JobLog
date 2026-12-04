import type { VercelRequest, VercelResponse } from '@vercel/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCollection } from '../../lib/db.js';
import handler from './key.js';

vi.mock('../../lib/db.js', () => ({ getCollection: vi.fn() }));
vi.mock('../../lib/rate-limit.js', () => ({
  checkRateLimit: vi.fn(async () => ({ allowed: true })),
  getClientIp: vi.fn(() => '127.0.0.1'),
}));
vi.mock('../../lib/maintenance.js', () => ({ assertWriteMaintenanceInactive: vi.fn(async () => undefined) }));
vi.mock('../../lib/auth.js', () => ({
  getAuth: vi.fn(async () => ({
    api: { getSession: vi.fn(async () => ({ user: { id: '64b000000000000000000001', email: 'a@b.c', name: 'A' } })) },
  })),
}));

function request(method: string, body?: unknown): VercelRequest {
  return { method, url: '/api/automation/key', headers: {}, query: {}, body } as unknown as VercelRequest;
}

function response() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(value: unknown) {
      res.body = value;
      return res;
    },
    setHeader(name: string, value: string) {
      res.headers[name] = value;
    },
  };
  return res as unknown as VercelResponse & typeof res;
}

function mockCollections() {
  const tokens = { updateOne: vi.fn().mockResolvedValue({}) };
  const users = { updateOne: vi.fn().mockResolvedValue({}) };
  vi.mocked(getCollection).mockImplementation(async (name) => (name === 'user' ? users : tokens) as never);
  return tokens;
}

describe('/api/automation/key scopes', () => {
  beforeEach(() => vi.mocked(getCollection).mockReset());

  it('stores the requested write scope with the new key', async () => {
    const { updateOne } = mockCollections();

    const res = response();
    await handler(request('POST', { scopes: ['applications:readwrite'] }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ scopes: ['applications:readwrite'] });
    expect(updateOne.mock.calls[0][1].$set.scopes).toEqual(['applications:readwrite']);
  });

  it('creates a read-only key when no body is sent', async () => {
    const { updateOne } = mockCollections();

    const res = response();
    await handler(request('POST'), res);

    expect(res.statusCode).toBe(200);
    expect(updateOne.mock.calls[0][1].$set.scopes).toEqual([]);
  });

  it('rejects unknown scopes', async () => {
    const { updateOne } = mockCollections();
    const res = response();
    await handler(request('POST', { scopes: ['applications:delete'] }), res);
    expect(res.statusCode).toBe(400);
    expect(updateOne).not.toHaveBeenCalled();
  });
});
