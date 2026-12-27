import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { searchMusic, type Found, type Group, type Pick } from './api';
import { tapFeedback } from './haptics';
import { useHome } from './home';
import { font, RADIUS, useTheme } from './theme';
import { Button, IconButton, SectionHeading, Txt } from './ui';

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

type Added = 'sending' | 'added';

/** Tapped, it plays now. The button beside it opens the ways to queue it. */
function PickRow({
  pick,
  added,
  onPlay,
  onQueue,
}: {
  pick: Pick;
  added?: Added;
  onPlay: () => void;
  /** Missing when there is no queue to join. */
  onQueue?: (enqueue: 'next' | 'add') => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const queue = (enqueue: 'next' | 'add') => {
    setOpen(false);
    onQueue?.(enqueue);
  };
  return (
    <View>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Play ${pick.title}${pick.by && ` by ${pick.by}`}`}
          onPress={() => {
            tapFeedback();
            onPlay();
          }}
          style={({ pressed }) => [styles.pick, { opacity: pressed ? 0.6 : 1 }]}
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
            {(added === 'added' || pick.by !== '') && (
              <Txt variant="detail" numberOfLines={1} accessibilityLiveRegion="polite">{added === 'added' ? 'Added to the queue' : pick.by}</Txt>
            )}
          </View>
        </Pressable>
        {onQueue && (
          <IconButton
            icon={open ? 'close' : added === 'added' ? 'checkmark' : 'add'}
            label={open ? 'Close' : `Queue ${pick.title}`}
            size={24}
            disabled={added === 'sending'}
            onPress={() => setOpen(!open)}
          />
        )}
      </View>
      {open && (
        <View style={styles.ways}>
          <View style={{ flex: 1 }}><Button label="Play next" onPress={() => queue('next')} /></View>
          <View style={{ flex: 1 }}><Button label="Add to queue" onPress={() => queue('add')} /></View>
        </View>
      )}
    </View>
  );
}

/** What Spotify has for some words, to play or queue on one group of speakers. */
export function MusicSearch({
  query,
  group,
  queueing,
  onPicked,
}: {
  query: string;
  group: Group;
  /** Whether the group is playing from its queue, so that there is one to join. */
  queueing: boolean;
  onPicked: () => void;
}) {
  const theme = useTheme();
  const { run } = useHome();
  const [found, setFound] = useState<Found | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, Added>>({});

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

  // What was added went to another group's queue.
  useEffect(() => setAdded({}), [group.leader]);

  const send = (pick: Pick, enqueue: 'replace' | 'next' | 'add', set?: Record<string, string>) =>
    run(
      'the music',
      [{ kind: 'speaker', command: 'play_spotify', names: [group.leader], params: { uri: pick.uri, enqueue } }],
      set && { kind: 'speaker', names: group.names, set },
    );

  const play = (pick: Pick, kind: keyof Found) => {
    // An album or playlist doesn't say which song comes first.
    send(pick, 'replace', { status: 'playing', ...(kind === 'tracks' && { media_title: pick.title, media_artist: pick.by }) });
    onPicked();
  };

  const queue = async (pick: Pick, enqueue: 'next' | 'add') => {
    setAdded((all) => ({ ...all, [pick.uri]: 'sending' }));
    const worked = await send(pick, enqueue);
    setAdded(({ [pick.uri]: _, ...rest }) => (worked ? { ...rest, [pick.uri]: 'added' } : rest));
  };

  if (failure) return <Txt color={theme.destructive} accessibilityRole="alert">{failure}</Txt>;
  if (!found) return <ActivityIndicator color={theme.muted} style={{ marginTop: 40 }} />;
  const shown = SECTIONS.filter(({ kind }) => found[kind].length);
  if (!shown.length) return <Txt color={theme.muted}>Nothing found.</Txt>;
  return (
    <View style={{ marginTop: -32 }}>
      {shown.map(({ kind, title }) => (
        <View key={kind}>
          <SectionHeading title={title} />
          {found[kind].map((pick) => (
            <PickRow
              key={pick.uri}
              pick={pick}
              added={added[pick.uri]}
              onPlay={() => play(pick, kind)}
              onQueue={queueing ? (enqueue) => queue(pick, enqueue) : undefined}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // The box shows the focus, so the field in it draws no ring of its own.
  box: { minHeight: 52, borderRadius: RADIUS, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 4, marginBottom: 20 },
  input: { flex: 1, minHeight: 52, fontFamily: font.medium, fontSize: 18, ...(Platform.OS === 'web' && { outlineStyle: 'solid', outlineWidth: 0, minWidth: 0 }) },
  row: { flexDirection: 'row', alignItems: 'center', marginRight: -10 },
  pick: { flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  ways: { flexDirection: 'row', gap: 8, paddingTop: 4, paddingBottom: 12 },
  picture: { width: 52, height: 52, borderRadius: 8 },
  noPicture: { alignItems: 'center', justifyContent: 'center' },
});
