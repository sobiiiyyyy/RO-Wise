import { Check, X } from 'lucide-react-native';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius, shadows } from '@/theme';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
}

interface SheetSelectProps {
  visible: boolean;
  title: string;
  options: SelectOption[];
  selected?: string | null;
  onSelect: (value: string) => void;
  onClose: () => void;
  emptyText?: string;
  testID?: string;
}

/** Bottom-sheet single choice list — the mobile stand-in for a web <select>. */
export function SheetSelect({
  visible,
  title,
  options,
  selected,
  onSelect,
  onClose,
  emptyText = 'Nothing to choose from',
  testID,
}: SheetSelectProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]} testID={testID}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
              <X size={20} color={colors.ink[500]} />
            </Pressable>
          </View>
          {options.length === 0 ? (
            <Text style={styles.empty}>{emptyText}</Text>
          ) : (
            <FlatList
              data={options}
              keyExtractor={(item) => item.value}
              style={styles.list}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const active = item.value === selected;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      onSelect(item.value);
                      onClose();
                    }}
                    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                  >
                    <View style={styles.rowText}>
                      <Text style={[styles.rowLabel, active && styles.rowLabelActive]}>{item.label}</Text>
                      {item.description ? <Text style={styles.rowDescription}>{item.description}</Text> : null}
                    </View>
                    {active ? <Check size={18} color={colors.brand[700]} /> : null}
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(4,25,31,0.45)' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '72%',
    ...shadows.raised,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.ink[300],
    marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink[900] },
  empty: { fontFamily: fonts.regular, fontSize: 14, color: colors.ink[500], paddingVertical: 24, textAlign: 'center' },
  list: { marginTop: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.ink[100],
    gap: 12,
  },
  rowPressed: { backgroundColor: colors.brand[50] },
  rowText: { flex: 1 },
  rowLabel: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink[800] },
  rowLabelActive: { color: colors.brand[700] },
  rowDescription: { fontFamily: fonts.regular, fontSize: 12, color: colors.ink[500], marginTop: 2 },
});
