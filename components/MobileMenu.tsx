/**
 * MobileMenu — hamburger button + slide-in drawer containing footer info.
 * Shows on small screens where the desktop footer is hidden.
 */
import {
  View, Text, Pressable, Modal, StyleSheet,
  ScrollView, Linking, Animated, TouchableOpacity,
} from 'react-native';
import { Ionicons, Feather } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { fetchFooterItems, CATEGORIES, type FooterItem } from '@/services/footer';

const BG     = '#111111';
const BORDER = '#1e1e1e';
const ACCENT = '#f5c518';
const TEXT   = '#d1d5db';
const MUTED  = '#6b7280';

function groupBy<T extends { category: string }>(items: T[], key: keyof T) {
  return items.reduce((acc, item) => {
    const k = String(item[key]);
    if (!acc[k]) acc[k] = [];
    acc[k].push(item);
    return acc;
  }, {} as Record<string, T[]>);
}

export default function MobileMenu() {
  const [open, setOpen] = useState(false);
  const slideAnim = useRef(new Animated.Value(300)).current;

  const { data: items = [] } = useQuery({
    queryKey: ['footer-items'],
    queryFn: fetchFooterItems,
    staleTime: 5 * 60_000,
  });

  const grouped = groupBy(items, 'category');

  const openMenu = () => {
    setOpen(true);
    Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 70, friction: 10 }).start();
  };

  const closeMenu = () => {
    Animated.timing(slideAnim, { toValue: 300, useNativeDriver: true, duration: 220 }).start(() => setOpen(false));
  };

  return (
    <>
      {/* Hamburger button */}
      <Pressable onPress={openMenu} style={m.btn} hitSlop={10}>
        <Feather name="menu" size={22} color="#9ca3af" />
      </Pressable>

      {/* Drawer modal */}
      <Modal visible={open} transparent animationType="none" onRequestClose={closeMenu}>
        {/* Backdrop */}
        <TouchableOpacity style={m.backdrop} activeOpacity={1} onPress={closeMenu} />

        {/* Slide-in panel from right */}
        <Animated.View style={[m.drawer, { transform: [{ translateX: slideAnim }] }]}>
          {/* Header */}
          <View style={m.drawerHeader}>
            <Text style={m.drawerTitle}>
              Kagunda<Text style={{ color: ACCENT }}>Flash</Text>
            </Text>
            <Pressable onPress={closeMenu} hitSlop={10}>
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
            {CATEGORIES.map(({ key, label }) => {
              const col = grouped[key];
              if (!col || col.length === 0) return null;
              return (
                <View key={key} style={m.section}>
                  <Text style={m.sectionTitle}>{label.toUpperCase()}</Text>
                  <View style={m.sectionDivider} />
                  {col.map(item => {
                    const isShortLink =
                      item.link &&
                      (item.link.startsWith('mailto:') ||
                       item.link.startsWith('tel:') ||
                       item.link.startsWith('https://') ||
                       item.link.startsWith('http://')) &&
                      (!item.caption || item.caption.length < 60);

                    const handlePress = () => {
                      if (isShortLink) {
                        Linking.openURL(item.link!).catch(() => {});
                        closeMenu();
                      } else if (item.link || item.caption) {
                        closeMenu();
                        router.push({
                          pathname: '/footer-info',
                          params: {
                            title: item.title,
                            caption: item.caption ?? '',
                            category: item.category,
                          },
                        });
                      } else {
                        closeMenu();
                      }
                    };

                    return (
                      <Pressable key={item.id} style={m.item} onPress={handlePress}>
                        <Text style={[m.itemText, (item.link || item.caption) ? { color: '#fff' } : {}]}>
                          {item.title}
                        </Text>
                        {item.caption && item.caption.length < 60
                          ? <Text style={m.itemCaption}>{item.caption}</Text>
                          : null}
                        {(item.link || (item.caption && item.caption.length >= 60))
                          ? <Feather name="chevron-right" size={12} color={MUTED} style={{ marginLeft: 4 }} />
                          : null}
                      </Pressable>
                    );
                  })}
                </View>
              );
            })}

            <Text style={m.copyright}>
              © {new Date().getFullYear()} KagundaFlash
            </Text>
          </ScrollView>
        </Animated.View>
      </Modal>
    </>
  );
}

const m = StyleSheet.create({
  btn: { padding: 4 },
  backdrop: { position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.6)' } as any,
  drawer: {
    position: 'absolute', top: 0, right: 0, bottom: 0,
    width: 290, backgroundColor: BG,
    borderLeftWidth: 1, borderLeftColor: BORDER,
    paddingTop: 0,
  },
  drawerHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: BORDER,
  },
  drawerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  section: { paddingHorizontal: 18, paddingTop: 18 },
  sectionTitle: { color: ACCENT, fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginBottom: 8 },
  sectionDivider: { height: 1, backgroundColor: BORDER, marginBottom: 10 },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  itemText: { color: TEXT, fontSize: 14, flex: 1 },
  itemCaption: { color: MUTED, fontSize: 11 },
  copyright: { color: MUTED, fontSize: 11, textAlign: 'center', marginTop: 24, paddingHorizontal: 18 },
});
