import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { chooseTheme, useChoice, type Choice } from '../src/appearance';
import { useHome } from '../src/home';
import { isPage } from '../src/page';
import { GUTTER, SHADE, useTheme, useWide } from '../src/theme';
import { Updates } from '../src/Updates';
import { Button, Choices, IconButton, Txt } from '../src/ui';

const THEMES: { value: Choice; text: string }[] = [
  { value: 'system', text: 'System' },
  { value: 'light', text: 'Light' },
  { value: 'dark', text: 'Dark' },
];

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** A phone draws its own sheet. In a window this is a panel over the dimmed app, or a sheet from the foot of a narrow one. */
function Sheet({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const wide = useWide();
  if (Platform.OS !== 'web') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: GUTTER, paddingTop: 28 }}>
        {children}
      </ScrollView>
    );
  }
  return (
    <View style={[styles.over, wide ? { justifyContent: 'center', padding: 24 } : { justifyContent: 'flex-end', paddingTop: 48 }]}>
      {/* Escape and the close button do the same for a keyboard. */}
      <Pressable aria-hidden tabIndex={-1} onPress={close} style={[StyleSheet.absoluteFill, styles.shade]} />
      <View
        role="dialog"
        aria-modal
        aria-label="Settings"
        style={[styles.panel, { backgroundColor: theme.bg, borderColor: theme.border }, wide ? { maxWidth: 480, borderRadius: 24 } : styles.foot]}
      >
        <ScrollView contentContainerStyle={{ padding: wide ? 28 : GUTTER }}>{children}</ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  over: { flex: 1, alignItems: 'center' },
  shade: { backgroundColor: SHADE },
  panel: { width: '100%', maxHeight: '100%', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', boxShadow: '0 16px 48px rgba(20, 20, 19, 0.24)' },
  foot: { borderTopLeftRadius: 24, borderTopRightRadius: 24 },
});

export default function Settings() {
  const choice = useChoice();
  const { signOut, account } = useHome();

  const confirm = () => {
    // Ends the Authentik session itself, for every app behind it.
    if (isPage) return window.location.assign('/sign-out');
    if (Platform.OS === 'web') return void signOut();
    Alert.alert('Sign out?', "You'll need to sign in with Authentik to use the app again.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ]);
  };

  return (
    <Sheet>
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10, marginBottom: 16 }}>
          <Txt variant="heading" style={{ flex: 1 }} accessibilityRole="header">Settings</Txt>
          <IconButton icon="close" label="Close" size={24} onPress={close} />
        </View>
        <View style={{ gap: 8 }}>
          <Txt>Theme</Txt>
          <Choices label="Theme" options={THEMES} value={choice} onChange={chooseTheme} />
        </View>
        <Updates />
        <View style={{ marginTop: 24, gap: 8 }}>
          {isPage && (
            <>
              <Button label="Open Home Assistant" onPress={() => Linking.openURL('https://homeassistant.basha.cloud')} />
              <Button label="Open Uptime" onPress={() => Linking.openURL('https://uptime.basha.cloud')} />
            </>
          )}
          {/* In the house the page has no sign-in to end. */}
          {(!isPage || account) && <Button label="Sign out" onPress={confirm} />}
        </View>
      </View>
    </Sheet>
  );
}
