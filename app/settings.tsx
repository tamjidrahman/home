import { router } from 'expo-router';
import { Alert, Platform, View } from 'react-native';
import { useHome } from '../src/home';
import { GUTTER, useTheme } from '../src/theme';
import { Button, IconButton, Txt } from '../src/ui';

export default function Settings() {
  const theme = useTheme();
  const { account, unreachable, signOut } = useHome();

  const confirm = () => {
    if (Platform.OS === 'web') return void signOut();
    Alert.alert('Sign out?', "You'll need to sign in with Authentik to use the app again.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, padding: GUTTER, paddingTop: 28 }}>
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10, marginBottom: 16 }}>
          <Txt variant="heading" style={{ flex: 1 }} accessibilityRole="header">Settings</Txt>
          <IconButton icon="close" label="Close" size={24} onPress={() => router.back()} />
        </View>
        <Txt>Your house</Txt>
        <Txt variant="detail" color={unreachable ? theme.destructive : undefined}>{unreachable ?? 'Connected'}</Txt>
        {account && (
          <View style={{ marginTop: 16 }}>
            <Txt>Signed in as</Txt>
            <Txt variant="detail">{account}</Txt>
          </View>
        )}
        <View style={{ marginTop: 24 }}>
          <Button label="Sign out" onPress={confirm} />
        </View>
      </View>
    </View>
  );
}
