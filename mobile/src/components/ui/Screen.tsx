import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colors } from '@/theme';

interface ScreenProps {
  children: ReactNode;
  style?: ViewStyle;
  edges?: Edge[];
  /** Tab screens sit above the tab bar, which already pads the bottom inset. */
  testID?: string;
}

/** Root surface of every screen: page background + top safe area. */
export function Screen({ children, style, edges = ['top'], testID }: ScreenProps) {
  return (
    <SafeAreaView edges={edges} style={styles.safe} testID={testID}>
      <View style={[styles.body, style]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.ink[50] },
  body: { flex: 1 },
});
