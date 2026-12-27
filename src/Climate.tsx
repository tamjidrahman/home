import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { silent, type Thermostat } from './api';
import { useHome } from './home';
import { font, useTheme } from './theme';
import { IconButton, SilentRow, Txt } from './ui';

const MIN = 60;
const MAX = 85;
// How far apart a Nest keeps the two ends of a heat-and-cool range.
const MIN_GAP = 3;
// Lets several taps go out as one command.
const SETTLE_MS = 700;

function doing({ mode, action }: Thermostat): string {
  if (mode === 'off') return 'off';
  return action === 'heating' || action === 'cooling' ? action : 'holding';
}

function Stepper({
  label,
  value,
  min = MIN,
  max = MAX,
  onSet,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onSet: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const shown = Math.round(draft ?? value);
  const step = (by: number) => {
    const next = Math.min(max, Math.max(min, shown + by));
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setDraft(null);
      onSet(next);
    }, SETTLE_MS);
  };

  return (
    <View style={styles.stepper}>
      <IconButton look="tile" icon="remove" size={24} label={`${label}, one degree cooler`} disabled={shown <= min} onPress={() => step(-1)} />
      <Txt style={styles.setpoint} maxFontSizeMultiplier={1.2} accessibilityLabel={`${label} ${shown} degrees`}>{shown}°</Txt>
      <IconButton look="tile" icon="add" size={24} label={`${label}, one degree warmer`} disabled={shown >= max} onPress={() => step(1)} />
    </View>
  );
}

export function Climate({ name, state }: { name: string; state: Thermostat }) {
  const theme = useTheme();
  const { run } = useHome();
  const { target_temperature: target, target_temperature_low: low, target_temperature_high: high, mode, action, temperature } = state;
  if (silent(mode)) return <SilentRow name="Thermostat" />;

  const set = (command: string, params: Record<string, number>, change: Record<string, number>) =>
    run('the thermostat', [{ kind: 'thermostat', command, names: [name], params }], {
      kind: 'thermostat',
      names: [name],
      set: change,
    });
  // Home Assistant takes a range only as a pair.
  const setRange = (nextLow: number, nextHigh: number) =>
    set('set_range', { low: nextLow, high: nextHigh }, { target_temperature_low: nextLow, target_temperature_high: nextHigh });

  const range = mode === 'heat_cool' && low != null && high != null;
  const working = action === 'heating' || action === 'cooling';

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.line}>
        <View>
          <Txt style={styles.inside} maxFontSizeMultiplier={1.2}>{temperature == null ? '–' : `${Math.round(temperature)}°`}</Txt>
          <Txt variant="detail">
            Inside, <Txt variant="detail" color={working ? theme.link : undefined}>{doing(state)}</Txt>
          </Txt>
        </View>
        {!range && target != null && (
          <Stepper label="Set to" value={target} onSet={(next) => set('set', { temperature: next }, { target_temperature: next })} />
        )}
      </View>
      {range && (
        <>
          <View style={styles.line}>
            <Txt>Heat to</Txt>
            <Stepper label="Heat to" value={low} max={high - MIN_GAP} onSet={(next) => setRange(next, high)} />
          </View>
          <View style={styles.line}>
            <Txt>Cool to</Txt>
            <Stepper label="Cool to" value={high} min={low + MIN_GAP} onSet={(next) => setRange(low, next)} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inside: { fontFamily: font.semibold, fontSize: 56, lineHeight: 60, letterSpacing: -2 },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  setpoint: { fontFamily: font.semibold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6, minWidth: 72, textAlign: 'center' },
});
