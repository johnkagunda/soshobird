/**
 * DesktopLayout — fully self-contained desktop news layout.
 *
 * On desktop web (≥ 768 px):
 *   - Renders its own Top Nav, Category Bar, and 3-column body
 *   - Nav buttons switch activeView state — NO router.push for internal nav
 *   - router is used ONLY for the New Story modal and post detail pages
 *   - Search is handled inline in the right sidebar
 *   - children (RootStack) is hidden off-screen to keep auth/session alive
 *
 * On mobile / narrow: renders children normally.
 */
import React, { useState, useCallback } from 'react';
import {
  View, Text, Pressable, StyleSheet, Platform,
  ScrollView, useWindowDimensions, ActivityIndicator,
  TextInput, FlatList,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import SupabaseImage from './SupabaseImage';
import ProfileHeader from './ProfileHeader';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import {
  fetchNotifications,
  markAllNotificationsAsRead,
} from '@/services/notifications';
import { getPostsByUserId } from '@/services/posts';
import { recordView } from '@/services/views';
import SiteFooter from './SiteFooter';
import FooterAdmin from './FooterAdmin';
import TopStoriesCarousel from './TopStoriesCarousel';

dayjs.extend(relativeTime);

// ── Constants ──────────────────────────────────────────────
const ADMIN_EMAIL = 'kagundajohn54@gmail.com';
const ACCENT = '#f5c518';   // yellow
const BG = '#0a0a0a';
const CARD = '#111111';
const BORDER = '#1e1e1e';
const MUTED = '#6b7280';
const TEXT = '#f4f4f4';
const TEXT2 = '#9ca3af';

const TOPICS = [
  'All','News','Politics','Sports','Technology',
  'Entertainment','Business','Health','Science','Lifestyle','Opinion',
];

type View_ = 'home' | 'explore' | 'notifications' | 'profile' | 'post' | 'new' | 'footer' | 'login';

// ── Data fetchers ──────────────────────────────────────────
const fetchTopNews = async () => {
  const { data } = await supabase
    .from('posts')
    .select('*, user:profiles(full_name, avatar_url, username)')
    .is('parent_id', null)
    .not('title', 'is', null)
    .order('views_count', { ascending: false })
    .order('likes_count', { ascending: false })
    .limit(1);
  return data?.[0] ?? null;
};

const fetchFeedPosts = async (topic: string) => {
  let q = supabase
    .from('posts')
    .select('*, user:profiles(full_name, avatar_url, username)')
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(40);
  if (topic !== 'All') q = q.eq('topic', topic);
  const { data } = await q;
  return data ?? [];
};

const fetchLatestSmall = async () => {
  const { data } = await supabase
    .from('posts')
    .select('id, title, topic, images, created_at, user:profiles(full_name)')
    .is('parent_id', null)
    .not('title', 'is', null)
    .order('created_at', { ascending: false })
    .limit(7);
  return data ?? [];
};

const fetchRightPosts = async () => {
  const { data } = await supabase
    .from('posts')
    .select('id, title, topic, images, created_at, likes_count, user:profiles(full_name, avatar_url)')
    .is('parent_id', null)
    .not('title', 'is', null)
    .order('likes_count', { ascending: false })
    .range(1, 9);
  return data ?? [];
};

const fetchTrendingTopics = async () => {
  const { data } = await supabase
    .from('posts').select('topic').not('topic', 'is', null).limit(300);
  if (!data) return [];
  const c: Record<string, number> = {};
  data.forEach((r: any) => { if (r.topic) c[r.topic] = (c[r.topic] ?? 0) + 1; });
  return Object.entries(c)
    .sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([topic, count]) => ({ topic, count }));
};

const searchPosts = async (q: string) => {
  if (!q.trim()) return [];
  const { data } = await supabase
    .from('posts')
    .select('*, user:profiles(full_name, avatar_url)')
    .or(`title.ilike.%${q}%,content.ilike.%${q}%`)
    .is('parent_id', null)
    .limit(20);
  return data ?? [];
};

const fetchTopByTopic = async () => {
  // Get 1 top post per topic (most liked)
  const results: any[] = [];
  for (const topic of ['News','Politics','Sports','Technology','Entertainment']) {
    const { data } = await supabase
      .from('posts')
      .select('id, title, topic, images, likes_count, user:profiles(full_name)')
      .eq('topic', topic)
      .is('parent_id', null)
      .order('likes_count', { ascending: false })
      .limit(1);
    if (data?.[0]) results.push(data[0]);
  }
  return results;
};
function MiniCard({ post, onPress }: { post: any; onPress: () => void }) {
  const s = makeS(useTheme().colors);
  const hasCover = Array.isArray(post.images) && post.images.length > 0;
  return (
    <Pressable style={s.miniCard} onPress={onPress}>
      {hasCover && (
        <SupabaseImage bucket="media" path={post.images[0]} style={s.miniThumb} transform={{ width: 90, height: 65 }} />
      )}
      <View style={{ flex: 1 }}>
        {post.topic ? <Text style={s.miniTopic}>{post.topic}</Text> : null}
        <Text style={s.miniTitle} numberOfLines={3}>{post.title ?? post.content}</Text>
        <Text style={s.miniTime}>{dayjs(post.created_at).fromNow(true)}</Text>
      </View>
    </Pressable>
  );
}

// ── GridCard — image top, full width ──────────────────────
function GridCard({ post, onPress }: { post: any; onPress: () => void }) {
  const s = makeS(useTheme().colors);
  const hasCover = Array.isArray(post.images) && post.images.length > 0;
  return (
    <Pressable style={s.gridCard} onPress={onPress}>
      {hasCover
        ? <SupabaseImage bucket="media" path={post.images[0]} style={s.gridCover} transform={{ width: 500, height: 300 }} />
        : <View style={s.gridCoverEmpty} />
      }
      <View style={s.gridBody}>
        {post.topic ? <Text style={s.gridTopic}>{post.topic.toUpperCase()}</Text> : null}
        <Text style={s.gridTitle} numberOfLines={3}>{post.title ?? post.content}</Text>
        <View style={s.gridMeta}>
          <Text style={s.gridAuthor} numberOfLines={1}>By {post.user?.full_name ?? 'Author'}</Text>
          <Text style={s.gridDot}>·</Text>
          <Text style={s.gridTime}>{dayjs(post.created_at).fromNow(true)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

// ── HeroCard — image left, text right ─────────────────────
function HeroCard({ post, onPress }: { post: any; onPress: () => void }) {
  const s = makeS(useTheme().colors);
  const hasCover = Array.isArray(post.images) && post.images.length > 0;
  return (
    <Pressable style={s.hero} onPress={onPress}>
      <View style={s.heroInner}>
        {hasCover
          ? <SupabaseImage bucket="media" path={post.images[0]} style={s.heroImg} transform={{ width: 700, height: 420 }} />
          : <View style={[s.heroImg, { backgroundColor: '#1a1a1a' }]} />
        }
        <View style={s.heroText}>
          {post.topic ? <Text style={s.heroTopicLabel}>{post.topic.toUpperCase()}</Text> : null}
          <Text style={s.heroTitle} numberOfLines={5}>{post.title ?? post.content}</Text>
          <Text style={s.heroExcerpt} numberOfLines={3}>{post.content}</Text>
          <View style={s.heroMeta}>
            <SupabaseImage bucket="avatars" path={post.user?.avatar_url} style={s.heroAvatar} transform={{ width: 22, height: 22 }} />
            <Text style={s.heroAuthor}>By {post.user?.full_name ?? 'Author'}</Text>
            <Text style={s.heroDot}>·</Text>
            <Text style={s.heroTime}>{dayjs(post.created_at).fromNow()}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

// ── Feed card (center column) ──────────────────────────────
function FeedCard({ post, onPress }: { post: any; onPress: () => void }) {
  const s = makeS(useTheme().colors);
  const hasCover = Array.isArray(post.images) && post.images.length > 0;
  const content: string = post.content ?? '';
  const isLong = content.length > 180;

  const handleReadMore = () => {
    recordView(post.id, 'readmore');
    onPress();
  };

  return (
    <Pressable style={s.feedCard} onPress={onPress}>
      {post.topic ? <Text style={s.feedTopic}>{post.topic.toUpperCase()}</Text> : null}
      <View style={s.feedRow}>
        <View style={{ flex: 1 }}>
          {post.title ? <Text style={s.feedTitle} numberOfLines={2}>{post.title}</Text> : null}
          <Text style={s.feedExcerpt} numberOfLines={2}>{content}</Text>
          {isLong && (
            <Pressable onPress={(e) => { e.stopPropagation?.(); handleReadMore(); }}>
              <Text style={s.feedReadMore}>Read more</Text>
            </Pressable>
          )}
          <View style={s.feedMeta}>
            <SupabaseImage bucket="avatars" path={post.user?.avatar_url} style={s.feedAvatar} transform={{ width: 18, height: 18 }} />
            <Text style={s.feedAuthor}>{post.user?.full_name ?? 'Author'}</Text>
            <Text style={s.feedDot}>·</Text>
            <Text style={s.feedTime}>{dayjs(post.created_at).fromNow(true)}</Text>
            {(post.views_count ?? 0) > 0 && (
              <>
                <Text style={s.feedDot}>·</Text>
                <Ionicons name="eye-outline" size={12} color={MUTED} />
                <Text style={s.feedTime}>{post.views_count}</Text>
              </>
            )}
          </View>
        </View>
        {hasCover && (
          <SupabaseImage bucket="media" path={post.images[0]} style={s.feedThumb} transform={{ width: 120, height: 90 }} />
        )}
      </View>
    </Pressable>
  );
}

// ── Hero post ──────────────────────────────────────────────
function HeroPost({ onPress }: { onPress: (id: string) => void }) {
  const s = makeS(useTheme().colors);
  const { data: post, isLoading } = useQuery({ queryKey: ['top-news'], queryFn: fetchTopNews, staleTime: 60_000 });
  if (isLoading) return <ActivityIndicator color={ACCENT} style={{ margin: 20 }} />;
  if (!post) return null;
  const hasCover = Array.isArray(post.images) && post.images.length > 0;
  return (
    <Pressable style={s.hero} onPress={() => onPress(post.id)}>
      {hasCover && <SupabaseImage bucket="media" path={post.images[0]} style={s.heroCover} transform={{ width: 900, height: 400 }} />}
      <View style={[s.heroOverlay, !hasCover && { position: 'relative', paddingTop: 20 }]}>
        {post.topic ? <View style={s.heroTopicBadge}><Text style={s.heroTopicText}>{post.topic.toUpperCase()}</Text></View> : null}
        <Text style={s.heroTitle}>{post.title}</Text>
        {post.content ? <Text style={s.heroExcerpt} numberOfLines={2}>{post.content}</Text> : null}
        <View style={s.heroMeta}>
          <SupabaseImage bucket="avatars" path={post.user?.avatar_url} style={s.heroAvatar} transform={{ width: 22, height: 22 }} />
          <Text style={s.heroMetaText}>{post.user?.full_name ?? 'Author'}</Text>
          <Text style={s.heroDot}>·</Text>
          <Ionicons name="heart" size={11} color={ACCENT} />
          <Text style={s.heroMetaText}>{post.likes_count ?? 0}</Text>
        </View>
      </View>
    </Pressable>
  );
}

// ── Post detail view ───────────────────────────────────────
function PostDetail({ postId, onBack }: { postId: string; onBack: () => void }) {
  const s = makeS(useTheme().colors);
  const { data: post, isLoading } = useQuery({
    queryKey: ['post-detail', postId],
    queryFn: async () => {
      const { data } = await supabase.from('posts').select('*, user:profiles(full_name, avatar_url, username)').eq('id', postId).single();
      return data;
    },
  });
  if (isLoading) return <ActivityIndicator color={ACCENT} style={{ marginTop: 60 }} />;
  if (!post) return <Text style={{ color: MUTED, padding: 20 }}>Post not found.</Text>;
  const hasCover = Array.isArray(post.images) && post.images.length > 0;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 24, paddingBottom: 80 }}>
      <Pressable onPress={onBack} style={s.backBtn}>
        <Feather name="arrow-left" size={18} color={ACCENT} />
        <Text style={s.backBtnText}>Back</Text>
      </Pressable>
      {post.topic ? <Text style={s.detailTopic}>{post.topic.toUpperCase()}</Text> : null}
      <Text style={s.detailTitle}>{post.title ?? ''}</Text>
      <View style={s.detailMeta}>
        <SupabaseImage bucket="avatars" path={post.user?.avatar_url} style={s.detailAvatar} transform={{ width: 32, height: 32 }} />
        <View>
          <Text style={s.detailAuthor}>{post.user?.full_name ?? 'Author'}</Text>
          <Text style={s.detailTime}>{dayjs(post.created_at).format('MMM D, YYYY')}</Text>
        </View>
      </View>
      {hasCover && <SupabaseImage bucket="media" path={post.images[0]} style={s.detailCover} transform={{ width: 900, height: 500 }} />}
      <Text style={s.detailBody}>{post.content}</Text>
    </ScrollView>
  );
}

// ── Home center ────────────────────────────────────────────
function HomeCenter({ topic, onOpenPost }: { topic: string; onOpenPost: (id: string) => void }) {
  const s = makeS(useTheme().colors);
  const { data: allPosts = [], isLoading } = useQuery({
    queryKey: ['desktop-feed', topic],
    queryFn: () => fetchFeedPosts(topic),
    staleTime: 30_000,
  });

  const rest = (allPosts as any[]);
  const rows: any[][] = [];
  for (let i = 0; i < rest.length; i += 3) rows.push(rest.slice(i, i + 3));

  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 0 }}>
      {/* Top Stories Carousel — top 3 by view count */}
      <TopStoriesCarousel width={620} />

      {/* Grid label */}
      {rows.length > 0 && (
        <View style={[s.sectionBar, { marginTop: 12 }]}>
          <Text style={[s.sectionLabel, { color: '#6b7280' }]}>LATEST STORIES</Text>
        </View>
      )}
      {isLoading
        ? <ActivityIndicator color={ACCENT} style={{ marginTop: 30 }} />
        : rows.map((row, ri) => (
            <View key={ri} style={s.gridRow}>
              {row.map((p: any) => (
                <View key={p.id} style={s.gridCell}><GridCard post={p} onPress={() => onOpenPost(p.id)} /></View>
              ))}
              {row.length === 2 && <View style={s.gridCell} />}
              {row.length === 1 && <><View style={s.gridCell} /><View style={s.gridCell} /></>}
            </View>
          ))
      }
      <SiteFooter />
    </ScrollView>
  );
}

// ── Explore center ─────────────────────────────────────────
function ExploreCenter({ onOpenPost }: { onOpenPost: (id: string) => void }) {
  const s = makeS(useTheme().colors);
  const [topic, setTopic] = useState('All');
  const { data: posts = [], isLoading } = useQuery({
    queryKey: ['explore', topic],
    queryFn: () => fetchFeedPosts(topic),
    staleTime: 30_000,
  });
  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 60 }}>
      {/* Header */}
      <View style={s.exploreHeader}>
        <Text style={s.exploreTitle}>Explore</Text>
      </View>

      {/* Topic chips — horizontally scrollable, fixed height so nothing overlaps */}
      <View style={s.chipRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.chipScroll}
          bounces={false}
        >
          {TOPICS.map(t => (
            <Pressable key={t} style={[s.chip, topic === t && s.chipActive]} onPress={() => setTopic(t)}>
              <Text style={[s.chipText, topic === t && s.chipTextActive]}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {isLoading
        ? <ActivityIndicator color={ACCENT} style={{ marginTop: 30 }} />
        : (() => {
            const rows2: any[][] = [];
            for (let i = 0; i < (posts as any[]).length; i += 3) rows2.push((posts as any[]).slice(i, i + 3));
            return rows2.map((row, ri) => (
              <View key={ri} style={s.gridRow}>
                {row.map((p: any) => (
                  <View key={p.id} style={s.gridCell}><GridCard post={p} onPress={() => onOpenPost(p.id)} /></View>
                ))}
                {row.length === 2 && <View style={s.gridCell} />}
                {row.length === 1 && <><View style={s.gridCell} /><View style={s.gridCell} /></>}
              </View>
            ));
          })()
      }
    </ScrollView>
  );
}

// ── Notifications center ───────────────────────────────────
function NotificationsCenter() {
  const s = makeS(useTheme().colors);
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: notifs = [], isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => fetchNotifications(user!.id),
    enabled: !!user,
  });
  const { mutate: markRead } = useMutation({
    mutationFn: () => markAllNotificationsAsRead(user!.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  if (!user) return <Text style={{ color: MUTED, padding: 20 }}>Sign in to see notifications.</Text>;
  return (
    <View style={{ flex: 1 }}>
      <View style={[s.exploreHeader, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text style={s.exploreTitle}>Notifications</Text>
        <Pressable onPress={() => markRead()}>
          <Text style={{ color: ACCENT, fontSize: 13, fontWeight: '700' }}>Mark all read</Text>
        </Pressable>
      </View>
      {isLoading
        ? <ActivityIndicator color={ACCENT} style={{ marginTop: 30 }} />
        : <FlatList
            data={notifs as any[]}
            keyExtractor={(n: any) => n.id}
            refreshing={isRefetching}
            onRefresh={refetch}
            contentContainerStyle={{ paddingBottom: 60 }}
            ListEmptyComponent={<Text style={{ color: MUTED, textAlign: 'center', marginTop: 40 }}>No notifications yet.</Text>}
            renderItem={({ item: n }) => (
              <View style={[s.notifRow, !n.read && s.notifUnread]}>
                <SupabaseImage bucket="avatars" path={n.actor?.avatar_url} style={s.notifAvatar} transform={{ width: 40, height: 40 }} />
                <View style={{ flex: 1 }}>
                  <Text style={s.notifText}>
                    <Text style={{ fontWeight: '700', color: '#fff' }}>{n.actor?.full_name ?? 'Someone'}</Text>
                    {n.type === 'follow' ? ' started following you' : ' published a new story'}
                  </Text>
                  <Text style={s.notifTime}>{dayjs(n.created_at).fromNow()}</Text>
                </View>
                {!n.read && <View style={s.notifDot} />}
              </View>
            )}
          />
      }
    </View>
  );
}

// ── Login center (shown when unauthenticated user taps Sign In) ────────────
function LoginCenter() {
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setError('');
    if (!email || !password) { setError('Enter your email and password.'); return; }
    setLoading(true);
    const { error: e } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (e) setError(e.message);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 32, paddingBottom: 60, maxWidth: 440, alignSelf: 'center', width: '100%' }}>
      <Text style={{ color: '#f5c518', fontSize: 28, fontWeight: '900', marginBottom: 4 }}>
        Kagunda<Text style={{ color: colors.text }}>Flash</Text>
      </Text>
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: 4, marginTop: 24 }}>Log in</Text>
      <Text style={{ color: colors.muted, fontSize: 14, marginBottom: 24 }}>Enter your details to continue.</Text>

      {!!error && (
        <View style={{ backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: '#ef4444', padding: 12, marginBottom: 16 }}>
          <Text style={{ color: '#ef4444', fontSize: 13 }}>{error}</Text>
        </View>
      )}

      <Text style={{ color: colors.text2, fontSize: 13, fontWeight: '600', marginBottom: 6 }}>Email address</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        placeholderTextColor={colors.muted}
        keyboardType="email-address"
        autoCapitalize="none"
        style={{ backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border, padding: 12, color: colors.text, fontSize: 15, marginBottom: 14 } as any}
      />

      <Text style={{ color: colors.text2, fontSize: 13, fontWeight: '600', marginBottom: 6 }}>Password</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: 8 }}>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Your password"
          placeholderTextColor={colors.muted}
          secureTextEntry={!showPw}
          style={{ flex: 1, padding: 12, color: colors.text, fontSize: 15 } as any}
        />
        <Pressable onPress={() => setShowPw(v => !v)} style={{ padding: 10 }}>
          <Ionicons name={showPw ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.muted} />
        </Pressable>
      </View>

      <Pressable onPress={handleLogin} disabled={loading} style={{ backgroundColor: '#f5c518', padding: 14, alignItems: 'center', marginTop: 12, opacity: loading ? 0.6 : 1 }}>
        <Text style={{ color: '#000', fontWeight: '900', fontSize: 15 }}>{loading ? 'Signing in…' : 'Log In'}</Text>
      </Pressable>

      <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 20, gap: 6 }}>
        <Text style={{ color: colors.muted, fontSize: 13 }}>Don't have an account?</Text>
        <Pressable onPress={() => router.push('/(auth)/signup' as any)}>
          <Text style={{ color: '#f5c518', fontWeight: '700', fontSize: 13 }}>Sign up</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

// ── Profile center ─────────────────────────────────────────
function ProfileCenter({ onOpenPost }: { onOpenPost: (id: string) => void }) {
  const s = makeS(useTheme().colors);
  const { colors } = useTheme();
  const { user } = useAuth();
  const isAdmin = user?.email === ADMIN_EMAIL;
  const { data: posts = [], isLoading } = useQuery({
    queryKey: ['posts', { user_id: user?.id }],
    queryFn: () => getPostsByUserId(user!.id),
    enabled: !!user,
  });

  if (!user) return null; // LoginCenter handles this case via 'login' view

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 60 }}>
      <ProfileHeader />
      <View style={[s.sectionBar, { marginTop: 8 }]}>
        <Text style={[s.sectionLabel, { color: colors.muted }]}>YOUR STORIES</Text>
      </View>
      {isLoading
        ? <ActivityIndicator color={ACCENT} style={{ marginTop: 30 }} />
        : (posts as any[]).length === 0
          ? <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 40 }}>No stories yet.</Text>
          : (() => {
              const rows: any[][] = [];
              for (let i = 0; i < (posts as any[]).length; i += 3) rows.push((posts as any[]).slice(i, i + 3));
              return rows.map((row, ri) => (
                <View key={ri} style={s.gridRow}>
                  {row.map((p: any) => (
                    <View key={p.id} style={s.gridCell}>
                      <Pressable style={s.gridCard} onPress={() => onOpenPost(p.id)}>
                        {Array.isArray(p.images) && p.images.length > 0
                          ? <SupabaseImage bucket="media" path={p.images[0]} style={s.gridCover} transform={{ width: 500, height: 300 }} />
                          : <View style={s.gridCoverEmpty} />
                        }
                        <View style={s.gridBody}>
                          {p.topic ? <Text style={s.gridTopic}>{p.topic.toUpperCase()}</Text> : null}
                          <Text style={s.gridTitle} numberOfLines={3}>{p.title ?? p.content}</Text>
                          <View style={s.gridMeta}>
                            <Text style={s.gridAuthor} numberOfLines={1}>{dayjs(p.created_at).fromNow(true)}</Text>
                            {/* View count — admin only */}
                            {isAdmin && (p.views_count ?? 0) > 0 && (
                              <>
                                <Text style={s.gridDot}>·</Text>
                                <Ionicons name="eye-outline" size={11} color={colors.muted} />
                                <Text style={s.gridTime}>{p.views_count} views</Text>
                              </>
                            )}
                          </View>
                        </View>
                      </Pressable>
                    </View>
                  ))}
                  {row.length === 2 && <View style={s.gridCell} />}
                  {row.length === 1 && <><View style={s.gridCell} /><View style={s.gridCell} /></>}
                </View>
              ));
            })()
      }
    </ScrollView>
  );
}

// ── Theme toggle button ────────────────────────────────────
function ThemeToggle({ size = 18 }: { size?: number }) {
  const { isDark, toggle } = useTheme();
  return (
    <Pressable
      onPress={toggle}
      hitSlop={10}
      style={{ padding: 6, borderRadius: 20, backgroundColor: isDark ? '#1e1e1e' : '#f3f4f6' }}
    >
      <Ionicons
        name={isDark ? 'sunny-outline' : 'moon-outline'}
        size={size}
        color={isDark ? ACCENT : '#374151'}
      />
    </Pressable>
  );
}

// ── Left sidebar ───────────────────────────────────────────
function LeftSidebar({ activeView, setActiveView, onNewStory }: {
  activeView: View_;
  setActiveView: (v: View_) => void;
  onNewStory: () => void;
}) {
  const s = makeS(useTheme().colors);
  const { user } = useAuth();
  const isAdmin = user?.email === ADMIN_EMAIL;

  const NAV: { label: string; icon: keyof typeof Feather.glyphMap; view: View_ }[] = [
    { label: 'Home',          icon: 'home',    view: 'home' },
    { label: 'Explore',       icon: 'compass', view: 'explore' },
    // Hide notifications for unauthenticated users
    ...(user ? [{ label: 'Notifications', icon: 'bell' as keyof typeof Feather.glyphMap, view: 'notifications' as View_ }] : []),
    user
      ? { label: 'Profile', icon: 'user'    as keyof typeof Feather.glyphMap, view: 'profile' as View_ }
      : { label: 'Sign In', icon: 'log-in'  as keyof typeof Feather.glyphMap, view: 'login'   as View_ },
  ];

  const { data: latestPosts = [] } = useQuery({ queryKey: ['latest-small'], queryFn: fetchLatestSmall, staleTime: 30_000 });

  return (
    <View style={s.leftSidebar}>
      <Pressable onPress={() => setActiveView('home')} style={s.logoWrap}>
        <Text style={s.logo}>Kagunda<Text style={s.logoAccent}>Flash</Text></Text>
      </Pressable>

      <View style={s.nav}>
        {NAV.map(item => {
          const active = activeView === item.view;
          return (
            <Pressable key={item.view} style={[s.navItem, active && s.navItemActive]} onPress={() => setActiveView(item.view as View_)}>
              <Feather name={item.icon as any} size={19} color={active ? ACCENT : TEXT2} />
              <Text style={[s.navLabel, active && s.navLabelActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
        {/* Footer management — admin only */}
        {isAdmin && (
          <Pressable
            style={[s.navItem, activeView === 'footer' && s.navItemActive]}
            onPress={() => setActiveView('footer' as View_)}
          >
            <Feather name="layout" size={19} color={activeView === 'footer' ? ACCENT : TEXT2} />
            <Text style={[s.navLabel, activeView === 'footer' && s.navLabelActive]}>Footer</Text>
          </Pressable>
        )}
      </View>

      <View style={{ flex: 1 }} />

      <Text style={[s.sidebarLabel, { marginBottom: 8, marginTop: 16 }]}>LATEST</Text>
      {(latestPosts as any[]).slice(0, 4).map((p: any) => (
        <MiniCard key={p.id} post={p} onPress={() => { /* handled by center */ }} />
      ))}

      {isAdmin && (
        <Pressable style={s.newBtn} onPress={onNewStory}>
          <Feather name="edit" size={14} color="#fff" />
          <Text style={s.newBtnText}>New Story</Text>
        </Pressable>
      )}

      {user && (
        <Pressable style={s.userPill} onPress={() => setActiveView('profile')}>
          <SupabaseImage bucket="avatars" path={user.user_metadata?.avatar_url} style={s.userPillAvatar} transform={{ width: 36, height: 36 }} />
          <View style={{ flex: 1 }}>
            <Text style={s.userPillName} numberOfLines={1}>{user.user_metadata?.full_name ?? user.email?.split('@')[0]}</Text>
            <Text style={s.userPillHandle} numberOfLines={1}>@{user.user_metadata?.username ?? user.email?.split('@')[0]}</Text>
          </View>
          <ThemeToggle />
        </Pressable>
      )}
      {!user && <ThemeToggle />}
    </View>
  );
}

// ── Inline Desktop New Post Editor ────────────────────────
const ADMIN_EMAIL_CHECK = 'kagundajohn54@gmail.com';
const POST_TOPICS = ['News','Politics','Sports','Technology','Entertainment','Business','Health','Science','Lifestyle','Opinion'];

async function uriToBuffer(uri: string) {
  const r = await fetch(uri);
  return r.arrayBuffer();
}

function NewStoryCenter({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [content, setContent] = useState('');
  const [showTopics, setShowTopics] = useState(false);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState('image/jpeg');

  const { mutate, isPending } = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error('Headline is required.');
      if (!content.trim()) throw new Error('Story content is required.');
      let imagePath: string | undefined;
      if (imageUri) {
        const ext = imageMime.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg';
        const path = `${user!.id}/${Date.now()}.${ext}`;
        const buf = await uriToBuffer(imageUri);
        const { data: up, error: ue } = await supabase.storage.from('media').upload(path, buf, { contentType: imageMime, upsert: false });
        if (ue) throw ue;
        imagePath = up.path;
      }
      const { error } = await supabase.from('posts').insert({
        user_id: user!.id,
        title: title.trim(),
        topic: topic || null,
        content: content.trim(),
        images: imagePath ? [imagePath] : [],
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['posts'] });
      qc.invalidateQueries({ queryKey: ['desktop-feed'] });
      qc.invalidateQueries({ queryKey: ['top-news'] });
      onDone();
    },
    onError: (e: any) => alert(e.message),
  });

  const pickImage = async () => {
    // Web file picker
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (ev: any) => {
      const file: File = ev.target.files[0];
      if (!file) return;
      setImageMime(file.type);
      const reader = new FileReader();
      reader.onload = (e2) => setImageUri(e2.target?.result as string);
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const canPost = title.trim().length > 0 && content.trim().length > 0;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: BG }} contentContainerStyle={{ padding: 28, paddingBottom: 80 }}>
      {/* Header */}
      <View style={ns.header}>
        <Pressable onPress={onCancel} style={ns.cancelBtn}>
          <Feather name="x" size={18} color={MUTED} />
          <Text style={ns.cancelText}>Cancel</Text>
        </Pressable>
        <Text style={ns.headerTitle}>New Story</Text>
        <Pressable
          style={[ns.publishBtn, !canPost && ns.publishBtnDim]}
          onPress={() => mutate()}
          disabled={isPending || !canPost}
        >
          <Text style={ns.publishBtnText}>{isPending ? 'Publishing…' : 'Publish'}</Text>
        </Pressable>
      </View>

      {/* Author */}
      <View style={ns.authorRow}>
        <SupabaseImage bucket="avatars" path={profile?.avatar_url} style={ns.authorAvatar} transform={{ width: 40, height: 40 }} />
        <View>
          <Text style={ns.authorName}>{profile?.full_name ?? 'Admin'}</Text>
          <Text style={ns.authorTag}>KagundaFlash · Admin</Text>
        </View>
      </View>

      {/* Title */}
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Story headline…"
        placeholderTextColor="#4b5563"
        style={ns.titleInput}
        multiline
        maxLength={160}
      />

      {/* Topic */}
      <Pressable style={ns.topicRow} onPress={() => setShowTopics(v => !v)}>
        <Feather name="tag" size={15} color={ACCENT} />
        <Text style={[ns.topicText, !topic && { color: MUTED }]}>{topic || 'Select topic…'}</Text>
        <Feather name={showTopics ? 'chevron-up' : 'chevron-down'} size={15} color={MUTED} />
      </Pressable>
      {showTopics && (
        <View style={ns.topicGrid}>
          {POST_TOPICS.map(t => (
            <Pressable key={t} style={[ns.topicChip, topic === t && ns.topicChipActive]} onPress={() => { setTopic(t); setShowTopics(false); }}>
              <Text style={[ns.topicChipText, topic === t && ns.topicChipTextActive]}>{t}</Text>
            </Pressable>
          ))}
          <Pressable style={ns.topicChip} onPress={() => { setTopic(''); setShowTopics(false); }}>
            <Text style={ns.topicChipText}>Clear</Text>
          </Pressable>
        </View>
      )}

      <View style={ns.divider} />

      {/* Content */}
      <TextInput
        value={content}
        onChangeText={setContent}
        placeholder="Write your story…"
        placeholderTextColor="#4b5563"
        style={ns.contentInput}
        multiline
        textAlignVertical="top"
      />

      {/* Cover image */}
      {imageUri && (
        <View style={{ marginTop: 12, position: 'relative' }}>
          <img src={imageUri} style={{ width: '100%', height: 220, objectFit: 'cover', borderRadius: 10 } as any} alt="cover" />
          <Pressable onPress={() => setImageUri(null)} style={ns.removeImg}>
            <Feather name="x" size={14} color="#fff" />
          </Pressable>
        </View>
      )}

      <Pressable style={ns.addImgBtn} onPress={pickImage}>
        <Feather name="image" size={16} color={ACCENT} />
        <Text style={ns.addImgText}>{imageUri ? 'Change cover image' : 'Add cover image'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const ns = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  cancelBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#1a1a1a', borderRadius: 8 },
  cancelText: { color: MUTED, fontSize: 13 },
  publishBtn: { backgroundColor: ACCENT, paddingHorizontal: 20, paddingVertical: 9, borderRadius: 20 },
  publishBtnDim: { opacity: 0.4 },
  publishBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  authorAvatar: { width: 40, height: 40, borderRadius: 20 },
  authorName: { color: '#fff', fontWeight: '700', fontSize: 14 },
  authorTag: { color: ACCENT, fontSize: 11 },
  titleInput: { color: '#fff', fontSize: 26, fontWeight: '900', lineHeight: 34, marginBottom: 16, letterSpacing: -0.5, outlineStyle: 'none' } as any,
  topicRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1a1a1a', borderRadius: 10, padding: 12, marginBottom: 8 },
  topicText: { flex: 1, color: '#fff', fontSize: 14, fontWeight: '600' },
  topicGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  topicChip: { backgroundColor: '#1f1f1f', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: '#2a2a2a' },
  topicChipActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  topicChipText: { color: TEXT2, fontSize: 13 },
  topicChipTextActive: { color: '#fff', fontWeight: '700' },
  divider: { height: 1, backgroundColor: '#1f1f1f', marginVertical: 16 },
  contentInput: { color: '#d1d5db', fontSize: 16, lineHeight: 28, minHeight: 240, outlineStyle: 'none' } as any,
  removeImg: { position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 16, padding: 5 },
  addImgBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1a1a1a', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginTop: 14, alignSelf: 'flex-start' },
  addImgText: { color: TEXT2, fontSize: 13 },
});
function RightSidebar({ onOpenPost }: { onOpenPost: (id: string) => void }) {
  const s = makeS(useTheme().colors);
  const [searchQ, setSearchQ] = useState('');
  const { data: rightPosts = [] } = useQuery({ queryKey: ['right-posts'], queryFn: fetchRightPosts, staleTime: 30_000 });
  const { data: topics = [] } = useQuery({ queryKey: ['trending-topics'], queryFn: fetchTrendingTopics, staleTime: 60_000 });
  const { data: topByTopic = [] } = useQuery({ queryKey: ['top-by-topic'], queryFn: fetchTopByTopic, staleTime: 60_000 });
  const { data: searchResults = [], isFetching: searching } = useQuery({
    queryKey: ['search', searchQ],
    queryFn: () => searchPosts(searchQ),
    enabled: searchQ.trim().length > 1,
    staleTime: 10_000,
  });

  const showSearch = searchQ.trim().length > 1;

  return (
    <ScrollView style={s.rightSidebar} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 60 }}>
      {/* Search box — fully functional */}
      <View style={s.searchBox}>
        <Ionicons name="search-outline" size={15} color={MUTED} />
        <TextInput
          style={s.searchInput}
          placeholder="Search posts, writers…"
          placeholderTextColor={MUTED}
          value={searchQ}
          onChangeText={setSearchQ}
          returnKeyType="search"
        />
        {searchQ.length > 0 && (
          <Pressable onPress={() => setSearchQ('')} hitSlop={8}>
            <Ionicons name="close-circle" size={15} color={MUTED} />
          </Pressable>
        )}
      </View>

      {/* Search results */}
      {showSearch && (
        <View style={s.widget}>
          <Text style={s.widgetTitle}>Results for "{searchQ}"</Text>
          {searching
            ? <ActivityIndicator color={ACCENT} style={{ padding: 12 }} />
            : (searchResults as any[]).length === 0
              ? <Text style={{ color: MUTED, padding: 12, fontSize: 12 }}>No results found.</Text>
              : (searchResults as any[]).map((p: any) => (
                  <Pressable key={p.id} style={s.rightItem} onPress={() => onOpenPost(p.id)}>
                    <View style={{ flex: 1 }}>
                      {p.topic ? <Text style={s.rightTopic}>{p.topic}</Text> : null}
                      <Text style={s.rightTitle} numberOfLines={2}>{p.title ?? p.content}</Text>
                    </View>
                    {Array.isArray(p.images) && p.images.length > 0 && (
                      <SupabaseImage bucket="media" path={p.images[0]} style={s.rightThumb} transform={{ width: 70, height: 52 }} />
                    )}
                  </Pressable>
                ))
          }
        </View>
      )}

      {/* Top News by Topic — below search when not searching */}
      {!showSearch && (topByTopic as any[]).length > 0 && (
        <View style={s.widget}>
          <Text style={s.widgetTitle}>Top News by Topic</Text>
          {(topByTopic as any[]).map((p: any) => (
            <Pressable key={p.id} style={s.rightItem} onPress={() => onOpenPost(p.id)}>
              <View style={{ flex: 1 }}>
                <Text style={s.rightTopic}>{p.topic}</Text>
                <Text style={s.rightTitle} numberOfLines={2}>{p.title}</Text>
                <Text style={s.rightAuthor}>{p.user?.full_name}</Text>
              </View>
              {Array.isArray(p.images) && p.images.length > 0 && (
                <SupabaseImage bucket="media" path={p.images[0]} style={s.rightThumb} transform={{ width: 70, height: 52 }} />
              )}
            </Pressable>
          ))}
        </View>
      )}

      {/* More Stories */}
      {!showSearch && (rightPosts as any[]).length > 0 && (
        <View style={s.widget}>
          <Text style={s.widgetTitle}>More Stories</Text>
          {(rightPosts as any[]).map((p: any) => (
            <Pressable key={p.id} style={s.rightItem} onPress={() => onOpenPost(p.id)}>
              <View style={{ flex: 1 }}>
                {p.topic ? <Text style={s.rightTopic}>{p.topic}</Text> : null}
                <Text style={s.rightTitle} numberOfLines={2}>{p.title}</Text>
                <View style={s.rightMeta}>
                  <Text style={s.rightAuthor}>{p.user?.full_name}</Text>
                  <Text style={s.rightDot}>·</Text>
                  <Text style={s.rightTime}>{dayjs(p.created_at).fromNow(true)}</Text>
                </View>
              </View>
              {Array.isArray(p.images) && p.images.length > 0 && (
                <SupabaseImage bucket="media" path={p.images[0]} style={s.rightThumb} transform={{ width: 70, height: 52 }} />
              )}
            </Pressable>
          ))}
        </View>
      )}

      {/* Trending Topics */}
      {!showSearch && (topics as any[]).length > 0 && (
        <View style={s.widget}>
          <Text style={s.widgetTitle}>Trending Topics</Text>
          {(topics as any[]).map(({ topic, count }: any) => (
            <Pressable key={topic} style={s.trendRow}>
              <Text style={s.trendHash}>#</Text>
              <Text style={s.trendName}>{topic}</Text>
              <Text style={s.trendCount}>{count}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

// ── Category bar ───────────────────────────────────────────
function CategoryBar({ active, onSelect }: { active: string; onSelect: (t: string) => void }) {
  const s = makeS(useTheme().colors);
  return (
    <View style={s.catBar}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.catScroll}
        bounces={false}
      >
        {TOPICS.map(t => (
          <Pressable key={t} style={[s.catChip, active === t && s.catChipActive]} onPress={() => onSelect(t)}>
            <Text style={[s.catChipText, active === t && s.catChipTextActive]}>{t}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// ── Main export ────────────────────────────────────────────
export default function DesktopLayout({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const { isDark, toggle: toggleTheme, colors } = useTheme();
  const s = makeS(colors);
  const [activeView, setActiveView] = useState<View_>('home');
  const [activeTopic, setActiveTopic] = useState('All');
  const [openPostId, setOpenPostId] = useState<string | null>(null);
  const prevView = React.useRef<View_>('home');

  const handleOpenPost = useCallback((id: string) => {
    prevView.current = openPostId ? activeView : activeView;
    recordView(id, 'open');
    setOpenPostId(id);
    setActiveView('post');
  }, [activeView, openPostId]);

  const handleBackFromPost = useCallback(() => {
    setOpenPostId(null);
    setActiveView(prevView.current);
  }, []);

  const handleNewStory = useCallback(() => {
    prevView.current = activeView === 'post' ? prevView.current : activeView;
    setActiveView('new');
  }, [activeView]);

  // Mobile/narrow — use the normal router-based layout
  if (Platform.OS !== 'web' || width < 768) {
    return <>{children}</>;
  }

  // Desktop — fully self-contained
  const showCatBar = activeView === 'home';

  return (
    <View style={{ flex: 1, flexDirection: 'column' }}>
      {/* Router children hidden off-screen to keep auth/session alive */}
      <View style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}>
        {children}
      </View>

      {/* 3-column layout */}
      <View style={[s.root, { flex: 1 }]}>
        <LeftSidebar activeView={activeView} setActiveView={setActiveView} onNewStory={handleNewStory} />

        <View style={s.centerCol}>
          {showCatBar && <CategoryBar active={activeTopic} onSelect={setActiveTopic} />}

          {activeView === 'home' && <HomeCenter topic={activeTopic} onOpenPost={handleOpenPost} />}
          {activeView === 'explore' && <ExploreCenter onOpenPost={handleOpenPost} />}
          {activeView === 'notifications' && <NotificationsCenter />}
          {activeView === 'profile' && <ProfileCenter onOpenPost={handleOpenPost} />}
          {activeView === 'post' && openPostId && <PostDetail postId={openPostId} onBack={handleBackFromPost} />}
          {activeView === 'new' && (
            <NewStoryCenter
              onDone={() => { setActiveView(prevView.current); }}
              onCancel={() => { setActiveView(prevView.current); }}
            />
          )}
          {activeView === 'footer' && <FooterAdmin />}
        </View>

        <RightSidebar onOpenPost={handleOpenPost} />
      </View>
    </View>
  );
}

// ── Styles — theme-aware function ─────────────────────────
// Called inside each component: const s = makeS(useTheme().colors)
function makeS(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', backgroundColor: c.bg, maxWidth: 1440, alignSelf: 'center', width: '100%' },

  // Left sidebar
  leftSidebar: { width: 190, backgroundColor: c.bg2, borderRightWidth: 1, borderRightColor: c.border, paddingHorizontal: 14, paddingTop: 20, paddingBottom: 16, flexShrink: 0 },
  logoWrap: { marginBottom: 24 },
  logo: { color: c.text, fontSize: 20, fontWeight: '900', letterSpacing: -0.5 },
  logoAccent: { color: ACCENT },
  nav: { gap: 2, marginBottom: 8 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 10 },
  navItemActive: { borderLeftWidth: 3, borderLeftColor: ACCENT, paddingLeft: 7 },
  navLabel: { color: c.text2, fontSize: 14, fontWeight: '500' },
  navLabelActive: { color: ACCENT, fontWeight: '700' },
  sidebarLabel: { color: ACCENT, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  newBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: ACCENT, paddingVertical: 11, marginTop: 14, marginBottom: 10 },
  newBtnText: { color: '#000', fontWeight: '800', fontSize: 13 },
  userPill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, padding: 10 },
  userPillAvatar: { width: 34, height: 34, borderRadius: 17 },
  userPillName: { color: c.text, fontSize: 12, fontWeight: '700' },
  userPillHandle: { color: c.muted, fontSize: 10 },

  // Mini card (left sidebar)
  miniCard: { flexDirection: 'row', gap: 7, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border },
  miniThumb: { width: 60, height: 46, borderRadius: 5, flexShrink: 0 },
  miniTopic: { color: ACCENT, fontSize: 8, fontWeight: '800', letterSpacing: 0.6, marginBottom: 1 },
  miniTitle: { color: c.text, fontSize: 11, fontWeight: '700', lineHeight: 15 },
  miniTime: { color: c.muted, fontSize: 10, marginTop: 2 },

  // Category bar — flat underline chips
  catBar: { backgroundColor: c.bg2, borderBottomWidth: 1, borderBottomColor: c.border },
  catScroll: { paddingHorizontal: 16, paddingVertical: 0 },
  catChip: { height: 42, paddingHorizontal: 14, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginRight: 2 },
  catChipActive: { borderBottomColor: ACCENT },
  catChipText: { color: c.muted, fontSize: 13, fontWeight: '600' },
  catChipTextActive: { color: ACCENT, fontWeight: '800' },

  // Center column
  centerCol: { flex: 1, borderRightWidth: 1, borderRightColor: c.border, minWidth: 0 },
  exploreHeader: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.bg },
  exploreTitle: { color: c.text, fontSize: 20, fontWeight: '900' },

  // Explore chips — flat underline
  chipRow: { backgroundColor: c.bg2, borderBottomWidth: 1, borderBottomColor: c.border, height: 42, justifyContent: 'center' },
  chipScroll: { paddingHorizontal: 16 },
  chip: { height: 42, paddingHorizontal: 14, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginRight: 2 },
  chipActive: { borderBottomColor: ACCENT },
  chipText: { color: c.muted, fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: ACCENT, fontWeight: '800' },

  // Section bar
  sectionBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.bg },
  sectionDot: { width: 8, height: 8, borderRadius: 4 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },

  // Grid cards
  gridRow: { flexDirection: 'row', paddingHorizontal: 10, gap: 10, marginTop: 10 },
  gridCell: { flex: 1 },
  gridCard: { backgroundColor: c.card, borderBottomWidth: 1, borderBottomColor: c.border, overflow: 'hidden', marginBottom: 10 },
  gridCover: { width: '100%', height: 150 },
  gridCoverEmpty: { width: '100%', height: 150, backgroundColor: c.bg2 },
  gridBody: { padding: 10, gap: 4 },
  gridTopic: { color: ACCENT, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  gridTitle: { color: c.text, fontSize: 13, fontWeight: '800', lineHeight: 18 },
  gridMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  gridAuthor: { color: c.muted, fontSize: 10, flex: 1 },
  gridDot: { color: c.muted, fontSize: 10 },
  gridTime: { color: c.muted, fontSize: 10 },

  // Hero (image left, text right)
  hero: { borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.card },
  heroInner: { flexDirection: 'row' },
  heroImg: { width: '55%', height: 300 },
  heroText: { flex: 1, padding: 18, gap: 8, justifyContent: 'center' },
  heroTopicLabel: { color: ACCENT, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  heroTitle: { color: c.text, fontSize: 22, fontWeight: '900', lineHeight: 29, letterSpacing: -0.4 },
  heroExcerpt: { color: c.muted, fontSize: 13, lineHeight: 19 },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  heroAvatar: { width: 20, height: 20, borderRadius: 10 },
  heroAuthor: { color: c.muted, fontSize: 12 },
  heroDot: { color: c.muted },
  heroTime: { color: c.muted, fontSize: 12 },

  // Feed divider
  feedDivider: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: c.bg, borderBottomWidth: 1, borderBottomColor: c.border },
  feedDividerText: { color: ACCENT, fontSize: 10, fontWeight: '800', letterSpacing: 1 },

  // Post detail
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 },
  backBtnText: { color: ACCENT, fontSize: 14, fontWeight: '700' },
  detailTopic: { color: ACCENT, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 8 },
  detailTitle: { color: c.text, fontSize: 26, fontWeight: '900', lineHeight: 34, letterSpacing: -0.5, marginBottom: 12 },
  detailMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  detailAvatar: { width: 32, height: 32, borderRadius: 16 },
  detailAuthor: { color: c.text, fontSize: 13, fontWeight: '700' },
  detailTime: { color: c.muted, fontSize: 12 },
  detailCover: { width: '100%', height: 340, borderRadius: 10, marginBottom: 20 },
  detailBody: { color: c.text2, fontSize: 16, lineHeight: 28 },

  // Notifications
  notifRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderBottomWidth: 1, borderBottomColor: c.border },
  notifUnread: { backgroundColor: c.bg2 },
  notifAvatar: { width: 38, height: 38, borderRadius: 19 },
  notifText: { color: c.text2, fontSize: 13, lineHeight: 18 },
  notifTime: { color: c.muted, fontSize: 11, marginTop: 3 },
  notifDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: ACCENT, marginTop: 5 },

  // Right sidebar
  rightSidebar: { width: 240, backgroundColor: c.bg2, flexShrink: 0, paddingHorizontal: 14, paddingTop: 16 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, paddingHorizontal: 14, paddingVertical: 9, marginBottom: 14, borderBottomWidth: 1, borderBottomColor: c.border },
  searchInput: { flex: 1, color: c.text, fontSize: 13, outlineStyle: 'none' } as any,
  widget: { backgroundColor: c.card, marginBottom: 14, overflow: 'hidden', borderBottomWidth: 1, borderBottomColor: c.border },
  widgetTitle: { color: c.text, fontSize: 12, fontWeight: '900', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.border, letterSpacing: 0.5 },
  rightItem: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 10, borderBottomWidth: 1, borderBottomColor: c.border },
  rightTopic: { color: ACCENT, fontSize: 8, fontWeight: '800', letterSpacing: 0.6, marginBottom: 1 },
  rightTitle: { color: c.text, fontSize: 12, fontWeight: '700', lineHeight: 16, marginBottom: 3 },
  rightMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rightAuthor: { color: c.muted, fontSize: 10 },
  rightDot: { color: c.muted, fontSize: 10 },
  rightTime: { color: c.muted, fontSize: 10 },
  rightThumb: { width: 66, height: 50, borderRadius: 5, flexShrink: 0 },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border },
  trendHash: { color: ACCENT, fontSize: 12, fontWeight: '900' },
  trendName: { flex: 1, color: c.text, fontSize: 12, fontWeight: '600' },
  trendCount: { color: c.muted, fontSize: 11 },
  });
}
