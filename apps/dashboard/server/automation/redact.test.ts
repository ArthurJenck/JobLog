import { describe, expect, it } from 'vitest';
import { withoutPrivateFields } from './redact.js';

describe('withoutPrivateFields', () => {
  it('drops notes and contact but keeps the rest', () => {
    const application = { _id: 'a1', status: 'applied', notes: 'secret', contact: { email: 'r@x.fr' }, jobPosting: { title: 'Dev' } };
    expect(withoutPrivateFields(application)).toEqual({ _id: 'a1', status: 'applied', jobPosting: { title: 'Dev' } });
    expect(application.notes).toBe('secret');
  });
});
