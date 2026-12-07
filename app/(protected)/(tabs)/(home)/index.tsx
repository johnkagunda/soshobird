/**
 * HomeScreen — newspaper-style feed.
 * First post = full-width hero (image left, big title right on wide / stacked on narrow).
 * Remaining posts = 2-column grid of cards.
 */
import {
  ActivityIndicator, ScrollView, Pressable, Text, View,
  NativeSyntheticEvent, NativeScrollEvent, StyleSheet,
  RefreshControl, useWindowDimensions,
} from 'react-native';
import PostListItem from '@/components/PostListItem';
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
  const { width } = useWindowDimensions();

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
  const hero = posts[0] ?? null;
  const rest = posts.slice(1);

  // Build rows of 2 for the grid
  const rows: any[][] = [];
  for (let i = 0; i < rest.length; i += 2) {
    rows.push(rest.slice(i, i + 2));
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Header */}
      <View style={[
        styles.header,
        {
          paddingTop: insets.top + 12,
          backgroundColor: colors.bg2,
          borderBottomColor: colors.border,
        },
      ]}>
        <Text style={styles.logo}>
          <Text style={{ color: colors.accent }}>Kagunda</Text>
          <Text style={{ color: colors.text }}>Flash</Text>
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable
            onPress={toggleTheme}
            hitSlop={10}
            style={{
              padding: 5, borderRadius: 20,
              backgroundColor: isDark ? '#1e1e1e' : '#f3f4f6',
            }}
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
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={colors.accent}
            />
          }
        >
          {/* Section label */}
          {hero && (
            <View style={[styles.sectionLabel, { borderBottomColor: colors.accent }]}>
              <View style={[styles.sectionDot, { backgroundColor: colors.accent }]} />
              <Text style={[styles.sectionText, { color: colors.accent }]}>TOP STORIES</Text>
            </View>
          )}

          {/* Hero post */}
          {hero && <PostListItem post={hero} variant="hero" />}

          {/* Grid section label */}
          {rows.length > 0 && (
            <View style={[styles.sectionLabel, { borderBottomColor: colors.border, marginTop: 8 }]}>
              <Text style={[styles.sectionText, { color: colors.text2 }]}>LATEST STORIES</Text>
            </View>
          )}

          {/* 2-column grid */}
          {rows.map((row, ri) => (
            <View key={ri} style={styles.gridRow}>
              {row.map((post) => (
                <View key={post.id} style={styles.gridCell}>
                  <PostListItem post={post} variant="card" />
                </View>
              ))}
              {/* Fill empty slot if odd */}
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
  logo: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  sectionLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 2,
    marginHorizontal: 10,
    marginTop: 4,
  },
  sectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sectionText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  gridRow: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    gap: 10,
  },
  gridCell: {
    flex: 1,
  },
});
