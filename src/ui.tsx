import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHome, useWarning } from './home';
import { font, GUTTER, RADIUS, useTheme, useWide } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function tapFeedback() {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
}

const variants = StyleSheet.create({
  title: { fontFamily: font.bold, fontSize: 36, lineHeight: 42, letterSpacing: -0.7 },
  heading: { fontFamily: font.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  body: { fontFamily: font.medium, fontSize: 18, lineHeight: 24 },
  detail: { fontFamily: font.regular, fontSize: 15, lineHeight: 20 },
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

/** A button that stays pressed: filled while it is on, an outline while it is off, and it says which. */
export function Toggle({
  text,
  label,
  value,
  onChange,
}: {
  text: string;
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      aria-checked={value}
      onPress={() => {
        tapFeedback();
        onChange(!value);
      }}
      style={({ pressed }) => [
        styles.toggle,
        { backgroundColor: value ? theme.primary : 'transparent', borderColor: value ? theme.primary : theme.muted, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Txt color={value ? theme.onPrimary : theme.muted} style={styles.toggleText} maxFontSizeMultiplier={1.2}>{text}</Txt>
      <Txt color={value ? theme.onPrimary : theme.muted} style={styles.toggleState} maxFontSizeMultiplier={1.2}>{value ? 'On' : 'Off'}</Txt>
    </Pressable>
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
  fill = 'primary',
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
  /** What the level is drawn in while active. Yellow is only for light. */
  fill?: 'primary' | 'accent';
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

  // Arrow keys move the level as a drag does, and it is sent once they are let go.
  // Space and Enter already reach the tap gesture.
  const keys = {
    tabIndex: 0,
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      const by = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
      // Space would scroll the page too.
      if (by || e.key === ' ') e.preventDefault();
      if (by && level !== null) setDrag(clamp((drag ?? level) + by));
    },
    onKeyUp: () => commitKeys(),
    onBlur: () => commitKeys(),
  };
  const commitKeys = () => {
    if (drag === null) return;
    setDrag(null);
    if (drag !== level) onCommit(drag);
  };

  const shown = drag ?? level ?? 0;
  const words = drag === null ? state : `${drag}%`;
  const lively = active || drag !== null;

  const bright = lively && !(faded && drag === null);
  const filled = !bright ? theme.track : fill === 'accent' ? theme.accent : theme.primary;
  const onFilled = !bright ? theme.text : fill === 'accent' ? theme.onAccent : theme.onPrimary;
  const content = (color: string) => (
    <>
      <Txt color={color} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Txt>
      {icon && <Ionicons name={icon} size={16} color={color} />}
      <View style={{ flex: 1 }} />
      <Txt color={color} style={{ fontFamily: font.semibold }}>{words}</Txt>
    </>
  );

  return (
    <View style={[styles.level, { backgroundColor: theme.card }]}>
      <View style={styles.slider} onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}>
        <GestureDetector gesture={Gesture.Race(pan, tap)}>
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`${name} ${kind}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={shown}
            aria-valuetext={words}
            // React Native's own types leave out what a browser says about a key.
            {...(Platform.OS === 'web' && (keys as object))}
            accessibilityActions={[
              { name: 'increment' },
              { name: 'decrement' },
              ...(onToggle ? [{ name: 'activate', label: active ? 'Turn off' : 'Turn on' }] : []),
            ]}
            onAccessibilityAction={({ nativeEvent: { actionName } }) => {
              if (actionName === 'activate') toggle();
              else if (level !== null) onCommit(clamp(level + (actionName === 'increment' ? 10 : -10)));
            }}
            style={[styles.levelContent, Platform.OS === 'web' && styles.focus]}
          >
            {content(lively ? theme.text : theme.muted)}
          </View>
        </GestureDetector>
        {/* The same words again in the fill's own colour, cut off where it ends, so they read on both sides of its edge. */}
        {shown > 0 && (
          <View
            pointerEvents="none"
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.fill, { width: `${shown}%`, backgroundColor: filled }]}
          >
            <View style={[styles.levelContent, { width }]}>{content(onFilled)}</View>
          </View>
        )}
      </View>
      {trailing && <View style={styles.trailing}>{trailing}</View>}
    </View>
  );
}

/** One list on a phone, and two side by side where there is room; it reads down each. */
export function Columns<T>({
  items,
  rows = () => 1,
  children,
}: {
  items: T[];
  /** How many rows an item takes, to keep the columns even. */
  rows?: (item: T) => number;
  children: (items: T[]) => ReactNode;
}) {
  const wide = useWide();
  if (!wide || items.length < 2) return children(items);
  const count = (some: T[]) => some.reduce((sum, item) => sum + rows(item), 0);
  const half = items.findIndex((_, i) => count(items.slice(0, i + 1)) * 2 >= count(items)) + 1;
  return (
    <View style={styles.columns}>
      <View style={{ flex: 1 }}>{children(items.slice(0, half))}</View>
      <View style={{ flex: 1 }}>{children(items.slice(half))}</View>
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

export function SectionHeading({ title }: { title: string }) {
  return <Txt variant="heading" style={styles.section} accessibilityRole="header">{title}</Txt>;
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
      <Ionicons name="lock-open-outline" size={20} color={theme.text} />
      <Txt style={{ flex: 1, fontSize: 16 }}>{warning}</Txt>
      <Ionicons name="chevron-forward" size={18} color={theme.muted} />
    </Pressable>
  );
}

export function Screen({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const { home, fresh, unreachable, failure } = useHome();

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        contentContainerStyle={[{ paddingTop: insets.top + (wide ? 32 : 12), paddingHorizontal: wide ? 40 : GUTTER, paddingBottom: 32 }, wide && styles.wide]}
      >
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
          {/* Where there is a sidebar, it is at the foot of that. */}
          {!wide && <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />}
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
  wide: { width: '100%', maxWidth: 1040, alignSelf: 'center' },
  columns: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 20, marginRight: -10 },
  button: { minHeight: 52, borderRadius: RADIUS, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  group: { borderRadius: RADIUS, paddingHorizontal: 16, overflow: 'hidden' },
  section: { marginTop: 32, marginBottom: 12 },
  toggle: { flexGrow: 1, minHeight: 44, alignSelf: 'stretch', borderRadius: RADIUS, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  toggleText: { fontSize: 13, lineHeight: 17 },
  toggleState: { fontFamily: font.bold, fontSize: 17, lineHeight: 21 },
  level: { minHeight: 60, borderRadius: RADIUS, overflow: 'hidden', flexDirection: 'row' },
  slider: { flex: 1 },
  levelContent: { flexGrow: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  // Drawn inside, where the row's own edge doesn't cut it off.
  focus: { outlineOffset: -2, borderRadius: RADIUS },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
  trailing: { paddingHorizontal: 8, justifyContent: 'center' },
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
