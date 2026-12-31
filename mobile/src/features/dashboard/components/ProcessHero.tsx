import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Rect, Stop } from 'react-native-svg';
import type { DashboardPerformance } from '@ro-wise/shared';
import { formatNumber, formatTrimmed } from '@/lib/format';
import { colors, fonts, radius, streams } from '@/theme';

type Health = 'healthy' | 'watch' | 'investigate' | 'unknown';

function healthFor(rejection: number | null | undefined): Health {
  if (rejection === null || rejection === undefined) return 'unknown';
  if (rejection >= 97) return 'healthy';
  if (rejection >= 95) return 'watch';
  return 'investigate';
}

const HEALTH_COPY: Record<Health, string> = {
  healthy: 'Healthy',
  watch: 'Watch',
  investigate: 'Investigate',
  unknown: 'No data',
};

const HEALTH_COLOR: Record<Health, string> = {
  healthy: colors.green[400],
  watch: colors.amber[400],
  investigate: colors.red[400],
  unknown: colors.ink[300],
};

function wavePath(amplitude: number, phase: number): string {
  const points: string[] = [];
  for (let x = 32; x <= 204; x += 4) {
    const y = 62 + Math.sin((x - 32) / 13 + phase) * amplitude;
    points.push(`${x === 32 ? 'M' : 'L'} ${x} ${y.toFixed(2)}`);
  }
  return points.join(' ');
}

interface ProcessHeroProps {
  performance: DashboardPerformance | null | undefined;
}

/**
 * The dashboard's dark "live process view": salt rejection from the latest
 * feed/permeate TDS pair, framed by a stylised membrane sketch.
 */
export function ProcessHero({ performance }: ProcessHeroProps) {
  const rejection = performance?.saltRejectionPct ?? null;
  const health = healthFor(rejection);
  const healthColor = HEALTH_COLOR[health];

  return (
    <LinearGradient
      colors={['#0d2c35', '#062028', colors.rail]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
    >
      <View style={styles.topRow}>
        <View style={styles.livePill}>
          <Text style={styles.liveText}>LIVE PROCESS VIEW</Text>
        </View>
        <View style={[styles.healthPill, { borderColor: `${healthColor}55`, backgroundColor: `${healthColor}1f` }]}>
          <View style={[styles.healthDot, { backgroundColor: healthColor }]} />
          <Text style={[styles.healthText, { color: healthColor }]}>{HEALTH_COPY[health]}</Text>
        </View>
      </View>

      <View style={styles.sketch}>
        <Svg width="100%" height={112} viewBox="0 0 330 112">
          <Defs>
            <SvgGradient id="hero-tube" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={streams.feed} stopOpacity={0.1} />
              <Stop offset="0.45" stopColor={streams.feed} stopOpacity={0.55} />
              <Stop offset="1" stopColor={streams.permeate} stopOpacity={0.5} />
            </SvgGradient>
          </Defs>

          <Circle cx={58} cy={62} r={36} stroke="rgba(255,255,255,0.11)" strokeWidth={1.6} fill="none" />
          <Circle cx={58} cy={62} r={30} stroke="rgba(255,255,255,0.06)" strokeWidth={1} fill="none" />
          <Circle cx={190} cy={62} r={36} stroke="rgba(255,255,255,0.11)" strokeWidth={1.6} fill="none" />
          <Circle cx={190} cy={62} r={30} stroke="rgba(255,255,255,0.06)" strokeWidth={1} fill="none" />

          {[0, 1.1, 2.2, 3.3, 4.4].map((phase, index) => (
            <Path
              key={phase}
              d={wavePath(5.5, phase)}
              stroke={index % 2 === 0 ? colors.brand[400] : colors.indigo[400]}
              strokeOpacity={0.34}
              strokeWidth={1.2}
              fill="none"
            />
          ))}

          <Rect x={26} y={53} width={184} height={18} rx={9} fill="url(#hero-tube)" />
          <Rect x={26} y={60.5} width={184} height={3} rx={1.5} fill={colors.brand[300]} fillOpacity={0.28} />

          {[
            [46, 34],
            [82, 86],
            [104, 30],
            [140, 90],
            [164, 38],
            [206, 80],
          ].map(([cx, cy]) => (
            <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={1.7} fill={colors.brand[300]} fillOpacity={0.5} />
          ))}

          <Path
            d="M 212 62 C 240 62 248 30 282 30 L 328 30"
            stroke={colors.brand[400]}
            strokeWidth={3.4}
            strokeLinecap="round"
            strokeDasharray="0.1 8"
            fill="none"
          />
          <Path
            d="M 212 62 C 240 62 248 30 282 30 L 328 30"
            stroke={colors.brand[300]}
            strokeOpacity={0.18}
            strokeWidth={7}
            strokeLinecap="round"
            fill="none"
          />
          <Circle cx={286} cy={24} r={1.6} fill={colors.brand[300]} fillOpacity={0.6} />
          <Circle cx={306} cy={36} r={1.4} fill={colors.brand[300]} fillOpacity={0.45} />
          <Circle cx={318} cy={23} r={1.3} fill={colors.brand[300]} fillOpacity={0.4} />
        </Svg>

        {!performance ? (
          <View style={styles.sketchOverlay}>
            <Text style={styles.sketchOverlayText}>
              Needs a feed and a permeate TDS reading to calculate rejection.
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.bottomRow}>
        <View style={styles.rejectionBlock}>
          <Text style={styles.metricLabel}>SALT REJECTION</Text>
          <View style={styles.rejectionRow}>
            <Text style={styles.rejectionValue} numberOfLines={1} adjustsFontSizeToFit>
              {rejection === null ? '—' : formatTrimmed(rejection, 1)}
            </Text>
            <Text style={styles.rejectionUnit}>%</Text>
          </View>
        </View>

        <View style={styles.tiles}>
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>FEED TDS</Text>
            <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
              {performance ? formatNumber(performance.feedTdsMgL, 0) : '—'}
              <Text style={styles.tileUnit}> mg/L</Text>
            </Text>
          </View>
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>PERMEATE</Text>
            <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
              {performance ? formatNumber(performance.permeateTdsMgL, 0) : '—'}
              <Text style={styles.tileUnit}> mg/L</Text>
            </Text>
          </View>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    padding: 16,
    overflow: 'hidden',
    shadowColor: colors.rail,
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  livePill: {
    borderWidth: 1,
    borderColor: 'rgba(107,216,215,0.35)',
    backgroundColor: 'rgba(0,130,130,0.18)',
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  liveText: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    letterSpacing: 1.2,
    color: colors.brand[200],
  },
  healthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  healthDot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  healthText: { fontFamily: fonts.bold, fontSize: 12 },
  sketch: { height: 112, marginTop: 6, justifyContent: 'center' },
  sketchOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(4,25,31,0.72)',
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  sketchOverlayText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.ink[300],
    textAlign: 'center',
  },
  bottomRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 4 },
  rejectionBlock: { flexShrink: 0, minWidth: 108 },
  metricLabel: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    letterSpacing: 1.3,
    color: colors.ink[300],
    marginBottom: 2,
  },
  rejectionRow: { flexDirection: 'row', alignItems: 'flex-start' },
  rejectionValue: {
    fontFamily: fonts.extrabold,
    fontSize: 42,
    lineHeight: 46,
    letterSpacing: -1.4,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  rejectionUnit: {
    fontFamily: fonts.bold,
    fontSize: 21,
    lineHeight: 30,
    color: colors.brand[300],
    marginLeft: 2,
    marginTop: 6,
  },
  tiles: { flex: 1, flexDirection: 'row', gap: 7, paddingBottom: 4 },
  tile: {
    flex: 1,
    minWidth: 0,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    borderRadius: radius.md,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  tileLabel: {
    fontFamily: fonts.bold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    color: colors.ink[300],
    marginBottom: 4,
  },
  tileValue: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  tileUnit: { fontFamily: fonts.medium, fontSize: 10.5, color: colors.ink[300] },
});
