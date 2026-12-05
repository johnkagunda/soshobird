/**
 * Explore — browse stories by topic, most-read first.
 */
import {
  View, Text, FlatList, Pressable, ActivityIndicator,
  RefreshControl, NativeSyntheticEvent, NativeScrollEvent, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hideTabBar, showTabBar } from '@/components/AnimatedTabBar';
import SupabaseImage from '@/components/SupabaseImage';

const TOPICS = ['All', 'News', 'Politics', 'Sports', 'Technology', 'Entertainment', 'Business', 'Health', 'Science', 'Lifestyle', 'Opinion'];

async function fetchByTopic(topic: string) {
  let q = supabase
    .from('posts')
    .select('*, user:profiles(id, full_name, username, avatar_url)')
    .is('parent_id', null)
    .order('likes_count', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(40);
  if (topic !== 'All') q = q.eq('topic', topic);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export default function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const [activeTopic, setActiveTopic] = useState('All');
  const lastY = useRef(0);
  const tabVisible = useRef(true);

  const { data: posts = [], isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['explore', activeTopic],
    queryFn: () => fetchByTopic(activeTopic),
  });

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const diff = y - lastY.current;
    if (diff > 10 && tabVisible.current) { tabVisible.current = false; hideTabBar(); }
    else if (diff < -10 && !tabVisible.current) { tabVisible.current = true; showTabBar(); }
    lastY.current = y;
  };

  const renderItem = ({ item }: { item: any }) => {
    const hasCover = Array.isArray(item.images) && item.images.length > 0;
    return (
      <Pressable style={styles.storyCard} onPress={() => router.push(`/posts/${item.id}`)}>
        {hasCover && (
          <SupabaseImage
            bucket="media"
            path={item.images[0]}
            style={styles.storyCover}
            transform={{ width: 400, height: 220 }}
          />
        )}
        <View style={styles.storyBody}>
          {item.topic ? (
            <Text style={styles.storyTopic}>{item.topic.toUpperCase()}</Text>
          ) : null}
          {item.title ? (
            <Text style={styles.storyTitle} numberOfLines={2}>{item.title}</Text>
          ) : null}
          <Text style={styles.storyExcerpt} numberOfLines={2}>{item.content}</Text>
          <View style={styles.storyMeta}>
            <Text style={styles.storyAuthor}>{item.user?.full_name ?? 'Author'}</Text>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#0f0f0f' }}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Explore</Text>
      </View>

      {/* Topic filter chips — fixed height, horizontal scroll */}
      <View style={{ height: 56, backgroundColor: '#0f0f0f', borderBottomWidth: 1, borderBottomColor: '#1a1a1a' }}>
        <FlatList
          data={TOPICS}
          horizontal
          keyExtractor={t => t}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          renderItem={({ item }) => (
            <Pressable
              style={[styles.chip, activeTopic === item && styles.chipActive]}
              onPress={() => setActiveTopic(item)}
            >
              <Text style={[styles.chipText, activeTopic === item && styles.chipTextActive]}>
                {item}
              </Text>
            </Pressable>
          )}
        />
      </View>

      {/* Stories list */}
      {isLoading ? (
        <ActivityIndicator color="#f97316" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#f97316" />}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', marginTop: 60, gap: 10 }}>
              <Ionicons name="newspaper-outline" size={52} color="#2a2a2a" />
              <Text style={{ color: '#6b7280', fontSize: 15 }}>No stories in this topic yet.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 10, backgroundColor: '#0f0f0f', borderBottomWidth: 1, borderBottomColor: '#1a1a1a' },
  headerTitle: { color: '#fff', fontSize: 22, fontWeight: '900' },
  chips: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  chip: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipActive: { backgroundColor: '#f97316', borderColor: '#f97316' },
  chipText: { color: '#9ca3af', fontSize: 13, fontWeight: '600', lineHeight: 16 },
  chipTextActive: { color: '#fff', fontWeight: '800' },
  storyCard: { backgroundColor: '#0f0f0f', borderBottomWidth: 1, borderBottomColor: '#1a1a1a', marginBottom: 0 },
  storyCover: { width: '100%', height: 180 },
  storyBody: { padding: 14, gap: 4 },
  storyTopic: { color: '#f97316', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  storyTitle: { color: '#fff', fontSize: 18, fontWeight: '900', lineHeight: 24, letterSpacing: -0.3 },
  storyExcerpt: { color: '#6b7280', fontSize: 13, lineHeight: 19 },
  storyMeta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  storyAuthor: { color: '#4b5563', fontSize: 12, fontWeight: '600' },
  storyDot: { color: '#374151' },
  storyCount: { color: '#6b7280', fontSize: 12 },
});
