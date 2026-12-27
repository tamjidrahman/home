import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import { silent, type Light } from '../../src/api';
import { LIGHTS } from '../../src/config';
import { useHome } from '../../src/home';
import { pretty } from '../../src/theme';
import { Button, Divider, Group, LevelRow, Screen, SectionHeading, SilentRow, Toggle, Txt } from '../../src/ui';

// Rooms that share an automation switch together, so they are one row.
const AUTOMATIONS = Object.entries(
  Object.entries(LIGHTS).reduce<Record<string, string[]>>((groups, [name, { automation }]) => {
    (groups[automation] ??= []).push(name);
    return groups;
  }, {}),
);

function LightRow({ name, light }: { name: string; light: Light }) {
  const { run } = useHome();
  if (silent(light.status)) return <SilentRow name={pretty(name)} />;

  const { entity } = LIGHTS[name];
  const what = `the ${pretty(name).toLowerCase()} light`;
  const on = light.status === 'on';
  // A light just switched on has no level until the next reading.
  const level = !on ? 0 : light.brightness == null ? null : Math.max(1, Math.round((light.brightness / 255) * 100));

  const setPower = (next: boolean) =>
    run(what, [{ domain: 'light', service: next ? 'turn_on' : 'turn_off', data: { entity_id: entity } }], {
      kind: 'light',
      names: [name],
      set: { status: next ? 'on' : 'off' },
    });
  const setLevel = (next: number) => {
    if (next === 0) return setPower(false);
    const brightness = Math.round((next / 100) * 255);
    run(what, [{ domain: 'light', service: 'turn_on', data: { entity_id: entity, brightness } }], {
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
  const lit = entries.filter(([, light]) => light.status === 'on').map(([name]) => name);

  const allOff = () =>
    run('the lights', [{ domain: 'light', service: 'turn_off', data: { entity_id: lit.map((name) => LIGHTS[name].entity) } }], {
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
        {AUTOMATIONS.map(([automation, names], i) => {
          const auto = lights[names[0]]?.auto ?? 'unavailable';
          const label = pretty(names.join(' and '));
          return (
            <Fragment key={automation}>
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
                      run('automatic lighting', [{ domain: 'automation', service: next ? 'turn_on' : 'turn_off', data: { entity_id: automation } }], {
                        kind: 'light',
                        names,
                        set: { auto: next ? 'on' : 'off' },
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
