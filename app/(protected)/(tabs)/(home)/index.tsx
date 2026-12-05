import {
  ActivityIndicator, FlatList, Pressable, Text, View,
  NativeSyntheticEvent, NativeScrollEvent, StyleSheet,
} from 'react-native';
import PostListItem from '@/components/PostListItem';
import { useQuery } from '@tanstack/react-query';
import { fetchPosts } from '@/services/posts';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hideTabBar, showTabBar } from '@/components/AnimatedTabBar';

const SCROLL_THRESHOLD = 10;

export default function HomeScreen() {
  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['posts'],
    queryFn: fetchPosts,
  });

  const insets = useSafeAreaInsets();
  const lastScrollY = useRef(0);
  const isTabBarVisible = useRef(true);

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

  return (
    <View style={{ flex: 1, backgroundColor: '#0f0f0f' }}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.logo}>KagundaFlash</Text>
        <Pressable
          onPress={() => router.push('/(protected)/(tabs)/(home)/search')}
          hitSlop={10}
          style={{ padding: 4 }}
        >
          <Ionicons name="search-outline" size={22} color="#fff" />
        </Pressable>
      </View>

      {/* Feed */}
      {isLoading ? (
        <ActivityIndicator color="#f97316" style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={{ color: '#ef4444', textAlign: 'center', marginTop: 40 }}>
          {(error as Error).message}
        </Text>
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <PostListItem post={item} />}
          onRefresh={refetch}
          refreshing={isRefetching}
          showsVerticalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingBottom: 100 }}
          ListEmptyComponent={() => (
            <View style={{ alignItems: 'center', marginTop: 60, gap: 10 }}>
              <Ionicons name="newspaper-outline" size={52} color="#2a2a2a" />
              <Text style={{ color: '#6b7280', fontSize: 15 }}>No stories yet.</Text>
            </View>
          )}
        />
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
    backgroundColor: '#0f0f0f',
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  logo: {
    color: '#f97316',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
});
