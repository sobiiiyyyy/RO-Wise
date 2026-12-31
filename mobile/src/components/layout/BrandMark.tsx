import { Image, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@/theme';
// The web logo (frontend ChemieMark), drawn to a picture so both apps show the same one.
import logo from '../../../assets/logo-mark.png';

interface BrandMarkProps {
  /** Light lockup for dark backgrounds (login hero). */
  inverted?: boolean;
  compact?: boolean;
}

/** The logo on its tile, used beside the dashboard greeting. */
export function BrandTile({ size = 46 }: { size?: number }) {
  return (
    <View
      style={[styles.tile, { width: size, height: size, borderRadius: Math.round(size * 0.3) }]}
      accessibilityLabel="RO-Wise"
    >
      <Image source={logo} style={{ width: size * 0.82, height: size * 0.82 }} />
    </View>
  );
}

/** RO-Wise lockup: logo tile and wordmark. */
export function BrandMark({ inverted = false, compact = false }: BrandMarkProps) {
  return (
    <View style={styles.row} accessibilityLabel="RO-Wise">
      <View style={[styles.tile, compact && styles.tileCompact]}>
        <Image source={logo} style={compact ? styles.logoCompact : styles.logo} />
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
  logo: { width: 43, height: 43 },
  logoCompact: { width: 31, height: 31 },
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
