import {
  AnekLatin_400Regular,
  AnekLatin_500Medium,
  AnekLatin_600SemiBold,
  AnekLatin_700Bold,
  useFonts,
} from '@expo-google-fonts/anek-latin';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { HomeProvider, useHome } from '../src/home';
import { useShortcuts } from '../src/shortcuts';
import { useTheme } from '../src/theme';
import { TitleBar } from '../src/TitleBar';

function Navigator() {
  const theme = useTheme();
  const { signedIn } = useHome();
  useShortcuts(signedIn === true);
  if (signedIn === undefined) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="settings"
          options={{ presentation: 'formSheet', sheetAllowedDetents: [0.45], sheetGrabberVisible: true }}
        />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded, fontError] = useFonts({
    AnekLatin_400Regular,
    AnekLatin_500Medium,
    AnekLatin_600SemiBold,
    AnekLatin_700Bold,
  });
  if (!loaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <TitleBar />
        <HomeProvider>
          <Navigator />
        </HomeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
