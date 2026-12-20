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
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('react-native-svg', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  const MockSvg = ({ children, ...props }: { children?: React.ReactNode }) =>
    ReactMock.createElement(View, props, children);
  return {
    __esModule: true,
    default: MockSvg,
    Svg: MockSvg,
    Circle: MockSvg,
    Ellipse: MockSvg,
    G: MockSvg,
    Text: MockSvg,
    TSpan: MockSvg,
    TextPath: MockSvg,
    Path: MockSvg,
    Polygon: MockSvg,
    Polyline: MockSvg,
    Line: MockSvg,
    Rect: MockSvg,
    Use: MockSvg,
    Image: MockSvg,
    Symbol: MockSvg,
    Defs: MockSvg,
    LinearGradient: MockSvg,
    RadialGradient: MockSvg,
    Stop: MockSvg,
    ClipPath: MockSvg,
    Pattern: MockSvg,
    Mask: MockSvg,
  };
});

test('entry point: signs in using the native API and displays the operations overview', async () => {
  const previous = globalThis.fetch;
  const transport: typeof fetch = jest.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/auth/login')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ accessToken: 'access', refreshToken: 'refresh' }),
      } as Response;
    }
    if (url.endsWith('/auth/me')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: '1',
          email: 'staff@example.test',
          name: 'Staff',
          role: 'staff',
        }),
      } as Response;
    }
    if (url.includes('/metrics/sales-summary')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          range: {
            from: '2026-12-14T00:00:00.000Z',
            to: '2026-12-20T23:59:59.000Z',
          },
          stats: {
            activeOrders: 2,
            todayRevenue: 250,
            todayOrders: 3,
            averageOrderValue: 83.33,
          },
          periodStats: {
            revenue: 250,
            orders: 3,
            averageOrderValue: 83.33,
          },
          revenueTrend: [
            { date: '19 Dec', revenue: 100, orders: 1 },
            { date: '20 Dec', revenue: 150, orders: 2 },
          ],
          categorySales: [
            { name: 'Starters & Tandoor', value: 3, revenue: 250 },
          ],
          peakHours: [{ hour: '19:00', orders: 2 }],
          topItems: [
            {
              name: 'Paneer Tikka',
              salesCount: 2,
              revenue: 180,
              category: 'Starters & Tandoor',
            },
          ],
        }),
      } as Response;
    }
    if (url.endsWith('/branding/tenant')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          businessName: 'Spice House',
          primaryColor: '#914F59',
          primaryDarkColor: '#542B35',
        }),
      } as Response;
    }
    if (url.endsWith('/settings')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          name: 'Spice House',
          isOpen: true,
          acceptingOrders: true,
          currentStatus: 'OPEN',
          isAutoAccept: true,
          timezone: 'Asia/Kolkata',
          printerEnabled: false,
          printerPort: 9100,
          printerType: 'epson',
          printerWidth: 48,
        }),
      } as Response;
    }
    if (url.endsWith('/menu')) {
      return {
        ok: true,
        status: 200,
        json: async () => [],
      } as Response;
    }
    if (url.endsWith('/printing/failed')) {
      return {
        ok: true,
        status: 200,
        json: async () => [],
      } as Response;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({}),
    } as Response;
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
    // Verify bottom nav renders exactly 5 tabs with icons, labels, and active badge
    const findTab = (labelText: string) =>
      tree.root.findAll(
        node =>
          node.props.accessibilityRole === 'tab' &&
          node.props.accessibilityLabel === labelText &&
          typeof node.props.onPress === 'function',
      )[0];
    const findButton = (labelText: string) =>
      tree.root.findAll(
        node =>
          node.props.accessibilityRole === 'button' &&
          node.props.accessibilityLabel === labelText &&
          typeof node.props.onPress === 'function',
      )[0];

    const hostTabs = tree.root.findAll(
      node =>
        typeof node.type === 'string' && node.props.accessibilityRole === 'tab',
    );
    expect(hostTabs.length).toBe(5);
    expect(hostTabs.map(t => t.props.accessibilityLabel)).toEqual([
      'Overview',
      'Orders, 2 active',
      'Analytics',
      'Guests',
      'Account',
    ]);

    // Open Account tab and verify Menu & Settings entries are accessible
    await act(async () => {
      findTab('Account').props.onPress();
    });
    expect(findButton('Menu catalog')).toBeTruthy();
    expect(findButton('Store settings')).toBeTruthy();

    // Open Store settings from Account
    await act(async () => {
      findButton('Store settings').props.onPress();
    });
    expect(
      tree.root.findAll(
        node => node.props.children === 'Restaurant operations & contact',
      ).length,
    ).toBeGreaterThan(0);
    expect(
      tree.root.findAll(
        node => node.props.children === 'Weekly trading hours',
      ).length,
    ).toBeGreaterThan(0);

    // Switch to Security tab inside Settings
    const securityBtn = tree.root.findAll(
      node =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.onPress === 'function' &&
        node.findAll(c => c.props.children === 'Security').length > 0,
    )[0];
    await act(async () => {
      securityBtn.props.onPress();
    });
    expect(
      tree.root.findAll(node => node.props.children === 'Change password')
        .length,
    ).toBeGreaterThan(0);

    // Switch to Printer tab inside Settings
    const printerBtn = tree.root.findAll(
      node =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.onPress === 'function' &&
        node.findAll(c => c.props.children === 'Printer').length > 0,
    )[0];
    await act(async () => {
      printerBtn.props.onPress();
    });
    expect(
      tree.root.findAll(node => node.props.children === 'Failed print queue')
        .length,
    ).toBeGreaterThan(0);

    // Open Analytics tab from bottom nav
    await act(async () => {
      findTab('Analytics').props.onPress();
    });
    expect(
      tree.root.findAll(
        node => node.props.children === 'Gross sales (Last 7 days)',
      ).length,
    ).toBeGreaterThan(0);
    expect(
      tree.root.findAll(node => node.props.children === 'Category performance')
        .length,
    ).toBeGreaterThan(0);
    expect(
      tree.root.findAll(node => node.props.children === 'Peak operating hours')
        .length,
    ).toBeGreaterThan(0);
    expect(
      (transport as jest.Mock).mock.calls.map(([url]) => String(url)),
    ).toEqual(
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
