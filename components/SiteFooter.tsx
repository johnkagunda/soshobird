/**
 * SiteFooter — rendered at the bottom of the desktop layout.
 * Reads footer_items from Supabase grouped by category.
 * Clicking any item with a link opens it; items without links are plain text.
 */
import { View, Text, Pressable, StyleSheet, Linking } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchFooterItems, CATEGORIES, type FooterItem } from '@/services/footer';

const BG     = '#0d0d0d';
const BORDER = '#1e1e1e';
const ACCENT = '#f5c518';
const MUTED  = '#6b7280';
const TEXT   = '#9ca3af';

function groupBy<T extends { category: string }>(items: T[], key: keyof T): Record<string, T[]> {
  return items.reduce((acc, item) => {
    const k = String(item[key]);
    if (!acc[k]) acc[k] = [];
    acc[k].push(item);
    return acc;
  }, {} as Record<string, T[]>);
}

function FooterLink({ item }: { item: FooterItem }) {
  const handlePress = () => {
    if (item.link) Linking.openURL(item.link).catch(() => {});
  };
  return (
    <Pressable onPress={item.link ? handlePress : undefined} style={f.itemWrap}>
      <Text style={[f.itemText, !!item.link && f.itemLink]}>{item.title}</Text>
      {item.caption ? <Text style={f.itemCaption}>{item.caption}</Text> : null}
    </Pressable>
  );
}

export default function SiteFooter() {
  const { data: items = [] } = useQuery({
    queryKey: ['footer-items'],
    queryFn: fetchFooterItems,
    staleTime: 5 * 60_000,
  });

  const grouped = groupBy(items, 'category');

  return (
    <View style={f.root}>
      <View style={f.inner}>
        {CATEGORIES.map(({ key, label }) => {
          const col = grouped[key];
          if (!col || col.length === 0) return null;
          return (
            <View key={key} style={f.col}>
              <Text style={f.colTitle}>{label.toUpperCase()}</Text>
              <View style={f.colDivider} />
              {col.map(item => <FooterLink key={item.id} item={item} />)}
            </View>
          );
        })}
      </View>
      <View style={f.copyright}>
        <Text style={f.copyrightText}>
          © {new Date().getFullYear()} KagundaFlash. All rights reserved.
        </Text>
      </View>
    </View>
  );
}

const f = StyleSheet.create({
  root: { backgroundColor: BG, borderTopWidth: 1, borderTopColor: BORDER, width: '100%' },
  inner: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 32,
    paddingHorizontal: 32, paddingVertical: 28,
    maxWidth: 1440, alignSelf: 'center', width: '100%',
  },
  col: { minWidth: 140, flex: 1 },
  colTitle: { color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginBottom: 10 },
  colDivider: { height: 1, backgroundColor: BORDER, marginBottom: 10 },
  itemWrap: { marginBottom: 8 },
  itemText: { color: TEXT, fontSize: 13, lineHeight: 18 },
  itemLink: { color: TEXT },
  itemCaption: { color: MUTED, fontSize: 11, marginTop: 1 },
  copyright: {
    borderTopWidth: 1, borderTopColor: BORDER,
    paddingHorizontal: 32, paddingVertical: 12,
    maxWidth: 1280, alignSelf: 'center', width: '100%',
  },
  copyrightText: { color: MUTED, fontSize: 12 },
});
