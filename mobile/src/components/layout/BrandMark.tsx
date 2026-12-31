import { Droplet } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@/theme';

interface BrandMarkProps {
  /** Light lockup for dark backgrounds (login hero). */
  inverted?: boolean;
  compact?: boolean;
}

/** Standalone droplet tile, used beside the dashboard greeting. */
export function BrandTile({ size = 46 }: { size?: number }) {
  return (
    <View
      style={[styles.tile, { width: size, height: size, borderRadius: Math.round(size * 0.3) }]}
      accessibilityLabel="RO-Wise"
    >
      <Droplet size={Math.round(size * 0.55)} color={colors.brand[700]} strokeWidth={2.2} />
      <View style={styles.wave} />
    </View>
  );
}

/** RO-Wise lockup — droplet tile + wordmark. */
export function BrandMark({ inverted = false, compact = false }: BrandMarkProps) {
  return (
    <View style={styles.row} accessibilityLabel="RO-Wise">
      <View style={[styles.tile, compact && styles.tileCompact]}>
        <Droplet size={compact ? 22 : 30} color={colors.brand[700]} strokeWidth={2.2} />
        <View style={styles.wave} />
      </View>
      <View>
        <Text style={[styles.wordmark, compact && styles.wordmarkCompact, inverted && styles.wordmarkInverted]}>
          RO-Wise
        </Text>
        {!compact ? (
          <Text style={[styles.caption, inverted && styles.captionInverted]}>RO OPERATIONS</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tileCompact: { width: 38, height: 38, borderRadius: radius.md },
  wave: {
    position: 'absolute',
    bottom: -9,
    left: -4,
    right: -4,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,156,157,0.18)',
  },
  wordmark: { fontFamily: fonts.extrabold, fontSize: 24, color: colors.ink[900], letterSpacing: -0.4 },
  wordmarkCompact: { fontSize: 19 },
  wordmarkInverted: { color: colors.white },
  caption: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 2.2,
    color: colors.ink[500],
    marginTop: 1,
  },
  captionInverted: { color: colors.ink[300] },
});
