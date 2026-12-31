import { useState } from 'react';
import type { Plant } from '@ro-wise/shared';
import { ChevronDown, Factory } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SheetSelect } from '@/components/ui/SheetSelect';
import { colors, fonts, radius, shadows } from '@/theme';

interface PlantSwitcherProps {
  plants: Plant[];
  selected: Plant | null;
  onSelect: (plantId: string) => void;
  /** "dot" shows the teal status dot; "factory" shows a plant glyph. */
  leading?: 'dot' | 'factory';
  testID?: string;
}

/** White selector bar: plant name · code + chevron. Opens a bottom-sheet list. */
export function PlantSwitcher({ plants, selected, onSelect, leading = 'dot', testID }: PlantSwitcherProps) {
  const [open, setOpen] = useState(false);
  const active = selected ?? plants[0] ?? null;

  return (
    <>
      <Pressable
        testID={testID ?? 'plant-switcher'}
        accessibilityRole="button"
        accessibilityLabel="Select plant"
        onPress={() => plants.length > 0 && setOpen(true)}
        style={({ pressed }) => [styles.bar, pressed && { opacity: 0.85 }]}
      >
        {leading === 'dot' ? (
          <View style={styles.dot} />
        ) : (
          <View style={styles.leadingIcon}>
            <Factory size={18} color={colors.ink[500]} strokeWidth={1.9} />
          </View>
        )}
        <Text style={styles.name} numberOfLines={1}>
          {active ? active.name : 'No plant in scope'}
        </Text>
        {active ? (
          <Text style={styles.code} numberOfLines={1}>
            {active.code}
          </Text>
        ) : null}
        <View style={styles.chevron}>
          <ChevronDown size={18} color={colors.ink[400]} />
        </View>
      </Pressable>

      <SheetSelect
        visible={open}
        title="Select plant"
        options={plants.map((plant) => ({
          value: plant.id,
          label: plant.name,
          description: `${plant.code}${plant.location ? ` · ${plant.location}` : ''}`,
        }))}
        selected={active?.id}
        onSelect={onSelect}
        onClose={() => setOpen(false)}
        testID="plant-switcher-sheet"
      />
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink[200],
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    minHeight: 48,
    ...shadows.card,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand[500], marginRight: 10 },
  leadingIcon: { marginRight: 10 },
  name: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 15, color: colors.ink[900] },
  code: { flexShrink: 1, marginLeft: 8, fontFamily: fonts.regular, fontSize: 14, color: colors.ink[500] },
  chevron: { marginLeft: 'auto', paddingLeft: 8 },
});
