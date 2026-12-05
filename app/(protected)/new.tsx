/**
 * New Blog Post — admin only (kagundjohn54@gmail.com).
 * Fields: Title (bold headline) · Topic (category) · Content (body)
 */
import { supabase } from '@/lib/supabase';
import { useState } from 'react';
import {
  View, Text, TextInput, Pressable, KeyboardAvoidingView,
  Platform, Alert, Image, ScrollView, StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/providers/AuthProvider';
import { Ionicons, Entypo } from '@expo/vector-icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Redirect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import SupabaseImage from '@/components/SupabaseImage';

const ADMIN_EMAIL = 'kagundajohn54@gmail.com';

const TOPICS = [
  'News', 'Politics', 'Sports', 'Technology', 'Entertainment',
  'Business', 'Health', 'Science', 'Lifestyle', 'Opinion',
];

async function uriToArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  return response.arrayBuffer();
}

export default function NewPostScreen() {
  const { user } = useAuth();

  if (!user) return <Redirect href="/(auth)/login" />;
  if (user.email !== ADMIN_EMAIL) {
    return (
      <View style={styles.blocked}>
        <Ionicons name="lock-closed-outline" size={52} color="#f97316" />
        <Text style={styles.blockedTitle}>Admin only</Text>
        <Text style={styles.blockedSub}>Only the site admin can publish stories.</Text>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  return <BlogPostEditor user={user} />;
}

function BlogPostEditor({ user }: { user: NonNullable<ReturnType<typeof useAuth>['user']> }) {
  const { profile } = useAuth();
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [content, setContent] = useState('');
  const [image, setImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [showTopics, setShowTopics] = useState(false);
  const queryClient = useQueryClient();

  const uploadImage = async (): Promise<string | undefined> => {
    if (!image) return;
    const mimeType = image.mimeType ?? 'image/jpeg';
    const fileExt = mimeType.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg';
    const path = `${user.id}/${Date.now()}.${fileExt}`;
    const arrayBuffer = await uriToArrayBuffer(image.uri);
    const { data, error } = await supabase.storage
      .from('media')
      .upload(path, arrayBuffer, { contentType: mimeType, upsert: false });
    if (error) throw error;
    return data.path;
  };

  const { mutate, isPending } = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error('A headline is required.');
      if (!content.trim()) throw new Error('Story content is required.');
      const imagePath = image ? await uploadImage() : undefined;
      const { error } = await supabase.from('posts').insert({
        user_id: user.id,
        title: title.trim(),
        topic: topic.trim() || null,
        content: content.trim(),
        images: imagePath ? [imagePath] : [],
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      router.back();
    },
    onError: (err: Error) => Alert.alert('Error', err.message),
  });

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: true, quality: 0.85,
    });
    if (!result.canceled) setImage(result.assets[0]);
  };

  const canPost = title.trim().length > 0 && content.trim().length > 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0f0f0f' }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 120 : 0}
      >
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
          <Text style={styles.headerTitle}>New Story</Text>
          <Pressable
            onPress={() => mutate()}
            disabled={isPending || !canPost}
            style={[styles.publishBtn, (!canPost || isPending) && styles.publishBtnDim]}
          >
            <Text style={styles.publishBtnText}>{isPending ? 'Publishing…' : 'Publish'}</Text>
          </Pressable>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          {/* Author row */}
          <View style={styles.authorRow}>
            <SupabaseImage
              bucket="avatars"
              path={profile?.avatar_url}
              style={styles.avatar}
              transform={{ width: 44, height: 44 }}
            />
            <View>
              <Text style={styles.authorName}>{profile?.full_name ?? 'Admin'}</Text>
              <Text style={styles.authorTag}>KagundaFlash · Admin</Text>
            </View>
          </View>

          {/* Title */}
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Story headline…"
            placeholderTextColor="#4b5563"
            style={styles.titleInput}
            multiline
            maxLength={160}
          />

          {/* Topic picker */}
          <Pressable style={styles.topicRow} onPress={() => setShowTopics(v => !v)}>
            <Ionicons name="pricetag-outline" size={16} color="#f97316" />
            <Text style={[styles.topicText, !topic && { color: '#6b7280' }]}>
              {topic || 'Select a topic…'}
            </Text>
            <Ionicons name={showTopics ? 'chevron-up' : 'chevron-down'} size={16} color="#6b7280" />
          </Pressable>
          {showTopics && (
            <View style={styles.topicGrid}>
              {TOPICS.map(t => (
                <Pressable
                  key={t}
                  style={[styles.topicChip, topic === t && styles.topicChipActive]}
                  onPress={() => { setTopic(t); setShowTopics(false); }}
                >
                  <Text style={[styles.topicChipText, topic === t && styles.topicChipTextActive]}>{t}</Text>
                </Pressable>
              ))}
              <Pressable style={styles.topicChip} onPress={() => { setTopic(''); setShowTopics(false); }}>
                <Text style={styles.topicChipText}>Clear</Text>
              </Pressable>
            </View>
          )}

          {/* Divider */}
          <View style={styles.divider} />

          {/* Content body */}
          <TextInput
            value={content}
            onChangeText={setContent}
            placeholder="Write your story…"
            placeholderTextColor="#4b5563"
            style={styles.contentInput}
            multiline
            textAlignVertical="top"
          />

          {/* Cover image preview */}
          {image && (
            <View style={{ marginTop: 12 }}>
              <Image
                source={{ uri: image.uri }}
                style={{ width: '100%', height: 200, borderRadius: 12, backgroundColor: '#1a1a1a' }}
                resizeMode="cover"
              />
              <Pressable
                onPress={() => setImage(null)}
                style={{ position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 20, padding: 6 }}
              >
                <Ionicons name="close" size={16} color="#fff" />
              </Pressable>
            </View>
          )}

          {/* Toolbar */}
          <View style={styles.toolbar}>
            <Pressable style={styles.toolBtn} onPress={pickImage}>
              <Entypo name="images" size={20} color="#f97316" />
              <Text style={styles.toolBtnText}>{image ? 'Change cover' : 'Add cover image'}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  blocked: { flex: 1, backgroundColor: '#0f0f0f', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  blockedTitle: { color: '#fff', fontSize: 22, fontWeight: '900' },
  blockedSub: { color: '#6b7280', fontSize: 14, textAlign: 'center' },
  backBtn: { marginTop: 8, backgroundColor: '#f97316', paddingHorizontal: 24, paddingVertical: 10, borderRadius: 10 },
  backBtnText: { color: '#fff', fontWeight: '700' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1f1f1f' },
  headerTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  publishBtn: { backgroundColor: '#f97316', paddingHorizontal: 18, paddingVertical: 8, borderRadius: 20 },
  publishBtnDim: { opacity: 0.4 },
  publishBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  form: { padding: 18, paddingBottom: 60 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  authorName: { color: '#fff', fontWeight: '700', fontSize: 14 },
  authorTag: { color: '#f97316', fontSize: 12, marginTop: 1 },
  titleInput: { color: '#fff', fontSize: 24, fontWeight: '900', lineHeight: 32, marginBottom: 16, letterSpacing: -0.5 },
  topicRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1a1a1a', borderRadius: 10, padding: 12, marginBottom: 8 },
  topicText: { flex: 1, color: '#fff', fontSize: 14, fontWeight: '600' },
  topicGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  topicChip: { backgroundColor: '#1f1f1f', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: '#2a2a2a' },
  topicChipActive: { backgroundColor: '#f97316', borderColor: '#f97316' },
  topicChipText: { color: '#9ca3af', fontSize: 13 },
  topicChipTextActive: { color: '#fff', fontWeight: '700' },
  divider: { height: 1, backgroundColor: '#1f1f1f', marginVertical: 16 },
  contentInput: { color: '#d1d5db', fontSize: 16, lineHeight: 26, minHeight: 200 },
  toolbar: { flexDirection: 'row', marginTop: 20, gap: 10 },
  toolBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#1a1a1a', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  toolBtnText: { color: '#9ca3af', fontSize: 13 },
});
