/**
 * Explore — browse stories by topic, most-read first.
 * Fully theme-aware (dark/light mode).
 */
import {
  View, Text, FlatList, Pressable, ActivityIndicator,
  RefreshControl, NativeSyntheticEvent, NativeScrollEvent, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hideTabBar, showTabBar } from '@/components/AnimatedTabBar';
import SupabaseImage from '@/components/SupabaseImage';
import { useTheme } from '@/providers/ThemeProvider';

const TOPICS = ['All', 'News', 'Politics', 'Sports', 'Technology', 'Entertainment', 'Business', 'Health', 'Science', 'Lifestyle', 'Opinion'];

async function fetchByTopic(topic: string) {
  let q = supabase
    .from('posts')
    .select('*, user:profiles(id, full_name, username, avatar_url)')
    .is('parent_id', null)
    .order('views_count', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(40);
  if (topic !== 'All') q = q.eq('topic', topic);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export default function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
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

  // Build 2-col grid rows
  const gridRows: any[][] = [];
  for (let i = 0; i < posts.length; i += 2) {
    gridRows.push(posts.slice(i, i + 2));
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Header */}
      <View style={{
        paddingHorizontal: 16, paddingBottom: 10,
        paddingTop: insets.top + 12,
        backgroundColor: colors.bg2,
        borderBottomWidth: 1, borderBottomColor: colors.border,
      }}>
        <Text style={{ color: colors.text, fontSize: 22, fontWeight: '900' }}>Explore</Text>
      </View>

      {/* Topic chips — flat underline style, horizontally scrollable */}
      <View style={{ height: 42, backgroundColor: colors.bg2, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <FlatList
          data={TOPICS}
          horizontal
          keyExtractor={t => t}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 8 }}
          renderItem={({ item }) => (
            <Pressable
              style={{
                height: 42, paddingHorizontal: 14,
                justifyContent: 'center',
                borderBottomWidth: 2,
                borderBottomColor: activeTopic === item ? '#f5c518' : 'transparent',
                marginRight: 2,
              }}
              onPress={() => setActiveTopic(item)}
            >
              <Text style={{
                color: activeTopic === item ? '#f5c518' : colors.muted,
                fontSize: 13,
                fontWeight: activeTopic === item ? '800' : '600',
              }}>
                {item}
              </Text>
            </Pressable>
          )}
        />
      </View>

      {/* Grid */}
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
              <Ionicons name="newspaper-outline" size={52} color={colors.border} />
              <Text style={{ color: colors.muted, fontSize: 15 }}>No stories in this topic yet.</Text>
            </View>
          )}
          {gridRows.map((row, ri) => (
            <View key={ri} style={{ flexDirection: 'row', gap: 10, marginBottom: 0 }}>
              {row.map((item: any) => {
                const hasCover = Array.isArray(item.images) && item.images.length > 0;
                return (
                  <Pressable
                    key={item.id}
                    style={{
                      flex: 1,
                      overflow: 'hidden',
                      marginBottom: 10,
                      backgroundColor: colors.card,
                      borderBottomWidth: 1,
                      borderBottomColor: colors.border,
                    }}
                    onPress={() => router.push(`/posts/${item.id}`)}
                  >
                    {hasCover ? (
                      <SupabaseImage bucket="media" path={item.images[0]} style={{ width: '100%', height: 130 }} transform={{ width: 400, height: 240 }} />
                    ) : (
                      <View style={{ width: '100%', height: 130, backgroundColor: colors.bg2 }} />
                    )}
                    <View style={{ padding: 10, gap: 4 }}>
                      {item.topic ? (
                        <Text style={{ color: '#f5c518', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 }}>{item.topic.toUpperCase()}</Text>
                      ) : null}
                      <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800', lineHeight: 18 }} numberOfLines={3}>
                        {item.title ?? item.content}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 10 }}>{item.user?.full_name ?? 'Author'}</Text>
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
