import { MAX_AVATAR_CHARS } from '@toko-podomoro/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  activeCashier,
  auditRows,
  createHarness,
  type Harness,
  setupOwner,
  withSession,
} from '../testing/harness';

// A 1x1 PNG.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

let h: Harness;
let ownerToken: string;

beforeEach(async () => {
  h = await createHarness();
  ({ token: ownerToken } = await setupOwner(h));
});

afterEach(async () => {
  await h.close();
});

const setAvatar = (avatar: unknown, token = ownerToken) =>
  h.app.inject({
    method: 'PUT',
    url: '/api/auth/me/avatar',
    headers: withSession(token),
    payload: { avatar },
  });

const me = async (token = ownerToken) =>
  (await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: withSession(token) })).json()
    .user;

describe('PUT /api/auth/me/avatar', () => {
  it('requires a session', async () => {
    const res = await h.app.inject({
      method: 'PUT',
      url: '/api/auth/me/avatar',
      payload: { avatar: PNG },
    });
    expect(res.statusCode).toBe(401);
  });

  it('starts without a picture', async () => {
    expect((await me()).avatar).toBeNull();
  });

  it('saves the picture and shows it on the session and the login tiles', async () => {
    const res = await setAvatar(PNG);
    expect(res.statusCode).toBe(200);
    expect(res.json().user.avatar).toBe(PNG);
    expect((await me()).avatar).toBe(PNG);
    const tiles = (await h.app.inject({ method: 'GET', url: '/api/auth/users' })).json().users;
    expect(tiles).toEqual([expect.objectContaining({ avatar: PNG })]);
  });

  it('removes the picture with null', async () => {
    await setAvatar(PNG);
    const res = await setAvatar(null);
    expect(res.statusCode).toBe(200);
    expect((await me()).avatar).toBeNull();
  });

  it('only changes the caller', async () => {
    const { token: cashierToken } = await activeCashier(h, ownerToken);
    await setAvatar(PNG, cashierToken);
    expect((await me(cashierToken)).avatar).toBe(PNG);
    expect((await me()).avatar).toBeNull();
  });

  it('rejects anything that is not a PNG, JPEG, or WebP data URL', async () => {
    for (const avatar of [
      'https://example.test/a.png',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:text/html;base64,PGI+',
      'data:image/png;base64,@@@',
      '',
      42,
    ]) {
      const res = await setAvatar(avatar);
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    }
    expect((await me()).avatar).toBeNull();
  });

  it('rejects a picture above the size limit', async () => {
    const res = await setAvatar(`data:image/png;base64,${'A'.repeat(MAX_AVATAR_CHARS)}`);
    expect(res.statusCode).toBe(400);
  });

  it('audit-logs the change without the image', async () => {
    await setAvatar(PNG);
    const rows = auditRows(h, 'user').filter((r) => r.action === 'change_avatar');
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0])).not.toContain('base64');
  });
});
