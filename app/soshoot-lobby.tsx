/**
 * SoShoot Lobby — browse / create multiplayer rooms.
 * Requires the user to be logged in (redirects to login if not).
 */
import {
  View,
  Text,
  FlatList,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/providers/AuthProvider';
import { listRooms, createRoom, joinRoom, type SoShootRoom } from '@/services/soshoot';

const ORANGE = '#f97316';
const BG = '#0d0d14';
const CARD = '#141420';
const BORDER = '#2a2a3a';

export default function SoShootLobbyScreen() {
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const qc = useQueryClient();

  const [showCreate, setShowCreate] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [maxPlayers, setMaxPlayers] = useState('8');

  // ── Redirect if not logged in ──────────────────────────────
  if (!user) {
    return (
      <View style={[styles.center, { backgroundColor: BG }]}>
        <Ionicons name="lock-closed-outline" size={48} color={ORANGE} />
        <Text style={styles.bigText}>Sign in to play</Text>
        <Text style={styles.sub}>You need an account to join multiplayer matches.</Text>
        <Pressable style={styles.btn} onPress={() => router.push('/(auth)/login')}>
          <Text style={styles.btnText}>Sign In</Text>
        </Pressable>
      </View>
    );
  }

  // ── Data ───────────────────────────────────────────────────
  const { data: rooms = [], isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['soshoot_rooms'],
    queryFn: listRooms,
    refetchInterval: 8000,
  });

  const { mutate: doCreate, isPending: creating } = useMutation({
    mutationFn: () => createRoom(user.id, roomName.trim() || `${profile?.username ?? 'Player'}'s room`, parseInt(maxPlayers, 10) || 8),
    onSuccess: (room) => {
      setShowCreate(false);
      setRoomName('');
      qc.invalidateQueries({ queryKey: ['soshoot_rooms'] });
      router.push({ pathname: '/soshoot', params: { roomId: room.id } });
    },
    onError: (e: any) => Alert.alert('Error', e.message ?? 'Could not create room'),
  });

  const { mutate: doJoin, isPending: joining } = useMutation({
    mutationFn: (roomId: string) => joinRoom(roomId, user.id).then(() => roomId),
    onSuccess: (roomId) => {
      qc.invalidateQueries({ queryKey: ['soshoot_rooms'] });
      router.push({ pathname: '/soshoot', params: { roomId } });
    },
    onError: (e: any) => Alert.alert('Error', e.message ?? 'Could not join room'),
  });

  const renderRoom = useCallback(({ item }: { item: SoShootRoom }) => {
    const isFull = (item.player_count ?? 0) >= item.max_players;
    const isPlaying = item.status === 'playing';
    return (
      <Pressable
        style={[styles.roomCard, isFull && styles.roomCardDim]}
        onPress={() => !isFull && doJoin(item.id)}
        disabled={isFull || joining}
      >
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Text style={styles.roomName} numberOfLines={1}>{item.name}</Text>
            {isPlaying && (
              <View style={styles.liveChip}>
                <View style={styles.liveDot} />
                <Text style={styles.liveText}>LIVE</Text>
              </View>
            )}
          </View>
          <Text style={styles.roomMeta}>
            {item.player_count ?? 0} / {item.max_players} players
          </Text>
        </View>
        <View style={[styles.joinBtn, isFull && styles.joinBtnDim]}>
          <Text style={styles.joinBtnText}>{isFull ? 'Full' : isPlaying ? 'Watch' : 'Join'}</Text>
        </View>
      </Pressable>
    );
  }, [joining, doJoin]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color="#fff" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Strike Force</Text>
          <Text style={styles.titleSub}>Multiplayer Lobby</Text>
        </View>
        <Pressable style={styles.createBtn} onPress={() => setShowCreate(true)}>
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={styles.createBtnText}>New Room</Text>
        </Pressable>
      </View>

      {/* Info strip */}
      <View style={styles.infoStrip}>
        <Ionicons name="people-outline" size={15} color={ORANGE} />
        <Text style={styles.infoText}>
          Up to 8 players share one game — scores update live.
        </Text>
      </View>

      {/* Room list */}
      {isLoading ? (
        <ActivityIndicator color={ORANGE} style={{ marginTop: 60 }} />
      ) : (
        <FlatList
          data={rooms}
          keyExtractor={(r) => r.id}
          renderItem={renderRoom}
          contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 80 }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={ORANGE} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="game-controller-outline" size={48} color="#374151" />
              <Text style={styles.emptyText}>No open rooms yet.</Text>
              <Text style={styles.emptySub}>Create one and invite friends!</Text>
            </View>
          }
        />
      )}

      {/* Solo play button */}
      <View style={[styles.soloBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable style={styles.soloBtn} onPress={() => router.push('/soshoot')}>
          <Ionicons name="person-outline" size={18} color="#fff" style={{ marginRight: 6 }} />
          <Text style={styles.soloBtnText}>Play Solo</Text>
        </Pressable>
      </View>

      {/* Create room modal */}
      <Modal visible={showCreate} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create Room</Text>

            <Text style={styles.label}>Room Name</Text>
            <TextInput
              style={styles.input}
              value={roomName}
              onChangeText={setRoomName}
              placeholder={`${profile?.username ?? 'Player'}'s room`}
              placeholderTextColor="#4b5563"
              maxLength={40}
              returnKeyType="done"
            />

            <Text style={styles.label}>Max Players (2–16)</Text>
            <TextInput
              style={styles.input}
              value={maxPlayers}
              onChangeText={setMaxPlayers}
              keyboardType="number-pad"
              maxLength={2}
              returnKeyType="done"
            />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <Pressable style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setShowCreate(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.modalBtn, styles.confirmBtn]} onPress={() => doCreate()} disabled={creating}>
                {creating
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={styles.confirmText}>Deploy</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  backBtn: { padding: 6, backgroundColor: '#1a1a2a', borderRadius: 20 },
  title: { color: '#fff', fontSize: 20, fontWeight: '900', letterSpacing: -0.4 },
  titleSub: { color: '#6b7280', fontSize: 12 },
  createBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: ORANGE, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  createBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  infoStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1a1a2a', marginHorizontal: 12, borderRadius: 10, padding: 10, marginBottom: 4 },
  infoText: { color: '#9ca3af', fontSize: 12, flex: 1 },
  roomCard: { backgroundColor: CARD, borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  roomCardDim: { opacity: 0.5 },
  roomName: { color: '#fff', fontWeight: '700', fontSize: 15, flex: 1 },
  roomMeta: { color: '#6b7280', fontSize: 12 },
  liveChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ef4444', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#fff' },
  liveText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  joinBtn: { backgroundColor: ORANGE, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  joinBtnDim: { backgroundColor: '#374151' },
  joinBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  empty: { alignItems: 'center', marginTop: 60, gap: 8 },
  emptyText: { color: '#9ca3af', fontSize: 16, fontWeight: '700' },
  emptySub: { color: '#4b5563', fontSize: 13 },
  soloBar: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 20, paddingTop: 12, backgroundColor: BG, borderTopWidth: 1, borderTopColor: BORDER },
  soloBtn: { backgroundColor: '#1f2937', borderRadius: 12, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  soloBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  bigText: { color: '#fff', fontSize: 22, fontWeight: '900' },
  sub: { color: '#6b7280', fontSize: 14, textAlign: 'center' },
  btn: { backgroundColor: ORANGE, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 12, marginTop: 8 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#161620', borderRadius: 18, padding: 22, width: '100%', maxWidth: 380, borderWidth: 1, borderColor: BORDER },
  modalTitle: { color: '#fff', fontSize: 20, fontWeight: '900', marginBottom: 18 },
  label: { color: '#9ca3af', fontSize: 12, fontWeight: '700', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: '#0d0d14', borderRadius: 10, borderWidth: 1, borderColor: BORDER, color: '#fff', padding: 12, fontSize: 15, marginBottom: 14 },
  modalBtn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cancelBtn: { backgroundColor: '#1f2937' },
  cancelText: { color: '#9ca3af', fontWeight: '700' },
  confirmBtn: { backgroundColor: ORANGE },
  confirmText: { color: '#fff', fontWeight: '900', fontSize: 15 },
});
