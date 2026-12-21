import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Api, Profile } from '../api';
import { BrandMark, Button, Card, ErrorBanner } from '../components/ui';
import { radii, type ThemePalette } from '../theme';
import { errorNote } from '../utils';

export function LoginScreen({
  api,
  apiConfigured,
  businessName,
  expired,
  theme,
  onSuccess,
}: {
  api: Api;
  apiConfigured: boolean;
  businessName: string;
  expired: boolean;
  theme: ThemePalette;
  onSuccess: (profile: Profile) => void;
}) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState<'email' | 'password' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  async function submit() {
    if (submitting.current) return;
    if (!email.trim() || !password) {
      setError('Enter your staff email and password.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      onSuccess(await api.login(email.trim(), password));
    } catch (e) {
      setError(errorNote(e));
    } finally {
      setPassword('');
      setBusy(false);
      submitting.current = false;
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, { backgroundColor: theme.bg }]}
      >
        <View style={[styles.hero, { backgroundColor: theme.primaryDark }]}>
          <View style={styles.brandRow}>
            <BrandMark
              businessName={businessName}
              size="lg"
              variant="dark"
              theme={theme}
            />
            <View style={styles.brandCopy}>
              <Text style={[styles.brandName, { color: theme.onDark }]}>
                {businessName}
              </Text>
              <Text style={[styles.brandTag, { color: theme.secondary }]}>
                Staff console
              </Text>
            </View>
          </View>

          <View style={styles.heroHeadline}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.onDark }]}
            >
              Sign in to your workspace
            </Text>
            <Text style={[styles.subtitle, { color: theme.onDarkMuted }]}>
              Manage live orders, menu items, and store operations.
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.bg,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
            },
          ]}
        >
          <Card theme={theme} style={styles.formCard}>
            <ErrorBanner
              theme={theme}
              message={
                error ||
                (expired ? 'Your session ended. Sign in again to continue.' : '')
              }
            />

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.text }]}>
                Email address
              </Text>
              <View
                style={[
                  styles.inputWrap,
                  {
                    backgroundColor:
                      focused === 'email' ? theme.surface : theme.surfaceSubtle,
                    borderColor:
                      focused === 'email' ? theme.primaryDark : theme.border,
                  },
                ]}
              >
                <Mail
                  size={16}
                  color={
                    focused === 'email' ? theme.primaryDark : theme.textMuted
                  }
                  strokeWidth={1.6}
                />
                <TextInput
                  accessibilityLabel="Staff email"
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocused('email')}
                  onBlur={() => setFocused(null)}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  placeholder="operator@restaurant.com"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text }]}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.text }]}>
                Password
              </Text>
              <View
                style={[
                  styles.inputWrap,
                  {
                    backgroundColor:
                      focused === 'password'
                        ? theme.surface
                        : theme.surfaceSubtle,
                    borderColor:
                      focused === 'password' ? theme.primaryDark : theme.border,
                  },
                ]}
              >
                <Lock
                  size={16}
                  color={
                    focused === 'password' ? theme.primaryDark : theme.textMuted
                  }
                  strokeWidth={1.6}
                />
                <TextInput
                  accessibilityLabel="Password"
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocused('password')}
                  onBlur={() => setFocused(null)}
                  autoComplete="current-password"
                  secureTextEntry={!showPassword}
                  returnKeyType="go"
                  onSubmitEditing={submit}
                  placeholder="Enter your password"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text }]}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? 'Hide password' : 'Show password'
                  }
                  hitSlop={10}
                  onPress={() => setShowPassword(prev => !prev)}
                >
                  {showPassword ? (
                    <EyeOff
                      size={16}
                      color={theme.textMuted}
                      strokeWidth={1.6}
                    />
                  ) : (
                    <Eye size={16} color={theme.textMuted} strokeWidth={1.6} />
                  )}
                </Pressable>
              </View>
            </View>

            <Button
              title={busy ? 'Signing in…' : 'Sign in'}
              variant="secondary"
              theme={theme}
              size="lg"
              loading={busy}
              disabled={!apiConfigured}
              onPress={submit}
              style={styles.submitBtn}
            />

            {!apiConfigured && (
              <Text style={[styles.hint, { color: theme.danger }]}>
                Ask your administrator to configure the restaurant API URL for
                this build.
              </Text>
            )}
          </Card>

          <View style={styles.footerRow}>
            <ShieldCheck size={14} color={theme.textMuted} strokeWidth={1.6} />
            <Text style={[styles.footerText, { color: theme.textMuted }]}>
              Authorised staff only · Sessions stay in memory
            </Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
  },
  hero: {
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 52,
    gap: 28,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandCopy: {
    flex: 1,
    gap: 2,
  },
  brandName: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  brandTag: {
    fontSize: 12,
    fontWeight: '500',
  },
  heroHeadline: {
    gap: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.5,
    lineHeight: 34,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  sheet: {
    flex: 1,
    marginTop: -24,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 24,
    justifyContent: 'space-between',
    gap: 24,
  },
  formCard: {
    padding: 20,
    gap: 16,
    borderRadius: 16,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 12,
    height: 48,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  submitBtn: {
    marginTop: 4,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 8,
  },
  footerText: {
    fontSize: 12,
  },
});
