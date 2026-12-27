import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo, useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { silent, type Light } from '../../src/api';
import { switchFeedback, tapFeedback } from '../../src/haptics';
import { useHome } from '../../src/home';
import { pretty, RADIUS, useTheme, warmthColor } from '../../src/theme';
import { Columns, LevelRow, Screen, Toggle, Txt, WarmthRow } from '../../src/ui';

const SWITCH_WIDTH = 64;

// Lights on one automation, next to each other in the list.
function byAutomation(lights: Record<string, Light>): string[][] {
  const groups: Record<string, string[]> = {};
  for (const [name, { automation }] of Object.entries(lights)) (groups[automation] ??= []).push(name);
  return Object.values(groups);
}

/** Null for a light that has no temperature to set. */
function warmthRange({ min_color_temp_kelvin: min, max_color_temp_kelvin: max }: Light): { min: number; max: number } | null {
  return min != null && max != null && min < max ? { min, max } : null;
}

/** On or off, in the colour of the light it gives. */
function Bulb({ name, on, color, disabled, onPress }: { name: string; on: boolean; color?: string; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={`${pretty(name)} light`}
      accessibilityState={{ checked: on, disabled }}
      aria-checked={on}
      disabled={disabled}
      onPress={() => {
        switchFeedback(!on);
        onPress();
      }}
      style={({ pressed }) => [
        styles.bulb,
        { backgroundColor: on ? color ?? theme.accent : theme.track, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name={on ? 'bulb' : 'bulb-outline'} size={22} color={on ? theme.onAccent : theme.muted} />
    </Pressable>
  );
}

/** The lights one automation controls switch together, so each says which others go with it. */
function Auto({ name, light, group }: { name: string; light: Light; group: string[] }) {
  const { run } = useHome();
  const others = group.filter((other) => other !== name).map(pretty);
  const text = others.length ? `Auto, with ${others.join(' and ')}` : 'Auto';
  return (
    <View style={styles.auto}>
      <Txt style={{ flex: 1 }}>{text}</Txt>
      {silent(light.autolight_status) ? (
        <Txt variant="detail">Not answering</Txt>
      ) : (
        <View style={{ width: SWITCH_WIDTH }}>
          <Toggle
            label={`Automatic lighting, ${pretty(group.join(' and '))}`}
            value={light.autolight_status === 'on'}
            onChange={(next) =>
              run('automatic lighting', [{ kind: 'light', command: next ? 'enable_autolights' : 'disable_autolights', names: [group[0]] }], {
                kind: 'light',
                names: group,
                set: { autolight_status: next ? 'on' : 'off' },
              })
            }
          />
        </View>
      )}
    </View>
  );
}

/** One line that says how the light is, and opens into everything that can be set on it. */
function LightCard({
  name,
  light,
  group,
  open,
  onOpen,
}: {
  name: string;
  light: Light;
  /** Every light on the same automation, this one too. */
  group: string[];
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const theme = useTheme();
  const { run } = useHome();
  // The colour follows a drag of the warmth slider.
  const [sliding, setSliding] = useState<number | null>(null);

  const what = `the ${pretty(name).toLowerCase()} light`;
  const unread = silent(light.status);
  const on = light.status === 'on';
  // A light just switched on has no level until the next reading.
  const level = !on ? 0 : light.brightness == null ? null : Math.max(1, Math.round((light.brightness / 255) * 100));
  // Only while it is on: setting a temperature would switch it on.
  const range = on ? warmthRange(light) : null;
  const kelvin = light.color_temp_kelvin ?? null;
  const shown = range && (sliding ?? kelvin);
  const color = shown ? warmthColor(shown) : undefined;
  const power = !on ? 'Off' : level === null ? 'On' : `${level}%`;
  const words = unread ? 'Not answering' : [power, shown && `${Math.round(shown / 50) * 50} K`].filter(Boolean).join(' · ');

  const setPower = (next: boolean) =>
    run(what, [{ kind: 'light', command: next ? 'on' : 'off', names: [name] }], {
      kind: 'light',
      names: [name],
      set: { status: next ? 'on' : 'off' },
    });
  const setLevel = (next: number) => {
    if (next === 0) return setPower(false);
    const brightness = Math.round((next / 100) * 255);
    run(what, [{ kind: 'light', command: 'set', names: [name], params: { brightness } }], {
      kind: 'light',
      names: [name],
      set: { status: 'on', brightness },
    });
  };
  const setWarmth = (next: number) =>
    run(what, [{ kind: 'light', command: 'set_color_temp', names: [name], params: { kelvin: next } }], {
      kind: 'light',
      names: [name],
      set: { color_temp_kelvin: next },
    });

  return (
    <View style={[styles.card, { backgroundColor: open ? theme.card : 'transparent' }]}>
      <View style={styles.line}>
        <Bulb name={name} on={on} color={color} disabled={unread} onPress={() => setPower(!on)} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${pretty(name)}, ${words}`}
          accessibilityState={{ expanded: open }}
          aria-expanded={open}
          onPress={() => {
            tapFeedback();
            onOpen(!open);
          }}
          style={({ pressed }) => [styles.opener, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Txt numberOfLines={1} style={{ flex: 1 }} color={unread ? theme.muted : undefined}>{pretty(name)}</Txt>
          {/* Open, the sliders say it. */}
          {(!open || unread) && <Txt variant="detail" color={on ? theme.text : undefined}>{words}</Txt>}
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.muted} />
        </Pressable>
      </View>
      {open && (
        <View style={styles.inside}>
          {!unread && (
            <LevelRow
              name="Brightness"
              kind={`of ${what}`}
              level={level}
              active={on}
              fill="accent"
              glow={color}
              ground={theme.track}
              state={power}
              onCommit={setLevel}
            />
          )}
          {range && <WarmthRow name={pretty(name)} kelvin={kelvin} {...range} onSlide={setSliding} onCommit={setWarmth} />}
          <Auto name={name} light={light} group={group} />
        </View>
      )}
    </View>
  );
}

type PillProps = {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  disabled: boolean;
  onPress: () => void;
  /** For one that stays on or off, rather than doing something once. */
  on?: boolean;
  /** What it says beside the icon; one that does something once says nothing. */
  text?: string;
};

function Pill({ icon, label, disabled, onPress, on, text }: PillProps) {
  const theme = useTheme();
  const lasting = on !== undefined;
  return (
    <Pressable
      accessibilityRole={lasting ? 'switch' : 'button'}
      accessibilityLabel={label}
      accessibilityState={{ checked: on, disabled }}
      aria-checked={on}
      disabled={disabled}
      onPress={() => {
        if (lasting) switchFeedback(!on);
        else tapFeedback();
        onPress();
      }}
      style={({ pressed }) => [styles.pill, { borderColor: theme.border, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}
    >
      {/* Yellow behind the icon and not in it, which would be too faint on white. */}
      <View style={[styles.pillIcon, { backgroundColor: on ? theme.accent : 'transparent' }]}>
        <MaterialCommunityIcons name={icon} size={20} color={on ? theme.onAccent : lasting ? theme.muted : theme.text} />
      </View>
      {text && (
        <Txt color={on ? theme.text : theme.muted} maxFontSizeMultiplier={1.3} style={styles.pillText}>{text}</Txt>
      )}
    </Pressable>
  );
}

/** What acts on every light at once: three that stay on or off, and one that switches all of them off. */
function WholeHouse({ lights, automations }: { lights: Record<string, Light>; automations: string[][] }) {
  const { home, run } = useHome();
  const lit = Object.keys(lights).filter((name) => lights[name].status === 'on');

  const answering = automations.filter(([first]) => !silent(lights[first].autolight_status));
  const automatic = answering.filter(([first]) => lights[first].autolight_status === 'on');
  const allAuto = answering.length > 0 && automatic.length === answering.length;
  const autoText = !answering.length ? '–' : allAuto ? 'On' : automatic.length ? 'Some' : 'Off';
  const setAuto = (next: boolean) => {
    const wrong = answering.filter(([first]) => (lights[first].autolight_status === 'on') !== next);
    // One light stands for each automation, so none is sent its command twice.
    run('automatic lighting', [{ kind: 'light', command: next ? 'enable_autolights' : 'disable_autolights', names: wrong.map(([first]) => first) }], {
      kind: 'light',
      names: wrong.flat(),
      set: { autolight_status: next ? 'on' : 'off' },
    });
  };

  const { status: adaptive, sleep_status: sleep } = home?.adaptive_lighting?.house ?? {};
  // There is only one, so its commands name nothing.
  const setHouse = (what: string, command: string, set: Record<string, string>) =>
    run(what, [{ kind: 'adaptive_lighting', command, names: [] }], { kind: 'adaptive_lighting', names: ['house'], set });
  const word = (status: string) => (silent(status) ? '–' : status === 'on' ? 'On' : 'Off');

  return (
    <View style={styles.pills}>
      <Pill
        icon="lightbulb-auto"
        label={`Automatic lighting everywhere${autoText === 'Some' ? ', on in some rooms' : ''}`}
        on={allAuto}
        text={autoText}
        disabled={!answering.length}
        onPress={() => setAuto(!allAuto)}
      />
      {adaptive !== undefined && (
        <Pill
          icon="theme-light-dark"
          label="Adaptive Lighting"
          on={adaptive === 'on'}
          text={word(adaptive)}
          disabled={silent(adaptive)}
          onPress={() => {
            const next = adaptive === 'on' ? 'off' : 'on';
            setHouse('Adaptive Lighting', next, { status: next });
          }}
        />
      )}
      {sleep !== undefined && (
        <Pill
          icon="sleep"
          label="Sleep mode"
          on={sleep === 'on'}
          text={word(sleep)}
          disabled={silent(sleep)}
          onPress={() =>
            sleep === 'on'
              ? setHouse('sleep mode', 'disable_sleepmode', { sleep_status: 'off' })
              : setHouse('sleep mode', 'enable_sleepmode', { sleep_status: 'on' })
          }
        />
      )}
      <Pill
        icon="lightbulb-off-outline"
        label="Turn all lights off"
        disabled={!lit.length}
        onPress={() => run('the lights', [{ kind: 'light', command: 'off', names: lit }], { kind: 'light', names: lit, set: { status: 'off' } })}
      />
    </View>
  );
}

export default function Lights() {
  const { home } = useHome();
  const lights = home?.light ?? {};
  const entries = Object.entries(lights);
  const automations = useMemo(() => byAutomation(home?.light ?? {}), [home?.light]);
  const lit = entries.filter(([, light]) => light.status === 'on').map(([name]) => name);
  // One at a time, so the list stays short.
  const [opened, setOpened] = useState<string | null>(null);

  return (
    <Screen title="Lights" subtitle={lit.length ? `${lit.length} of ${entries.length} on` : 'All off'}>
      <WholeHouse lights={lights} automations={automations} />
      <Columns items={automations.flatMap((group) => group.map((name) => ({ name, group })))}>
        {(shown) => (
          <View style={{ gap: 4 }}>
            {shown.map(({ name, group }) => (
              <LightCard
                key={name}
                name={name}
                light={lights[name]}
                group={group}
                open={opened === name}
                onOpen={(open) => setOpened(open ? name : null)}
              />
            ))}
          </View>
        )}
      </Columns>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Out past the page's edge by its padding, so the bulbs line up with the title.
  card: { borderRadius: RADIUS, paddingHorizontal: 12, marginHorizontal: -12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bulb: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  opener: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10 },
  inside: { gap: 8, paddingBottom: 12 },
  auto: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  pill: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.5, borderRadius: 22, paddingHorizontal: 7 },
  pillIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontSize: 16, lineHeight: 20, marginRight: 7 },
});
