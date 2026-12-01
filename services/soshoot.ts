import { supabase } from '@/lib/supabase';

export type SoShootRoom = {
  id: string;
  name: string;
  host_id: string;
  status: 'waiting' | 'playing' | 'finished';
  max_players: number;
  created_at: string;
  updated_at: string;
  player_count?: number;
};

export type SoShootPlayer = {
  id: string;
  room_id: string;
  user_id: string;
  score: number;
  kills: number;
  status: 'alive' | 'dead';
  joined_at: string;
  profile?: {
    full_name: string | null;
    username: string | null;
    avatar_url: string | null;
  };
};

/** List open rooms with current player count */
export async function listRooms(): Promise<SoShootRoom[]> {
  const { data: rooms, error } = await supabase
    .from('soshoot_rooms')
    .select('*, soshoot_players(count)')
    .in('status', ['waiting', 'playing'])
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (rooms ?? []).map((r: any) => ({
    ...r,
    player_count: r.soshoot_players?.[0]?.count ?? 0,
  }));
}

/** Create a new room, auto-join as host */
export async function createRoom(
  userId: string,
  name: string,
  maxPlayers = 8
): Promise<SoShootRoom> {
  const { data: room, error: re } = await supabase
    .from('soshoot_rooms')
    .insert({ host_id: userId, name, max_players: maxPlayers })
    .select()
    .single();
  if (re) throw re;

  await joinRoom(room.id, userId);
  return room as SoShootRoom;
}

/** Join an existing room */
export async function joinRoom(roomId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('soshoot_players')
    .upsert({ room_id: roomId, user_id: userId, score: 0, kills: 0, status: 'alive' })
    .throwOnError();
  if (error) throw error;
}

/** Leave a room (deletes your player row) */
export async function leaveRoom(roomId: string, userId: string): Promise<void> {
  await supabase
    .from('soshoot_players')
    .delete()
    .eq('room_id', roomId)
    .eq('user_id', userId);
}

/** Get all players in a room with their profiles */
export async function getRoomPlayers(roomId: string): Promise<SoShootPlayer[]> {
  const { data, error } = await supabase
    .from('soshoot_players')
    .select('*, profile:profiles(full_name, username, avatar_url)')
    .eq('room_id', roomId)
    .order('score', { ascending: false });
  if (error) throw error;
  return (data ?? []) as SoShootPlayer[];
}

/** Update score/kills/status for the current player */
export async function updatePlayerStats(
  roomId: string,
  userId: string,
  score: number,
  kills: number,
  status: 'alive' | 'dead' = 'alive'
): Promise<void> {
  await supabase
    .from('soshoot_players')
    .update({ score, kills, status })
    .eq('room_id', roomId)
    .eq('user_id', userId);
}

/** Mark room status */
export async function setRoomStatus(
  roomId: string,
  status: 'waiting' | 'playing' | 'finished'
): Promise<void> {
  await supabase
    .from('soshoot_rooms')
    .update({ status })
    .eq('id', roomId);
}

/** Save final score to history table */
export async function saveSoShootScore(
  userId: string,
  roomId: string,
  score: number,
  kills: number,
  wave: number
): Promise<void> {
  await supabase
    .from('soshoot_scores')
    .insert({ user_id: userId, room_id: roomId, score, kills, wave });
}

/** Top 10 leaderboard for SoShoot (best single-game score per user) */
export async function getSoShootLeaderboard() {
  const { data } = await supabase
    .from('soshoot_scores')
    .select('score, kills, wave, user_id, profiles(full_name, username, avatar_url)')
    .order('score', { ascending: false })
    .limit(10);
  return data ?? [];
}
