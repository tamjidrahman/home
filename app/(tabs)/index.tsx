import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { silent, type Light } from '../../src/api';
import { useHome } from '../../src/home';
import { pretty } from '../../src/theme';
import { Button, Columns, LevelRow, Screen, SilentRow, Toggle, Txt } from '../../src/ui';

// Wide enough for the iOS switch.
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
        <Txt variant="detail" accessibilityLabel={`${label}, not answering`}>–</Txt>
      ) : (
        <Toggle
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

export default function Lights() {
  const { home, run } = useHome();
  const lights = home?.light ?? {};
  const entries = Object.entries(lights);
  const automations = useMemo(() => byAutomation(home?.light ?? {}), [home?.light]);
  const lit = entries.filter(([, light]) => light.status === 'on').map(([name]) => name);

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
          <>
            <Txt variant="detail" style={styles.autoHeading}>Auto</Txt>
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
          </>
        )}
      </Columns>
      <View style={{ marginTop: 16 }}>
        <Button label="Turn all off" disabled={!lit.length} onPress={allOff} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  autoHeading: { width: AUTO_WIDTH, alignSelf: 'flex-end', textAlign: 'center', marginBottom: 6 },
  automation: { flexDirection: 'row', gap: 12 },
  auto: { width: AUTO_WIDTH, alignItems: 'center', justifyContent: 'center' },
});
