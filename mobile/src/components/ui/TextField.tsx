import { useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
  type TextStyle,
} from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { colors, fonts, radius } from '@/theme';

interface FieldProps {
  label?: string;
  error?: string | null;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}

/** Label + control + error/hint. Every form row uses this wrapper. */
export function Field({ label, error, hint, required, children }: FieldProps) {
  return (
    <View style={styles.field}>
      {label ? (
        <Text style={styles.label}>
          {label}
          {required ? <Text style={styles.required}> *</Text> : null}
        </Text>
      ) : null}
      {children}
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

export interface TextFieldProps {
  value: string;
  onChangeText: (value: string) => void;
  label?: string;
  placeholder?: string;
  error?: string | null;
  hint?: string;
  required?: boolean;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
  multiline?: boolean;
  editable?: boolean;
  maxLength?: number;
  left?: ReactNode;
  right?: ReactNode;
  testID?: string;
  returnKeyType?: 'done' | 'next' | 'go' | 'search';
  onSubmitEditing?: () => void;
  autoFocus?: boolean;
  autoComplete?: TextInputProps['autoComplete'];
  inputStyle?: TextStyle;
}

/** Styled TextInput with optional label, icons and error state. */
export function TextField({
  value,
  onChangeText,
  label,
  placeholder,
  error,
  hint,
  required,
  secureTextEntry = false,
  keyboardType,
  autoCapitalize = 'none',
  autoCorrect = false,
  multiline = false,
  editable = true,
  maxLength,
  left,
  right,
  testID,
  returnKeyType,
  onSubmitEditing,
  autoFocus,
  autoComplete,
  inputStyle,
}: TextFieldProps) {
  return (
    <Field label={label} error={error} hint={hint} required={required}>
      <View style={[styles.inputShell, multiline && styles.multilineShell, error && styles.invalid]}>
        {left ? <View style={styles.left}>{left}</View> : null}
        <TextInput
          testID={testID}
          accessibilityLabel={label ?? placeholder}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.ink[400]}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          multiline={multiline}
          editable={editable}
          maxLength={maxLength}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          style={[styles.input, multiline && styles.multilineInput, inputStyle]}
        />
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
    </Field>
  );
}

interface CodeFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Runs as soon as the sixth digit is in, typed or filled in by the phone. */
  onComplete: (value: string) => void;
  editable?: boolean;
  testID?: string;
}

/** Six-digit e-mail code: large, spaced digits and the phone's own code autofill. */
export function CodeField({ label, value, onChange, onComplete, editable, testID }: CodeFieldProps) {
  return (
    <TextField
      testID={testID}
      label={label}
      value={value}
      onChangeText={(next) => {
        const digits = next.replace(/\D/g, '').slice(0, 6);
        onChange(digits);
        if (digits.length === 6 && digits !== value) onComplete(digits);
      }}
      placeholder="000000"
      keyboardType="number-pad"
      autoComplete="one-time-code"
      autoFocus
      editable={editable}
      inputStyle={styles.code}
    />
  );
}

interface PasswordFieldProps extends Omit<TextFieldProps, 'secureTextEntry' | 'right'> {
  rightLabel?: string;
  onRightLabelPress?: () => void;
}

/** Password input with a show/hide toggle and an optional inline link ("Forgot?"). */
export function PasswordField({
  rightLabel,
  onRightLabelPress,
  ...props
}: PasswordFieldProps) {
  const [hidden, setHidden] = useState(true);
  return (
    <TextField
      {...props}
      secureTextEntry={hidden}
      right={
        <View style={styles.passwordRight}>
          {rightLabel && onRightLabelPress ? (
            <Pressable
              accessibilityRole="button"
              onPress={onRightLabelPress}
              hitSlop={8}
              style={styles.inlineLink}
            >
              <Text style={styles.inlineLinkText}>{rightLabel}</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            onPress={() => setHidden((current) => !current)}
            hitSlop={8}
          >
            {hidden ? (
              <Eye size={18} color={colors.ink[400]} />
            ) : (
              <EyeOff size={18} color={colors.ink[400]} />
            )}
          </Pressable>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 14 },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink[700],
    marginBottom: 6,
  },
  required: { color: colors.danger },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink[200],
    borderRadius: radius.md,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  multilineShell: { alignItems: 'flex-start', minHeight: 88, paddingVertical: 8 },
  invalid: { borderColor: colors.red[400] },
  left: { marginRight: 8 },
  right: { marginLeft: 8 },
  input: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink[900],
    paddingVertical: 10,
  },
  code: { textAlign: 'center', fontFamily: fonts.bold, fontSize: 28, letterSpacing: 10, paddingVertical: 12 },
  multilineInput: { minHeight: 70, textAlignVertical: 'top' },
  error: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger, marginTop: 5 },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: colors.ink[500], marginTop: 5 },
  passwordRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inlineLink: {},
  inlineLinkText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.brand[700] },
});
