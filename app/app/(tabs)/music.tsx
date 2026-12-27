import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { artworkUrl, musicTargets, silent, type Command, type Speaker } from '../../src/api';
import { useHome } from '../../src/home';
import { MusicSearch, SearchBox } from '../../src/MusicSearch';
import { pretty, RADIUS, useTheme } from '../../src/theme';
import { Columns, IconButton, LevelRow, Screen, SilentRow, Txt } from '../../src/ui';

function SpeakerRow({ name, speaker }: { name: string; speaker: Speaker }) {
  const { run } = useHome();
  if (silent(speaker.status)) return <SilentRow name={pretty(name)} />;

  const muted = speaker.is_muted === true;
  const playing = speaker.status === 'playing';
  const level = speaker.volume ?? 0;
  const what = `the ${pretty(name).toLowerCase()} speaker`;
  const muting = (mute: boolean): Command => ({ kind: 'speaker', command: mute ? 'volume_mute' : 'volume_unmute', names: [name] });

  const setVolume = (volume: number) =>
    run(
      what,
      [
        { kind: 'speaker', command: 'volume_set', names: [name], params: { volume } },
        // Home Assistant keeps a muted speaker muted when its volume is set.
        ...(muted ? [muting(false)] : []),
      ],
      { kind: 'speaker', names: [name], set: { volume, is_muted: false } },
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
          onPress={() => run(what, [muting(!muted)], { kind: 'speaker', names: [name], set: { is_muted: !muted } })}
        />
      }
    />
  );
}

export default function Music() {
  const theme = useTheme();
  const { home, run } = useHome();
  const [query, setQuery] = useState('');
  const speakers = home?.speaker ?? {};
  const all = Object.values(speakers);
  const playing = all.some((s) => s.status === 'playing');
  const current = all.find((s) => s.status === 'playing' && s.media_title) ?? all.find((s) => s.status === 'paused' && s.media_title);
  const { leaders, members } = musicTargets(speakers);
  const disabled = !leaders.length;

  const send = (command: string, status?: string) =>
    run(
      'the music',
      // One request each, so one group's failure does not stop the others.
      leaders.map((leader): Command => ({ kind: 'speaker', command, names: [leader] })),
      status ? { kind: 'speaker', names: members, set: { status } } : undefined,
    );

  return (
    <Screen title="Music">
      <SearchBox value={query} onChange={setQuery} />
      {query.trim() ? (
        <MusicSearch query={query.trim()} speakers={speakers} onPicked={() => setQuery('')} />
      ) : (
        <>
          <View style={styles.now}>
            {current?.artwork ? (
              <Image source={{ uri: artworkUrl(current.artwork) }} style={styles.art} accessibilityIgnoresInvertColors />
            ) : (
              <View style={[styles.art, styles.noArt, { backgroundColor: theme.card }]}>
                <Ionicons name="musical-notes-outline" size={56} color={theme.muted} />
              </View>
            )}
            <View style={styles.words}>
              <Txt variant="heading" numberOfLines={2} style={styles.centered}>{current?.media_title ?? (playing ? 'Untitled' : 'Nothing playing')}</Txt>
              {current?.media_artist && <Txt variant="detail" numberOfLines={1} style={[styles.centered, { marginTop: 2 }]}>{current.media_artist}</Txt>}
            </View>
          </View>
          <View style={styles.transport}>
            <IconButton icon="play-skip-back" label="Previous song" size={26} disabled={disabled} onPress={() => send('previous')} />
            <IconButton
              look="primary"
              icon={playing ? 'pause' : 'play'}
              label={playing ? 'Pause' : 'Play'}
              size={28}
              disabled={disabled}
              onPress={() => (playing ? send('pause', 'paused') : send('play', 'playing'))}
            />
            <IconButton icon="play-skip-forward" label="Next song" size={26} disabled={disabled} onPress={() => send('next')} />
          </View>
          <Columns items={Object.entries(speakers)}>
            {(shown) => (
              <View style={{ gap: 8 }}>
                {shown.map(([name, speaker]) => (
                  <SpeakerRow key={name} name={name} speaker={speaker} />
                ))}
              </View>
            )}
          </Columns>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  now: { alignItems: 'center', gap: 20, marginTop: 8 },
  art: { width: 240, height: 240, borderRadius: RADIUS },
  words: { width: '100%', maxWidth: 480 },
  centered: { textAlign: 'center' },
  noArt: { alignItems: 'center', justifyContent: 'center' },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, marginVertical: 24 },
});
