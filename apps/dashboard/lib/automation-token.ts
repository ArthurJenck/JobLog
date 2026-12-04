import { createHash, randomBytes } from 'node:crypto';
import { getCollection } from './db.js';

export const AUTOMATION_SCOPES = ['applications:readwrite'] as const;
export type AutomationScope = (typeof AUTOMATION_SCOPES)[number];

export function hashAutomationToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function createAutomationToken() {
  return `jl_n8n_${randomBytes(32).toString('base64url')}`;
}

async function findAutomationToken(authorization: string | string[] | undefined) {
  if (typeof authorization !== 'string') return null;
  const match = /^Bearer (jl_n8n_[A-Za-z0-9_-]{43})$/.exec(authorization);
  if (!match) return null;

  const col = await getCollection('automation_tokens');
  return col.findOne({ tokenHash: hashAutomationToken(match[1]) });
}

export async function getAutomationUserId(authorization: string | string[] | undefined) {
  const token = await findAutomationToken(authorization);
  return typeof token?.userId === 'string' ? token.userId : null;
}

export async function getScopedAutomationUserId(
  authorization: string | string[] | undefined,
  scope: AutomationScope,
) {
  const token = await findAutomationToken(authorization);
  if (typeof token?.userId !== 'string') return null;
  const scopes: unknown = token.scopes;
  return Array.isArray(scopes) && scopes.includes(scope) ? token.userId : null;
}
