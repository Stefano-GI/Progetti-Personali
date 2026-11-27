// Types OutCircle - Modelli Dati Completi

export type UserStatus = 'solo' | 'has_group' | 'seeking_friends';

export type PersonalityType = 
  | 'adventurer' 
  | 'socializer' 
  | 'explorer' 
  | 'chill' 
  | 'organizer';

export type SocialEnergy = 'introvert' | 'ambivert' | 'extrovert';

export interface Location {
  latitude: number;
  longitude: number;
  city?: string;
  country?: string;
  address?: string;
}

export interface Interest {
  id: string;
  name: string;
  category: 'sport' | 'culture' | 'food' | 'nightlife' | 'nature' | 'art' | 'tech' | 'wellness' | 'other';
  icon?: string;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  username: string;
  bio?: string;
  avatarUrl?: string;
  dateOfBirth: Date;
  age: number;
  
  // Social Status
  status: UserStatus;
  
  // Personality & Preferences
  personality: PersonalityType;
  socialEnergy: SocialEnergy;
  interests: Interest[];
  
  // Location
  location?: Location;
  isLocationShared: boolean;
  
  // Trust & Gamification
  trustScore: number; // 0-100
  level: number;
  badges: Badge[];
  completedMissions: string[];
  
  // Social Graph
  connections: string[]; // User IDs
  groups: string[]; // Group IDs
  pendingRequests: string[];
  
  // Settings
  isAvailableTonight: boolean;
  maxDistance: number; // km
  preferredAgeRange: { min: number; max: number };
  
  // Metadata
  createdAt: Date;
  lastActive: Date;
  onboardingCompleted: boolean;
}

export interface Group {
  id: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  
  // Type & Status
  type: 'permanent' | 'temporary' | 'auto_generated';
  isActive: boolean;
  
  // Members
  adminId: string;
  members: string[]; // User IDs
  maxMembers: number;
  
  // Interests & Preferences
  interests: Interest[];
  ageRange?: { min: number; max: number };
  
  // Location
  location?: Location;
  
  // Privacy
  isPrivate: boolean;
  requiresApproval: boolean;
  
  // Activities
  upcomingOutings: string[]; // Outing IDs
  pastOutings: string[]; // Outing IDs
  
  // Metadata
  createdAt: Date;
  lastActivityAt: Date;
}

export interface CompatibilityScore {
  overall: number; // 0-100
  breakdown: {
    interests: number;
    distance: number;
    age: number;
    personality: number;
  };
  reasons: string[];
}

export interface Match {
  id: string;
  userId: string;
  targetId: string; // User or Group ID
  targetType: 'user' | 'group';
  compatibility: CompatibilityScore;
  status: 'suggested' | 'pending' | 'accepted' | 'rejected';
  createdAt: Date;
  expiresAt?: Date;
}

export interface Connection {
  id: string;
  user1Id: string;
  user2Id: string;
  status: 'active' | 'inactive';
  sharedExperiences: string[]; // Outing IDs
  connectionStrength: number; // 0-100
  createdAt: Date;
}

export interface Outing {
  id: string;
  title: string;
  description?: string;
  
  // Organization
  organizerId: string;
  groupId?: string;
  participants: string[]; // User IDs
  maxParticipants?: number;
  
  // Timing
  scheduledAt: Date;
  duration?: number; // minutes
  status: 'planned' | 'ongoing' | 'completed' | 'cancelled';
  
  // Location & Activity
  location: Location;
  activityType: string;
  itinerary?: Itinerary;
  
  // Social
  inviteOnly: boolean;
  allowFriendsOfFriends: boolean;
  
  // Metadata
  createdAt: Date;
  updatedAt: Date;
}

export interface ItineraryStop {
  id: string;
  name: string;
  type: 'restaurant' | 'bar' | 'activity' | 'park' | 'venue' | 'other';
  description?: string;
  location: Location;
  estimatedDuration: number; // minutes
  estimatedCost?: number;
  order: number;
  imageUrl?: string;
}

export interface Itinerary {
  id: string;
  outingId?: string;
  groupId?: string;
  
  title: string;
  description?: string;
  
  stops: ItineraryStop[];
  totalDuration: number; // minutes
  estimatedBudget: number;
  
  preferences: {
    budgetLevel: 'low' | 'medium' | 'high';
    activityTypes: string[];
    startTime?: string;
  };
  
  createdAt: Date;
  createdBy: string; // User ID
}

export interface Mission {
  id: string;
  title: string;
  description: string;
  type: 'social' | 'exploration' | 'organizer' | 'connection';
  
  difficulty: 'easy' | 'medium' | 'hard';
  
  // Requirements
  requirements: {
    type: string;
    target: number;
    current?: number;
  }[];
  
  // Rewards
  xpReward: number;
  badgeReward?: string;
  
  // Status
  isActive: boolean;
  expiresAt?: Date;
  
  // Icon & Visual
  icon: string;
  color: string;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  icon: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  earnedAt: Date;
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  
  content: string;
  type: 'text' | 'image' | 'location' | 'outing_invitation';
  
  // Status
  isRead: boolean;
  readBy: string[]; // User IDs (for group chats)
  
  // Metadata
  createdAt: Date;
  updatedAt?: Date;
  deletedAt?: Date;
}

export interface Chat {
  id: string;
  type: '1-1' | 'group';
  
  // Participants
  participants: string[]; // User IDs
  groupId?: string;
  
  // Last Message
  lastMessage?: Message;
  lastMessageAt?: Date;
  
  // Unread
  unreadCount: { [userId: string]: number };
  
  // Metadata
  createdAt: Date;
  isActive: boolean;
}

export interface Notification {
  id: string;
  userId: string;
  
  type: 
    | 'match_found' 
    | 'group_invitation' 
    | 'outing_invitation' 
    | 'new_message' 
    | 'mission_completed'
    | 'badge_earned'
    | 'connection_request';
  
  title: string;
  body: string;
  
  // Action
  actionType?: 'navigate' | 'deep_link';
  actionData?: any;
  
  // Status
  isRead: boolean;
  
  // Metadata
  createdAt: Date;
}

// Form Types
export interface OnboardingData {
  displayName: string;
  username: string;
  dateOfBirth: Date;
  interests: Interest[];
  status: UserStatus;
  personality: PersonalityType;
  socialEnergy: SocialEnergy;
  bio?: string;
  location?: Location;
}

export interface CreateGroupForm {
  name: string;
  description?: string;
  interests: Interest[];
  isPrivate: boolean;
  requiresApproval: boolean;
  maxMembers: number;
}

export interface ItineraryPreferences {
  date: Date;
  startTime: string;
  budget: 'low' | 'medium' | 'high';
  activityTypes: string[];
  location?: Location;
  groupSize?: number;
}
