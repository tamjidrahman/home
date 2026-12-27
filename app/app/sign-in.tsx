import { useAuthRequest } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authorizeUrl, authRequest, discovery } from '../src/auth';
import { cancelBrowserSignIn, isDesktop, signInWithBrowser } from '../src/desktop';
import { useHome } from '../src/home';
import { isPage } from '../src/page';
import { Logo } from '../src/Logo';
import { GUTTER, useTheme, useWide } from '../src/theme';
import { Button, Txt } from '../src/ui';
import { Updates } from '../src/Updates';

// Closes the sign-in window in the browser preview. Does nothing on a phone.
WebBrowser.maybeCompleteAuthSession();

// A browser only allows the sign-in's cryptography on https or localhost.
const BLOCKED = Platform.OS === 'web' && typeof window !== 'undefined' && !window.isSecureContext;

function useSubmit(ask: () => Promise<{ code: string; verifier: string } | null>) {
  const { signIn, ended } = useHome();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(ended);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const answer = await ask();
      if (answer) await signIn(answer.code, answer.verifier);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return { busy, error, submit };
}

function Problem({ children }: { children: string | null }) {
  const theme = useTheme();
  if (!children) return null;
  return (
    <Txt variant="detail" color={theme.destructive} accessibilityRole="alert" style={{ marginBottom: 16 }}>
      {children}
    </Txt>
  );
}

function SignInButton() {
  const [request, , prompt] = useAuthRequest(authRequest, discovery);
  const { busy, error, submit } = useSubmit(async () => {
    const result = await prompt();
    if (result.type === 'error') throw new Error(result.error?.description ?? "Authentik didn't sign you in.");
    return result.type === 'success' ? { code: result.params.code, verifier: request!.codeVerifier! } : null;
  });
  return (
    <>
      <Problem>{error}</Problem>
      <Button primary label="Sign in" busy={busy} disabled={!request} onPress={submit} />
    </>
  );
}

function DesktopSignIn() {
  const { busy, error, submit } = useSubmit(() => signInWithBrowser(authorizeUrl));
  return (
    <>
      <Problem>{error}</Problem>
      {busy && <Txt variant="detail" style={{ marginBottom: 16 }}>Finish signing in in your browser.</Txt>}
      {/* The app can't see a browser tab being closed, so there is a way to call it off. */}
      {busy ? <Button label="Cancel" onPress={cancelBrowserSignIn} /> : <Button primary label="Sign in" onPress={submit} />}
    </>
  );
}

/** Only a full load reaches Authentik's sign-in, which stands in front of the page. */
function PageSignIn() {
  const { ended } = useHome();
  return (
    <>
      <Problem>{ended}</Problem>
      <Button primary label="Sign in" onPress={() => window.location.assign('/')} />
    </>
  );
}

function OpenInExpoGo() {
  return (
    <>
      <Txt variant="detail" style={{ marginBottom: 16 }}>This is the browser preview, which can't sign in. Use the app in Expo Go.</Txt>
      <Button primary label="Open in Expo Go" onPress={() => Linking.openURL(`exp://${window.location.host}`)} />
    </>
  );
}

export default function SignIn() {
  const theme = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.bg,
        paddingTop: insets.top + 48,
        paddingHorizontal: GUTTER,
        paddingBottom: insets.bottom + 24,
        ...(wide && { justifyContent: 'center', width: 400, alignSelf: 'center' }),
      }}
    >
      <View style={{ alignSelf: 'flex-start', marginBottom: 24 }}>
        <Logo size={72} />
      </View>
      <Txt variant="title">Your house</Txt>
      <Txt variant="detail" style={{ marginTop: 8, fontSize: 17, lineHeight: 24 }}>
        Lights, music, heating and doors. Works on your home network.
      </Txt>
      <View style={wide ? { height: 32 } : { flex: 1 }} />
      {isDesktop ? <DesktopSignIn /> : isPage ? <PageSignIn /> : BLOCKED ? <OpenInExpoGo /> : <SignInButton />}
      {isDesktop && <Updates quiet />}
    </View>
  );
}
