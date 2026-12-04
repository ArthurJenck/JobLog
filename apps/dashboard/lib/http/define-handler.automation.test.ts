import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { getCollection } from '../db.js';
import { checkRateLimit } from '../rate-limit.js';
import { hashAutomationToken } from '../automation-token.js';
import { defineHandler, method } from './define-handler.js';

vi.mock('../db.js', () => ({ getCollection: vi.fn() }));
vi.mock('../rate-limit.js', () => ({
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(() => '127.0.0.1'),
}));
vi.mock('../auth.js', () => ({ getAuth: vi.fn(async () => ({ api: { getSession: vi.fn(async () => null) } })) }));

const userId = new ObjectId().toString();
const token = `jl_n8n_${'A'.repeat(43)}`;

function fakeReq(authorization?: string, method = 'GET', body?: unknown): VercelRequest {
  return {
    method,
    url: '/api/test',
    headers: authorization ? { authorization } : {},
    query: {},
    body,
  } as unknown as VercelRequest;
}

function fakeRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
    setHeader(key: string, value: string) {
      res.headers[key] = value;
    },
  };
  return res as unknown as VercelResponse & typeof res;
}

function mockToken(scopes: unknown) {
  const tokens = { findOne: vi.fn().mockResolvedValue(scopes === null ? null : { userId, scopes }) };
  const users = {
    findOne: vi.fn().mockResolvedValue({ _id: new ObjectId(userId), email: 'alex@example.com', name: 'Alex' }),
    updateOne: vi.fn().mockResolvedValue({}),
  };
  vi.mocked(getCollection).mockImplementation(async (name) => {
    if (name === 'automation_tokens') return tokens as never;
    if (name === 'user') return users as never;
    throw new Error(`unexpected collection ${String(name)}`);
  });
  return tokens;
}

const automationHandler = defineHandler({
  GET: method({
    automation: 'applications:readwrite',
    async handle({ user, authMethod }) {
      return { json: { userId: user.id, email: user.email, authMethod } };
    },
  }),
  PATCH: method({
    automation: 'applications:readwrite',
    body: z.union([z.object({ status: z.string() }).strict(), z.object({ notes: z.string().nullable() }).strict()]),
    automationBody: z.object({ status: z.string() }).strict(),
    async handle({ body }) {
      return { json: { body } };
    },
  }),
});

const sessionOnlyHandler = defineHandler({
  GET: method({
    async handle({ user }) {
      return { json: { userId: user.id } };
    },
  }),
});

describe('defineHandler automation scope', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true } as never);
  });

  it('authenticates a key holding the required scope on an opted-in method', async () => {
    const tokens = mockToken(['applications:readwrite']);
    const res = fakeRes();
    await automationHandler(fakeReq(`Bearer ${token}`), res);

    expect(tokens.findOne).toHaveBeenCalledWith({ tokenHash: hashAutomationToken(token) });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ userId, email: 'alex@example.com', authMethod: 'automation' });
  });

  it('applies the stricter automation body schema', async () => {
    mockToken(['applications:readwrite']);
    const ok = fakeRes();
    await automationHandler(fakeReq(`Bearer ${token}`, 'PATCH', { status: 'rejected' }), ok);
    expect(ok.statusCode).toBe(200);

    const refused = fakeRes();
    await automationHandler(fakeReq(`Bearer ${token}`, 'PATCH', { notes: null }), refused);
    expect(refused.statusCode).toBe(400);
  });

  it('rate limits automation calls per key, with a tighter budget for writes', async () => {
    mockToken(['applications:readwrite']);
    vi.mocked(checkRateLimit).mockResolvedValue({ allowed: false, retryAfter: 30 } as never);
    const res = fakeRes();
    await automationHandler(fakeReq(`Bearer ${token}`, 'PATCH', { status: 'rejected' }), res);

    expect(checkRateLimit).toHaveBeenCalledWith({ key: `automation:write:${userId}`, max: 20, windowMs: 60_000 });
    expect(res.statusCode).toBe(429);
    expect(res.headers['Retry-After']).toBe('30');
  });

  it('counts automation use as account activity', async () => {
    mockToken(['applications:readwrite']);
    const res = fakeRes();
    await automationHandler(fakeReq(`Bearer ${token}`), res);
    const users = await getCollection('user');
    expect(users.updateOne).toHaveBeenCalledTimes(1);
  });

  it('refuses a read-only key, including legacy keys without scopes', async () => {
    for (const scopes of [[], undefined]) {
      mockToken(scopes);
      const res = fakeRes();
      await automationHandler(fakeReq(`Bearer ${token}`), res);
      expect(res.statusCode).toBe(401);
      expect(res.body).toEqual({ error: 'Non authentifié', code: 'unauthorized' });
    }
  });

  it('refuses unknown keys', async () => {
    mockToken(null);
    const res = fakeRes();
    await automationHandler(fakeReq(`Bearer jl_n8n_${'B'.repeat(43)}`), res);
    expect(res.statusCode).toBe(401);
  });

  it('never accepts an automation key on a method that did not opt in', async () => {
    const tokens = mockToken(['applications:readwrite']);
    const res = fakeRes();
    await sessionOnlyHandler(fakeReq(`Bearer ${token}`), res);
    expect(res.statusCode).toBe(401);
    expect(tokens.findOne).not.toHaveBeenCalled();
  });
});
