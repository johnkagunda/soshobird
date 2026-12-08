/**
 * Post Detail Screen
 * Layout: ← Back | Topic | Headline | Author + Date | Cover Photo | Content
 *         (Related posts injected mid-article after ~50% of content)
 *         | Comments
 */
import {
  View, Text, ScrollView, Pressable, ActivityIndicator,
  KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getPostById, getPostsReplies, fetchRelatedPosts } from '@/services/posts';
import SupabaseImage from '@/components/SupabaseImage';
import PostMenu from '@/components/PostMenu';
import CommentThread from '@/components/CommentThread';
import PostReplyInput, { PostReplyInputRef } from '@/components/PostReplyInput';
import { useRef, useState, useCallback, useMemo, useEffect } from 'react';
import { hideTabBar, showTabBar } from '@/components/AnimatedTabBar';
import { recordView } from '@/services/views';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

const ACCENT = '#f5c518';

// ── Related post card ─────────────────────────────────────
function RelatedCard({ post }: { post: any }) {
  const router = useRouter();
  const { colors } = useTheme();
  const hasCover = Array.isArray(post.images) && post.images.length > 0;
  return (
    <Pressable
      style={[st.relCard, { backgroundColor: colors.card, borderBottomColor: colors.border }]}
      onPress={() => { recordView(post.id, 'open'); router.push(`/posts/${post.id}`); }}
    >
      {hasCover && (
        <SupabaseImage bucket="media" path={post.images[0]} style={st.relThumb} transform={{ width: 100, height: 80 }} />
      )}
      <View style={{ flex: 1 }}>
        {post.topic ? <Text style={st.relTopic}>{post.topic.toUpperCase()}</Text> : null}
        <Text style={[st.relTitle, { color: colors.text }]} numberOfLines={3}>{post.title}</Text>
        <Text style={[st.relAuthor, { color: colors.muted }]}>{post.user?.full_name ?? 'Author'}</Text>
      </View>
    </Pressable>
  );
}

// ── Main screen ───────────────────────────────────────────
export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const replyInputRef = useRef<PostReplyInputRef>(null);
  const [replyTo, setReplyTo] = useState<{ postId: string; username: string } | null>(null);

  const focusReply = useCallback((commentId: string, username: string) => {
    setReplyTo({ postId: commentId, username });
    replyInputRef.current?.focus();
  }, []);
  const clearReplyTo = useCallback(() => setReplyTo(null), []);

  useEffect(() => { hideTabBar(); return () => showTabBar(); }, []);
  useEffect(() => { if (id) recordView(id, 'open'); }, [id]);

  const { data: post, isLoading } = useQuery({
    queryKey: ['posts', id],
    queryFn: () => getPostById(id),
    staleTime: 5 * 60_000,
  });

  const { data: replies = [] } = useQuery({
    queryKey: ['posts', id, 'replies'],
    queryFn: () => getPostsReplies(id),
  });

  const { data: related = [] } = useQuery({
    queryKey: ['related', post?.topic, id],
    queryFn: () => fetchRelatedPosts(post?.topic ?? null, id),
    enabled: !!post?.topic,
    staleTime: 5 * 60_000,
  });

  // Split replies
  const { topLevel, nestedIds } = useMemo(() => {
    const replyIds = new Set((replies ?? []).map((r: any) => r.id));
    const top: any[] = [];
    const nested = new Set<string>();
    (replies ?? []).forEach((r: any) => {
      if (r.reply_to_id && replyIds.has(r.reply_to_id)) nested.add(r.id);
      else top.push(r);
    });
    return { topLevel: top, nestedIds: nested };
  }, [replies]);

  const allNestedReplies = useMemo(
    () => (replies ?? []).filter((r: any) => nestedIds.has(r.id)),
    [replies, nestedIds]
  );

  if (isLoading) return <ActivityIndicator color={ACCENT} style={{ flex: 1, backgroundColor: colors.bg }} />;
  if (!post) return <Text style={{ color: colors.text, padding: 16 }}>Post not found.</Text>;

  const hasCover = Array.isArray(post.images) && post.images.length > 0;
  const content: string = post.content ?? '';
  const isOwnPost = user?.id === post.user_id;

  // Split content at the last sentence boundary before the midpoint
  // so related posts always appear after a full stop, not mid-sentence
  let firstHalf = content;
  let secondHalf = '';
  const showRelatedMid = (related as any[]).length > 0 && content.length > 300;

  if (showRelatedMid) {
    const mid = Math.floor(content.length / 2);
    // Find the last '. ' or '.\n' at or before the midpoint
    let splitIdx = -1;
    for (let i = mid; i >= 0; i--) {
      if (content[i] === '.' && (content[i + 1] === ' ' || content[i + 1] === '\n' || i === content.length - 1)) {
        splitIdx = i + 1; // include the full stop in first half
        break;
      }
    }
    // If no full stop found before midpoint, search after midpoint
    if (splitIdx === -1) {
      for (let i = mid; i < content.length; i++) {
        if (content[i] === '.' && (content[i + 1] === ' ' || content[i + 1] === '\n' || i === content.length - 1)) {
          splitIdx = i + 1;
          break;
        }
      }
    }
    if (splitIdx > 0) {
      firstHalf = content.slice(0, splitIdx).trim();
      secondHalf = content.slice(splitIdx).trim();
    } else {
      // No full stop at all — fall back to half by character
      firstHalf = content.slice(0, mid);
      secondHalf = content.slice(mid);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Back bar ── */}
        <View style={[st.backBar, { paddingTop: insets.top + 8, backgroundColor: colors.bg, borderBottomColor: colors.border }]}>
          <Pressable onPress={() => router.back()} style={st.backBtn} hitSlop={12}>
            <Ionicons name="arrow-back" size={20} color={colors.text} />
            <Text style={[st.backText, { color: colors.text }]}>Back</Text>
          </Pressable>
          <PostMenu
            postId={post.id}
            postContent={post.content}
            authorName={post.user?.full_name}
            createdAt={post.created_at}
            isOwnPost={isOwnPost}
          />
        </View>

        <View style={{ paddingHorizontal: 16 }}>
          {/* ── Topic ── */}
          {post.topic ? (
            <Text style={st.topic}>{post.topic.toUpperCase()}</Text>
          ) : null}

          {/* ── Headline ── */}
          <Text style={[st.headline, { color: colors.text }]}>{post.title ?? content.slice(0, 100)}</Text>

          {/* ── Author + date ── */}
          <View style={st.authorRow}>
            <SupabaseImage
              bucket="avatars"
              path={post.user?.avatar_url}
              style={st.authorAvatar}
              transform={{ width: 36, height: 36 }}
            />
            <View>
              <Text style={[st.authorName, { color: colors.text }]}>{post.user?.full_name ?? 'Author'}</Text>
              <Text style={[st.authorDate, { color: colors.muted }]}>
                {dayjs(post.created_at).format('MMM D, YYYY')}
              </Text>
            </View>
          </View>
        </View>

        {/* ── Cover photo ── */}
        {hasCover && (
          <SupabaseImage
            bucket="media"
            path={post.images[0]}
            style={st.cover}
            transform={{ width: 900, height: 500 }}
          />
        )}

        <View style={{ paddingHorizontal: 16 }}>
          {/* ── Content first half ── */}
          <Text style={[st.body, { color: colors.text2 }]}>
            {showRelatedMid ? firstHalf : content}
          </Text>

          {/* ── Related posts (mid-article) ── */}
          {showRelatedMid && (related as any[]).length > 0 && (
            <View style={[st.relatedBlock, { borderTopColor: colors.border, borderBottomColor: colors.border }]}>
              <Text style={[st.relatedLabel, { color: colors.text }]}>Related Stories</Text>
              {(related as any[]).map((r: any) => (
                <RelatedCard key={r.id} post={r} />
              ))}
            </View>
          )}

          {/* ── Content second half ── */}
          {showRelatedMid && (
            <Text style={[st.body, { color: colors.text2 }]}>{secondHalf}</Text>
          )}

          {/* ── Related posts at end if content too short ── */}
          {!showRelatedMid && (related as any[]).length > 0 && (
            <View style={[st.relatedBlock, { borderTopColor: colors.border, borderBottomColor: colors.border }]}>
              <Text style={[st.relatedLabel, { color: colors.text }]}>Related Stories</Text>
              {(related as any[]).map((r: any) => (
                <RelatedCard key={r.id} post={r} />
              ))}
            </View>
          )}
        </View>

        {/* ── Comments section ── */}
        <View style={[st.commentsHeader, { borderTopColor: colors.border, borderBottomColor: colors.border }]}>
          <Text style={[st.commentsTitle, { color: colors.text }]}>Comments</Text>
          <Text style={[st.commentsCount, { color: colors.muted }]}>{topLevel.length}</Text>
        </View>

        {topLevel.length === 0 ? (
          <View style={{ alignItems: 'center', paddingVertical: 24, gap: 6 }}>
            <Text style={{ color: colors.muted, fontSize: 14 }}>No comments yet.</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>Be the first to reply</Text>
          </View>
        ) : (
          topLevel.map((item: any) => (
            <CommentThread
              key={item.id}
              comment={item}
              allReplies={allNestedReplies}
              postAuthorId={post.user_id ?? ''}
              onReplyToComment={focusReply}
            />
          ))
        )}
      </ScrollView>

      <PostReplyInput
        ref={replyInputRef}
        postId={id}
        replyTo={replyTo}
        onReplyToClear={clearReplyTo}
      />
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  backBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingBottom: 10,
    borderBottomWidth: 1,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 15, fontWeight: '600' },

  topic: { color: ACCENT, fontSize: 11, fontWeight: '900', letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  headline: { fontSize: 24, fontWeight: '900', lineHeight: 32, letterSpacing: -0.4, marginBottom: 14 },

  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  authorAvatar: { width: 36, height: 36, borderRadius: 18 },
  authorName: { fontSize: 14, fontWeight: '700' },
  authorDate: { fontSize: 12, marginTop: 1 },

  cover: { width: '100%', height: 240, marginBottom: 18 },

  body: { fontSize: 16, lineHeight: 28, marginBottom: 12 },

  relatedBlock: {
    marginVertical: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    gap: 4,
  },
  relatedLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 1, marginBottom: 10 },
  relCard: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    paddingVertical: 10, borderBottomWidth: 1,
  },
  relThumb: { width: 80, height: 65, borderRadius: 4, flexShrink: 0 },
  relTopic: { color: ACCENT, fontSize: 8, fontWeight: '800', letterSpacing: 0.6, marginBottom: 2 },
  relTitle: { fontSize: 13, fontWeight: '700', lineHeight: 17 },
  relAuthor: { fontSize: 10, marginTop: 3 },

  commentsHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 16, paddingVertical: 12,
    marginTop: 8,
    borderTopWidth: 1, borderBottomWidth: 1,
  },
  commentsTitle: { fontSize: 15, fontWeight: '800' },
  commentsCount: { fontSize: 13 },
});
