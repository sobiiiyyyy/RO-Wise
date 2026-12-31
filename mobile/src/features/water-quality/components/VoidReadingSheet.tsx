import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { voidReadingSchema } from '@ro-wise/shared';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { ApiError, fieldErrorsFrom } from '@/lib/errors';
import { colors, fonts, radius, shadows } from '@/theme';

interface VoidReadingSheetProps {
  visible: boolean;
  loading: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}

/** Collects the mandatory reason, then voids the reading (append-only audit trail). */
export function VoidReadingSheet({ visible, loading, onClose, onSubmit }: VoidReadingSheetProps) {
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setReason('');
      setFieldError(null);
      setFormError(null);
    }
  }, [visible]);

  async function submit() {
    setFormError(null);
    const parsed = voidReadingSchema.safeParse({ reason });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Give a reason for voiding');
      return;
    }
    setFieldError(null);
    try {
      await onSubmit(parsed.data.reason);
    } catch (caught) {
      const fields = fieldErrorsFrom(caught);
      if (fields.reason) setFieldError(fields.reason);
      setFormError(ApiError.from(caught).message);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close void form" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]} testID="void-sheet">
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Void this reading?</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
              <X size={20} color={colors.ink[500]} />
            </Pressable>
          </View>
          <Text style={styles.description}>
            A final reading cannot be edited. Voiding keeps it in the audit trail and excludes it
            from final results — record a new reading to correct the values.
          </Text>

          {formError ? (
            <Alert tone="danger" testID="void-error">
              {formError}
            </Alert>
          ) : null}

          <TextField
            testID="void-reason"
            label="Reason"
            value={reason}
            onChangeText={(value) => {
              setReason(value);
              if (fieldError) setFieldError(null);
            }}
            placeholder="e.g. Sample label swapped; correct values recorded separately"
            error={fieldError}
            hint="At least 5 characters. Stored with the reading in the audit trail."
            multiline
            maxLength={500}
            autoCapitalize="sentences"
            autoCorrect
          />

          <View style={styles.actions}>
            <Button
              title="Cancel"
              variant="outline"
              onPress={onClose}
              style={styles.cancel}
              disabled={loading}
            />
            <Button
              testID="void-submit"
              title="Void reading"
              variant="danger"
              onPress={() => void submit()}
              loading={loading}
              style={styles.confirm}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: fonts.bold, fontSize: 19, color: colors.ink[900] },
  description: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.ink[600],
    marginTop: 6,
    marginBottom: 16,
  },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancel: { flex: 1 },
  confirm: { flex: 1 },
});
