import React from 'react';
import { TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import App from '../App';

jest.mock('react-native-safe-area-context', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaProvider: View,
    SafeAreaView: ({ children }: { children: React.ReactNode }) =>
      ReactMock.createElement(View, null, children),
  };
});

test('entry point: signs in using the native API and displays the operations overview', async () => {
  const previous = globalThis.fetch;
  const transport = jest
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ accessToken: 'access', refreshToken: 'refresh' }),
    })
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        id: '1',
        email: 'staff@example.test',
        name: 'Staff',
        role: 'staff',
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        stats: { activeOrders: 2 },
        periodStats: { revenue: 250, orders: 3, averageOrderValue: 83.33 },
      }),
    });
  globalThis.fetch = transport;
  let tree!: ReactTestRenderer.ReactTestRenderer;
  try {
    await act(async () => {
      tree = ReactTestRenderer.create(<App />);
    });
    const fields = tree.root.findAllByType(TextInput);
    await act(async () => {
      fields[0].props.onChangeText('staff@example.test');
      fields[1].props.onChangeText('staff-password');
    });
    await act(async () => {
      await fields[1].props.onSubmitEditing();
    });
    expect(
      tree.root.findAll(node => node.props.children === 'GROSS ORDER SALES')
        .length,
    ).toBeGreaterThan(0);
    expect(
      tree.root.findAll(node => node.props.children === 'Open order queue')
        .length,
    ).toBeGreaterThan(0);
    expect(transport.mock.calls.map(([url]) => url)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/\/api\/v1\/auth\/login$/),
        expect.stringMatching(/\/api\/v1\/auth\/me$/),
        expect.stringMatching(
          /\/api\/v1\/metrics\/sales-summary\?timeframe=today$/,
        ),
      ]),
    );
  } finally {
    if (tree) await act(async () => tree.unmount());
    globalThis.fetch = previous;
  }
});
