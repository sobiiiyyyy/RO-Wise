import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDateTime } from '@/lib/format';
import { colors, fonts, radius, shadows } from '@/theme';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const BASE_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

interface DateTimePickerSheetProps {
  visible: boolean;
  value: Date;
  title?: string;
  /** Latest selectable instant (the API rejects sampling far in the future). */
  maximum?: Date;
  confirmLabel?: string;
  onConfirm: (date: Date) => void;
  onClose: () => void;
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/**
 * Dependency-free date + time picker (calendar grid + time chips) so the
 * sampling timestamp works identically on iOS, Android and web preview.
 */
export function DateTimePickerSheet({
  visible,
  value,
  title = 'Sampled at',
  maximum,
  confirmLabel = 'Use this time',
  onConfirm,
  onClose,
}: DateTimePickerSheetProps) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(value);
  const [monthCursor, setMonthCursor] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));

  useEffect(() => {
    if (visible) {
      setDraft(value);
      setMonthCursor(new Date(value.getFullYear(), value.getMonth(), 1));
    }
  }, [visible, value]);

  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const cells = useMemo(() => {
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const list: (number | null)[] = Array.from({ length: firstWeekday }, () => null);
    for (let day = 1; day <= daysInMonth; day += 1) list.push(day);
    while (list.length % 7 !== 0) list.push(null);
    return list;
  }, [year, month]);

  const hours24 = draft.getHours();
  const meridiem: 'AM' | 'PM' = hours24 >= 12 ? 'PM' : 'AM';
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const minute = draft.getMinutes();
  const minutes = BASE_MINUTES.includes(minute) ? BASE_MINUTES : [...BASE_MINUTES, minute].sort((a, b) => a - b);

  const maxDay = maximum ? startOfDay(maximum) : null;

  function setTime(nextHour12: number, nextMinute: number, nextMeridiem: 'AM' | 'PM') {
    const base = nextMeridiem === 'AM' ? 0 : 12;
    const hours = nextHour12 === 12 ? base : base + nextHour12;
    setDraft(
      new Date(draft.getFullYear(), draft.getMonth(), draft.getDate(), hours, nextMinute, 0, 0)
    );
  }

  function pickDay(day: number) {
    const next = new Date(year, month, day, draft.getHours(), draft.getMinutes(), 0, 0);
    setDraft(next);
  }

  function confirm() {
    const capped =
      maximum && draft.getTime() > maximum.getTime() ? new Date(maximum) : draft;
    onConfirm(capped);
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close date picker" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]} testID="datetime-sheet">
          <View style={styles.handle} />
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{formatDateTime(draft)}</Text>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
              <X size={20} color={colors.ink[500]} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.monthBar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                onPress={() => setMonthCursor(new Date(year, month - 1, 1))}
                style={styles.monthArrow}
              >
                <ChevronLeft size={20} color={colors.ink[700]} />
              </Pressable>
              <Text style={styles.monthLabel}>
                {MONTHS[month]} {year}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next month"
                onPress={() => setMonthCursor(new Date(year, month + 1, 1))}
                style={styles.monthArrow}
              >
                <ChevronRight size={20} color={colors.ink[700]} />
              </Pressable>
            </View>

            <View style={styles.weekRow}>
              {WEEKDAYS.map((day, index) => (
                <Text key={`${day}-${index}`} style={styles.weekday}>
                  {day}
                </Text>
              ))}
            </View>

            <View style={styles.grid}>
              {cells.map((day, index) => {
                if (day === null) return <View key={`empty-${index}`} style={styles.dayCell} />;
                const candidate = new Date(year, month, day);
                const disabled = maxDay !== null && candidate.getTime() > maxDay;
                const selected =
                  draft.getFullYear() === year && draft.getMonth() === month && draft.getDate() === day;
                return (
                  <View key={`day-${day}`} style={styles.dayCell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${day} ${MONTHS[month]} ${year}`}
                      accessibilityState={{ selected, disabled }}
                      disabled={disabled}
                      onPress={() => pickDay(day)}
                      style={[styles.dayButton, selected && styles.daySelected]}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          selected && styles.dayTextSelected,
                          disabled && styles.dayTextDisabled,
                        ]}
                      >
                        {day}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>

            <Text style={styles.timeLabel}>TIME</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeRow}>
              {HOURS.map((hour) => {
                const active = hour === hour12;
                return (
                  <Pressable
                    key={`hour-${hour}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Hour ${hour}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setTime(hour, minute, meridiem)}
                    style={[styles.timeChip, active && styles.timeChipActive]}
                  >
                    <Text style={[styles.timeChipText, active && styles.timeChipTextActive]}>{hour}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeRow}>
              {minutes.map((entry) => {
                const active = entry === minute;
                return (
                  <Pressable
                    key={`minute-${entry}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Minute ${String(entry).padStart(2, '0')}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setTime(hour12, entry, meridiem)}
                    style={[styles.timeChip, active && styles.timeChipActive]}
                  >
                    <Text style={[styles.timeChipText, active && styles.timeChipTextActive]}>
                      {String(entry).padStart(2, '0')}
                    </Text>
                  </Pressable>
                );
              })}
              <View style={styles.meridiem}>
                {(['AM', 'PM'] as const).map((entry) => {
                  const active = entry === meridiem;
                  return (
                    <Pressable
                      key={entry}
                      accessibilityRole="button"
                      accessibilityLabel={entry}
                      accessibilityState={{ selected: active }}
                      onPress={() => setTime(hour12, minute, entry)}
                      style={[styles.meridiemChip, active && styles.timeChipActive]}
                    >
                      <Text style={[styles.timeChipText, active && styles.timeChipTextActive]}>{entry}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.cancel}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={confirm} style={styles.confirm}>
              <Text style={styles.confirmText}>{confirmLabel}</Text>
            </Pressable>
          </View>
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
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '90%',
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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  title: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink[900] },
  subtitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.brand[700], marginTop: 2 },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  monthArrow: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink[50],
  },
  monthLabel: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink[900] },
  weekRow: { flexDirection: 'row', marginTop: 8, marginBottom: 2 },
  weekday: { flex: 1, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 11, color: colors.ink[400] },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', paddingVertical: 3 },
  dayButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  daySelected: { backgroundColor: colors.brand[600] },
  dayText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink[800] },
  dayTextSelected: { color: colors.white },
  dayTextDisabled: { color: colors.ink[300] },
  timeLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: colors.ink[500],
    marginTop: 12,
    marginBottom: 6,
  },
  timeRow: { gap: 6, paddingBottom: 4, alignItems: 'center' },
  timeChip: {
    minWidth: 38,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.ink[50],
    borderWidth: 1,
    borderColor: colors.ink[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChipActive: { backgroundColor: colors.ink[900], borderColor: colors.ink[900] },
  timeChipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink[700] },
  timeChipTextActive: { color: colors.white },
  meridiem: { flexDirection: 'row', gap: 6, marginLeft: 6 },
  meridiemChip: {
    minWidth: 42,
    height: 36,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.ink[50],
    borderWidth: 1,
    borderColor: colors.ink[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  cancel: {
    height: 48,
    paddingHorizontal: 18,
    borderRadius: radius.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink[600] },
  confirm: {
    flex: 1,
    height: 48,
    borderRadius: radius.md + 2,
    backgroundColor: colors.brand[600],
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: { fontFamily: fonts.bold, fontSize: 15, color: colors.white },
});
