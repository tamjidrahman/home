import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import type { FloorPlan as Plan, Point } from './api';
import { tapFeedback } from './haptics';
import { GUTTER, pretty, useTheme, useWide } from './theme';
import { TITLE_BAR } from './TitleBar';
import { Txt } from './ui';

// The gap between rooms stands in for a wall.
const WALL = 4;
const CORNER = 7;
const ROBOT = 16;
const HALO = 36;
const DOCK = 24;
const LABEL_WIDTH = 64;
const LABEL_HEIGHT = 44;
// What the screen needs around the plan for its title, button and tabs.
const CHROME = 260;
// The button is beside the plan there, and the tabs are at the side.
const WIDE_CHROME = 150;
const MIN_HEIGHT = 260;

/** The outline with its corners rounded, less where a wall is too short for it. */
function rounded(outline: Point[], scale: number): string {
  const points = outline.map(([x, y]) => [x * scale, y * scale]);
  const toward = ([x0, y0]: number[], [x1, y1]: number[]) => {
    const length = Math.hypot(x1 - x0, y1 - y0) || 1;
    const part = Math.min(CORNER, length / 2) / length;
    return `${(x0 + (x1 - x0) * part).toFixed(1)} ${(y0 + (y1 - y0) * part).toFixed(1)}`;
  };
  const corners = points.map((point, i) => {
    const before = points[(i + points.length - 1) % points.length];
    const after = points[(i + 1) % points.length];
    return `${i ? 'L' : 'M'}${toward(point, before)}Q${point[0].toFixed(1)} ${point[1].toFixed(1)} ${toward(point, after)}`;
  });
  return `${corners.join('')}Z`;
}

/** Yellow is kept for the vacuum, so it is the first thing seen. */
function Robot({ at: [x, y], working }: { at: Point; working: boolean }) {
  const theme = useTheme();
  const left = useSharedValue(x);
  const top = useSharedValue(y);
  const breath = useSharedValue(0);

  useEffect(() => {
    left.value = withTiming(x, { duration: 900 });
    top.value = withTiming(y, { duration: 900 });
  }, [left, top, x, y]);
  useEffect(() => {
    breath.value = working ? withRepeat(withTiming(1, { duration: 1400 }), -1, true) : withTiming(0);
  }, [breath, working]);

  const place = useAnimatedStyle(() => ({ transform: [{ translateX: left.value - HALO / 2 }, { translateY: top.value - HALO / 2 }] }));
  const halo = useAnimatedStyle(() => ({ opacity: 0.4 + breath.value * 0.2, transform: [{ scale: 0.8 + breath.value * 0.2 }] }));

  return (
    <Animated.View pointerEvents="none" style={[styles.robot, place]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.halo, { backgroundColor: theme.accent }, halo]} />
      <View style={[styles.body, { backgroundColor: theme.accent, borderColor: theme.onAccent }]} />
    </Animated.View>
  );
}

export function FloorPlan({
  plan,
  rooms,
  picked,
  working,
  onPick,
}: {
  plan: Plan;
  /** The rooms that can be picked; none while the vacuum is busy. */
  rooms: string[];
  picked: string[];
  working: boolean;
  onPick: (room: string) => void;
}) {
  const theme = useTheme();
  const window = useWindowDimensions();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const [available, setAvailable] = useState(window.width - GUTTER * 2);
  const scale = Math.min(available / plan.width, Math.max(MIN_HEIGHT, window.height - TITLE_BAR - insets.top - insets.bottom - (wide ? WIDE_CHROME : CHROME)) / plan.height);
  const width = plan.width * scale;
  const height = plan.height * scale;
  // A clean of the whole house names no rooms.
  const some = working && plan.rooms.some((room) => room.in_job);

  const pick = (room: string) => {
    tapFeedback();
    onPick(room);
  };

  return (
    <View onLayout={(e) => setAvailable(e.nativeEvent.layout.width)}>
      <View style={{ width, height, alignSelf: 'center' }}>
        <Svg width={width} height={height}>
          {plan.rooms.map(({ name, outline, in_job }) => (
            <Path
              key={name}
              d={rounded(outline, scale)}
              fill={picked.includes(name) ? theme.text : some && !in_job ? theme.card : theme.track}
              stroke={theme.bg}
              strokeWidth={WALL}
              strokeLinejoin="round"
              onPress={rooms.includes(name) ? () => pick(name) : undefined}
            />
          ))}
        </Svg>
        {plan.dock && (
          <View
            pointerEvents="none"
            style={[styles.dock, { left: plan.dock[0] * scale - DOCK / 2, top: plan.dock[1] * scale - DOCK / 2, borderColor: theme.muted }]}
          />
        )}
        {plan.rooms.map(({ name, label, in_job }) => {
          const selected = picked.includes(name);
          const open = rooms.includes(name);
          // Never too narrow for "Bathroom", whatever the room.
          const room = Math.max(LABEL_WIDTH, label.width * scale - WALL * 2);
          return (
            <Pressable
              key={name}
              accessibilityRole={open ? 'checkbox' : 'text'}
              accessibilityLabel={pretty(name)}
              accessibilityState={open ? { checked: selected } : undefined}
              disabled={!open}
              onPress={() => pick(name)}
              style={[styles.label, { width: room, left: label.x * scale - room / 2, top: label.y * scale - LABEL_HEIGHT / 2 }]}
            >
              <Txt
                variant="detail"
                numberOfLines={2}
                color={selected ? theme.bg : some && !in_job ? theme.muted : theme.text}
                style={styles.labelText}
              >
                {pretty(name)}
              </Txt>
            </Pressable>
          );
        })}
        {plan.vacuum && <Robot at={[plan.vacuum[0] * scale, plan.vacuum[1] * scale]} working={working} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { position: 'absolute', height: LABEL_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  labelText: { fontSize: 13, lineHeight: 16, textAlign: 'center' },
  dock: { position: 'absolute', width: DOCK, height: DOCK, borderRadius: 6, borderWidth: 1.5 },
  robot: { position: 'absolute', left: 0, top: 0, width: HALO, height: HALO, alignItems: 'center', justifyContent: 'center' },
  halo: { borderRadius: HALO / 2 },
  body: { width: ROBOT, height: ROBOT, borderRadius: ROBOT / 2, borderWidth: 2 },
});
