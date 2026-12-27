import { useAuthRequest } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authRequest, discovery } from '../src/auth';
import { useHome } from '../src/home';
import { GUTTER, useTheme } from '../src/theme';
import { Button, Txt } from '../src/ui';

// Closes the sign-in window in the browser preview. Does nothing on a phone.
WebBrowser.maybeCompleteAuthSession();

export default function SignIn() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn, ended } = useHome();
  const [request, , prompt] = useAuthRequest(authRequest, discovery);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(ended);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await prompt();
      if (result.type === 'success') await signIn(result.params.code, request!.codeVerifier!);
      else if (result.type === 'error') throw new Error(result.error?.description ?? "Authentik didn't sign you in.");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.bg,
        paddingTop: insets.top + 48,
        paddingHorizontal: GUTTER,
        paddingBottom: insets.bottom + 24,
      }}
    >
      <Image source={require('../assets/mark.png')} style={{ width: 40, height: 40, marginBottom: 24 }} accessibilityIgnoresInvertColors />
      <Txt variant="title">Your house</Txt>
      <Txt variant="detail" style={{ marginTop: 8, fontSize: 16, lineHeight: 23 }}>
        Lights, music, heating and doors. Works on your home network.
      </Txt>
      <View style={{ flex: 1 }} />
      {error && (
        <Txt variant="detail" color={theme.destructive} accessibilityRole="alert" style={{ marginBottom: 16 }}>
          {error}
        </Txt>
      )}
      <Button primary label="Sign in" busy={busy} disabled={!request} onPress={submit} />
    </View>
  );
}
