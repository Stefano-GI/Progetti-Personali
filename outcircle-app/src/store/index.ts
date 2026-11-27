import { create } from 'zustand';
import { User, Group, Match, Connection, Chat, Notification } from '@types';

// ── Friends Store ─────────────────────────────────────────────────────────────

interface FriendsState {
  friends: User[];
  pendingReceived: { fromUserId: string; createdAt: Date }[];
  pendingSent: string[];
  setFriends: (friends: User[]) => void;
  setPendingReceived: (pending: { fromUserId: string; createdAt: Date }[]) => void;
  addPendingSent: (userId: string) => void;
  removePendingSent: (userId: string) => void;
  removePendingReceived: (fromUserId: string) => void;
  addFriend: (user: User) => void;
  removeFriend: (userId: string) => void;
}

export const useFriendsStore = create<FriendsState>((set) => ({
  friends: [],
  pendingReceived: [],
  pendingSent: [],
  setFriends: (friends) => set({ friends }),
  setPendingReceived: (pending) => set({ pendingReceived: pending }),
  addPendingSent: (userId) => set((s) => ({ pendingSent: [...s.pendingSent, userId] })),
  removePendingSent: (userId) => set((s) => ({ pendingSent: s.pendingSent.filter(id => id !== userId) })),
  removePendingReceived: (fromUserId) => set((s) => ({
    pendingReceived: s.pendingReceived.filter(r => r.fromUserId !== fromUserId),
  })),
  addFriend: (user) => set((s) => ({
    friends: s.friends.some(f => f.id === user.id) ? s.friends : [...s.friends, user],
  })),
  removeFriend: (userId) => set((s) => ({ friends: s.friends.filter(f => f.id !== userId) })),
}));

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setUser: (user: User | null) => void;
  updateUser: (updates: Partial<User>) => void;
  logout: () => void;
}

interface SocialState {
  connections: Connection[];
  matches: Match[];
  suggestedUsers: User[];
  suggestedGroups: Group[];
  setConnections: (connections: Connection[]) => void;
  setMatches: (matches: Match[]) => void;
  setSuggestedUsers: (users: User[]) => void;
  setSuggestedGroups: (groups: Group[]) => void;
  addConnection: (connection: Connection) => void;
}

interface GroupState {
  myGroups: Group[];
  activeGroup: Group | null;
  setMyGroups: (groups: Group[]) => void;
  setActiveGroup: (group: Group | null) => void;
  addGroup: (group: Group) => void;
  updateGroup: (groupId: string, updates: Partial<Group>) => void;
  removeGroup: (groupId: string) => void;
}

interface ChatState {
  chats: Chat[];
  activeChat: Chat | null;
  unreadCount: number;
  setChats: (chats: Chat[]) => void;
  setActiveChat: (chat: Chat | null) => void;
  addChat: (chat: Chat) => void;
  updateUnreadCount: (count: number) => void;
}

// ── Notification Store — SOLO notifiche generali (NO messaggi chat) ───────────
interface NotificationState {
  notifications: Notification[];
  unreadCount: number;
  setNotifications: (notifications: Notification[]) => void;
  addNotification: (notification: Notification) => void;
  markAsRead: (notificationId: string) => void;
  clearAll: () => void;
}

// ── Chat Unread Store — badge SEPARATO per la tab Chat ────────────────────────
interface ChatUnreadState {
  chatUnreadCount: number;
  setChatUnreadCount: (count: number) => void;
  resetChatUnread: () => void;
}

interface AppState {
  isOnboardingComplete: boolean;
  currentLocation: { latitude: number; longitude: number } | null;
  setOnboardingComplete: (complete: boolean) => void;
  setCurrentLocation: (location: { latitude: number; longitude: number } | null) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  setUser: (user) => set({ user, isAuthenticated: !!user, isLoading: false }),
  updateUser: (updates) => set((state) => ({
    user: state.user ? { ...state.user, ...updates } : null,
  })),
  logout: () => set({ user: null, isAuthenticated: false }),
}));

export const useSocialStore = create<SocialState>((set) => ({
  connections: [],
  matches: [],
  suggestedUsers: [],
  suggestedGroups: [],
  setConnections: (connections) => set({ connections }),
  setMatches: (matches) => set({ matches }),
  setSuggestedUsers: (users) => set({ suggestedUsers: users }),
  setSuggestedGroups: (groups) => set({ suggestedGroups: groups }),
  addConnection: (connection) => set((state) => ({
    connections: [...state.connections, connection],
  })),
}));

export const useGroupStore = create<GroupState>((set) => ({
  myGroups: [],
  activeGroup: null,
  setMyGroups: (groups) => set({ myGroups: groups }),
  setActiveGroup: (group) => set({ activeGroup: group }),
  addGroup: (group) => set((state) => ({ myGroups: [...state.myGroups, group] })),
  updateGroup: (groupId, updates) => set((state) => ({
    myGroups: state.myGroups.map(g => g.id === groupId ? { ...g, ...updates } : g),
  })),
  removeGroup: (groupId) => set((state) => ({
    myGroups: state.myGroups.filter(g => g.id !== groupId),
  })),
}));

export const useChatStore = create<ChatState>((set) => ({
  chats: [],
  activeChat: null,
  unreadCount: 0,
  setChats: (chats) => set({ chats }),
  setActiveChat: (chat) => set({ activeChat: chat }),
  addChat: (chat) => set((state) => ({ chats: [...state.chats, chat] })),
  updateUnreadCount: (count) => set({ unreadCount: count }),
}));

// Notification Store — SOLO notifiche generali (no messaggi chat)
// I tipi 'new_message' e 'message_request' NON incrementano il badge del campanello.
export const useNotificationStore = create<NotificationState>((set) => ({
  notifications: [],
  unreadCount: 0,
  setNotifications: (notifications) => set({
    notifications,
    unreadCount: notifications.filter(
      n => !n.isRead && n.type !== 'new_message' && n.type !== 'message_request'
    ).length,
  }),
  addNotification: (notification) => set((state) => {
    const isChatNotif =
      notification.type === 'new_message' || notification.type === 'message_request';
    return {
      notifications: [notification, ...state.notifications],
      unreadCount: (notification.isRead || isChatNotif)
        ? state.unreadCount
        : state.unreadCount + 1,
    };
  }),
  markAsRead: (notificationId) => set((state) => ({
    notifications: state.notifications.map(n =>
      n.id === notificationId ? { ...n, isRead: true } : n
    ),
    unreadCount: Math.max(0, state.unreadCount - 1),
  })),
  clearAll: () => set({ notifications: [], unreadCount: 0 }),
}));

// Chat Unread Store — badge separato per la tab Chat
// Alimentato direttamente da subscribeToChats (somma unreadCount per userId).
export const useChatUnreadStore = create<ChatUnreadState>((set) => ({
  chatUnreadCount: 0,
  setChatUnreadCount: (count) => set({ chatUnreadCount: count }),
  resetChatUnread: () => set({ chatUnreadCount: 0 }),
}));

export const useAppStore = create<AppState>((set) => ({
  isOnboardingComplete: false,
  currentLocation: null,
  setOnboardingComplete: (complete) => set({ isOnboardingComplete: complete }),
  setCurrentLocation: (location) => set({ currentLocation: location }),
}));
