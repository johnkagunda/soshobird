import {
  View, Text, TextInput, FlatList,
  ActivityIndicator, Pressable,
  NativeSyntheticEvent, NativeScrollEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useState, useRef } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { router } from 'expo-router';
import PostListItem from '@/components/PostListItem';
import { hideTabBar, showTabBar } from '@/components/AnimatedTabBar';
import { useTheme } from '@/providers/ThemeProvider';

async function searchPosts(query: string) {
  if (!query.trim()) return [];
  const { data, error } = await supabase
    .from('posts')
    .select('*, user:profiles(id, full_name, username, avatar_url)')
    .or(`title.ilike.%${query}%,content.ilike.%${query}%`)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  return data ?? [];
}

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const lastY = useRef(0);
  const tabVisible = useRef(true);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const diff = y - lastY.current;
    if (diff > 10 && tabVisible.current) { tabVisible.current = false; hideTabBar(); }
    else if (diff < -10 && !tabVisible.current) { tabVisible.current = true; showTabBar(); }
    lastY.current = y;
  };

  const { data: posts = [], isFetching } = useQuery({
    queryKey: ['search-posts', query],
    queryFn: () => searchPosts(query),
    enabled: query.trim().length > 0,
    staleTime: 10_000,
  });

  const hasQuery = query.trim().length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Search bar */}
      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: 8,
        paddingHorizontal: 12, paddingTop: insets.top + 12,
        paddingBottom: 8, backgroundColor: colors.bg2,
        borderBottomWidth: 1, borderBottomColor: colors.border,
      }}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <View style={{
          flex: 1, flexDirection: 'row', alignItems: 'center',
          backgroundColor: colors.card,
          borderBottomWidth: 1, borderBottomColor: colors.border,
          paddingHorizontal: 12, paddingVertical: 10, gap: 8,
        }}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search stories…"
            placeholderTextColor={colors.muted}
            autoFocus
            style={{ flex: 1, color: colors.text, fontSize: 15 }}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Results */}
      {!hasQuery ? (
        <View style={{ alignItems: 'center', marginTop: 64, gap: 12 }}>
          <Ionicons name="search-outline" size={52} color={colors.border} />
          <Text style={{ color: colors.muted, fontSize: 15 }}>Search for stories</Text>
        </View>
      ) : isFetching ? (
        <ActivityIndicator color="#f5c518" style={{ marginTop: 40 }} />
      ) : posts.length === 0 ? (
        <View style={{ alignItems: 'center', marginTop: 60 }}>
          <Text style={{ color: colors.muted, fontSize: 15 }}>No stories found for "{query}"</Text>
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingBottom: 100, backgroundColor: colors.bg }}
          renderItem={({ item, index }) => (
            <PostListItem post={item} isLastInGroup={index === posts.length - 1} />
          )}
        />
      )}
    </View>
  );
}
