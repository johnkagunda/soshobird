/**
 * FooterAdmin — admin-only dashboard for managing footer items.
 * Renders inline in the desktop center column (activeView === 'footer').
 *
 * Features:
 *  - View all items grouped by category
 *  - Add new item with: category (dropdown), title, link, caption, sort_order, is_active
 *  - Edit any field inline
 *  - Delete items
 *  - Toggle active/inactive
 */
import {
  View, Text, Pressable, TextInput, ScrollView,
  StyleSheet, Switch, ActivityIndicator, Alert,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchAllFooterItems, createFooterItem, updateFooterItem, deleteFooterItem,
  CATEGORIES, type FooterItem, type FooterCategory,
} from '@/services/footer';

const BG     = '#0a0a0a';
const CARD   = '#111111';
const BORDER = '#1e1e1e';
const ACCENT = '#f97316';
const MUTED  = '#6b7280';
const TEXT   = '#f4f4f4';
const TEXT2  = '#9ca3af';

const CAT_COLORS: Record<FooterCategory, string> = {
  about:    '#3b82f6',
  policy:   '#8b5cf6',
  contacts: '#10b981',
  socials:  '#f59e0b',
  brands:   '#ef4444',
};

type EditState = Partial<Omit<FooterItem, 'id' | 'created_at' | 'updated_at'>>;

const BLANK: EditState = {
  category: 'about', title: '', link: '', caption: '', sort_order: 0, is_active: true,
};

export default function FooterAdmin() {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [newItem, setNewItem] = useState<EditState>({ ...BLANK });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editState, setEditState] = useState<EditState>({});
  const [activeCategory, setActiveCategory] = useState<FooterCategory | 'all'>('all');

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['footer-items-admin'],
    queryFn: fetchAllFooterItems,
  });

  const { mutate: doCreate, isPending: creating } = useMutation({
    mutationFn: () => createFooterItem({
      category: newItem.category ?? 'about',
      title: newItem.title?.trim() ?? '',
      link: newItem.link?.trim() || null,
      caption: newItem.caption?.trim() || null,
      sort_order: Number(newItem.sort_order ?? 0),
      is_active: newItem.is_active ?? true,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['footer-items-admin'] });
      qc.invalidateQueries({ queryKey: ['footer-items'] });
      setNewItem({ ...BLANK });
      setAdding(false);
    },
    onError: (e: any) => alert(e.message),
  });

  const { mutate: doUpdate } = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: EditState }) => updateFooterItem(id, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['footer-items-admin'] });
      qc.invalidateQueries({ queryKey: ['footer-items'] });
      setEditingId(null);
    },
    onError: (e: any) => alert(e.message),
  });

  const { mutate: doDelete } = useMutation({
    mutationFn: (id: string) => deleteFooterItem(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['footer-items-admin'] });
      qc.invalidateQueries({ queryKey: ['footer-items'] });
    },
    onError: (e: any) => alert(e.message),
  });

  const { mutate: doToggle } = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      updateFooterItem(id, { is_active }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['footer-items-admin'] });
      qc.invalidateQueries({ queryKey: ['footer-items'] });
    },
  });

  const confirmDelete = (id: string, title: string) => {
    if (typeof window !== 'undefined') {
      if (window.confirm(`Delete "${title}"?`)) doDelete(id);
    } else {
      Alert.alert('Delete', `Delete "${title}"?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => doDelete(id) },
      ]);
    }
  };

  const startEdit = (item: FooterItem) => {
    setEditingId(item.id);
    setEditState({
      category: item.category, title: item.title,
      link: item.link ?? '', caption: item.caption ?? '',
      sort_order: item.sort_order, is_active: item.is_active,
    });
  };

  const saveEdit = (id: string) => {
    doUpdate({ id, patch: {
      category: editState.category,
      title: editState.title?.trim(),
      link: editState.link?.trim() || null,
      caption: editState.caption?.trim() || null,
      sort_order: Number(editState.sort_order ?? 0),
      is_active: editState.is_active,
    }});
  };

  const filtered = activeCategory === 'all'
    ? items
    : items.filter(i => i.category === activeCategory);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: BG }} contentContainerStyle={{ padding: 24, paddingBottom: 80 }}>
      {/* Header */}
      <View style={d.header}>
        <View>
          <Text style={d.pageTitle}>Footer Manager</Text>
          <Text style={d.pageSubtitle}>Manage links, socials and info shown in the site footer</Text>
        </View>
        <Pressable style={d.addBtn} onPress={() => setAdding(v => !v)}>
          <Feather name={adding ? 'x' : 'plus'} size={16} color="#fff" />
          <Text style={d.addBtnText}>{adding ? 'Cancel' : 'Add Item'}</Text>
        </Pressable>
      </View>

      {/* Add form */}
      {adding && (
        <View style={d.form}>
          <Text style={d.formTitle}>New Footer Item</Text>

          {/* Category selector */}
          <Text style={d.label}>Category</Text>
          <View style={d.catRow}>
            {CATEGORIES.map(c => (
              <Pressable
                key={c.key}
                style={[d.catChip, newItem.category === c.key && { backgroundColor: CAT_COLORS[c.key], borderColor: CAT_COLORS[c.key] }]}
                onPress={() => setNewItem(p => ({ ...p, category: c.key }))}
              >
                <Text style={[d.catChipText, newItem.category === c.key && { color: '#fff', fontWeight: '800' }]}>
                  {c.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={d.label}>Title *</Text>
          <TextInput
            style={d.input}
            value={newItem.title}
            onChangeText={v => setNewItem(p => ({ ...p, title: v }))}
            placeholder="e.g. About Us"
            placeholderTextColor={MUTED}
          />

          <Text style={d.label}>Link (optional)</Text>
          <TextInput
            style={d.input}
            value={newItem.link ?? ''}
            onChangeText={v => setNewItem(p => ({ ...p, link: v }))}
            placeholder="https://…"
            placeholderTextColor={MUTED}
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={d.label}>Caption (optional)</Text>
          <TextInput
            style={d.input}
            value={newItem.caption ?? ''}
            onChangeText={v => setNewItem(p => ({ ...p, caption: v }))}
            placeholder="Short description"
            placeholderTextColor={MUTED}
          />

          <View style={d.row}>
            <View style={{ flex: 1 }}>
              <Text style={d.label}>Sort Order</Text>
              <TextInput
                style={d.input}
                value={String(newItem.sort_order ?? 0)}
                onChangeText={v => setNewItem(p => ({ ...p, sort_order: parseInt(v) || 0 }))}
                keyboardType="number-pad"
                placeholderTextColor={MUTED}
              />
            </View>
            <View style={d.switchRow}>
              <Text style={d.label}>Active</Text>
              <Switch
                value={newItem.is_active ?? true}
                onValueChange={v => setNewItem(p => ({ ...p, is_active: v }))}
                trackColor={{ true: ACCENT, false: '#374151' }}
                thumbColor="#fff"
              />
            </View>
          </View>

          <Pressable
            style={[d.saveBtn, (!newItem.title?.trim() || creating) && d.saveBtnDim]}
            onPress={() => doCreate()}
            disabled={!newItem.title?.trim() || creating}
          >
            {creating
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text style={d.saveBtnText}>Add to Footer</Text>
            }
          </Pressable>
        </View>
      )}

      {/* Filter tabs */}
      <View style={d.filterRow}>
        {(['all', ...CATEGORIES.map(c => c.key)] as const).map(cat => (
          <Pressable
            key={cat}
            style={[d.filterChip, activeCategory === cat && d.filterChipActive]}
            onPress={() => setActiveCategory(cat as any)}
          >
            <Text style={[d.filterChipText, activeCategory === cat && d.filterChipTextActive]}>
              {cat === 'all' ? 'All' : CATEGORIES.find(c => c.key === cat)?.label ?? cat}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Items list */}
      {isLoading ? (
        <ActivityIndicator color={ACCENT} style={{ marginTop: 30 }} />
      ) : filtered.length === 0 ? (
        <Text style={{ color: MUTED, textAlign: 'center', marginTop: 30 }}>No items. Add one above.</Text>
      ) : (
        filtered.map(item => (
          <View key={item.id} style={[d.itemCard, !item.is_active && d.itemCardInactive]}>
            {editingId === item.id ? (
              /* ── Edit mode ── */
              <View style={{ gap: 8 }}>
                <View style={d.catRow}>
                  {CATEGORIES.map(c => (
                    <Pressable
                      key={c.key}
                      style={[d.catChip, editState.category === c.key && { backgroundColor: CAT_COLORS[c.key], borderColor: CAT_COLORS[c.key] }]}
                      onPress={() => setEditState(p => ({ ...p, category: c.key }))}
                    >
                      <Text style={[d.catChipText, editState.category === c.key && { color: '#fff', fontWeight: '800' }]}>
                        {c.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput style={d.input} value={editState.title ?? ''} onChangeText={v => setEditState(p => ({ ...p, title: v }))} placeholder="Title" placeholderTextColor={MUTED} />
                <TextInput style={d.input} value={editState.link ?? ''} onChangeText={v => setEditState(p => ({ ...p, link: v }))} placeholder="Link (https://…)" placeholderTextColor={MUTED} autoCapitalize="none" />
                <TextInput style={d.input} value={editState.caption ?? ''} onChangeText={v => setEditState(p => ({ ...p, caption: v }))} placeholder="Caption" placeholderTextColor={MUTED} />
                <View style={d.row}>
                  <TextInput style={[d.input, { width: 80 }]} value={String(editState.sort_order ?? 0)} onChangeText={v => setEditState(p => ({ ...p, sort_order: parseInt(v) || 0 }))} keyboardType="number-pad" />
                  <View style={d.switchRow}>
                    <Text style={d.label}>Active</Text>
                    <Switch value={editState.is_active ?? true} onValueChange={v => setEditState(p => ({ ...p, is_active: v }))} trackColor={{ true: ACCENT, false: '#374151' }} thumbColor="#fff" />
                  </View>
                  <Pressable style={d.saveBtn} onPress={() => saveEdit(item.id)}>
                    <Text style={d.saveBtnText}>Save</Text>
                  </Pressable>
                  <Pressable style={d.cancelEditBtn} onPress={() => setEditingId(null)}>
                    <Text style={{ color: MUTED, fontSize: 13 }}>Cancel</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              /* ── View mode ── */
              <View style={d.itemRow}>
                <View style={[d.catDot, { backgroundColor: CAT_COLORS[item.category] }]} />
                <View style={{ flex: 1 }}>
                  <Text style={[d.itemTitle, !item.is_active && { color: MUTED }]}>{item.title}</Text>
                  {item.link ? <Text style={d.itemLink} numberOfLines={1}>{item.link}</Text> : null}
                  {item.caption ? <Text style={d.itemCaption}>{item.caption}</Text> : null}
                </View>
                <View style={d.itemActions}>
                  <Switch
                    value={item.is_active}
                    onValueChange={v => doToggle({ id: item.id, is_active: v })}
                    trackColor={{ true: ACCENT, false: '#374151' }}
                    thumbColor="#fff"
                    style={{ transform: [{ scaleX: 0.75 }, { scaleY: 0.75 }] }}
                  />
                  <Pressable onPress={() => startEdit(item)} hitSlop={8}>
                    <Feather name="edit-2" size={15} color={ACCENT} />
                  </Pressable>
                  <Pressable onPress={() => confirmDelete(item.id, item.title)} hitSlop={8}>
                    <Feather name="trash-2" size={15} color="#ef4444" />
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const d = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20 },
  pageTitle: { color: '#fff', fontSize: 22, fontWeight: '900', marginBottom: 2 },
  pageSubtitle: { color: MUTED, fontSize: 13 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: ACCENT, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
  addBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },

  form: { backgroundColor: CARD, borderRadius: 14, padding: 18, marginBottom: 20, borderWidth: 1, borderColor: BORDER, gap: 4 },
  formTitle: { color: '#fff', fontSize: 15, fontWeight: '800', marginBottom: 10 },
  label: { color: TEXT2, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4, marginTop: 8 },
  input: { backgroundColor: '#0d0d0d', borderRadius: 8, borderWidth: 1, borderColor: BORDER, color: '#fff', padding: 10, fontSize: 14 } as any,
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  catChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, backgroundColor: '#1c1c1c', borderWidth: 1.5, borderColor: '#2e2e2e' },
  catChipText: { color: TEXT2, fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  switchRow: { alignItems: 'center', gap: 6, marginTop: 8 },
  saveBtn: { backgroundColor: ACCENT, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  saveBtnDim: { opacity: 0.4 },
  saveBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  cancelEditBtn: { paddingHorizontal: 10, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },

  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: '#1c1c1c', borderWidth: 1, borderColor: '#2e2e2e' },
  filterChipActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  filterChipText: { color: TEXT2, fontSize: 12, fontWeight: '600' },
  filterChipTextActive: { color: '#fff', fontWeight: '800' },

  itemCard: { backgroundColor: CARD, borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: BORDER },
  itemCardInactive: { opacity: 0.55 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  catDot: { width: 10, height: 10, borderRadius: 5, flexShrink: 0 },
  itemTitle: { color: TEXT, fontSize: 14, fontWeight: '700' },
  itemLink: { color: '#3b82f6', fontSize: 11, marginTop: 1 },
  itemCaption: { color: MUTED, fontSize: 11, marginTop: 1 },
  itemActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
