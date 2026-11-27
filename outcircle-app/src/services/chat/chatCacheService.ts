/**
 * chatCacheService.ts — v4 FINAL
 *
 * FIX DEFINITIVO "database is locked" / "NativeStatement.finalizeAsync":
 *  Il problema è che expo-sqlite async apre più statement concorrenti sullo
 *  stesso file SQLite → OS-level write lock.
 *
 *  Soluzione: usare ESCLUSIVAMENTE l'API **Sync** di expo-sqlite
 *  (openDatabaseSync / runSync / getAllSync / getFirstSync / execSync).
 *  Su React Native il thread JS è single-threaded, quindi le operazioni
 *  sync non bloccano mai la UI quando eseguite dentro Promise/setTimeout.
 *  La write-queue garantisce che non ci siano mai due runSync contemporanei.
 */

import * as SQLite from 'expo-sqlite';
import type { ChatMessage, ChatRoom } from '@services/firebase/chatService';

const DB_PREFIX         = 'outcircle_chat_v2';
const MAX_MSGS_PER_CHAT = 500;

// ─── Stato globale ────────────────────────────────────────────────────────────
let _db: SQLite.SQLiteDatabaseSync | null = null;
let _userId: string | null = null;
let _initDone = false;

// ─── Init (sincrona internamente, esposta come async per compatibilità) ────────
export const initChatCache = async (userId: string): Promise<void> => {
  if (_db && _userId === userId && _initDone) return;

  try {
    if (_db && _userId !== userId) {
      try { _db.closeSync(); } catch {}
      _db = null;
      _initDone = false;
    }

    _userId = userId;
    _db = SQLite.openDatabaseSync(`${DB_PREFIX}_${userId}.db`);

    _db.execSync(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous  = NORMAL;
      PRAGMA cache_size   = 2000;
      PRAGMA temp_store   = MEMORY;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS messages (
        id              TEXT PRIMARY KEY,
        chat_id         TEXT NOT NULL,
        sender_id       TEXT NOT NULL,
        sender_name     TEXT,
        type            TEXT NOT NULL DEFAULT 'text',
        content         TEXT NOT NULL DEFAULT '',
        duration        INTEGER,
        caption         TEXT,
        reply_to_id     TEXT,
        reactions       TEXT DEFAULT '{}',
        status          TEXT DEFAULT 'sent',
        read_by         TEXT DEFAULT '[]',
        delivered_to    TEXT DEFAULT '[]',
        deleted_for     TEXT DEFAULT '[]',
        deleted_for_all INTEGER DEFAULT 0,
        created_at      INTEGER NOT NULL,
        updated_at      INTEGER,
        edited          INTEGER DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_msg_chat ON messages(chat_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS chat_rooms (
        id                     TEXT PRIMARY KEY,
        type                   TEXT NOT NULL DEFAULT '1-1',
        participants           TEXT NOT NULL DEFAULT '[]',
        participant_names      TEXT DEFAULT '{}',
        participant_photos     TEXT DEFAULT '{}',
        group_id               TEXT,
        group_name             TEXT,
        group_avatar           TEXT,
        last_message           TEXT,
        last_message_encrypted TEXT,
        last_message_type      TEXT,
        last_message_at        INTEGER,
        last_sender_id         TEXT,
        unread_count           TEXT DEFAULT '{}',
        request_status         TEXT DEFAULT '{}',
        visible_to             TEXT DEFAULT '[]',
        is_active              INTEGER DEFAULT 1,
        archived               INTEGER DEFAULT 0,
        created_at             INTEGER NOT NULL,
        updated_at             INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_room_ts ON chat_rooms(last_message_at DESC);

      CREATE TABLE IF NOT EXISTS deleted_rooms (
        id         TEXT PRIMARY KEY,
        deleted_at INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS cleared_at (
        chat_id    TEXT NOT NULL,
        user_id    TEXT NOT NULL,
        cleared_ms INTEGER NOT NULL,
        PRIMARY KEY (chat_id, user_id)
      );
    `);

    _initDone = true;
  } catch (e) {
    console.error('[chatCache] init:', e);
  }
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const d = (): SQLite.SQLiteDatabaseSync => {
  if (!_db || !_initDone) throw new Error('[chatCache] DB non inizializzato');
  return _db;
};

const toMs = (v: any): number => {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v?.toDate === 'function') return v.toDate().getTime();
  return new Date(v).getTime() || 0;
};

// ─── Write queue ──────────────────────────────────────────────────────────────
// UNA operazione alla volta, completamente sincrona → impossibile avere lock
let _q: Promise<void> = Promise.resolve();
const enqueue = <T>(fn: () => T): Promise<T> => {
  const p = _q.then(() => {
    try { return fn(); }
    catch (e) { console.error('[chatCache] write error:', e); return undefined as any; }
  });
  _q = p.then(() => {}, () => {});
  return p;
};

// ─── Messages ─────────────────────────────────────────────────────────────────

export const getCachedMessages = async (
  chatId: string, limitN = 100, userId?: string,
): Promise<ChatMessage[]> => {
  if (!_initDone) return [];
  try {
    // Leggi il clearedAt dalla tabella dedicata — filtra in lettura senza cancellare
    let clearedAfterMs = 0;
    if (userId) {
      try {
        const row = d().getFirstSync<{ cleared_ms: number } | null>(
          'SELECT cleared_ms FROM cleared_at WHERE chat_id = ? AND user_id = ?',
          [chatId, userId],
        );
        clearedAfterMs = row?.cleared_ms ?? 0;
      } catch {}
    }
    const rows = d().getAllSync<any>(
      `SELECT * FROM messages
       WHERE chat_id = ? AND deleted_for_all = 0
         ${clearedAfterMs > 0 ? `AND created_at > ${clearedAfterMs}` : ''}
       ORDER BY created_at ASC LIMIT ?`,
      [chatId, limitN],
    );
    return rows.map(rowToMsg);
  } catch (e) {
    console.error('[chatCache] getCachedMessages:', e);
    return [];
  }
};

export const saveMessages = (messages: ChatMessage[]): Promise<void> =>
  enqueue(() => {
    if (!messages.length || !_initDone) return;
    const db = d();
    db.execSync('BEGIN');
    try {
      for (const m of messages) {
        db.runSync(
          `INSERT OR REPLACE INTO messages
            (id,chat_id,sender_id,sender_name,type,content,duration,caption,
             reply_to_id,reactions,status,read_by,delivered_to,deleted_for,
             deleted_for_all,created_at,updated_at,edited)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [
            m.id, m.chatId, m.senderId, m.senderName ?? null,
            m.type, m.content, m.duration ?? null, m.caption ?? null,
            m.replyToId ?? null, JSON.stringify(m.reactions ?? {}), m.status,
            JSON.stringify(m.readBy ?? []), JSON.stringify(m.deliveredTo ?? []),
            JSON.stringify(m.deletedFor ?? []), m.deletedForAll ? 1 : 0,
            toMs(m.createdAt), m.updatedAt ? toMs(m.updatedAt) : null,
            m.edited ? 1 : 0,
          ],
        );
      }
      db.execSync('COMMIT');
    } catch (e) {
      try { db.execSync('ROLLBACK'); } catch {}
      throw e;
    }
    // Pruning non bloccante
    const ids = [...new Set(messages.map(m => m.chatId))];
    setTimeout(() => ids.forEach(id => { try { pruneChat(id); } catch {} }), 100);
  });

const pruneChat = (chatId: string) => {
  if (!_initDone) return;
  const r = d().getFirstSync<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM messages WHERE chat_id = ?', [chatId],
  );
  if ((r?.cnt ?? 0) > MAX_MSGS_PER_CHAT) {
    d().runSync(
      `DELETE FROM messages WHERE chat_id = ? AND id NOT IN
       (SELECT id FROM messages WHERE chat_id = ? ORDER BY created_at DESC LIMIT ?)`,
      [chatId, chatId, MAX_MSGS_PER_CHAT],
    );
  }
};

/** Elimina tutti i messaggi di una chat dalla cache locale */
export const deleteCachedMessages = (chatId: string): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    d().runSync('DELETE FROM messages WHERE chat_id = ?', [chatId]);
  });

/**
 * Marca un singolo messaggio come "eliminato per me" nella cache SQLite.
 * Aggiunge userId all'array deletedFor senza toccare gli altri campi.
 */
export const markMessageDeletedForMe = (msgId: string, userId: string): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    const row = d().getFirstSync<{ deleted_for: string } | null>(
      'SELECT deleted_for FROM messages WHERE id = ?', [msgId],
    );
    if (!row) return;
    let arr: string[] = [];
    try { arr = JSON.parse(row.deleted_for ?? '[]'); } catch {}
    if (!arr.includes(userId)) arr.push(userId);
    d().runSync(
      'UPDATE messages SET deleted_for = ? WHERE id = ?',
      [JSON.stringify(arr), msgId],
    );
  });

/**
 * Marca un singolo messaggio come "eliminato per tutti" nella cache SQLite.
 * Svuota il content e imposta deletedForAll = 1.
 */
export const markMessageDeletedForAll = (msgId: string): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    d().runSync(
      'UPDATE messages SET deleted_for_all = 1, content = ? WHERE id = ?',
      ['', msgId],
    );
  });

/**
 * Aggiorna solo le reactions di un messaggio in cache (evita riscrittura completa).
 */
export const updateMessageReactions = (
  msgId: string,
  reactions: Record<string, string[]>,
): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    d().runSync(
      'UPDATE messages SET reactions = ? WHERE id = ?',
      [JSON.stringify(reactions), msgId],
    );
  });

/**
 * Aggiorna status + readBy + deliveredTo di un messaggio in cache.
 * Chiamato dall'onSnapshot quando arriva solo un cambio di stato (nessun re-decrypt necessario).
 */
export const updateMessageStatus = (
  msgId: string,
  status: string,
  readBy: string[],
  deliveredTo: string[],
): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    d().runSync(
      'UPDATE messages SET status = ?, read_by = ?, delivered_to = ? WHERE id = ?',
      [status, JSON.stringify(readBy), JSON.stringify(deliveredTo), msgId],
    );
  });

/**
 * Elimina fisicamente un singolo messaggio dalla cache (per Firestore 'removed').
 */
export const deleteSingleCachedMessage = (msgId: string): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    d().runSync('DELETE FROM messages WHERE id = ?', [msgId]);
  });

/**
 * Salva il timestamp clearedAt per una chat nella tabella dedicata.
 * NON elimina fisicamente i messaggi — li filtra in lettura tramite getCachedMessages.
 * Questo evita di cancellare messaggi nuovi arrivati dopo la cancellazione della chat.
 */
export const saveClearedAt = (chatId: string, userId: string, clearedAtMs: number): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    // Usa una tabella dedicata per tracciare il clearedAt per-chat per-utente
    // Prima assicuriamoci che la tabella esista
    try {
      d().execSync(`
        CREATE TABLE IF NOT EXISTS cleared_at (
          chat_id    TEXT NOT NULL,
          user_id    TEXT NOT NULL,
          cleared_ms INTEGER NOT NULL,
          PRIMARY KEY (chat_id, user_id)
        );
      `);
    } catch {}
    d().runSync(
      `INSERT OR REPLACE INTO cleared_at (chat_id, user_id, cleared_ms)
       VALUES (?, ?, ?)`,
      [chatId, userId, clearedAtMs],
    );
  });

/**
 * Legge il clearedAt salvato per una chat, oppure 0 se non presente.
 */
export const getClearedAt = async (chatId: string, userId: string): Promise<number> => {
  if (!_initDone) return 0;
  try {
    // Crea la tabella se non esiste ancora
    d().execSync(`
      CREATE TABLE IF NOT EXISTS cleared_at (
        chat_id    TEXT NOT NULL,
        user_id    TEXT NOT NULL,
        cleared_ms INTEGER NOT NULL,
        PRIMARY KEY (chat_id, user_id)
      );
    `);
    const row = d().getFirstSync<{ cleared_ms: number } | null>(
      'SELECT cleared_ms FROM cleared_at WHERE chat_id = ? AND user_id = ?',
      [chatId, userId],
    );
    return row?.cleared_ms ?? 0;
  } catch {
    return 0;
  }
};

/**
 * Elimina fisicamente i messaggi precedenti al clearedAt da SQLite.
 * Va chiamata SOLO quando l'utente esegue esplicitamente "elimina chat per me"
 * sullo stesso dispositivo — non da sync remoto, per non toccare messaggi nuovi.
 */
export const pruneMessagesBefore = (chatId: string, clearedAtMs: number): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    d().runSync(
      'DELETE FROM messages WHERE chat_id = ? AND created_at <= ?',
      [chatId, clearedAtMs],
    );
  });

// ─── Chat Rooms ───────────────────────────────────────────────────────────────

export const getCachedRooms = async (userId: string): Promise<ChatRoom[]> => {
  if (!_initDone) return [];
  try {
    const rows = d().getAllSync<any>(
      `SELECT * FROM chat_rooms
       WHERE is_active = 1 AND archived = 0
         AND id NOT IN (SELECT id FROM deleted_rooms)
       ORDER BY last_message_at DESC`,
    );
    return rows.map(rowToRoom).filter(r => {
      if (!r.visibleTo?.length) return true;
      return r.visibleTo.includes(userId);
    });
  } catch (e) {
    console.error('[chatCache] getCachedRooms:', e);
    return [];
  }
};

export const getCachedArchivedRooms = async (userId: string): Promise<ChatRoom[]> => {
  if (!_initDone) return [];
  try {
    const rows = d().getAllSync<any>(
      `SELECT * FROM chat_rooms WHERE is_active = 1 AND archived = 1 ORDER BY last_message_at DESC`,
    );
    return rows.map(rowToRoom).filter(r => !r.visibleTo?.length || r.visibleTo.includes(userId));
  } catch (e) { return []; }
};

export const saveRooms = (rooms: ChatRoom[]): Promise<void> =>
  enqueue(() => {
    if (!rooms.length || !_initDone) return;
    const db = d();
    // Recupera gli ID eliminati per non reinserirli
    const deletedRows = db.getAllSync<{ id: string }>('SELECT id FROM deleted_rooms');
    const deletedSet = new Set(deletedRows.map(r => r.id));
    const toSave = rooms.filter(r => !deletedSet.has(r.id));
    if (!toSave.length) return;
    db.execSync('BEGIN');
    try {
      for (const r of toSave) {
        // Preserva il flag archived se la room esiste già
        const existing = db.getFirstSync<{ archived: number }>(
          'SELECT archived FROM chat_rooms WHERE id = ?', [r.id],
        );
        db.runSync(
          `INSERT OR REPLACE INTO chat_rooms
            (id,type,participants,participant_names,participant_photos,
             group_id,group_name,group_avatar,
             last_message,last_message_encrypted,last_message_type,
             last_message_at,last_sender_id,
             unread_count,request_status,visible_to,
             is_active,archived,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [
            r.id, r.type,
            JSON.stringify(r.participants),
            JSON.stringify(r.participantNames ?? {}),
            JSON.stringify(r.participantPhotos ?? {}),
            r.groupId ?? null, r.groupName ?? null, r.groupAvatar ?? null,
            r.lastMessage ?? null, r.lastMessageEncrypted ?? null,
            r.lastMessageType ?? null,
            r.lastMessageAt ? toMs(r.lastMessageAt) : null,
            r.lastSenderId ?? null,
            JSON.stringify(r.unreadCount ?? {}),
            JSON.stringify(r.requestStatus ?? {}),
            JSON.stringify(r.visibleTo ?? []),
            r.isActive ? 1 : 0,
            existing?.archived ?? 0,   // preserva archived
            toMs(r.createdAt), Date.now(),
          ],
        );
      }
      db.execSync('COMMIT');
    } catch (e) {
      try { db.execSync('ROLLBACK'); } catch {}
      throw e;
    }
  });

/** Elimina una chat dalla cache locale (rooms + messaggi) */
export const deleteCachedRoom = (chatId: string): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    const db = d();
    db.execSync('BEGIN');
    try {
      db.runSync('DELETE FROM messages WHERE chat_id = ?', [chatId]);
      db.runSync('DELETE FROM chat_rooms WHERE id = ?', [chatId]);
      // Persisti l'ID eliminato così non viene reinserito da saveRooms al prossimo onSnapshot
      db.runSync(
        'INSERT OR REPLACE INTO deleted_rooms (id, deleted_at) VALUES (?, ?)',
        [chatId, Date.now()],
      );
      db.execSync('COMMIT');
    } catch (e) {
      try { db.execSync('ROLLBACK'); } catch {}
    }
  });

/** Carica tutti gli ID di chat eliminate (per filtrare al riavvio) */
export const getDeletedRoomIds = async (): Promise<Set<string>> => {
  if (!_initDone) return new Set();
  try {
    const rows = d().getAllSync<{ id: string }>('SELECT id FROM deleted_rooms');
    return new Set(rows.map(r => r.id));
  } catch {
    return new Set();
  }
};

/** Carica la mappa id → deletedAt (ms) per filtrare chat riapparse con nuovi messaggi */
export const getDeletedRoomsMap = async (): Promise<Map<string, number>> => {
  if (!_initDone) return new Map();
  try {
    const rows = d().getAllSync<{ id: string; deleted_at: number }>('SELECT id, deleted_at FROM deleted_rooms');
    return new Map(rows.map(r => [r.id, r.deleted_at]));
  } catch {
    return new Map();
  }
};

/** Archivia / de-archivia una chat nella cache locale */
export const setCachedRoomArchived = (chatId: string, archived: boolean): Promise<void> =>
  enqueue(() => {
    if (!_initDone) return;
    d().runSync(
      'UPDATE chat_rooms SET archived = ? WHERE id = ?',
      [archived ? 1 : 0, chatId],
    );
  });

// ─── Utility ─────────────────────────────────────────────────────────────────

export const getCacheUserId = (): string | null => _userId;

export const clearAllCache = async (): Promise<void> => {
  if (!_initDone) return;
  return enqueue(() => {
    d().execSync('DELETE FROM messages; DELETE FROM chat_rooms;');
  });
};

// ─── Row converters ──────────────────────────────────────────────────────────

const rowToMsg = (row: any): ChatMessage => ({
  id:           row.id,
  chatId:       row.chat_id,
  senderId:     row.sender_id,
  senderName:   row.sender_name ?? undefined,
  type:         row.type,
  content:      row.content,
  duration:     row.duration ?? undefined,
  caption:      row.caption ?? undefined,
  replyToId:    row.reply_to_id ?? undefined,
  reactions:    JSON.parse(row.reactions    ?? '{}'),
  status:       row.status,
  readBy:       JSON.parse(row.read_by      ?? '[]'),
  deliveredTo:  JSON.parse(row.delivered_to ?? '[]'),
  deletedFor:   JSON.parse(row.deleted_for  ?? '[]'),
  deletedForAll: row.deleted_for_all === 1,
  createdAt:    new Date(row.created_at),
  updatedAt:    row.updated_at ? new Date(row.updated_at) : undefined,
  edited:       row.edited === 1,
});

const rowToRoom = (row: any): ChatRoom => ({
  id:                   row.id,
  type:                 row.type,
  participants:         JSON.parse(row.participants       ?? '[]'),
  participantNames:     JSON.parse(row.participant_names  ?? '{}'),
  participantPhotos:    JSON.parse(row.participant_photos ?? '{}'),
  groupId:              row.group_id    ?? undefined,
  groupName:            row.group_name  ?? undefined,
  groupAvatar:          row.group_avatar ?? undefined,
  lastMessage:          row.last_message ?? undefined,
  lastMessageEncrypted: row.last_message_encrypted ?? undefined,
  lastMessageType:      row.last_message_type ?? undefined,
  lastMessageAt:        row.last_message_at ? new Date(row.last_message_at) : undefined,
  lastSenderId:         row.last_sender_id ?? undefined,
  unreadCount:          JSON.parse(row.unread_count   ?? '{}'),
  requestStatus:        JSON.parse(row.request_status ?? '{}'),
  visibleTo:            JSON.parse(row.visible_to     ?? '[]'),
  isActive:             row.is_active === 1,
  createdAt:            new Date(row.created_at),
});