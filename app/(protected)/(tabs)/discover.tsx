/**
 * Explore — browse stories by topic, most-read first.
 */
import {
  View, Text, FlatList, Pressable, ActivityIndicator,
  RefreshControl, NativeSyntheticEvent, NativeScrollEvent, StyleSheet, ScrollView,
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
      <Pressable style={[styles.storyCard, { borderBottomColor: '#1a1a1a' }]} onPress={() => router.push(`/posts/${item.id}`)}>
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

  // Build rows of 2 for grid
  const gridRows: any[][] = [];
  for (let i = 0; i < posts.length; i += 2) {
    gridRows.push(posts.slice(i, i + 2));
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#0f0f0f' }}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>Explore</Text>
      </View>

      {/* Topic filter chips — flat underline style, horizontal scroll */}
      <View style={{ height: 42, backgroundColor: '#0f0f0f', borderBottomWidth: 1, borderBottomColor: '#1a1a1a' }}>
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
        <ActivityIndicator color="#f5c518" style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingHorizontal: 10, paddingTop: 10, paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#f5c518" />}
        >
          {gridRows.length === 0 && (
            <View style={{ alignItems: 'center', marginTop: 60, gap: 10 }}>
              <Ionicons name="newspaper-outline" size={52} color="#2a2a2a" />
              <Text style={{ color: '#6b7280', fontSize: 15 }}>No stories in this topic yet.</Text>
            </View>
          )}
          {gridRows.map((row, ri) => (
            <View key={ri} style={{ flexDirection: 'row', gap: 10, marginBottom: 0 }}>
              {row.map((item: any) => {
                const hasCover = Array.isArray(item.images) && item.images.length > 0;
                return (
                  <Pressable
                    key={item.id}
                    style={styles.gridCard}
                    onPress={() => router.push(`/posts/${item.id}`)}
                  >
                    {hasCover ? (
                      <SupabaseImage bucket="media" path={item.images[0]} style={styles.gridCover} transform={{ width: 400, height: 240 }} />
                    ) : (
                      <View style={[styles.gridCover, { backgroundColor: '#1a1a1a' }]} />
                    )}
                    <View style={styles.gridBody}>
                      {item.topic ? <Text style={styles.storyTopic}>{item.topic.toUpperCase()}</Text> : null}
                      <Text style={styles.storyTitle} numberOfLines={3}>{item.title ?? item.content}</Text>
                      <Text style={styles.storyAuthor}>{item.user?.full_name ?? 'Author'}</Text>
                    </View>
                  </Pressable>
                );
              })}
              {row.length === 1 && <View style={{ flex: 1 }} />}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 10, backgroundColor: '#0f0f0f', borderBottomWidth: 1, borderBottomColor: '#1a1a1a' },
  headerTitle: { color: '#fff', fontSize: 22, fontWeight: '900' },
  chips: { paddingHorizontal: 8, paddingVertical: 0, gap: 0 },
  chip: {
    height: 42,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    marginRight: 2,
  },
  chipActive: { borderBottomColor: '#f5c518' },
  chipText: { color: '#6b7280', fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#f5c518', fontWeight: '800' },
  storyCard: { backgroundColor: '#0f0f0f', borderBottomWidth: 1, borderBottomColor: '#1a1a1a', marginBottom: 0 },
  storyCover: { width: '100%', height: 180 },
  storyBody: { padding: 14, gap: 4 },
  storyTopic: { color: '#f5c518', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  storyTitle: { color: '#fff', fontSize: 18, fontWeight: '900', lineHeight: 24, letterSpacing: -0.3 },
  storyExcerpt: { color: '#6b7280', fontSize: 13, lineHeight: 19 },
  storyMeta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  storyAuthor: { color: '#4b5563', fontSize: 12, fontWeight: '600' },
  storyDot: { color: '#374151' },
  storyCount: { color: '#6b7280', fontSize: 12 },
  gridCard: {
    flex: 1,
    overflow: 'hidden',
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1e1e1e',
  },
  gridCover: { width: '100%', height: 130 },
  gridBody: { padding: 10, gap: 4 },
});
