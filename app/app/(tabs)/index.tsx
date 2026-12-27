import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { silent, type Light } from '../../src/api';
import { useHome } from '../../src/home';
import { pretty } from '../../src/theme';
import { Button, Columns, Disclosure, LevelRow, Screen, SilentRow, Toggle, Txt, WarmthRow } from '../../src/ui';

const AUTO_WIDTH = 64;

// Rooms that share an automation switch together, so they share one toggle.
function byAutomation(lights: Record<string, Light>): string[][] {
  const groups: Record<string, string[]> = {};
  for (const [name, { automation }] of Object.entries(lights)) (groups[automation] ??= []).push(name);
  return Object.values(groups);
}

function LightRow({ name, light }: { name: string; light: Light }) {
  const { run } = useHome();
  if (silent(light.status)) return <SilentRow name={pretty(name)} />;

  const what = `the ${pretty(name).toLowerCase()} light`;
  const on = light.status === 'on';
  // A light just switched on has no level until the next reading.
  const level = !on ? 0 : light.brightness == null ? null : Math.max(1, Math.round((light.brightness / 255) * 100));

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

  return (
    <LevelRow
      name={pretty(name)}
      kind="light"
      level={level}
      active={on}
      fill="accent"
      state={!on ? 'Off' : level === null ? 'On' : `${level}%`}
      onToggle={() => setPower(!on)}
      onCommit={setLevel}
    />
  );
}

/** Sits beside every light its automation controls. */
function AutoToggle({ names, status }: { names: string[]; status: string }) {
  const { run } = useHome();
  const label = `Automatic lighting, ${pretty(names.join(' and '))}`;
  return (
    <View style={styles.auto}>
      {silent(status) ? (
        <Txt variant="detail" accessibilityLabel={`${label}, not answering`} style={styles.unread}>–</Txt>
      ) : (
        <Toggle
          text="Auto"
          label={label}
          value={status === 'on'}
          onChange={(next) =>
            run('automatic lighting', [{ kind: 'light', command: next ? 'enable_autolights' : 'disable_autolights', names: [names[0]] }], {
              kind: 'light',
              names,
              set: { autolight_status: next ? 'on' : 'off' },
            })
          }
        />
      )}
    </View>
  );
}

/** For the whole house, and not the same thing as a room's Auto button. */
function AdaptiveLighting({ status }: { status: string }) {
  const { run } = useHome();
  return (
    <View style={styles.adaptive}>
      <View style={{ flex: 1 }}>
        <Txt>Adaptive Lighting</Txt>
        <Txt variant="detail">For the whole house. Separate from the Auto button beside each light.</Txt>
      </View>
      {silent(status) ? (
        <Txt variant="detail">Not answering</Txt>
      ) : (
        <View style={{ width: AUTO_WIDTH }}>
          <Toggle
            label="Adaptive Lighting"
            value={status === 'on'}
            onChange={(next) =>
              // There is only one, so the command names nothing.
              run('Adaptive Lighting', [{ kind: 'adaptive_lighting', command: next ? 'on' : 'off', names: [] }], {
                kind: 'adaptive_lighting',
                names: ['house'],
                set: { status: next ? 'on' : 'off' },
              })
            }
          />
        </View>
      )}
    </View>
  );
}

/** Null for a light that has no temperature to set. */
function warmthRange({ min_color_temp_kelvin: min, max_color_temp_kelvin: max }: Light): { min: number; max: number } | null {
  return min != null && max != null && min < max ? { min, max } : null;
}

/** Only for lights that are on: setting a temperature would switch the others on. */
function Warmth({ lights }: { lights: [string, Light][] }) {
  const { home, run } = useHome();
  const lit = lights.filter(([, light]) => light.status === 'on');
  const adapting = home?.adaptive_lighting?.house?.status === 'on';
  return (
    <Disclosure title="Color temperature">
      <Txt variant="detail" style={styles.warmthHint}>
        {lit.length ? 'Lower is warmer, higher is cooler. Only lights that are on are listed.' : 'Turn a light on to set its color temperature.'}
        {adapting && ' Adaptive Lighting is on; you can change that above.'}
      </Txt>
      <Columns items={lit}>
        {(shown) => (
          <View style={{ gap: 8 }}>
            {shown.map(([name, light]) => (
              <WarmthRow
                key={name}
                name={pretty(name)}
                kelvin={light.color_temp_kelvin ?? null}
                {...warmthRange(light)!}
                onCommit={(kelvin) =>
                  run(`the ${pretty(name).toLowerCase()} light`, [{ kind: 'light', command: 'set_color_temp', names: [name], params: { kelvin } }], {
                    kind: 'light',
                    names: [name],
                    set: { color_temp_kelvin: kelvin },
                  })
                }
              />
            ))}
          </View>
        )}
      </Columns>
    </Disclosure>
  );
}

export default function Lights() {
  const { home, run } = useHome();
  const lights = home?.light ?? {};
  const entries = Object.entries(lights);
  const automations = useMemo(() => byAutomation(home?.light ?? {}), [home?.light]);
  const lit = entries.filter(([, light]) => light.status === 'on').map(([name]) => name);
  const adaptive = home?.adaptive_lighting?.house?.status;
  const warmable = entries.filter(([, light]) => warmthRange(light));

  const allOff = () =>
    run('the lights', [{ kind: 'light', command: 'off', names: lit }], {
      kind: 'light',
      names: lit,
      set: { status: 'off' },
    });

  return (
    <Screen title="Lights" subtitle={lit.length ? `${lit.length} of ${entries.length} on` : 'All off'}>
      <Columns items={automations} rows={(names) => names.length}>
        {(shown) => (
          <View style={{ gap: 8 }}>
            {shown.map((names) => (
              <View key={names[0]} style={styles.automation}>
                <View style={{ flex: 1, gap: 8 }}>
                  {names.map((name) => (
                    <LightRow key={name} name={name} light={lights[name]} />
                  ))}
                </View>
                <AutoToggle names={names} status={lights[names[0]].autolight_status} />
              </View>
            ))}
          </View>
        )}
      </Columns>
      <View style={{ marginTop: 16 }}>
        <Button label="Turn all off" disabled={!lit.length} onPress={allOff} />
      </View>
      {adaptive !== undefined && <AdaptiveLighting status={adaptive} />}
      {warmable.length > 0 && <Warmth lights={warmable} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  automation: { flexDirection: 'row', gap: 8 },
  auto: { width: AUTO_WIDTH, justifyContent: 'center' },
  adaptive: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 24 },
  warmthHint: { marginBottom: 12 },
  unread: { textAlign: 'center' },
});
