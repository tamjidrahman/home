import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';
import { font, RADIUS, useTheme, useWide } from '../../src/theme';
import type { IconName } from '../../src/ui';

// Ionicons has no vacuum, so that tab names no icon and gets one from another set.
const TABS: { name: string; title: string; icon?: IconName; active?: IconName }[] = [
  { name: 'index', title: 'Lights', icon: 'bulb-outline', active: 'bulb' },
  { name: 'music', title: 'Music', icon: 'musical-notes-outline', active: 'musical-notes' },
  { name: 'vacuum', title: 'Vacuum' },
  { name: 'house', title: 'House', icon: 'home-outline', active: 'home' },
];

export default function TabsLayout() {
  const theme = useTheme();
  const wide = useWide();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: theme.bg },
        tabBarActiveTintColor: theme.link,
        tabBarInactiveTintColor: theme.muted,
        tabBarActiveBackgroundColor: wide ? theme.card : undefined,
        tabBarItemStyle: wide && { borderRadius: RADIUS },
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarLabelPosition: wide ? 'beside-icon' : 'below-icon',
        tabBarLabelStyle: { fontFamily: font.medium, fontSize: wide ? 15 : 11 },
        tabBarStyle: {
          backgroundColor: theme.bg,
          borderColor: theme.border,
          ...(wide
            ? { width: 196, minWidth: 196, paddingTop: 24, paddingHorizontal: 8, borderRightWidth: StyleSheet.hairlineWidth }
            : { borderTopWidth: StyleSheet.hairlineWidth }),
        },
      }}
    >
      {TABS.map(({ name, title, icon, active }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ focused }) => {
              const color = focused ? theme.link : theme.muted;
              const shown = focused ? active : icon;
              return shown ? <Ionicons name={shown} size={23} color={color} /> : <MaterialCommunityIcons name="robot-vacuum" size={23} color={color} />;
            },
          }}
        />
      ))}
    </Tabs>
  );
}
