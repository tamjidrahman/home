import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent, type TextProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { dropFeedback, pressFeedback, slideFeedback, switchFeedback, tapFeedback } from './haptics';
import { useHome, useWarning } from './home';
import { font, GUTTER, lightInk, lightPaper, RADIUS, useTheme, useWide, warmthColor } from './theme';
import { useUpdate } from './update';

const WARMTH_TRACK = 12;
const WARMTH_THUMB = 24;
// Taking a screen reader's double tap, and doing nothing with it, keeps it from landing as a tap mid-bar.
// Android asks for the action, iOS for the handler.
const slideAccess = {
  accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }],
  onAccessibilityTap: () => {},
};

export type IconName = ComponentProps<typeof Ionicons>['name'];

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
  on,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  look?: 'plain' | 'tile' | 'primary';
  /** For a button that stays pressed. */
  on?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const side = { plain: 44, tile: 52, primary: 64 }[look];
  return (
    <Pressable
      accessibilityRole={on === undefined ? 'button' : 'switch'}
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { checked: on }}
      aria-checked={on}
      disabled={disabled}
      onPress={() => {
        (look === 'primary' ? pressFeedback : tapFeedback)();
        onPress();
      }}
      style={({ pressed }) => ({
        width: side,
        height: side,
        borderRadius: look === 'tile' ? RADIUS : side / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: look === 'primary' || on ? theme.primary : look === 'tile' || pressed ? theme.track : 'transparent',
        opacity: disabled ? 0.35 : look !== 'plain' && pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icon} size={size} color={look === 'primary' || on ? theme.onPrimary : theme.text} />
    </Pressable>
  );
}

/** On the way into Settings, where the newer version is offered. */
export function UpdateDot() {
  const theme = useTheme();
  return <View style={[styles.dot, { backgroundColor: theme.text, borderColor: theme.bg }]} />;
}

function SettingsButton() {
  const { ready } = useUpdate();
  return (
    <View>
      <IconButton icon="settings-outline" label={ready ? 'Settings, update available' : 'Settings'} onPress={() => router.push('/settings')} />
      {ready && <View pointerEvents="none" style={{ position: 'absolute', top: 11, right: 11 }}><UpdateDot /></View>}
    </View>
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
        (primary ? pressFeedback : tapFeedback)();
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
  /** What is on or off, where nothing beside it says so. */
  text?: string;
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
        switchFeedback(!value);
        onChange(!value);
      }}
      style={({ pressed }) => [
        styles.toggle,
        { backgroundColor: value ? theme.primary : 'transparent', borderColor: value ? theme.primary : theme.muted, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      {text && <Txt color={value ? theme.onPrimary : theme.muted} style={styles.toggleText} maxFontSizeMultiplier={1.2}>{text}</Txt>}
      <Txt color={value ? theme.onPrimary : theme.muted} style={styles.toggleState} maxFontSizeMultiplier={1.2}>{value ? 'On' : 'Off'}</Txt>
    </Pressable>
  );
}

/** Tapping a place on a row, dragging along it, or moving it with the arrow keys. The value is sent once it is let go. */
function useSlide({
  value,
  min,
  max,
  step,
  by,
  notch,
  inset = 0,
  enabled,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  /** What a drag rounds to, and how far an arrow key goes. */
  step: number;
  by: number;
  /** How far apart the ticks felt during a drag are. */
  notch: number;
  /** How far in from the edge of what is touched the bar starts. */
  inset?: number;
  enabled: boolean;
  onCommit: (value: number) => void;
}) {
  const [width, setWidth] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef(0);
  const latest = useRef(0);
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));

  // Relative, so brushing a row while scrolling never makes the level jump.
  const pan = Gesture.Pan()
    .enabled(enabled)
    .runOnJS(true)
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onStart(() => {
      start.current = value;
      latest.current = start.current;
      setDrag(start.current);
    })
    .onUpdate((e) => {
      const next = clamp(start.current + (e.translationX / width) * (max - min));
      slideFeedback(latest.current, next, { min, max, notch });
      latest.current = next;
      setDrag(latest.current);
    })
    .onEnd(() => {
      if (latest.current === start.current) return;
      dropFeedback();
      onCommit(latest.current);
    })
    .onFinalize(() => setDrag(null));

  // A finger that moves is dragging or scrolling, so only a still one picks a place.
  const tap = Gesture.Tap()
    .enabled(enabled)
    .runOnJS(true)
    .maxDistance(8)
    .onEnd((e, success) => {
      if (!success) return;
      const next = clamp(min + ((e.x - inset) / width) * (max - min));
      if (next === value) return;
      dropFeedback();
      onCommit(next);
    });

  const commitKeys = () => {
    if (drag === null) return;
    setDrag(null);
    if (drag !== value) onCommit(drag);
  };
  const keys = {
    tabIndex: 0,
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      // Space would scroll the page too.
      if (way || e.key === ' ') e.preventDefault();
      if (way && enabled) setDrag(clamp((drag ?? value) + way * by));
    },
    onKeyUp: commitKeys,
    onBlur: commitKeys,
  };

  return {
    drag,
    gesture: Gesture.Race(pan, tap),
    width,
    clamp,
    onLayout: (e: LayoutChangeEvent) => setWidth(Math.max(1, e.nativeEvent.layout.width)),
    // React Native's own types leave out what a browser says about a key.
    keys: Platform.OS === 'web' ? (keys as object) : {},
  };
}

/** One of a few, all in view. */
export function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; text: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.choices, { backgroundColor: theme.card }]}>
      {options.map((option) => {
        const picked = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: picked }}
            aria-checked={picked}
            onPress={() => {
              tapFeedback();
              onChange(option.value);
            }}
            style={({ pressed }) => [styles.choice, { backgroundColor: picked ? theme.primary : 'transparent', opacity: pressed ? 0.7 : 1 }]}
          >
            <Txt color={picked ? theme.onPrimary : theme.muted} style={{ fontSize: 16 }}>{option.text}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A row that is its own slider: tap a place or drag anywhere to set the level. */
export function LevelRow({
  name,
  kind,
  level,
  state,
  active,
  faded,
  fill = 'primary',
  glow,
  icon,
  trailing,
  ground,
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
  /** The colour of the light itself, in place of yellow. */
  glow?: string;
  icon?: IconName;
  trailing?: ReactNode;
  /** What the empty part is drawn in, for a row that is on a card already. */
  ground?: string;
  onCommit: (level: number) => void;
}) {
  const theme = useTheme();
  const { drag, gesture, width, clamp, onLayout, keys } = useSlide({
    value: level ?? 0,
    min: 0,
    max: 100,
    step: 1,
    by: 5,
    notch: 5,
    enabled: level !== null,
    onCommit,
  });

  const shown = drag ?? level ?? 0;
  const words = drag === null ? state : `${drag}%`;
  const lively = active || drag !== null;

  const bright = lively && !(faded && drag === null);
  const filled = !bright ? theme.track : fill === 'accent' ? glow ?? theme.accent : theme.primary;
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
    <View style={[styles.level, { backgroundColor: ground ?? theme.card }]}>
      <View style={styles.slider} onLayout={onLayout}>
        <GestureDetector gesture={gesture}>
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`${name} ${kind}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={shown}
            aria-valuetext={words}
            {...keys}
            {...slideAccess}
            onAccessibilityAction={({ nativeEvent: { actionName } }) => {
              if (level !== null && actionName !== 'activate') onCommit(clamp(level + (actionName === 'increment' ? 10 : -10)));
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

/** How warm a light is, in the colours it gives. Unlike a LevelRow, no end of it is off. */
export function WarmthRow({
  name,
  kelvin,
  min,
  max,
  onSlide,
  onCommit,
}: {
  name: string;
  /** Null when the light is on but hasn't said. */
  kelvin: number | null;
  min: number;
  max: number;
  /** Where a drag has got to, and null once it is over. */
  onSlide: (kelvin: number | null) => void;
  onCommit: (kelvin: number) => void;
}) {
  const theme = useTheme();
  const value = kelvin ?? (min + max) / 2;
  const { drag, gesture, clamp, onLayout, keys } = useSlide({
    value,
    min,
    max,
    step: 50,
    by: 100,
    notch: 250,
    inset: WARMTH_THUMB / 2,
    enabled: true,
    onCommit,
  });
  useEffect(() => {
    onSlide(drag);
    return () => onSlide(null);
  }, [drag, onSlide]);
  const shown = Math.min(max, Math.max(min, drag ?? value));
  const known = drag !== null || kelvin !== null;
  const words = known ? `${Math.round(shown / 50) * 50} K` : 'Not known';
  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${name} color temperature`}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={shown}
        aria-valuetext={words}
        {...keys}
        {...slideAccess}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (actionName !== 'activate') onCommit(clamp(value + (actionName === 'increment' ? 250 : -250)));
        }}
        style={[styles.warmth, Platform.OS === 'web' && styles.focus]}
      >
        <View style={styles.warmthWords}>
          <Txt variant="detail" style={{ flex: 1 }}>Warm</Txt>
          <Txt variant="detail" color={known ? theme.text : undefined}>{words}</Txt>
          <Txt variant="detail" style={{ flex: 1, textAlign: 'right' }}>Cool</Txt>
        </View>
        <View style={styles.warmthTrack} onLayout={onLayout}>
          <Svg width="100%" height={WARMTH_TRACK}>
            <Defs>
              <LinearGradient id="warmth" x1="0" x2="1" y1="0" y2="0">
                {[0, 0.25, 0.5, 0.75, 1].map((part) => (
                  <Stop key={part} offset={part} stopColor={warmthColor(min + (max - min) * part)} />
                ))}
              </LinearGradient>
            </Defs>
            <Rect width="100%" height={WARMTH_TRACK} rx={WARMTH_TRACK / 2} fill="url(#warmth)" />
          </Svg>
          <View style={[StyleSheet.absoluteFill, { borderRadius: WARMTH_TRACK / 2, borderWidth: 1, borderColor: theme.muted }]} />
          {known && <View style={[styles.warmthThumb, { left: `${((shown - min) / (max - min)) * 100}%` }]} />}
        </View>
      </View>
    </GestureDetector>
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
        // With the keyboard up, a tap still lands on what it touches.
        keyboardShouldPersistTaps="handled"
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
          {!wide && <SettingsButton />}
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
  dot: { position: 'absolute', top: -3, right: -3, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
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
  choices: { flexDirection: 'row', borderRadius: RADIUS, padding: 4 },
  choice: { flex: 1, minHeight: 44, borderRadius: RADIUS - 4, alignItems: 'center', justifyContent: 'center' },
  warmth: { minHeight: 68, paddingTop: 10, paddingBottom: 12, gap: 10 },
  warmthWords: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // In from the edges by half the thumb, which hangs over the ends.
  warmthTrack: { height: WARMTH_TRACK, marginHorizontal: WARMTH_THUMB / 2 },
  warmthThumb: {
    position: 'absolute',
    top: (WARMTH_TRACK - WARMTH_THUMB) / 2,
    width: WARMTH_THUMB,
    height: WARMTH_THUMB,
    marginLeft: -WARMTH_THUMB / 2,
    borderRadius: WARMTH_THUMB / 2,
    borderWidth: 3,
    borderColor: lightInk,
    backgroundColor: lightPaper,
  },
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
