import { useId, useMemo, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { colors, fonts } from '@/theme';
import { buildTrendGeometry, type TrendPointInput } from './chartMath';

export interface TrendSeriesDef {
  label: string;
  color: string;
  points: TrendPointInput[];
  /** Permeate is dashed on the dashboard so it reads without relying on colour alone. */
  dashed?: boolean;
  area?: boolean;
  formatValue?: (value: number) => string;
}

interface TrendChartProps {
  series: TrendSeriesDef[];
  height?: number;
  emptyLabel?: string;
}

/**
 * Multi-series trend chart drawn with react-native-svg.
 *
 * The card it sits in is ~66dp narrower than the window, so the initial width
 * comes from the window and is corrected by onLayout for tablets and landscape.
 */
export function TrendChart({ series, height = 172, emptyLabel = 'No trend data in this window' }: TrendChartProps) {
  const { width: windowWidth } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(Math.max(220, windowWidth - 66));
  const gradientId = `trend-fill-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0 && next !== measuredWidth) setMeasuredWidth(next);
  };

  const withData = useMemo(() => series.filter((entry) => entry.points.length > 0), [series]);
  const geometry = useMemo(
    () => buildTrendGeometry(withData.map((entry) => entry.points), measuredWidth, height),
    [withData, measuredWidth, height]
  );

  return (
    <View testID="trend-chart">
      <View style={{ height }} onLayout={onLayout}>
        {withData.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{emptyLabel}</Text>
          </View>
        ) : (
          <Svg
            width={measuredWidth}
            height={height}
            accessible
            accessibilityLabel={`Trend chart with ${withData.map((entry) => entry.label).join(' and ')}`}
          >
            <Defs>
              {withData.map((entry, index) => (
                <LinearGradient key={entry.label} id={`${gradientId}-${index}`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={entry.color} stopOpacity={0.2} />
                  <Stop offset="1" stopColor={entry.color} stopOpacity={0} />
                </LinearGradient>
              ))}
            </Defs>

            {geometry.gridY.map((y) => (
              <Line
                key={y}
                x1={10}
                x2={measuredWidth - 10}
                y1={y}
                y2={y}
                stroke={colors.ink[200]}
                strokeWidth={1}
                strokeDasharray="2 6"
              />
            ))}

            {geometry.series.map((shape, index) => {
              const entry = withData[index]!;
              return (
                <Path key={`area-${entry.label}`} d={shape.areaPath} fill={`url(#${gradientId}-${index})`} />
              );
            })}

            {geometry.series.map((shape, index) => {
              const entry = withData[index]!;
              return (
                <Path
                  key={`line-${entry.label}`}
                  d={shape.path}
                  fill="none"
                  stroke={entry.color}
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={entry.dashed ? '2 8' : undefined}
                />
              );
            })}

            {geometry.series.map((shape, index) => {
              const entry = withData[index]!;
              const last = shape.points[shape.points.length - 1];
              if (!last) return null;
              return (
                <Circle
                  key={`dot-${entry.label}`}
                  cx={last.x}
                  cy={last.y}
                  r={5}
                  fill={entry.color}
                  stroke={colors.white}
                  strokeWidth={2}
                />
              );
            })}
          </Svg>
        )}
      </View>

      {withData.length > 0 ? (
        <View style={styles.legend}>
          {withData.map((entry) => {
            const latest = entry.points[entry.points.length - 1]?.value;
            const formatted = latest === undefined ? '—' : (entry.formatValue ?? String)(latest);
            return (
              <View key={entry.label} style={styles.legendItem}>
                <View style={styles.legendSwatch}>
                  {entry.dashed ? (
                    <>
                      <View style={[styles.dash, { backgroundColor: entry.color }]} />
                      <View style={[styles.dash, { backgroundColor: entry.color }]} />
                    </>
                  ) : (
                    <View style={[styles.solid, { backgroundColor: entry.color }]} />
                  )}
                </View>
                <Text style={styles.legendLabel} numberOfLines={1}>
                  {entry.label} <Text style={styles.legendValue}>{formatted}</Text>
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: fonts.regular, fontSize: 13, color: colors.ink[500] },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
    marginTop: 10,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, marginRight: 12 },
  legendSwatch: { flexDirection: 'row', alignItems: 'center', width: 22, marginRight: 6 },
  solid: { width: 20, height: 3, borderRadius: 2 },
  dash: { width: 8, height: 3, borderRadius: 2, marginRight: 3 },
  legendLabel: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.ink[500] },
  legendValue: { fontFamily: fonts.bold, color: colors.ink[900] },
});
