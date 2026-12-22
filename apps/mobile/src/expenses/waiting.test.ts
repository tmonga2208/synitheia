import { describe, expect, it, vi } from 'vitest';
import type { WireIngestion } from '../api/types.js';

vi.mock('../api/client.js', () => ({ api: {} }));

const { waitingImports } = await import('./waiting.js');

const DRAFT = {} as WireIngestion['drafts'][number];

function ingestion(overrides: Partial<WireIngestion> = {}): WireIngestion {
  return {
    _id: 'i1',
    userId: 'u1',
    channel: 'pdf',
    status: 'needs_review',
    drafts: [DRAFT, DRAFT],
    error: null,
    createdAt: '2026-12-21T09:00:00.000Z',
    expiresAt: '2026-12-28T09:00:00.000Z',
    ...overrides,
  };
}

const waiting = (items: WireIngestion[]) => waitingImports(items, 'Asia/Kolkata');

describe('waitingImports', () => {
  it('says how many payments wait, where they came from and until when', () => {
    expect(waiting([ingestion()])).toEqual([
      { id: 'i1', title: '2 payments to review', detail: 'From a statement · kept until Mon, Dec 28' },
    ]);
  });

  it('names each way in', () => {
    const detail = (channel: WireIngestion['channel']) => waiting([ingestion({ channel })])[0]!.detail;

    expect(detail('csv')).toMatch(/^From a statement ·/);
    expect(detail('screenshot')).toMatch(/^From a screenshot ·/);
    expect(detail('text')).toMatch(/^From a message ·/);
    expect(detail('email')).toMatch(/^From an email ·/);
  });

  it('counts one payment as one', () => {
    expect(waiting([ingestion({ drafts: [DRAFT] })])[0]!.title).toBe('1 payment to review');
  });

  it('leaves out an import that has nothing to review', () => {
    expect(waiting([ingestion({ status: 'needs_password', drafts: [] })])).toEqual([]);
    expect(waiting([ingestion({ drafts: [] })])).toEqual([]);
  });
});
