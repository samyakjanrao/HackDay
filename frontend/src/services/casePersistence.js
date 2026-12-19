import { isSupabaseConfigured, supabase } from '../lib/supabase.js';

/**
 * Lightweight Supabase Postgres persistence helpers for public.cases and public.messages.
 * Uses only the authenticated browser Supabase client (RLS enforced by Supabase).
 * All helpers fail gracefully with console warnings so offline mode never crashes the UI.
 */

export async function fetchUserCasesAndMessages(userId) {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return null;
  }

  try {
    const [casesRes, messagesRes] = await Promise.all([
      supabase
        .from('cases')
        .select('chat_id, user_id, title, case_number, status, updated_at')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false }),
      supabase
        .from('messages')
        .select('id, chat_id, user_id, role, content, metadata, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true }),
    ]);

    if (casesRes.error) {
      console.warn('[casePersistence] Failed to fetch cases:', casesRes.error.message);
      return null;
    }

    if (messagesRes.error) {
      console.warn('[casePersistence] Failed to fetch messages:', messagesRes.error.message);
      return null;
    }

    const cases = Array.isArray(casesRes.data) ? casesRes.data : [];
    const messagesByChatId = {};

    for (const row of Array.isArray(messagesRes.data) ? messagesRes.data : []) {
      const cid = row?.chat_id;
      if (!cid) continue;
      if (!messagesByChatId[cid]) {
        messagesByChatId[cid] = [];
      }
      messagesByChatId[cid].push(row);
    }

    return { cases, messagesByChatId };
  } catch (err) {
    console.warn('[casePersistence] Network error fetching user cases/messages:', err?.message || err);
    return null;
  }
}

export async function upsertCaseRecord(userId, caseItem) {
  if (!isSupabaseConfigured || !supabase || !userId || !caseItem) {
    return false;
  }

  const chatId = caseItem.chat_id || caseItem.id;
  if (!chatId) return false;

  const row = {
    chat_id: chatId,
    user_id: userId,
    title: caseItem.title || '',
    case_number: caseItem.case_number ?? caseItem.caseNumber ?? '',
    status: caseItem.status || 'under_investigation',
    updated_at: new Date().toISOString(),
  };

  try {
    const { error } = await supabase
      .from('cases')
      .upsert(row, { onConflict: 'chat_id' });

    if (error) {
      console.warn(`[casePersistence] Failed to upsert case '${chatId}':`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[casePersistence] Network error upserting case '${chatId}':`, err?.message || err);
    return false;
  }
}

export async function deleteCaseRecord(userId, chatId) {
  if (!isSupabaseConfigured || !supabase || !userId || !chatId) {
    return false;
  }

  try {
    const { error } = await supabase
      .from('cases')
      .delete()
      .eq('chat_id', chatId)
      .eq('user_id', userId);

    if (error) {
      console.warn(`[casePersistence] Failed to delete case '${chatId}':`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[casePersistence] Network error deleting case '${chatId}':`, err?.message || err);
    return false;
  }
}

export async function insertMessageRecord(userId, chatId, message) {
  if (!isSupabaseConfigured || !supabase || !userId || !chatId || !message) {
    return false;
  }

  const row = {
    chat_id: chatId,
    user_id: userId,
    role: message.role,
    content: message.content ?? '',
    metadata: message.metadata && typeof message.metadata === 'object' ? message.metadata : {},
  };

  try {
    const { error } = await supabase.from('messages').insert(row);
    if (error) {
      console.warn(`[casePersistence] Failed to insert message for '${chatId}':`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[casePersistence] Network error inserting message for '${chatId}':`, err?.message || err);
    return false;
  }
}
