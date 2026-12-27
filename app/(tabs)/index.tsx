import { Fragment, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { silent, type Light } from '../../src/api';
import { useHome } from '../../src/home';
import { pretty } from '../../src/theme';
import { Button, Divider, Group, LevelRow, Screen, SectionHeading, SilentRow, Toggle, Txt } from '../../src/ui';

// Rooms that share an automation switch together, so they are one row.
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
      <View style={{ gap: 8 }}>
        {entries.map(([name, light]) => (
          <LightRow key={name} name={name} light={light} />
        ))}
      </View>
      <View style={{ marginTop: 16 }}>
        <Button label="Turn all off" disabled={!lit.length} onPress={allOff} />
      </View>

      <SectionHeading title="Automatic lighting" />
      <Group>
        {automations.map((names, i) => {
          const auto = lights[names[0]].autolight_status;
          const label = pretty(names.join(' and '));
          return (
            <Fragment key={names[0]}>
              {i > 0 && <Divider />}
              <View style={styles.auto}>
                <Txt style={{ flex: 1 }}>{label}</Txt>
                {silent(auto) ? (
                  <Txt variant="detail">Not answering</Txt>
                ) : (
                  <Toggle
                    label={`Automatic lighting, ${label}`}
                    value={auto === 'on'}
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
            </Fragment>
          );
        })}
      </Group>
    </Screen>
  );
}

const styles = StyleSheet.create({
  auto: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
