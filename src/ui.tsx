import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View, type TextProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHome, useWarning } from './home';
import { font, GUTTER, RADIUS, useTheme } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function tapFeedback() {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
}

const variants = StyleSheet.create({
  title: { fontFamily: font.semibold, fontSize: 32, lineHeight: 38, letterSpacing: -0.8 },
  heading: { fontFamily: font.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.3 },
  body: { fontFamily: font.medium, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  detail: { fontFamily: font.regular, fontSize: 14, lineHeight: 19 },
});

export function Txt({
  variant = 'body',
  color,
  style,
  ...rest
}: TextProps & { variant?: keyof typeof variants; color?: string }) {
  const theme = useTheme();
  const fallback = variant === 'detail' ? theme.muted : theme.text;
  return <Text {...rest} style={[variants[variant], { color: color ?? fallback }, style]} />;
}

export function IconButton({
  icon,
  label,
  onPress,
  size = 22,
  look = 'plain',
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  look?: 'plain' | 'tile' | 'primary';
  disabled?: boolean;
}) {
  const theme = useTheme();
  const side = { plain: 44, tile: 52, primary: 64 }[look];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      style={({ pressed }) => ({
        width: side,
        height: side,
        borderRadius: look === 'tile' ? RADIUS : side / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: look === 'primary' ? theme.primary : look === 'tile' || pressed ? theme.track : 'transparent',
        opacity: disabled ? 0.35 : look !== 'plain' && pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icon} size={size} color={look === 'primary' ? theme.onPrimary : theme.text} />
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  primary,
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  const theme = useTheme();
  const filled = primary && !disabled;
  const color = disabled ? theme.muted : filled ? theme.onPrimary : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: filled ? theme.primary : theme.track, opacity: pressed ? 0.75 : 1 },
      ]}
    >
      {busy ? <ActivityIndicator color={color} /> : <Txt color={color} style={{ fontSize: 16 }}>{label}</Txt>}
    </Pressable>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const theme = useTheme();
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={(next) => {
        tapFeedback();
        onChange(next);
      }}
      trackColor={{ true: theme.primary, false: theme.track }}
      thumbColor={Platform.OS === 'ios' ? undefined : '#FFFFFF'}
      ios_backgroundColor={theme.track}
      {...(Platform.OS === 'web' && { activeThumbColor: '#FFFFFF' })}
    />
  );
}

/** A row that is its own slider: drag anywhere to set the level, tap to toggle. */
export function LevelRow({
  name,
  kind,
  level,
  state,
  active,
  faded,
  icon,
  trailing,
  onToggle,
  onCommit,
}: {
  name: string;
  /** Completes the name for VoiceOver, as in "Kitchen light". */
  kind: string;
  /** 0 to 100, or null when there is a device but no level to drag yet. */
  level: number | null;
  /** Shown on the right while no drag is under way. */
  state: string;
  active: boolean;
  faded?: boolean;
  icon?: IconName;
  trailing?: ReactNode;
  onToggle?: () => void;
  onCommit: (level: number) => void;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef(0);
  const latest = useRef(0);

  const clamp = (v: number) => Math.round(Math.min(100, Math.max(0, v)));
  const toggle = () => {
    if (!onToggle) return;
    tapFeedback();
    onToggle();
  };

  // Relative, so brushing a row while scrolling never makes the level jump.
  const pan = Gesture.Pan()
    .enabled(level !== null)
    .runOnJS(true)
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onStart(() => {
      start.current = level ?? 0;
      latest.current = start.current;
      setDrag(start.current);
    })
    .onUpdate((e) => {
      latest.current = clamp(start.current + (e.translationX / width) * 100);
      setDrag(latest.current);
    })
    .onEnd(() => {
      if (latest.current === start.current) return;
      tapFeedback();
      onCommit(latest.current);
    })
    .onFinalize(() => setDrag(null));
  const tap = Gesture.Tap().enabled(!!onToggle).runOnJS(true).onEnd((_, success) => {
    if (success) toggle();
  });

  const shown = drag ?? level ?? 0;
  const words = drag === null ? state : `${drag}%`;
  const lively = active || drag !== null;

  return (
    <View style={[styles.level, { backgroundColor: theme.card }]} onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}>
      {shown > 0 && (
        <View
          pointerEvents="none"
          style={[
            styles.fill,
            { width: `${shown}%`, backgroundColor: theme.track, borderBottomColor: theme.primary },
            faded && drag === null && { opacity: 0.4, borderBottomWidth: 0 },
          ]}
        />
      )}
      <GestureDetector gesture={Gesture.Race(pan, tap)}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`${name} ${kind}`}
          accessibilityValue={{ min: 0, max: 100, now: shown, text: words }}
          accessibilityActions={[
            { name: 'increment' },
            { name: 'decrement' },
            ...(onToggle ? [{ name: 'activate', label: active ? 'Turn off' : 'Turn on' }] : []),
          ]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) => {
            if (actionName === 'activate') toggle();
            else if (level !== null) onCommit(clamp(level + (actionName === 'increment' ? 10 : -10)));
          }}
          style={[styles.levelContent, trailing ? { paddingRight: 60 } : null]}
        >
          <Txt color={lively ? theme.text : theme.muted} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Txt>
          {icon && <Ionicons name={icon} size={16} color={theme.link} />}
          <View style={{ flex: 1 }} />
          <Txt color={lively ? theme.text : theme.muted}>{words}</Txt>
        </View>
      </GestureDetector>
      {trailing && <View style={styles.trailing}>{trailing}</View>}
    </View>
  );
}

export function SilentRow({ name }: { name: string }) {
  const theme = useTheme();
  return (
    <View accessible style={[styles.level, styles.levelContent, styles.silent, { borderColor: theme.border }]}>
      <Txt color={theme.muted} style={{ flex: 1 }}>{name}</Txt>
      <Txt variant="detail">Not answering</Txt>
    </View>
  );
}

export function Group({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.group, { backgroundColor: theme.card }]}>{children}</View>;
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border }} />;
}

export function SectionHeading({ title, detail, detailColor }: { title: string; detail?: string; detailColor?: string }) {
  return (
    <View style={styles.section}>
      <Txt variant="heading" style={{ flex: 1 }} accessibilityRole="header">{title}</Txt>
      {detail && <Txt variant="detail" color={detailColor}>{detail}</Txt>}
    </View>
  );
}

function WarningStrip() {
  const theme = useTheme();
  const warning = useWarning();
  const onHouse = usePathname() === '/house';
  if (!warning || onHouse) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens House"
      onPress={() => router.navigate('/house')}
      style={({ pressed }) => [styles.strip, { backgroundColor: pressed ? theme.track : theme.card }]}
    >
      <Ionicons name="lock-open-outline" size={20} color={theme.link} />
      <Txt style={{ flex: 1, fontSize: 16 }}>{warning}</Txt>
      <Ionicons name="chevron-forward" size={18} color={theme.muted} />
    </Pressable>
  );
}

export function Screen({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { home, fresh, unreachable, failure } = useHome();

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: GUTTER, paddingBottom: 32 }}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Txt variant="title" accessibilityRole="header">{title}</Txt>
            {unreachable ? (
              <Txt variant="detail" color={theme.destructive} accessibilityRole="alert">
                {unreachable}{home ? ' Showing the last reading.' : ''}
              </Txt>
            ) : home && subtitle ? (
              <Txt variant="detail">{subtitle}</Txt>
            ) : null}
          </View>
          <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
        </View>
        {home ? (
          <View pointerEvents={fresh ? 'auto' : 'none'} style={{ opacity: fresh ? 1 : 0.45 }}>
            <WarningStrip />
            {children}
          </View>
        ) : unreachable ? null : (
          <ActivityIndicator color={theme.muted} style={{ marginTop: 80 }} />
        )}
      </ScrollView>
      {failure && (
        <Animated.View
          entering={FadeInDown.duration(180)}
          exiting={FadeOut.duration(150)}
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          pointerEvents="none"
          style={[styles.toast, { backgroundColor: theme.text }]}
        >
          <Txt color={theme.bg} style={{ fontSize: 15 }}>{failure}</Txt>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 20, marginRight: -10 },
  button: { minHeight: 48, borderRadius: RADIUS, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  group: { borderRadius: RADIUS, paddingHorizontal: 16, overflow: 'hidden' },
  section: { flexDirection: 'row', alignItems: 'baseline', marginTop: 32, marginBottom: 12 },
  level: { minHeight: 60, borderRadius: RADIUS, overflow: 'hidden' },
  levelContent: { flexGrow: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderBottomWidth: 3 },
  trailing: { position: 'absolute', right: 8, top: 0, bottom: 0, justifyContent: 'center' },
  silent: { borderWidth: 1, borderStyle: 'dashed' },
  strip: { minHeight: 52, borderRadius: RADIUS, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, marginBottom: 20 },
  toast: {
    position: 'absolute',
    left: GUTTER,
    right: GUTTER,
    bottom: 12,
    minHeight: 48,
    borderRadius: RADIUS,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
});
