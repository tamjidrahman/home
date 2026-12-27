import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { silent, type Command, type Vacuum as VacuumState } from './api';
import { useHome } from './home';
import { pretty, RADIUS, useTheme } from './theme';
import { Button, SectionHeading, SilentRow, tapFeedback, Txt } from './ui';

export function Vacuum({ name, vacuum }: { name: string; vacuum: VacuumState }) {
  const theme = useTheme();
  const { run } = useHome();
  const [picked, setPicked] = useState<string[]>([]);
  const { status, rooms, can_pause, can_return } = vacuum;

  if (silent(status)) {
    return (
      <>
        <SectionHeading title="Vacuum" />
        <SilentRow name="Vacuum" />
      </>
    );
  }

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
    <>
      <SectionHeading
        title="Vacuum"
        detail={failed ? 'Needs help' : status === 'returning' ? 'Heading home' : pretty(status)}
        detailColor={failed ? theme.destructive : undefined}
      />
      {idle && rooms.length > 0 && (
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
                  setPicked((prev) => (selected ? prev.filter((other) => other !== room) : [...prev, room]));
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
      <View style={styles.actions}>
        {actions.map((action) => (
          <View key={action.label} style={{ flex: 1 }}>
            <Button {...action} />
          </View>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  rooms: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  room: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: RADIUS, paddingHorizontal: 14 },
  actions: { flexDirection: 'row', gap: 12 },
});
