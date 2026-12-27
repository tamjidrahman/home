import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { fetchFloorPlan, silent, type Command, type FloorPlan as FloorPlanState, type Vacuum as VacuumState } from './api';
import { FloorPlan } from './FloorPlan';
import { tapFeedback } from './haptics';
import { useHome } from './home';
import { pretty, RADIUS, useTheme, useWide } from './theme';
import { Button, SilentRow, Txt } from './ui';

export function vacuumWords(status: string): string {
  if (silent(status)) return 'Not answering';
  if (status === 'error') return 'Needs help';
  return status === 'returning' ? 'Heading home' : pretty(status);
}

const MAP_RETRY_MS = 5000;

/** The last plan stays up while a newer one loads, or if that one can't be read. */
function useFloorPlan(name: string, drawn: string | null | undefined): FloorPlanState | undefined {
  const [plan, setPlan] = useState<FloorPlanState>();

  useEffect(() => {
    if (!drawn) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const next = await fetchFloorPlan(name);
        if (!stopped) setPlan(next);
      } catch {
        if (!stopped) timer = setTimeout(load, MAP_RETRY_MS);
      }
    };
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [name, drawn]);

  return drawn ? plan : undefined;
}

export function Vacuum({ name, vacuum }: { name: string; vacuum: VacuumState }) {
  const theme = useTheme();
  const wide = useWide();
  const { run } = useHome();
  const [picked, setPicked] = useState<string[]>([]);
  const { status, rooms, can_pause, can_return, map_drawn } = vacuum;
  const plan = useFloorPlan(name, map_drawn);

  if (silent(status)) return <SilentRow name="Vacuum" />;

  const cleaning = status === 'cleaning';
  const paused = status === 'paused';
  const failed = status === 'error';
  const idle = !cleaning && !paused && !failed && status !== 'returning';

  const send = (command: string, next: string, params?: Command['params']) =>
    run('the vacuum', [{ kind: 'vacuum', command, names: [name], params }], {
      kind: 'vacuum',
      names: [name],
      set: { status: next },
    });
  const start = () => send('start', 'cleaning');
  const cleanRooms = () => {
    send('clean_room', 'cleaning', { rooms: picked });
    setPicked([]);
  };

  const toggle = (room: string) =>
    setPicked((prev) => (prev.includes(room) ? prev.filter((other) => other !== room) : [...prev, room]));

  const pause = can_pause && { label: 'Pause', onPress: () => send('pause', 'paused') };
  const home = can_return && { label: 'Send home', onPress: () => send('return_home', 'returning') };
  const stop = { label: 'Stop', onPress: () => send('stop', 'idle') };
  const actions: { label: string; onPress: () => void; primary?: boolean }[] = idle
    ? [
        picked.length
          ? { label: `Clean ${picked.length} ${picked.length === 1 ? 'room' : 'rooms'}`, onPress: cleanRooms, primary: true }
          : { label: 'Clean everywhere', onPress: start, primary: true },
      ]
    : paused
      ? [home || stop, { label: 'Resume', onPress: start, primary: true }]
      : cleaning
        ? [pause || stop, ...(home ? [home] : [])]
        : failed
          ? home ? [home] : []
          : [stop];

  return (
    <View style={wide && plan && styles.beside}>
      {plan && (
        <View style={wide ? { flex: 1 } : { marginBottom: 12 }}>
          <FloorPlan plan={plan} rooms={idle ? rooms : []} picked={idle ? picked : []} working={cleaning} onPick={toggle} />
        </View>
      )}
      {!plan && idle && rooms.length > 0 && (
        <View style={styles.rooms}>
          {rooms.map((room) => {
            const selected = picked.includes(room);
            return (
              <Pressable
                key={room}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  tapFeedback();
                  toggle(room);
                }}
                style={[
                  styles.room,
                  { borderColor: selected ? theme.text : theme.border, backgroundColor: selected ? theme.text : 'transparent' },
                ]}
              >
                <Txt color={selected ? theme.bg : theme.text} style={{ fontSize: 15 }}>{pretty(room)}</Txt>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={wide && plan && { width: 260 }}>
        {plan && idle && <Txt variant="detail" style={styles.hint}>Pick a room to clean only that one</Txt>}
        <View style={styles.actions}>
          {actions.map((action) => (
            <View key={action.label} style={{ flex: 1 }}>
              <Button {...action} />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rooms: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  room: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: RADIUS, paddingHorizontal: 14 },
  actions: { flexDirection: 'row', gap: 12 },
  hint: { textAlign: 'center', marginBottom: 20 },
  beside: { flexDirection: 'row', alignItems: 'center', gap: 32 },
});
