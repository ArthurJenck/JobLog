import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCollection } from '../../lib/db.js';
import { normalizeLocationForStorage } from '../../lib/addresses.js';
import handler from './index.js';

vi.mock('../../lib/db.js', () => ({ getCollection: vi.fn() }));
vi.mock('../../lib/addresses.js', () => ({ normalizeLocationForStorage: vi.fn() }));
vi.mock('../../lib/rate-limit.js', () => ({
  checkRateLimit: vi.fn(async () => ({ allowed: true })),
  getClientIp: vi.fn(() => '127.0.0.1'),
}));
vi.mock('../../lib/maintenance.js', () => ({ assertWriteMaintenanceInactive: vi.fn(async () => undefined) }));
vi.mock('../migrations/maintenance.js', () => ({
  assertDedupMigrationWritesAllowed: vi.fn(async () => undefined),
  MIGRATION_RETRY_AFTER_SECONDS: 30,
  MigrationMaintenanceError: class extends Error {},
}));
vi.mock('../../lib/auth.js', () => ({ getAuth: vi.fn(async () => ({ api: { getSession: vi.fn(async () => null) } })) }));

const userId = new ObjectId().toString();
const existingId = new ObjectId();
const token = `jl_n8n_${'A'.repeat(43)}`;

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

describe('POST /api/job-postings with an automation key', () => {
  beforeEach(() => vi.mocked(getCollection).mockReset());

  it('returns the existing posting without overwriting it', async () => {
    const jobPostings = {
      findOne: vi.fn().mockResolvedValue({ _id: existingId, userId, title: 'Titre saisi à la main' }),
      findOneAndUpdate: vi.fn(),
      insertOne: vi.fn(),
    };
    vi.mocked(getCollection).mockImplementation(async (name) => {
      if (name === 'automation_tokens') return { findOne: vi.fn().mockResolvedValue({ userId, scopes: ['applications:readwrite'] }) } as never;
      if (name === 'user') return { findOne: vi.fn().mockResolvedValue({ email: 'a@b.c' }), updateOne: vi.fn() } as never;
      return jobPostings as never;
    });

    const res = response();
    await handler({
      method: 'POST',
      url: '/api/job-postings',
      headers: { authorization: `Bearer ${token}` },
      query: {},
      body: { url: 'https://example.com/jobs/42', source: 'manual', title: 'Autre titre', company: 'ACME', location: 'Paris' },
    } as unknown as VercelRequest, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ jobPostingId: existingId.toString(), cached: true, repaired: false });
    expect(jobPostings.findOneAndUpdate).not.toHaveBeenCalled();
    expect(jobPostings.insertOne).not.toHaveBeenCalled();
    expect(normalizeLocationForStorage).not.toHaveBeenCalled();
  });
});
