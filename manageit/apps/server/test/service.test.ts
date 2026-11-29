import { describe, expect, it } from 'vitest';
import { SyncBlockedError, SyncService } from '../src/sync/service.js';
import { toUntisError } from '../src/untis/client.js';
import { fakeSource, memoryDb, sampleExams, sampleLessons } from './helpers.js';

const opened = () => Promise.resolve({ source: fakeSource({ lessons: sampleLessons(), exams: sampleExams() }), close: async () => {} });

describe('SyncService', () => {
  it('fragt Untis höchstens einmal pro Stunde ab', async () => {
    let now = new Date('2026-12-02T10:00:00');
    const sync = new SyncService(memoryDb(), opened, { clock: () => now });

    expect((await sync.run()).status).toBe('ok');

    now = new Date('2026-12-02T10:59:00');
    const blocked = await sync.run().catch((e) => e);
    expect(blocked).toBeInstanceOf(SyncBlockedError);
    expect(blocked.reason).toBe('cooldown');
    expect(sync.status().nextAllowedAt).toBe(new Date('2026-12-02T11:00:00').toISOString());

    now = new Date('2026-12-02T11:01:00');
    expect((await sync.run()).status).toBe('ok');
  });

  it('meldet fehlende Konfiguration', async () => {
    const sync = new SyncService(memoryDb(), null);
    await expect(sync.run()).rejects.toMatchObject({ reason: 'not_configured' });
  });

  it('speichert Login-Fehler verständlich und ohne Passwort', async () => {
    const cfg = { server: 's', school: 'x', username: 'u', password: 'geheim123' };
    const sync = new SyncService(memoryDb(), () =>
      Promise.reject(toUntisError(new Error('Failed to login. bad credentials for geheim123'), cfg)),
    );

    const run = await sync.run();
    expect(run.status).toBe('error');
    expect(run.message).toContain('Benutzername oder Passwort falsch');
    expect(run.message).not.toContain('geheim123');
  });
});
