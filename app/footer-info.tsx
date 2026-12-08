/**
 * Footer Info Page — displays the full content of a footer item.
 * Reached by tapping a footer link that has a caption (long content).
 * URL: /footer-info?title=Privacy+Policy&caption=...&category=policy
 */
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/providers/ThemeProvider';

export default function FooterInfoScreen() {
  const { title, caption, category } = useLocalSearchParams<{
    title: string;
    caption: string;
    category: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Header */}
      <View style={[
        s.header,
        { paddingTop: insets.top + 10, backgroundColor: colors.bg2, borderBottomColor: colors.border },
      ]}>
        <Pressable onPress={() => router.back()} style={s.backBtn} hitSlop={12}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
          <Text style={[s.backText, { color: colors.text }]}>Back</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }}>
        {/* Category badge */}
        {category ? (
          <Text style={s.category}>{(category as string).toUpperCase()}</Text>
        ) : null}

        {/* Title */}
        <Text style={[s.title, { color: colors.text }]}>{title}</Text>

        {/* Divider */}
        <View style={[s.divider, { backgroundColor: colors.border }]} />

        {/* Content */}
        <Text style={[s.body, { color: colors.text2 }]}>
          {caption || 'No additional information available.'}
        </Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 15, fontWeight: '600' },
  category: { color: '#f5c518', fontSize: 10, fontWeight: '900', letterSpacing: 1, marginBottom: 10 },
  title: { fontSize: 22, fontWeight: '900', lineHeight: 30, marginBottom: 14 },
  divider: { height: 1, marginBottom: 18 },
  body: { fontSize: 15, lineHeight: 26 },
});
