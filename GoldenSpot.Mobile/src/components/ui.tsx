import { Ionicons } from '@expo/vector-icons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { colors, radius, spacing } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function TagChip({ label }: { label: string }) {
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>#{label}</Text>
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  /** `danger`: outlined in red, for destructive actions such as deleting. */
  variant?: 'primary' | 'outline' | 'ghost' | 'danger';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const isPrimary = variant === 'primary';
  const fg = isPrimary ? colors.background : variant === 'danger' ? colors.danger : colors.gold;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        isPrimary && styles.buttonPrimary,
        variant === 'outline' && styles.buttonOutline,
        variant === 'danger' && [styles.buttonOutline, { borderColor: colors.danger, backgroundColor: 'transparent' }],
        (pressed || disabled) && { opacity: disabled ? 0.45 : 0.75 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={18} color={fg} />}
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Section({ title, icon, children }: { title: string; icon?: IconName; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        {icon && <Ionicons name={icon} size={16} color={colors.gold} />}
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

export function CenteredMessage({
  icon,
  title,
  message,
  action,
}: {
  icon: IconName;
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.centered}>
      <Ionicons name={icon} size={40} color={colors.textFaint} />
      <Text style={styles.centeredTitle}>{title}</Text>
      {message && <Text style={styles.centeredMessage}>{message}</Text>}
      {action}
    </View>
  );
}

type TextFieldProps = TextInputProps & {
  label: string;
  hint?: string;
  error?: string | null;
  /** Element shown inside the field on the right (e.g. the eye button of PasswordField). */
  right?: ReactNode;
};

/** Labelled dark text input with a gold focus ring. `error` replaces the hint and turns the border red. */
export function TextField({ label, hint, error, multiline, style, right, ...props }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View>
        <TextInput
          {...props}
          multiline={multiline}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.gold}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[
            styles.input,
            multiline && styles.inputMultiline,
            focused && { borderColor: colors.gold },
            !!error && { borderColor: colors.danger },
            !!right && { paddingRight: 48 },
            style,
          ]}
        />
        {right && <View style={styles.fieldRight}>{right}</View>}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

/** A TextField for passwords with an eye button that shows or hides what was typed. */
export function PasswordField(props: Omit<TextFieldProps, 'secureTextEntry' | 'right'>) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      secureTextEntry={!visible}
      right={
        <Pressable
          onPress={() => setVisible((v) => !v)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Ukryj hasło' : 'Pokaż hasło'}
        >
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
        </Pressable>
      }
    />
  );
}

/** Red inline error box used under forms. */
/**
 * Stand-in for a spot photo: "Brak zdjęcia" when the spot has none, or a readable notice when the
 * photo failed to load (pass `failed`). `compact` shows only the icon, for small thumbnails.
 */
export function PhotoPlaceholder({
  failed = false,
  compact = false,
  iconSize = 36,
  style,
}: {
  failed?: boolean;
  compact?: boolean;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const label = failed ? 'Nie udało się wczytać zdjęcia' : 'Brak zdjęcia';
  return (
    <View style={[styles.photoPlaceholder, style]} accessibilityLabel={label}>
      <Ionicons name={failed ? 'cloud-offline-outline' : 'image-outline'} size={iconSize} color={colors.textFaint} />
      {!compact && (
        <Text style={styles.photoPlaceholderText} numberOfLines={2}>
          {label}
        </Text>
      )}
    </View>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <View style={styles.errorBox}>
      <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  photoPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: spacing.sm,
    backgroundColor: colors.surfaceRaised,
  },
  photoPlaceholderText: { color: colors.textFaint, fontSize: 12, textAlign: 'center' },
  field: { gap: 6 },
  fieldLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
  fieldHint: { color: colors.textFaint, fontSize: 12 },
  fieldRight: { position: 'absolute', right: spacing.md, top: 0, bottom: 0, justifyContent: 'center' },
  fieldError: { color: colors.danger, fontSize: 12 },
  errorBox: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: 'rgba(229, 103, 92, 0.1)',
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  errorText: { color: colors.danger, fontSize: 14, flex: 1, lineHeight: 20 },
  tag: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  tagText: { color: colors.textMuted, fontSize: 12, fontWeight: '500' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    minHeight: 46,
  },
  buttonPrimary: { backgroundColor: colors.gold },
  buttonOutline: { borderWidth: 1, borderColor: colors.gold, backgroundColor: colors.goldSoft },
  buttonText: { fontSize: 15, fontWeight: '600' },
  section: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sectionTitle: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, gap: spacing.md },
  centeredTitle: { color: colors.text, fontSize: 17, fontWeight: '600', textAlign: 'center' },
  centeredMessage: { color: colors.textMuted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
