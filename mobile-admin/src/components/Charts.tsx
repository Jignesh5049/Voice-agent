import React, { useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { monoFont, type ThemePalette } from '../theme';

function useChartWidth(fallback = 300) {
  const [width, setWidth] = useState(fallback);
  const onLayout = (e: LayoutChangeEvent) => {
    const next = Math.floor(e.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
  };
  return { width, onLayout };
}

function niceMax(rawMax: number, integerOnly = false): number {
  if (rawMax <= 0) return integerOnly ? 4 : 100;
  if (integerOnly) {
    if (rawMax <= 4) return 4;
    return Math.ceil(rawMax / 2) * 2;
  }
  const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
  return Math.ceil(rawMax / mag) * mag;
}

export function AreaLineChart({
  data,
  theme,
  height = 190,
  formatY,
  formatTooltip,
}: {
  data: { label: string; value: number }[];
  theme: ThemePalette;
  height?: number;
  formatY: (v: number) => string;
  formatTooltip: (point: { label: string; value: number }) => string;
}) {
  const { width, onLayout } = useChartWidth(300);
  const [selected, setSelected] = useState<number | null>(null);

  const padLeft = 48;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 26;
  const plotW = Math.max(width - padLeft - padRight, 40);
  const plotH = Math.max(height - padTop - padBottom, 40);

  const maxVal = niceMax(Math.max(...data.map(d => d.value), 0));
  const yTicks = [0, 0.5, 1];

  const coords = data.map((d, idx) => {
    const x =
      data.length <= 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (data.length - 1)) * plotW;
    const y = padTop + plotH - (d.value / maxVal) * plotH;
    return { x, y, ...d };
  });

  const linePath = coords
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const labelStep = Math.max(1, Math.ceil(data.length / 6));
  const activePoint =
    selected !== null && coords[selected] ? coords[selected] : null;

  return (
    <View onLayout={onLayout}>
      {activePoint && (
        <View
          style={[
            styles.tooltipBar,
            { backgroundColor: theme.bg, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.tooltipLabel, { color: theme.textMuted }]}>
            {activePoint.label}
          </Text>
          <Text style={[styles.tooltipValue, { color: theme.primaryDark }]}>
            {formatTooltip(activePoint)}
          </Text>
        </View>
      )}
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="revAreaFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.24" />
            <Stop offset="100%" stopColor={theme.primary} stopOpacity="0.02" />
          </LinearGradient>
        </Defs>

        {yTicks.map(t => {
          const val = maxVal * t;
          const y = padTop + plotH - t * plotH;
          return (
            <G key={`yt-${t}`}>
              <Line
                x1={padLeft}
                y1={y}
                x2={padLeft + plotW}
                y2={y}
                stroke={theme.border}
                strokeWidth="1"
                strokeDasharray="3,3"
              />
              <SvgText
                x={padLeft - 6}
                y={y + 4}
                fontSize="10"
                fill={theme.textMuted}
                textAnchor="end"
              >
                {formatY(val)}
              </SvgText>
            </G>
          );
        })}

        {coords.length > 1 && <Path d={areaPath} fill="url(#revAreaFill)" />}
        {coords.length > 1 && (
          <Path
            d={linePath}
            fill="none"
            stroke={theme.primary}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {coords.map((p, idx) => {
          const isSel = selected === idx;
          return (
            <G key={`pt-${p.label}-${idx}`}>
              {data.length <= 14 || isSel || p.value > 0 ? (
                <Circle
                  cx={p.x}
                  cy={p.y}
                  r={isSel ? 5 : data.length <= 12 ? 3.5 : 2.5}
                  fill={isSel ? theme.primaryDark : theme.surface}
                  stroke={theme.primary}
                  strokeWidth={isSel ? 2.5 : 2}
                  onPress={() => setSelected(prev => (prev === idx ? null : idx))}
                />
              ) : null}
              {(idx % labelStep === 0 || idx === coords.length - 1) && (
                <SvgText
                  x={p.x}
                  y={height - 6}
                  fontSize="9.5"
                  fill={theme.textMuted}
                  textAnchor="middle"
                >
                  {p.label.length > 7 ? p.label.slice(0, 6) : p.label}
                </SvgText>
              )}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

export function ColumnBarChart({
  data,
  barColor,
  theme,
  height = 180,
  integerAxis = true,
  formatTooltip,
}: {
  data: { label: string; value: number }[];
  barColor: string;
  theme: ThemePalette;
  height?: number;
  integerAxis?: boolean;
  formatTooltip: (point: { label: string; value: number }) => string;
}) {
  const { width, onLayout } = useChartWidth(300);
  const [selected, setSelected] = useState<number | null>(null);

  const padLeft = 32;
  const padRight = 8;
  const padTop = 12;
  const padBottom = 26;
  const plotW = Math.max(width - padLeft - padRight, 40);
  const plotH = Math.max(height - padTop - padBottom, 40);

  const maxVal = niceMax(Math.max(...data.map(d => d.value), 0), integerAxis);
  const yTicks = [0, 0.5, 1];

  const slotW = data.length > 0 ? plotW / data.length : plotW;
  const barW = Math.max(3, Math.min(20, slotW * 0.62));
  const labelStep = Math.max(1, Math.ceil(data.length / 6));
  const activePoint =
    selected !== null && data[selected] ? data[selected] : null;

  return (
    <View onLayout={onLayout}>
      {activePoint && (
        <View
          style={[
            styles.tooltipBar,
            { backgroundColor: theme.bg, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.tooltipLabel, { color: theme.textMuted }]}>
            {activePoint.label}
          </Text>
          <Text style={[styles.tooltipValue, { color: theme.primaryDark }]}>
            {formatTooltip(activePoint)}
          </Text>
        </View>
      )}
      <Svg width={width} height={height}>
        {yTicks.map(t => {
          const raw = maxVal * t;
          const labelVal = integerAxis ? Math.round(raw) : Math.round(raw);
          const y = padTop + plotH - t * plotH;
          return (
            <G key={`by-${t}`}>
              <Line
                x1={padLeft}
                y1={y}
                x2={padLeft + plotW}
                y2={y}
                stroke={theme.border}
                strokeWidth="1"
                strokeDasharray="3,3"
              />
              <SvgText
                x={padLeft - 6}
                y={y + 4}
                fontSize="10"
                fill={theme.textMuted}
                textAnchor="end"
              >
                {String(labelVal)}
              </SvgText>
            </G>
          );
        })}

        {data.map((d, idx) => {
          const barH = d.value > 0 ? Math.max(3, (d.value / maxVal) * plotH) : 0;
          const x = padLeft + idx * slotW + (slotW - barW) / 2;
          const y = padTop + plotH - barH;
          const isSel = selected === idx;
          return (
            <G key={`b-${d.label}-${idx}`}>
              <Rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={Math.min(4, barW / 2)}
                ry={Math.min(4, barW / 2)}
                fill={isSel ? theme.primaryDark : barColor}
                opacity={selected === null || isSel ? 1 : 0.45}
                onPress={() => setSelected(prev => (prev === idx ? null : idx))}
              />
              {(idx % labelStep === 0 || idx === data.length - 1) && (
                <SvgText
                  x={padLeft + idx * slotW + slotW / 2}
                  y={height - 6}
                  fontSize="9.5"
                  fill={theme.textMuted}
                  textAnchor="middle"
                >
                  {d.label.replace(':00', 'h').slice(0, 6)}
                </SvgText>
              )}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeDonutArc(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number,
): string {
  const sweep = Math.min(endAngle - startAngle, 359.99);
  const adjustedEnd = startAngle + sweep;
  const p1 = polarToCartesian(cx, cy, outerR, adjustedEnd);
  const p2 = polarToCartesian(cx, cy, outerR, startAngle);
  const p3 = polarToCartesian(cx, cy, innerR, startAngle);
  const p4 = polarToCartesian(cx, cy, innerR, adjustedEnd);
  const largeArc = sweep > 180 ? 1 : 0;

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 0 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 1 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function DonutChart({
  data,
  colors,
  theme,
  size = 164,
}: {
  data: { name: string; value: number; revenue: number }[];
  colors: string[];
  theme: ThemePalette;
  size?: number;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size / 2 - 6;
  const innerR = outerR * 0.68;

  let cursor = 0;
  const segments = data.map((item, idx) => {
    const share = total > 0 ? item.value / total : 0;
    const start = cursor;
    const angle = share * 360;
    cursor += angle;
    return {
      ...item,
      color: colors[idx % colors.length],
      path:
        angle > 0
          ? describeDonutArc(cx, cy, outerR, innerR, start, start + angle - (data.length > 1 ? 1.5 : 0))
          : '',
    };
  });

  return (
    <View style={[styles.donutWrap, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        {total === 0 ? (
          <Circle
            cx={cx}
            cy={cy}
            r={(outerR + innerR) / 2}
            stroke={theme.border}
            strokeWidth={outerR - innerR}
            fill="none"
          />
        ) : (
          segments.map(seg =>
            seg.path ? (
              <Path key={seg.name} d={seg.path} fill={seg.color} />
            ) : null,
          )
        )}
      </Svg>
      <View style={styles.donutCenter}>
        <Text style={[styles.donutTotal, { color: theme.text }]}>{total}</Text>
        <Text style={[styles.donutSub, { color: theme.textMuted }]}>
          items sold
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tooltipBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 6,
  },
  tooltipLabel: {
    fontSize: 11,
    fontFamily: monoFont,
    fontWeight: '600',
  },
  tooltipValue: {
    fontSize: 12,
    fontFamily: monoFont,
    fontWeight: '700',
  },
  donutWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutTotal: {
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  donutSub: {
    fontSize: 10,
    fontWeight: '500',
  },
});
