import type { SamplePoint } from '@ro-wise/shared';
import { Droplet, Droplets, Filter, Layers } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { colors, radius } from '@/theme';

/** One icon + tone per sample point, shared by the dashboard, register and detail. */
export const SAMPLE_POINT_VISUALS: Record<
  SamplePoint,
  { icon: typeof Droplet; color: string; bg: string }
> = {
  raw_feed: { icon: Layers, color: colors.indigo[600], bg: colors.indigo[100] },
  after_pretreatment: { icon: Filter, color: colors.brand[700], bg: colors.brand[50] },
  permeate: { icon: Droplet, color: colors.brand[600], bg: colors.brand[50] },
  concentrate: { icon: Droplets, color: colors.violet[600], bg: colors.violet[100] },
  product: { icon: Droplet, color: colors.green[700], bg: colors.green[50] },
};

interface Props {
  samplePoint: SamplePoint;
  size?: number;
}

export function SamplePointBadge({ samplePoint, size = 44 }: Props) {
  const visual = SAMPLE_POINT_VISUALS[samplePoint];
  const Icon = visual.icon;
  return (
    <View
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: Math.round(size * 0.28), backgroundColor: visual.bg },
      ]}
    >
      <Icon size={Math.round(size * 0.48)} color={visual.color} strokeWidth={2} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
});
