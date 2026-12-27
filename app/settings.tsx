import { router } from 'expo-router';
import { Alert, Platform, View } from 'react-native';
import { useHome } from '../src/home';
import { GUTTER, useTheme } from '../src/theme';
import { Button, IconButton, Txt } from '../src/ui';

export default function Settings() {
  const theme = useTheme();
  const { session, unreachable, signOut } = useHome();

  const confirm = () => {
    if (Platform.OS === 'web') return void signOut();
    Alert.alert('Sign out?', "You'll need to paste an access token to connect again.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, padding: GUTTER, paddingTop: 28 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10, marginBottom: 16 }}>
        <Txt variant="heading" style={{ flex: 1 }} accessibilityRole="header">Settings</Txt>
        <IconButton icon="close" label="Close" size={24} onPress={() => router.back()} />
      </View>
      <Txt>Home Assistant</Txt>
      <Txt variant="detail">{session?.server.replace(/^https?:\/\//, '')}</Txt>
      <Txt variant="detail" color={unreachable ? theme.destructive : undefined}>{unreachable ?? 'Connected'}</Txt>
      <View style={{ marginTop: 24 }}>
        <Button label="Sign out" onPress={confirm} />
      </View>
      <Txt variant="detail" style={{ marginTop: 12 }}>Signing out removes the access token from this phone.</Txt>
    </View>
  );
}
