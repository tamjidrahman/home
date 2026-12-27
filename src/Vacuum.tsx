import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { silent, type Vacuum as VacuumState } from './api';
import { VACUUM } from './config';
import { useHome } from './home';
import { pretty, RADIUS, useTheme } from './theme';
import { Button, SectionHeading, SilentRow, tapFeedback, Txt } from './ui';

export function Vacuum({ name, vacuum }: { name: string; vacuum: VacuumState }) {
  const theme = useTheme();
  const { run } = useHome();
  const [picked, setPicked] = useState<number[]>([]);
  const { status, rooms, canPause, canReturn } = vacuum;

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

  const send = (service: string, next: string) =>
    run('the vacuum', [{ domain: 'vacuum', service, data: { entity_id: VACUUM } }], {
      kind: 'vacuum',
      names: [name],
      set: { status: next },
    });
  const start = () => send('start', 'cleaning');
  const cleanRooms = () => {
    run('the vacuum', [{ domain: 'dreame_vacuum', service: 'vacuum_clean_segment', data: { entity_id: VACUUM, segments: picked } }], {
      kind: 'vacuum',
      names: [name],
      set: { status: 'cleaning' },
    });
    setPicked([]);
  };

  const pause = canPause && { label: 'Pause', onPress: () => send('pause', 'paused') };
  const home = canReturn && { label: 'Send home', onPress: () => send('return_to_base', 'returning') };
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
            const selected = picked.includes(room.id);
            return (
              <Pressable
                key={room.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  tapFeedback();
                  setPicked((prev) => (selected ? prev.filter((id) => id !== room.id) : [...prev, room.id]));
                }}
                style={[
                  styles.room,
                  { borderColor: selected ? theme.text : theme.border, backgroundColor: selected ? theme.text : 'transparent' },
                ]}
              >
                <Txt color={selected ? theme.bg : theme.text} style={{ fontSize: 15 }}>{pretty(room.name)}</Txt>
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
