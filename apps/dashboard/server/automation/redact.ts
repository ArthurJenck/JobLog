const PRIVATE_FIELDS = ['notes', 'contact'] as const;

export function withoutPrivateFields<T>(application: T): T {
  if (!application || typeof application !== 'object') return application;
  const copy = { ...(application as Record<string, unknown>) };
  for (const field of PRIVATE_FIELDS) delete copy[field];
  return copy as T;
}
