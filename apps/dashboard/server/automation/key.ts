import { z } from 'zod';
import { getCollection } from '../../lib/db.js';
import { defineHandler, method } from '../../lib/http/define-handler.js';
import { ApiError } from '../../lib/http/errors.js';
import { AUTOMATION_SCOPES, createAutomationToken, hashAutomationToken } from './token.js';

const CreateKeySchema = z.object({
  scopes: z.array(z.enum(AUTOMATION_SCOPES)).max(AUTOMATION_SCOPES.length).optional(),
}).strict().optional();

export default defineHandler({
  GET: method({
    async handle({ user, req, res }) {
      if (req.headers.authorization) throw ApiError.unauthorized();
      res.setHeader('Cache-Control', 'no-store');
      const col = await getCollection('automation_tokens');
      const current = await col.findOne({ userId: user.id }, { projection: { createdAt: 1, scopes: 1 } });
      return {
        json: {
          configured: Boolean(current),
          createdAt: current?.createdAt ?? null,
          scopes: Array.isArray(current?.scopes) ? current.scopes : [],
        },
      };
    },
  }),
  POST: method({
    maintenanceSensitive: true,
    body: CreateKeySchema,
    rateLimit: {
      max: 5,
      windowMs: 60 * 60 * 1000,
      scope: ({ user }) => `automation-key:${user!.id}`,
    },
    async handle({ user, req, res, body }) {
      if (req.headers.authorization) throw ApiError.unauthorized();
      res.setHeader('Cache-Control', 'no-store');
      const token = createAutomationToken();
      const scopes = [...new Set(body?.scopes ?? [])];
      const col = await getCollection('automation_tokens');
      await col.updateOne(
        { userId: user.id },
        { $set: { tokenHash: hashAutomationToken(token), scopes, createdAt: new Date() } },
        { upsert: true },
      );
      return { json: { token, scopes } };
    },
  }),
  DELETE: method({
    maintenanceSensitive: true,
    async handle({ user, req, res }) {
      if (req.headers.authorization) throw ApiError.unauthorized();
      res.setHeader('Cache-Control', 'no-store');
      const col = await getCollection('automation_tokens');
      await col.deleteOne({ userId: user.id });
      return { json: { ok: true } };
    },
  }),
});
