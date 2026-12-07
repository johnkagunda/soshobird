/**
 * TopStoriesCarousel — horizontally swipeable carousel of the top 3 most-viewed posts.
 * Features:
 *   - Full-width cover image with gradient overlay
 *   - Topic badge + title + author
 *   - Left/right arrow buttons to navigate
 *   - 3-dot indicator at the bottom
 *   - Fully theme-aware
 */
import {
  View, Text, Pressable, StyleSheet, Dimensions,
  ScrollView, NativeScrollEvent, NativeSyntheticEvent,
} from 'react-native';
import { useRef, useState, useCallback } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import SupabaseImage from './SupabaseImage';
import { useTheme } from '@/providers/ThemeProvider';
import { recordView } from '@/services/views';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

const ACCENT = '#f5c518';

async function fetchTop3() {
  const { data } = await supabase
    .from('posts')
    .select('*, user:profiles(full_name, avatar_url, username)')
    .is('parent_id', null)
    .not('title', 'is', null)
    .order('views_count', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(3);
  return (data ?? []) as any[];
}

export default function TopStoriesCarousel({ width: propWidth }: { width?: number }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { data: posts = [], isLoading } = useQuery({
    queryKey: ['top-3-stories'],
    queryFn: fetchTop3,
    staleTime: 60_000,
  });

  const [activeIdx, setActiveIdx] = useState(0);
  const scrollRef = useRef<ScrollView>(null);

  // Use provided width (desktop) or screen width (mobile)
  const { width: screenW } = Dimensions.get('window');
  const W = propWidth ?? screenW;
  const CARD_H = W > 600 ? 320 : 220;

  const goTo = useCallback((idx: number) => {
    const target = Math.max(0, Math.min(posts.length - 1, idx));
    scrollRef.current?.scrollTo({ x: target * W, animated: true });
    setActiveIdx(target);
  }, [posts.length, W]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / W);
    setActiveIdx(idx);
  };

  const openPost = (post: any) => {
    recordView(post.id, 'open');
    router.push(`/posts/${post.id}`);
  };

  if (isLoading || posts.length === 0) return null;

  return (
    <View style={{ backgroundColor: colors.bg2, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      {/* Section label */}
      <View style={[st.sectionRow, { borderBottomColor: colors.border }]}>
        <View style={[st.accentDot, { backgroundColor: ACCENT }]} />
        <Text style={[st.sectionLabel, { color: ACCENT }]}>TOP STORIES</Text>
      </View>

      {/* Slide area */}
      <View style={{ position: 'relative' }}>
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onScroll}
          scrollEventThrottle={16}
          style={{ width: W }}
        >
          {posts.map((post, i) => {
            const hasCover = Array.isArray(post.images) && post.images.length > 0;
            return (
              <Pressable
                key={post.id}
                style={{ width: W }}
                onPress={() => openPost(post)}
              >
                {/* Cover image */}
                {hasCover ? (
                  <SupabaseImage
                    bucket="media"
                    path={post.images[0]}
                    style={{ width: W, height: CARD_H }}
                    transform={{ width: 900, height: 500 }}
                  />
                ) : (
                  <View style={[{ width: W, height: CARD_H, backgroundColor: colors.bg2 }]} />
                )}

                {/* Dark gradient overlay */}
                <View style={{
                  position: 'absolute', bottom: 0, left: 0, right: 0,
                  height: CARD_H * 0.65,
                  justifyContent: 'flex-end',
                  paddingHorizontal: 14, paddingBottom: 12,
                  // Simulated gradient: transparent top → dark bottom
                  backgroundColor: 'transparent',
                }}>
                  {/* Inner gradient layers */}
                  <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: CARD_H * 0.65, backgroundColor: 'rgba(0,0,0,0.75)' }} />
                  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 40, backgroundColor: 'rgba(0,0,0,0)' }} />
                  {/* Content */}
                  <View style={{ zIndex: 1 }}>
                    {post.topic ? (
                      <Text style={st.topic}>{post.topic.toUpperCase()}</Text>
                    ) : null}
                    <Text style={st.title} numberOfLines={3}>{post.title}</Text>
                    <View style={st.metaRow}>
                      <SupabaseImage
                        bucket="avatars"
                        path={post.user?.avatar_url}
                        style={st.avatar}
                        transform={{ width: 20, height: 20 }}
                      />
                      <Text style={st.author}>By {post.user?.full_name ?? 'Author'}</Text>
                      <Text style={st.dot}>·</Text>
                      <Text style={st.time}>{dayjs(post.created_at).fromNow()}</Text>
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Left arrow */}
        {activeIdx > 0 && (
          <Pressable style={[st.arrow, st.arrowLeft]} onPress={() => goTo(activeIdx - 1)}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </Pressable>
        )}

        {/* Right arrow */}
        {activeIdx < posts.length - 1 && (
          <Pressable style={[st.arrow, st.arrowRight]} onPress={() => goTo(activeIdx + 1)}>
            <Ionicons name="chevron-forward" size={22} color="#fff" />
          </Pressable>
        )}
      </View>

      {/* Dot indicators */}
      <View style={st.dots}>
        {posts.map((_, i) => (
          <Pressable key={i} onPress={() => goTo(i)} hitSlop={8}>
            <View style={[
              st.dot2,
              { backgroundColor: i === activeIdx ? ACCENT : colors.border },
              i === activeIdx && st.dotActive,
            ]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  sectionRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 8,
    borderBottomWidth: 1,
  },
  accentDot: { width: 8, height: 8, borderRadius: 4 },
  sectionLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  topic: { color: ACCENT, fontSize: 9, fontWeight: '900', letterSpacing: 1, marginBottom: 4 },
  title: { color: '#fff', fontSize: 18, fontWeight: '900', lineHeight: 24, letterSpacing: -0.3, textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  avatar: { width: 18, height: 18, borderRadius: 9 },
  author: { color: '#e5e7eb', fontSize: 11, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  dot: { color: '#9ca3af', fontSize: 11 },
  time: { color: '#d1d5db', fontSize: 11, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },

  arrow: {
    position: 'absolute', top: '50%',
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 36, height: 36,
    alignItems: 'center', justifyContent: 'center',
    marginTop: -18,
  },
  arrowLeft: { left: 10 },
  arrowRight: { right: 10 },

  dots: {
    flexDirection: 'row', justifyContent: 'center',
    gap: 6, paddingVertical: 10,
  },
  dot2: { width: 7, height: 7, borderRadius: 4 },
  dotActive: { width: 20 },
});
