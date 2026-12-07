/**
 * HomeScreen — Top Stories carousel + 2-column grid feed.
 */
import {
  ActivityIndicator, ScrollView, Pressable, Text, View,
  NativeSyntheticEvent, NativeScrollEvent, StyleSheet,
  RefreshControl,
} from 'react-native';
import PostListItem from '@/components/PostListItem';
import TopStoriesCarousel from '@/components/TopStoriesCarousel';
import { useQuery } from '@tanstack/react-query';
import { fetchPosts } from '@/services/posts';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hideTabBar, showTabBar } from '@/components/AnimatedTabBar';
import { useTheme } from '@/providers/ThemeProvider';

const SCROLL_THRESHOLD = 10;

export default function HomeScreen() {
  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['posts'],
    queryFn: fetchPosts,
  });

  const insets = useSafeAreaInsets();
  const lastScrollY = useRef(0);
  const isTabBarVisible = useRef(true);
  const { isDark, toggle: toggleTheme, colors } = useTheme();

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const currentY = e.nativeEvent.contentOffset.y;
    const diff = currentY - lastScrollY.current;
    if (diff > SCROLL_THRESHOLD && isTabBarVisible.current) {
      isTabBarVisible.current = false;
      hideTabBar();
    } else if (diff < -SCROLL_THRESHOLD && !isTabBarVisible.current) {
      isTabBarVisible.current = true;
      showTabBar();
    }
    lastScrollY.current = currentY;
  };

  const posts = data ?? [];
  const rows: any[][] = [];
  for (let i = 0; i < posts.length; i += 2) {
    rows.push(posts.slice(i, i + 2));
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Header */}
      <View style={[
        styles.header,
        { paddingTop: insets.top + 12, backgroundColor: colors.bg2, borderBottomColor: colors.border },
      ]}>
        <Text style={styles.logo}>
          <Text style={{ color: colors.accent }}>Kagunda</Text>
          <Text style={{ color: colors.text }}>Flash</Text>
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable
            onPress={toggleTheme}
            hitSlop={10}
            style={{ padding: 5, backgroundColor: isDark ? '#1e1e1e' : '#f3f4f6' }}
          >
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={20}
              color={isDark ? colors.accent : '#374151'}
            />
          </Pressable>
          <Pressable
            onPress={() => router.push('/(protected)/(tabs)/(home)/search')}
            hitSlop={10}
            style={{ padding: 4 }}
          >
            <Ionicons name="search-outline" size={22} color={colors.text2} />
          </Pressable>
        </View>
      </View>

      {isLoading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={{ color: '#ef4444', textAlign: 'center', marginTop: 40 }}>
          {(error as Error).message}
        </Text>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingBottom: 100 }}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.accent} />
          }
        >
          {/* Top Stories Carousel — top 3 by view count */}
          <TopStoriesCarousel />

          {/* Latest section label */}
          <View style={[styles.sectionLabel, { borderBottomColor: colors.border, marginTop: 8 }]}>
            <Text style={[styles.sectionText, { color: colors.muted }]}>LATEST STORIES</Text>
          </View>

          {/* 2-column grid */}
          {rows.map((row, ri) => (
            <View key={ri} style={styles.gridRow}>
              {row.map((post) => (
                <View key={post.id} style={styles.gridCell}>
                  <PostListItem post={post} variant="card" />
                </View>
              ))}
              {row.length === 1 && <View style={styles.gridCell} />}
            </View>
          ))}

          {posts.length === 0 && (
            <View style={{ alignItems: 'center', marginTop: 60, gap: 10 }}>
              <Ionicons name="newspaper-outline" size={52} color={colors.border} />
              <Text style={{ color: colors.muted, fontSize: 15 }}>No stories yet.</Text>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  logo: { fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  sectionLabel: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 8,
    borderBottomWidth: 1,
  },
  sectionText: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  gridRow: { flexDirection: 'row', paddingHorizontal: 10, gap: 10, marginTop: 10 },
  gridCell: { flex: 1 },
});
