import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import SupabaseImage from './SupabaseImage';
import PostMenu from './PostMenu';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { likePost, unlikePost, getUserLike } from '@/services/posts';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { useState, useEffect } from 'react';

dayjs.extend(relativeTime);

export default function PostDetails({
  post,
  onReplyPress,
}: {
  post: any;
  onReplyPress?: () => void;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { colors } = useTheme();

  const { data: liked = false } = useQuery({
    queryKey: ['likes', post.id, user?.id],
    queryFn: () => getUserLike(post.id, user!.id),
    enabled: !!user,
    staleTime: 30_000,
  });

  const dbCount: number = post.likes_count ?? 0;
  const [optimisticOffset, setOptimisticOffset] = useState(0);
  const [localLiked, setLocalLiked] = useState<boolean | null>(null);
  const displayLiked = localLiked !== null ? localLiked : liked;
  const displayCount = dbCount + optimisticOffset;

  const { mutate: toggleLike, isPending } = useMutation({
    mutationFn: () =>
      liked ? unlikePost(post.id, user!.id) : likePost(post.id, user!.id),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['likes', post.id, user?.id] });
      await queryClient.cancelQueries({ queryKey: ['posts', post.id] });
      const prevLiked = liked;
      const prevOffset = optimisticOffset;
      setLocalLiked(!liked);
      setOptimisticOffset(liked ? -1 : 1);
      return { prevLiked, prevOffset };
    },
    onError: (_err, _vars, ctx: any) => {
      setLocalLiked(ctx?.prevLiked ?? null);
      setOptimisticOffset(ctx?.prevOffset ?? 0);
    },
    onSuccess: () => {
      queryClient.setQueryData(['likes', post.id, user?.id], !liked);
    },
    onSettled: () => {
      setLocalLiked(null);
      setOptimisticOffset(0);
      queryClient.invalidateQueries({ queryKey: ['likes', post.id, user?.id] });
      queryClient.invalidateQueries({ queryKey: ['posts', post.id] });
    },
  });

  const isOwnPost = user?.id === post.user_id;

  return (
    <View style={{ backgroundColor: colors.bg, padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 12 }}>
      {/* Author row */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <SupabaseImage
          bucket="avatars"
          path={post.user?.avatar_url}
          style={{ width: 48, height: 48, borderRadius: 24 }}
          transform={{ width: 50, height: 50 }}
        />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>{post.user?.full_name}</Text>
          <Text style={{ color: colors.muted, fontSize: 13 }}>@{(post.user?.username ?? '').toLowerCase()}</Text>
        </View>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{dayjs(post.created_at).fromNow()}</Text>
        <PostMenu
          postId={post.id}
          postContent={post.content}
          authorName={post.user?.full_name}
          createdAt={post.created_at}
          isOwnPost={isOwnPost}
        />
      </View>

      {/* Title if present */}
      {post.title ? (
        <Text style={{ color: colors.text, fontWeight: '900', fontSize: 20, lineHeight: 26 }}>{post.title}</Text>
      ) : null}

      {/* Content */}
      <Text style={{ color: colors.text2, fontSize: 16, lineHeight: 24 }}>{post.content}</Text>

      {/* Images */}
      {Array.isArray(post.images) && post.images.length > 0 && (
        <View style={{ gap: 8 }}>
          {post.images.map((image: string) => (
            <SupabaseImage
              key={image}
              bucket="media"
              path={image}
              style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 8 }}
              transform={{ width: 800, height: 450 }}
            />
          ))}
        </View>
      )}

      {/* Stats */}
      <View style={{ flexDirection: 'row', gap: 16, paddingVertical: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border }}>
        <Text style={{ color: colors.muted, fontSize: 13 }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{displayCount}</Text>
          {' likes'}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{post?.replies_count ?? 0}</Text>
          {' replies'}
        </Text>
      </View>

      {/* Actions */}
      <View style={{ flexDirection: 'row', gap: 24 }}>
        <Pressable
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
          disabled={isPending}
          onPress={() => toggleLike()}
        >
          <Ionicons
            name={displayLiked ? 'heart' : 'heart-outline'}
            size={22}
            color={displayLiked ? '#f5c518' : colors.muted}
          />
          <Text style={{ color: displayLiked ? '#f5c518' : colors.muted, fontWeight: '600' }}>
            {displayLiked ? 'Liked' : 'Like'}
          </Text>
        </Pressable>

        <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} onPress={onReplyPress}>
          <Ionicons name="chatbubble-outline" size={22} color={colors.muted} />
          <Text style={{ color: colors.muted }}>Reply</Text>
        </Pressable>
      </View>
    </View>
  );
}
