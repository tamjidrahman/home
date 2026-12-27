import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { musicGroups, musicTargets, searchMusic, type Found, type Pick, type Speaker } from './api';
import { tapFeedback } from './haptics';
import { useHome } from './home';
import { font, pretty, RADIUS, useTheme } from './theme';
import { IconButton, SectionHeading, Txt } from './ui';

// Lets a word be finished before it is looked up.
const TYPING_MS = 350;

const SECTIONS: { kind: keyof Found; title: string }[] = [
  { kind: 'tracks', title: 'Songs' },
  { kind: 'albums', title: 'Albums' },
  { kind: 'playlists', title: 'Playlists' },
];

export function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.box, { backgroundColor: theme.card, borderColor: focused ? theme.text : theme.card }]}>
      <Ionicons name="search" size={20} color={theme.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="Search Spotify"
        placeholderTextColor={theme.muted}
        accessibilityLabel="Search Spotify"
        autoCorrect={false}
        returnKeyType="search"
        maxLength={100}
        style={[styles.input, { color: theme.text }]}
      />
      {value !== '' && <IconButton icon="close" label="Clear search" onPress={() => onChange('')} />}
    </View>
  );
}

function PickRow({ pick, onPress }: { pick: Pick; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play ${pick.title}${pick.by && ` by ${pick.by}`}`}
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.track : 'transparent' }]}
    >
      {pick.picture ? (
        <Image source={{ uri: pick.picture }} style={styles.picture} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.picture, styles.noPicture, { backgroundColor: theme.card }]}>
          <Ionicons name="musical-notes-outline" size={22} color={theme.muted} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Txt numberOfLines={1}>{pick.title}</Txt>
        {pick.by !== '' && <Txt variant="detail" numberOfLines={1}>{pick.by}</Txt>}
      </View>
    </Pressable>
  );
}

/** What Spotify has for some words, and where to play it. */
export function MusicSearch({ query, speakers, onPicked }: { query: string; speakers: Record<string, Speaker>; onPicked: () => void }) {
  const theme = useTheme();
  const { run } = useHome();
  const [found, setFound] = useState<Found | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    setFailure(null);
    const timer = setTimeout(async () => {
      try {
        const next = await searchMusic(query);
        if (!stale) setFound(next);
      } catch (e) {
        if (!stale) setFailure((e as Error).message);
      }
    }, TYPING_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  // One group only: two that each start the same song would drift apart.
  const groups = musicGroups(speakers);
  const leader = groups.find((g) => g.leader === chosen)?.leader ?? musicTargets(speakers).leaders[0];
  const group = groups.find((g) => g.leader === leader);
  if (!group) return <Txt color={theme.muted}>No speaker is answering.</Txt>;

  const play = (pick: Pick, kind: keyof Found) => {
    run(
      'the music',
      [{ kind: 'speaker', command: 'play_spotify', names: [group.leader], params: { uri: pick.uri } }],
      {
        kind: 'speaker',
        names: group.names,
        // An album or playlist doesn't say which song comes first.
        set: { status: 'playing', ...(kind === 'tracks' && { media_title: pick.title, media_artist: pick.by }) },
      },
    );
    onPicked();
  };

  const shown = SECTIONS.filter(({ kind }) => found?.[kind].length);
  return (
    <View>
      {groups.length > 1 && (
        <View accessibilityRole="radiogroup" accessibilityLabel="Play on" style={styles.groups}>
          {groups.map(({ leader: name, names }) => {
            const picked = name === group.leader;
            return (
              <Pressable
                key={name}
                accessibilityRole="radio"
                accessibilityState={{ checked: picked }}
                aria-checked={picked}
                onPress={() => {
                  tapFeedback();
                  setChosen(name);
                }}
                style={[styles.group, { backgroundColor: picked ? theme.primary : theme.card }]}
              >
                <Txt color={picked ? theme.onPrimary : theme.muted} style={{ fontSize: 16 }}>
                  {pretty(name)}{names.length > 1 ? ` + ${names.length - 1}` : ''}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      )}
      {failure ? (
        <Txt color={theme.destructive} accessibilityRole="alert">{failure}</Txt>
      ) : !found ? (
        <ActivityIndicator color={theme.muted} style={{ marginTop: 40 }} />
      ) : !shown.length ? (
        <Txt color={theme.muted}>Nothing found.</Txt>
      ) : (
        shown.map(({ kind, title }) => (
          <View key={kind}>
            <SectionHeading title={title} />
            {found[kind].map((pick) => (
              <PickRow key={pick.uri} pick={pick} onPress={() => play(pick, kind)} />
            ))}
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // The box shows the focus, so the field in it draws no ring of its own.
  box: { minHeight: 52, borderRadius: RADIUS, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 4, marginBottom: 20 },
  input: { flex: 1, minHeight: 52, fontFamily: font.medium, fontSize: 18, ...(Platform.OS === 'web' && { outlineStyle: 'solid', outlineWidth: 0, minWidth: 0 }) },
  row: { minHeight: 64, borderRadius: RADIUS, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  picture: { width: 52, height: 52, borderRadius: 8 },
  noPicture: { alignItems: 'center', justifyContent: 'center' },
  groups: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  group: { minHeight: 44, borderRadius: RADIUS, paddingHorizontal: 16, justifyContent: 'center' },
});
