/**
 * BlogPostCard — renders a single blog story in the feed.
 * Shows: title (bold), topic badge, content excerpt, cover image, likes, comments.
 */
import { View, Text, Pressable, Share, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import SupabaseImage from './SupabaseImage';
import PostMenu from './PostMenu';
import { useRouter } from 'expo-router';
import { useAuth } from '@/providers/AuthProvider';
import { useState } from 'react';
import { recordView } from '@/services/views';

dayjs.extend(relativeTime);

const EXCERPT_LEN = 180;

export default function PostListItem({
  post,
  isLastInGroup = true,
}: {
  post: any;
  isLastInGroup?: boolean;
  replyToUsername?: string | null;
  onReplyPress?: () => void;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);

  const handleComment = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    recordView(post.id, 'open');
    router.push(`/posts/${post.id}`);
  };

  const isOwnPost = user?.id === post.user_id;
  const content: string = post.content ?? '';
  const isLong = content.length > EXCERPT_LEN;
  const displayedContent = isLong && !expanded ? content.slice(0, EXCERPT_LEN) : content;
  const hasCover = Array.isArray(post.images) && post.images.length > 0;

  const openPost = () => {
    recordView(post.id, 'open');
    router.push(`/posts/${post.id}`);
  };

  return (
    <Pressable
      onPress={openPost}
      style={[styles.card, !isLastInGroup && styles.cardNoBottom]}
    >
      {/* Topic badge */}
      {post.topic ? (
        <View style={styles.topicBadge}>
          <Text style={styles.topicText}>{post.topic.toUpperCase()}</Text>
        </View>
      ) : null}

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          {/* Title — bold headline */}
          {post.title ? (
            <Text style={styles.title} numberOfLines={expanded ? undefined : 3}>{post.title}</Text>
          ) : null}

          {/* Excerpt */}
          <Text style={styles.excerpt}>
            {displayedContent}
            {isLong && !expanded && (
              <Text
                style={styles.more}
                onPress={(e) => {
                  e.stopPropagation?.();
                  recordView(post.id, 'readmore');
                  setExpanded(true);
                }}
              >
                {'… '}
                <Text style={styles.moreLink}>Read more</Text>
              </Text>
            )}
          </Text>
        </View>

        {/* Cover image thumbnail */}
        {hasCover && (
          <SupabaseImage
            bucket="media"
            path={post.images[0]}
            style={styles.thumb}
            transform={{ width: 120, height: 120 }}
          />
        )}
      </View>

      {/* Full-width cover if no inline thumb */}
      {hasCover && post.title && (
        <SupabaseImage
          bucket="media"
          path={post.images[0]}
          style={styles.coverFull}
          transform={{ width: 800, height: 400 }}
        />
      )}

      {/* Meta row: author · time · actions */}
      <View style={styles.meta}>
        <SupabaseImage
          bucket="avatars"
          path={post.user?.avatar_url}
          style={styles.avatar}
          transform={{ width: 28, height: 28 }}
        />
        <Text style={styles.author} numberOfLines={1}>
          {post.user?.full_name ?? 'Author'}
        </Text>
        <Text style={styles.dot}>·</Text>
        <Text style={styles.time}>{dayjs(post.created_at).fromNow()}</Text>

        <View style={{ flex: 1 }} />

        <PostMenu
          postId={post.id}
          postContent={post.content}
          authorName={post.user?.full_name}
          createdAt={post.created_at}
          isOwnPost={isOwnPost}
        />
      </View>

      {/* Action row */}
      <View style={styles.actions}>
        <Pressable style={styles.actionBtn} onPress={handleComment}>
          <Ionicons name="chatbubble-outline" size={18} color="#6b7280" />
          <Text style={styles.actionCount}>{post?.replies_count ?? 0}</Text>
        </Pressable>

        {/* View count */}
        {(post?.views_count ?? 0) > 0 && (
          <View style={styles.actionBtn}>
            <Ionicons name="eye-outline" size={18} color="#6b7280" />
            <Text style={styles.actionCount}>{post.views_count}</Text>
          </View>
        )}

        <Pressable
          style={styles.actionBtn}
          onPress={(e) => {
            e.stopPropagation();
            Share.share({
              message: `${post.title ?? post.user?.full_name ?? 'Story'} on KagundaFlash: "${content.slice(0, 100)}"`,
              url: `https://kagundaflash.co.ke/posts/${post.id}`,
            });
          }}
        >
          <Ionicons name="share-outline" size={19} color="#6b7280" />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#0f0f0f',
    borderBottomWidth: 1,
    borderBottomColor: '#1f1f1f',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 10,
    gap: 10,
  },
  cardNoBottom: { borderBottomWidth: 0 },
  topicBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#f9731620',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  topicText: { color: '#f97316', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  title: { color: '#ffffff', fontSize: 18, fontWeight: '900', lineHeight: 24, letterSpacing: -0.3, marginBottom: 6 },
  excerpt: { color: '#9ca3af', fontSize: 14, lineHeight: 21 },
  more: { color: '#6b7280' },
  moreLink: { color: '#f97316', fontWeight: '600' },
  thumb: { width: 90, height: 90, borderRadius: 10, flexShrink: 0 },
  coverFull: { width: '100%', height: 200, borderRadius: 12 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatar: { width: 22, height: 22, borderRadius: 11 },
  author: { color: '#6b7280', fontSize: 12, fontWeight: '600', maxWidth: 120 },
  dot: { color: '#374151', fontSize: 12 },
  time: { color: '#4b5563', fontSize: 12 },
  actions: { flexDirection: 'row', gap: 16, paddingTop: 2 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionCount: { color: '#6b7280', fontSize: 13 },
});
