import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { artworkUrl, likelyGroup, musicGroups, silent, type Command, type Group, type Speaker } from '../../src/api';
import { MusicAsk } from '../../src/MusicAsk';
import { tapFeedback } from '../../src/haptics';
import { useHome } from '../../src/home';
import { MusicSearch, SearchBox } from '../../src/MusicSearch';
import { pretty, RADIUS, useTheme, useWide } from '../../src/theme';
import { IconButton, LevelRow, Screen, SilentRow, Txt } from '../../src/ui';
import { UpNext } from '../../src/UpNext';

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

/** Which speakers the whole page is about, where some play apart from others. */
function GroupPicker({ groups, picked, speakers, onPick }: { groups: Group[]; picked: Group; speakers: Record<string, Speaker>; onPick: (leader: string) => void }) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Speakers to control" style={styles.groups}>
      {groups.map(({ leader, names }) => {
        const on = leader === picked.leader;
        const color = on ? theme.onPrimary : theme.muted;
        return (
          <Pressable
            key={leader}
            accessibilityRole="radio"
            accessibilityLabel={names.map(pretty).join(', ')}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            onPress={() => {
              tapFeedback();
              onPick(leader);
            }}
            style={({ pressed }) => [styles.group, { backgroundColor: on ? theme.primary : theme.card, opacity: pressed ? 0.7 : 1 }]}
          >
            {speakers[leader].status === 'playing' && <Ionicons name="musical-note" size={14} color={color} />}
            <Txt color={color} style={{ fontSize: 16 }}>{pretty(leader)}{names.length > 1 ? ` + ${names.length - 1}` : ''}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

function NowPlaying({ group, speaker }: { group: Group; speaker: Speaker }) {
  const theme = useTheme();
  const { run } = useHome();
  const playing = speaker.status === 'playing';
  const on = playing || speaker.status === 'paused';
  const send = (command: string, set?: Record<string, string | boolean>, params?: Command['params']) =>
    run('the music', [{ kind: 'speaker', command, names: [group.leader], params }], set && { kind: 'speaker', names: group.names, set });
  const shuffle = speaker.shuffle === true;

  return (
    <View style={[styles.now, { backgroundColor: theme.card }]}>
      <View style={styles.song}>
        {on && speaker.artwork ? (
          <Image source={{ uri: artworkUrl(speaker.artwork) }} style={styles.art} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.art, styles.noArt, { backgroundColor: theme.track }]}>
            <Ionicons name="musical-notes-outline" size={36} color={theme.muted} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Txt variant="heading" numberOfLines={2}>{(on && speaker.media_title) || (playing ? 'Untitled' : 'Nothing playing')}</Txt>
          {on && speaker.media_artist && <Txt variant="detail" numberOfLines={1} style={{ marginTop: 2 }}>{speaker.media_artist}</Txt>}
        </View>
      </View>
      <View style={styles.transport}>
        <IconButton icon="play-skip-back" label="Previous song" size={26} onPress={() => send('previous')} />
        <IconButton
          look="primary"
          icon={playing ? 'pause' : 'play'}
          label={playing ? 'Pause' : 'Play'}
          size={28}
          onPress={() => (playing ? send('pause', { status: 'paused' }) : send('play', { status: 'playing' }))}
        />
        <IconButton icon="play-skip-forward" label="Next song" size={26} onPress={() => send('next')} />
        {/* It is the queue that is shuffled. */}
        {speaker.queue_position != null && (
          <View style={styles.shuffle}>
            <IconButton icon="shuffle" label="Shuffle" size={24} on={shuffle} onPress={() => send('shuffle_set', { shuffle: !shuffle }, { shuffle: String(!shuffle) })} />
          </View>
        )}
      </View>
    </View>
  );
}

export default function Music() {
  const theme = useTheme();
  const wide = useWide();
  const { home } = useHome();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  const speakers = home?.speaker ?? {};
  const groups = musicGroups(speakers);
  const group = groups.find(({ leader }) => leader === chosen) ?? likelyGroup(speakers);
  const leading = group && speakers[group.leader];
  const words = query.trim();

  const volumes = (
    <View style={{ gap: 8 }}>
      {Object.entries(speakers).map(([name, speaker]) => (
        <SpeakerRow key={name} name={name} speaker={speaker} />
      ))}
    </View>
  );

  return (
    <Screen title="Music">
      <SearchBox value={query} onChange={setQuery} />
      {group && groups.length > 1 && <GroupPicker groups={groups} picked={group} speakers={speakers} onPick={setChosen} />}
      {!group || !leading ? (
        <View style={{ gap: 20 }}>
          <Txt color={theme.muted}>No speaker is answering.</Txt>
          {volumes}
        </View>
      ) : words ? (
        <MusicSearch query={words} group={group} queueing={leading.queue_position != null} onPicked={() => setQuery('')} />
      ) : (
        <>
          <MusicAsk key={group.leader} group={group} onChanged={() => setAsked((n) => n + 1)} />
          <View style={wide ? styles.wide : undefined}>
            <View style={[{ gap: 20 }, wide && { flex: 1 }]}>
              <NowPlaying group={group} speaker={leading} />
              {volumes}
            </View>
            <View style={wide ? { flex: 1, marginTop: -32 } : undefined}>
              {/* Read anew after asking: a queue of the same length may hold other songs. */}
              <UpNext key={`${group.leader} ${asked}`} group={group} speaker={leading} />
            </View>
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  group: { minHeight: 44, borderRadius: RADIUS, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  wide: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  now: { borderRadius: RADIUS, padding: 12, gap: 12 },
  song: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  art: { width: 96, height: 96, borderRadius: 10 },
  noArt: { alignItems: 'center', justifyContent: 'center' },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 },
  shuffle: { position: 'absolute', right: 4 },
});
