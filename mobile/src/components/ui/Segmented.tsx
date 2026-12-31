import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, shadows } from '@/theme';

export interface SegmentOption<T extends string = string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface SegmentedTabsProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}

/** Full-width two-or-more option switch. Selected option is a dark pill. */
export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  testID,
}: SegmentedTabsProps<T>) {
  return (
    <View style={styles.tabs} testID={testID} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={[styles.tab, active && styles.tabActive]}
          >
            <View style={styles.tabContent}>
              {option.icon}
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1}>
                {option.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

interface ChipsProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}

/** Horizontal scrolling filter chips. Selected chip is dark. */
export function Chips<T extends string>({ options, value, onChange, testID }: ChipsProps<T>) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
      testID={testID}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <View style={styles.tabContent}>
              {option.icon}
              <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{option.label}</Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    padding: 4,
    gap: 4,
    ...shadows.card,
  },
  tab: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  tabActive: { backgroundColor: colors.ink[900] },
  tabContent: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink[600] },
  tabLabelActive: { color: colors.white },
  chips: { gap: 8, paddingVertical: 2, paddingRight: 4 },
  chip: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink[200],
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.ink[900], borderColor: colors.ink[900] },
  chipLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink[700] },
  chipLabelActive: { color: colors.white },
});
