import { Ionicons } from '@expo/vector-icons';
import { Image, StyleSheet, View } from 'react-native';
import { musicTargets, silent, type Speaker } from '../../src/api';
import { SPEAKERS } from '../../src/config';
import { useHome } from '../../src/home';
import { pretty, RADIUS, useTheme } from '../../src/theme';
import { IconButton, LevelRow, Screen, SilentRow, Txt } from '../../src/ui';

function SpeakerRow({ name, speaker }: { name: string; speaker: Speaker }) {
  const { run } = useHome();
  if (silent(speaker.status)) return <SilentRow name={pretty(name)} />;

  const { muted } = speaker;
  const playing = speaker.status === 'playing';
  const level = speaker.volume ?? 0;
  const entity_id = SPEAKERS[name];
  const what = `the ${pretty(name).toLowerCase()} speaker`;
  const muteCall = (is_volume_muted: boolean) => ({
    domain: 'media_player',
    service: 'volume_mute',
    data: { entity_id, is_volume_muted },
  });

  const setVolume = (volume: number) =>
    run(
      what,
      [
        { domain: 'media_player', service: 'volume_set', data: { entity_id, volume_level: volume / 100 } },
        // Home Assistant keeps a muted speaker muted when its volume is set.
        ...(muted ? [muteCall(false)] : []),
      ],
      { kind: 'speaker', names: [name], set: { volume, muted: false } },
    );

  return (
    <LevelRow
      name={pretty(name)}
      kind={playing ? 'volume, playing' : 'volume'}
      level={level}
      active={playing}
      faded={muted}
      icon={playing ? 'musical-note' : undefined}
      state={muted ? 'Muted' : `${level}%`}
      onCommit={setVolume}
      trailing={
        <IconButton
          icon={muted ? 'volume-mute-outline' : 'volume-medium-outline'}
          label={`${muted ? 'Unmute' : 'Mute'} ${pretty(name)}`}
          onPress={() => run(what, [muteCall(!muted)], { kind: 'speaker', names: [name], set: { muted: !muted } })}
        />
      }
    />
  );
}

export default function Music() {
  const theme = useTheme();
  const { home, run } = useHome();
  const speakers = home?.speaker ?? {};
  const all = Object.values(speakers);
  const rooms = Object.keys(speakers).filter((name) => speakers[name].status === 'playing');
  const playing = rooms.length > 0;
  const current = all.find((s) => s.status === 'playing' && s.title) ?? all.find((s) => s.status === 'paused' && s.title);
  const { leaders, members } = musicTargets(speakers);
  const disabled = !leaders.length;

  const send = (service: string, status?: string) =>
    run(
      'the music',
      leaders.map((entity_id) => ({ domain: 'media_player', service, data: { entity_id } })),
      status ? { kind: 'speaker', names: members, set: { status } } : undefined,
    );

  const subtitle = playing
    ? `Playing in ${rooms.length === 1 ? `the ${pretty(rooms[0]).toLowerCase()}` : `${rooms.length} rooms`}`
    : current
      ? 'Paused'
      : undefined;

  return (
    <Screen title="Music" subtitle={subtitle}>
      <View style={styles.now}>
        {current?.artwork ? (
          <Image source={{ uri: current.artwork }} style={styles.art} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.art, styles.noArt, { backgroundColor: theme.card }]}>
            <Ionicons name="musical-notes-outline" size={28} color={theme.muted} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Txt variant="heading" numberOfLines={2}>{current?.title ?? (playing ? 'Untitled' : 'Nothing playing')}</Txt>
          {current?.artist && <Txt variant="detail" numberOfLines={1} style={{ marginTop: 2 }}>{current.artist}</Txt>}
        </View>
      </View>
      <View style={styles.transport}>
        <IconButton icon="play-skip-back" label="Previous song" size={26} disabled={disabled} onPress={() => send('media_previous_track')} />
        <IconButton
          look="primary"
          icon={playing ? 'pause' : 'play'}
          label={playing ? 'Pause' : 'Play'}
          size={28}
          disabled={disabled}
          onPress={() => (playing ? send('media_pause', 'paused') : send('media_play', 'playing'))}
        />
        <IconButton icon="play-skip-forward" label="Next song" size={26} disabled={disabled} onPress={() => send('media_next_track')} />
      </View>
      <View style={{ gap: 8 }}>
        {Object.entries(speakers).map(([name, speaker]) => (
          <SpeakerRow key={name} name={name} speaker={speaker} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  now: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  art: { width: 96, height: 96, borderRadius: RADIUS },
  noArt: { alignItems: 'center', justifyContent: 'center' },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, marginVertical: 24 },
});
