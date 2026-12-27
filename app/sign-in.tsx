import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEFAULT_SERVER } from '../src/api';
import { useHome } from '../src/home';
import { font, GUTTER, RADIUS, useTheme } from '../src/theme';
import { Button, Txt } from '../src/ui';

export default function SignIn() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn } = useHome();
  const [token, setToken] = useState('');
  const [server, setServer] = useState(DEFAULT_SERVER);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const address = server.trim().replace(/\/+$/, '');

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn({ token: token.trim(), server: address });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { backgroundColor: theme.card, borderColor: theme.border, color: theme.text }];

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.bg }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + 48, paddingHorizontal: GUTTER, paddingBottom: insets.bottom + 24 }}
      >
        <Image source={require('../assets/mark.png')} style={styles.mark} accessibilityIgnoresInvertColors />
        <Txt variant="title">Connect your home</Txt>
        <Txt variant="detail" style={{ marginTop: 8, fontSize: 16, lineHeight: 23 }}>
          Create a long-lived access token in Home Assistant, then paste it here.
        </Txt>
        <Pressable
          accessibilityRole="link"
          onPress={() => Linking.openURL(`${address}/profile/security`).catch(() => setError("That server address doesn't open."))}
          style={styles.link}
        >
          <Txt color={theme.link} style={{ fontSize: 16 }}>Open token page</Txt>
          <Ionicons name="open-outline" size={16} color={theme.link} />
        </Pressable>

        <Txt variant="detail" style={styles.label}>Access token</Txt>
        <TextInput
          accessibilityLabel="Access token"
          value={token}
          onChangeText={setToken}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle}
        />

        <Txt variant="detail" style={styles.label}>Server</Txt>
        <TextInput
          accessibilityLabel="Server"
          value={server}
          onChangeText={setServer}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={inputStyle}
        />

        {error && (
          <Txt variant="detail" color={theme.destructive} accessibilityRole="alert" style={{ marginBottom: 16 }}>
            {error}
          </Txt>
        )}
        <View style={{ marginTop: 8 }}>
          <Button primary label="Connect" busy={busy} disabled={!token.trim() || !server.trim()} onPress={submit} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  mark: { width: 40, height: 40, marginBottom: 24 },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginBottom: 20 },
  label: { marginBottom: 6 },
  input: {
    height: 48,
    borderWidth: 1,
    borderRadius: RADIUS,
    paddingHorizontal: 14,
    marginBottom: 20,
    fontFamily: font.regular,
    fontSize: 16,
  },
});
