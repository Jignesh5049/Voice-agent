import { ApiError, createApi, nextStatus, orderPath } from '../src/api';

const ok = (data: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => data } as Response);
const pair = (n: number) => ({
  accessToken: 'access-' + n,
  refreshToken: 'refresh-' + n,
});
const base = 'https://example.test/api/v1';
const profile = {
  id: '1',
  email: 'staff@example.test',
  name: 'Staff',
  role: 'staff',
};

it('authenticates, attaches bearer authentication, and revokes the refresh session on logout', async () => {
  const transport = jest
    .fn()
    .mockResolvedValueOnce(ok(pair(1)))
    .mockResolvedValueOnce(ok(profile))
    .mockResolvedValueOnce(ok({ success: true }));
  const api = createApi(base, jest.fn(), transport);
  await expect(api.login('staff@example.test', 'example')).resolves.toEqual(
    profile,
  );
  expect(transport.mock.calls[1][1].headers.Authorization).toBe(
    'Bearer access-1',
  );
  expect(transport.mock.calls[0][1].credentials).toBe('omit');
  await api.logout();
  expect(transport.mock.calls[2][0]).toBe(base + '/auth/logout');
  expect(JSON.parse(transport.mock.calls[2][1].body)).toEqual({
    refreshToken: 'refresh-1',
  });
  await expect(api.get('/orders')).rejects.toMatchObject({ status: 401 });
  expect(transport).toHaveBeenCalledTimes(3);
});

it('shares one rotating refresh across concurrent requests, including writes', async () => {
  const calls: { url: string; option?: RequestInit }[] = [];
  const transport: typeof fetch = async (url, option) => {
    const value = String(url);
    calls.push({ url: value, option });
    if (value.endsWith('/auth/login')) return ok(pair(1));
    if (value.endsWith('/auth/me')) return ok(profile);
    if (value.endsWith('/auth/refresh')) return ok(pair(2));
    const headers = option?.headers as Record<string, string>;
    return headers.Authorization === 'Bearer access-2'
      ? ok({ renewed: true })
      : ok({}, 401);
  };
  const api = createApi(base, jest.fn(), transport);
  await api.login(profile.email, 'example');
  await expect(
    Promise.all([
      api.get('/orders'),
      api.patch('/orders/123/status', { status: 'READY', expectedVersion: 2 }),
    ]),
  ).resolves.toEqual([{ renewed: true }, { renewed: true }]);
  expect(calls.filter(call => call.url.endsWith('/auth/refresh'))).toHaveLength(
    1,
  );
  const writes = calls.filter(call => call.option?.method === 'PATCH');
  expect(writes).toHaveLength(2);
  expect(writes[0].option?.body).toBe(writes[1].option?.body);
});

it('exits a revoked session and does not retry mutations after a network error', async () => {
  const expired = jest.fn();
  const transport = jest
    .fn()
    .mockResolvedValueOnce(ok(pair(1)))
    .mockResolvedValueOnce(ok(profile))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(ok({}, 401))
    .mockResolvedValueOnce(ok({}, 401));
  const api = createApi(base, expired, transport);
  await api.login(profile.email, 'example');
  await expect(
    api.patch('/menu/items/1', { isAvailable: false }),
  ).rejects.toMatchObject({ status: 0 });
  expect(transport).toHaveBeenCalledTimes(3);
  await expect(api.get('/orders')).rejects.toBeInstanceOf(ApiError);
  expect(expired).toHaveBeenCalledTimes(1);
});

it('encodes search correctly and offers only forward order movements', () => {
  expect(orderPath(2, 'READY', '  A+B  ')).toBe(
    '/orders?page=2&limit=20&status=READY&search=A%2BB',
  );
  expect(nextStatus.READY).toBe('COMPLETED');
  expect(nextStatus.CANCELLED).toBeUndefined();
  expect(nextStatus.COMPLETED).toBeUndefined();
});
