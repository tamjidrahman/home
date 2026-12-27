import { Ionicons } from '@expo/vector-icons';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import { silent, type Door } from '../../src/api';
import { Climate } from '../../src/Climate';
import { useHome, useWarning } from '../../src/home';
import { pretty, useTheme } from '../../src/theme';
import { Divider, Group, Screen, SectionHeading, Txt, type IconName } from '../../src/ui';
import { Vacuum } from '../../src/Vacuum';

function DoorRow({ name, door: { state, lock_status: lock }, fresh }: { name: string; door: Door; fresh: boolean }) {
  const theme = useTheme();
  const unread = silent(state) || (lock !== undefined && silent(lock));
  const atRisk = state === 'open' || (lock !== undefined && !silent(lock) && lock !== 'locked');
  // A closed padlock only for a reading that is current.
  const icon: IconName =
    unread || !fresh
      ? 'help-circle-outline'
      : lock !== undefined
        ? lock === 'locked' ? 'lock-closed-outline' : 'lock-open-outline'
        : state === 'open' ? 'exit-outline' : 'checkmark-circle-outline';
  const words = [
    silent(state) ? 'Not answering' : pretty(state),
    lock !== undefined && (silent(lock) ? 'lock not answering' : lock),
  ].filter(Boolean).join(', ');

  return (
    <View accessible style={styles.door}>
      <Ionicons name={icon} size={22} color={atRisk ? theme.link : theme.muted} />
      <Txt style={{ flex: 1 }}>{pretty(name)}</Txt>
      <Txt variant="detail" color={atRisk ? theme.text : undefined}>{words}</Txt>
    </View>
  );
}

export default function House() {
  const { home, fresh } = useHome();
  const warning = useWarning();
  const doors = Object.entries(home?.door ?? {});
  const open = doors.filter(([, door]) => door.state === 'open').map(([name]) => name);
  const unread = doors.some(([, { state, lock_status: lock }]) => silent(state) || (lock !== undefined && silent(lock)));
  const subtitle =
    warning ??
    (open.length === 1
      ? `${pretty(open[0])} is open`
      : open.length
        ? `${open.length} doors open`
        : unread ? "A door isn't answering" : 'Doors closed');

  return (
    <Screen title="House" subtitle={subtitle}>
      {Object.entries(home?.thermostat ?? {}).map(([name, state]) => (
        <Climate key={name} name={name} state={state} />
      ))}
      <SectionHeading title="Doors" />
      <Group>
        {doors.map(([name, door], i) => (
          <Fragment key={name}>
            {i > 0 && <Divider />}
            <DoorRow name={name} door={door} fresh={fresh} />
          </Fragment>
        ))}
      </Group>
      {Object.entries(home?.vacuum ?? {}).map(([name, vacuum]) => (
        <Vacuum key={name} name={name} vacuum={vacuum} />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  door: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
});
