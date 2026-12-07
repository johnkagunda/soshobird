/**
 * PostListItem — grid-style news card.
 * Cover image on top, topic badge, bold title, author + time below.
 * Used in the feed list; variant="hero" renders the large featured layout.
 */
import { View, Text, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import SupabaseImage from './SupabaseImage';
import PostMenu from './PostMenu';
import { useRouter } from 'expo-router';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { recordView } from '@/services/views';
import { Ionicons } from '@expo/vector-icons';

const ADMIN_EMAIL = 'kagundajohn54@gmail.com';

dayjs.extend(relativeTime);

export default function PostListItem({
  post,
  variant = 'card',
  isLastInGroup = true,
}: {
  post: any;
  variant?: 'hero' | 'card';
  isLastInGroup?: boolean;
  replyToUsername?: string | null;
  onReplyPress?: () => void;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const { colors } = useTheme();
  const isAdmin = user?.email === ADMIN_EMAIL;

  const isOwnPost = user?.id === post.user_id;
  const hasCover = Array.isArray(post.images) && post.images.length > 0;

  const openPost = () => {
    recordView(post.id, 'open');
    router.push(`/posts/${post.id}`);
  };

  // ── Hero layout (first post) ──────────────────────────────
  if (variant === 'hero') {
    return (
      <Pressable
        onPress={openPost}
        style={[heroS.card, { backgroundColor: colors.card, borderBottomColor: colors.border }]}
      >
        {hasCover && (
          <SupabaseImage
            bucket="media"
            path={post.images[0]}
            style={heroS.cover}
            transform={{ width: 900, height: 500 }}
          />
        )}
        <View style={heroS.body}>
          {post.topic ? (
            <Text style={[heroS.topic, { color: colors.accent }]}>{post.topic.toUpperCase()}</Text>
          ) : null}
          {post.title ? (
            <Text style={[heroS.title, { color: colors.text }]} numberOfLines={4}>
              {post.title}
            </Text>
          ) : null}
          {post.content ? (
            <Text style={[heroS.excerpt, { color: colors.text2 }]} numberOfLines={3}>
              {post.content}
            </Text>
          ) : null}
          <View style={heroS.meta}>
            <SupabaseImage
              bucket="avatars"
              path={post.user?.avatar_url}
              style={heroS.avatar}
              transform={{ width: 24, height: 24 }}
            />
            <Text style={[heroS.author, { color: colors.muted }]}>
              By {post.user?.full_name ?? 'Author'}
            </Text>
            <Text style={[heroS.dot, { color: colors.muted }]}>·</Text>
            <Text style={[heroS.time, { color: colors.muted }]}>
              {dayjs(post.created_at).fromNow()}
            </Text>
            <View style={{ flex: 1 }} />
            <PostMenu
              postId={post.id}
              postContent={post.content}
              authorName={post.user?.full_name}
              createdAt={post.created_at}
              isOwnPost={isOwnPost}
            />
          </View>
        </View>
      </Pressable>
    );
  }

  // ── Grid card layout ──────────────────────────────────────
  return (
    <Pressable
      onPress={openPost}
      style={[cardS.card, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      {hasCover ? (
        <SupabaseImage
          bucket="media"
          path={post.images[0]}
          style={cardS.cover}
          transform={{ width: 400, height: 240 }}
        />
      ) : (
        <View style={[cardS.coverPlaceholder, { backgroundColor: colors.bg2 }]} />
      )}
      <View style={cardS.body}>
        {post.topic ? (
          <Text style={[cardS.topic, { color: colors.accent }]}>{post.topic.toUpperCase()}</Text>
        ) : null}
        {post.title ? (
          <Text style={[cardS.title, { color: colors.text }]} numberOfLines={3}>
            {post.title}
          </Text>
        ) : (
          <Text style={[cardS.title, { color: colors.text }]} numberOfLines={3}>
            {post.content}
          </Text>
        )}
        <View style={cardS.meta}>
          <Text style={[cardS.author, { color: colors.muted }]} numberOfLines={1}>
            By {post.user?.full_name ?? 'Author'}
          </Text>
          <Text style={[cardS.dot, { color: colors.muted }]}>·</Text>
          <Text style={[cardS.time, { color: colors.muted }]}>
            {dayjs(post.created_at).fromNow(true)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

// ── Hero styles ──────────────────────────────────────────
const heroS = StyleSheet.create({
  card: {
    borderBottomWidth: 1,
    marginBottom: 4,
  },
  cover: {
    width: '100%',
    height: 220,
  },
  body: {
    padding: 14,
    gap: 6,
  },
  topic: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 26,
    letterSpacing: -0.4,
  },
  excerpt: {
    fontSize: 13,
    lineHeight: 19,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  avatar: { width: 20, height: 20, borderRadius: 10 },
  author: { fontSize: 12 },
  dot: { fontSize: 12 },
  time: { fontSize: 12 },
});

// ── Grid card styles ──────────────────────────────────────
const cardS = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 12,
  },
  cover: {
    width: '100%',
    height: 130,
  },
  coverPlaceholder: {
    width: '100%',
    height: 130,
  },
  body: {
    padding: 10,
    gap: 4,
  },
  topic: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  author: { fontSize: 10, fontWeight: '600', flex: 1 },
  dot: { fontSize: 10 },
  time: { fontSize: 10 },
});
