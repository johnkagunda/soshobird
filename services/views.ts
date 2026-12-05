/**
 * Post view tracking — anonymous, fire-and-forget.
 *
 * Uses a persistent session ID stored in localStorage (web) or
 * a module-level variable (native) so the same device doesn't
 * spam the counter on every re-render.
 *
 * The DB has a unique index on (post_id, session_id, source, hour)
 * so duplicate inserts within the same hour are silently ignored.
 */
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

// ── Session ID ─────────────────────────────────────────────
const SESSION_KEY = 'kf_session_id';
let _memSessionId: string | null = null;

function uuidv4() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function getSessionId(): string {
  if (_memSessionId) return _memSessionId;
  if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
    let id = localStorage.getItem(SESSION_KEY);
    if (!id) { id = uuidv4(); localStorage.setItem(SESSION_KEY, id); }
    _memSessionId = id;
    return id;
  }
  // Native: generate once per app session
  _memSessionId = uuidv4();
  return _memSessionId;
}

// ── Record a view ──────────────────────────────────────────
/**
 * @param postId  UUID of the post being viewed
 * @param source  'open' = user opened the full post
 *                'readmore' = user tapped "Read more" in the feed
 */
export async function recordView(
  postId: string,
  source: 'open' | 'readmore' = 'open'
): Promise<void> {
  try {
    const session_id = getSessionId();
    // Unique constraint on (post_id, session_id, source, hour) prevents duplicates.
    // onConflict: 'ignore' means duplicate inserts are silently dropped.
    await supabase
      .from('post_views')
      .insert({ post_id: postId, session_id, source })
      .throwOnError();
  } catch (_) {
    // Never throw — view tracking must never break the UI
  }
}
