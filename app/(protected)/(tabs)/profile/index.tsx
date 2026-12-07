import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { useAuth } from '@/providers/AuthProvider';
import { useQuery } from '@tanstack/react-query';
import { getPostsByUserId } from '@/services/posts';
import PostListItem from '@/components/PostListItem';
import ProfileHeader from '@/components/ProfileHeader';
import { Redirect } from 'expo-router';

export default function ProfileScreen() {
  const { user } = useAuth();

  // Own profile requires auth
  if (!user) {
    return <Redirect href="/(auth)/login" />;
  }

  return <ProfileContent userId={user.id} />;
}

function ProfileContent({ userId }: { userId: string }) {
  const { data: posts, isLoading } = useQuery({
    queryKey: ['posts', { user_id: userId }],
    queryFn: () => getPostsByUserId(userId),
  });

  return (
    <View className="flex-1 bg-surface">
      <FlatList
        data={posts ?? []}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <PostListItem post={item} />}
        contentContainerStyle={{ paddingBottom: 100 }}
        ListHeaderComponent={() => (
          <>
            <ProfileHeader />
            <Text className="text-white text-sm font-semibold px-4 py-3 border-b border-surface-border">
              Posts
            </Text>
          </>
        )}
        ListEmptyComponent={() =>
          isLoading ? (
            <ActivityIndicator color="#f5c518" className="mt-10" />
          ) : (
            <Text className="text-neutral-500 text-center mt-10">No posts yet.</Text>
          )
        }
      />
    </View>
  );
}
