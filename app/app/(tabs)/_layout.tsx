import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tapFeedback } from '../../src/haptics';
import { useHome } from '../../src/home';
import { Logo } from '../../src/Logo';
import { font, RADIUS, useTheme, useWide } from '../../src/theme';
import { Txt, UpdateDot, type IconName } from '../../src/ui';
import { useUpdate } from '../../src/update';

// Ionicons has no vacuum, so that tab names no icon and gets one from another set.
const TABS: { name: string; title: string; icon?: IconName; active?: IconName }[] = [
  { name: 'index', title: 'Lights', icon: 'bulb-outline', active: 'bulb' },
  { name: 'music', title: 'Music', icon: 'musical-notes-outline', active: 'musical-notes' },
  { name: 'vacuum', title: 'Vacuum' },
  { name: 'house', title: 'House', icon: 'home-outline', active: 'home' },
];

// A little over the usual 49, which cuts the labels off.
const TAB_BAR = 60;
const SIDEBAR = 224;

/** Above the tabs down the side. */
function Brand() {
  return (
    <View style={styles.brand}>
      <Logo size={36} />
      <Txt style={styles.word} aria-hidden>basha</Txt>
    </View>
  );
}

/** Who is signed in, at the foot of the side, and the way into Settings. */
function Account() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { account } = useHome();
  const { ready } = useUpdate();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Settings${account ? `, signed in as ${account}` : ''}${ready ? ', update available' : ''}`}
      onPress={() => {
        tapFeedback();
        router.push('/settings');
      }}
      style={({ pressed }) => [styles.account, { bottom: 12 + insets.bottom, backgroundColor: pressed ? theme.track : 'transparent' }]}
    >
      {account && (
        <View style={[styles.initial, { backgroundColor: theme.track }]}>
          <Txt style={styles.letter}>{Array.from(account)[0].toUpperCase()}</Txt>
        </View>
      )}
      <Txt numberOfLines={1} style={styles.name}>{account ?? 'Settings'}</Txt>
      <View>
        <Ionicons name="settings-outline" size={20} color={theme.muted} />
        {ready && <UpdateDot />}
      </View>
    </Pressable>
  );
}

export default function TabsLayout() {
  const theme = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: theme.bg },
          tabBarActiveTintColor: theme.text,
          tabBarInactiveTintColor: theme.muted,
          tabBarActiveBackgroundColor: wide ? theme.card : undefined,
          tabBarItemStyle: wide && { borderRadius: RADIUS },
          tabBarBackground: wide ? Brand : undefined,
          tabBarPosition: wide ? 'left' : 'bottom',
          tabBarLabelPosition: wide ? 'beside-icon' : 'below-icon',
          tabBarLabelStyle: { fontFamily: font.semibold, fontSize: wide ? 16 : 11, lineHeight: wide ? 22 : 14 },
          tabBarStyle: {
            backgroundColor: theme.bg,
            borderColor: theme.border,
            ...(wide
              ? { width: SIDEBAR, minWidth: SIDEBAR, paddingTop: 84, paddingHorizontal: 8, borderRightWidth: StyleSheet.hairlineWidth }
              : { height: TAB_BAR + insets.bottom, paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth }),
          },
        }}
      >
        {TABS.map(({ name, title, icon, active }) => (
          <Tabs.Screen
            key={name}
            name={name}
            listeners={{ tabPress: tapFeedback }}
            options={{
              title,
              tabBarIcon: ({ focused }) => {
                const color = focused ? theme.text : theme.muted;
                const shown = focused ? active : icon;
                return shown ? <Ionicons name={shown} size={23} color={color} /> : <MaterialCommunityIcons name="robot-vacuum" size={23} color={color} />;
              },
            }}
          />
        ))}
      </Tabs>
      {wide && <Account />}
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 28, paddingLeft: 18 },
  account: { position: 'absolute', left: 8, width: SIDEBAR - 16, minHeight: 52, borderRadius: RADIUS, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 },
  initial: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: font.bold, fontSize: 15, lineHeight: 20 },
  name: { flex: 1, fontSize: 15, lineHeight: 20 },
  word: { fontFamily: font.bold, fontSize: 23, lineHeight: 30, letterSpacing: -0.4 },
});
