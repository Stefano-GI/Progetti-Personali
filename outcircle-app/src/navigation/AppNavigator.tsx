import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@theme';
import { useAuthStore, useNotificationStore, useChatUnreadStore } from '@store';
import { useAppInit } from '@hooks/useAppInit';

// ─── Placeholder ──────────────────────────────────────────────────────────────
const ComingSoonScreen = ({ navigation }: any) => (
  <SafeAreaView style={cs.safe}>
    <View style={cs.header}>
      <Text
        style={cs.back}
        onPress={() => navigation.goBack()}
        accessibilityRole="button"
        accessibilityLabel="Torna indietro"
      >
        ‹ Indietro
      </Text>
    </View>
    <View style={cs.body}>
      <Text style={cs.emoji}>🚧</Text>
      <Text style={cs.title}>In lavorazione</Text>
      <Text style={cs.sub}>Questa funzione arriverà presto!</Text>
    </View>
  </SafeAreaView>
);
const cs = StyleSheet.create({
  safe:   { flex: 1, backgroundColor: '#080808' },
  header: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 },
  back:   { fontSize: 17, color: '#818CF8', fontWeight: '600' },
  body:   { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  emoji:  { fontSize: 64 },
  title:  { fontSize: 22, fontWeight: '800', color: '#F0F0F0' },
  sub:    { fontSize: 14, color: '#555', textAlign: 'center' },
});

// ─── Screen imports ───────────────────────────────────────────────────────────
import { OnboardingScreen, LoginScreen, RegisterWizardScreen } from '@screens/auth';
import { HomeScreen, MatchScreen, GlobalSearchScreen } from '@screens/social';
import { GroupsScreen, CreateGroupScreen, GroupDetailScreen, GroupSearchScreen } from '@screens/groups';
import { ChatListScreen, ChatDetailScreen } from '@screens/chat';
import { ProfileScreen, EditProfileScreen, UserProfileScreen } from '@screens/profile';
import { EventsScreen, EventDetailScreen } from '@screens/events';
import { GroupItineraryDetailScreen } from '@screens/groups';
import { NotificationsScreen } from '@screens/notifications';
import { ConnectionsScreen } from '@screens/connections';
import { BadgesScreen } from '@screens/badges';
import { MapViewScreen } from '@screens/map';
import { SettingsScreen } from '@screens/settings';
import { ItineraryGeneratorScreen, SavedItinerariesScreen } from '@screens/itinerary';
import { MissionsScreen } from '@screens/missions';
import { TonightScreen } from '@screens/tonight';
import EditGroupScreen from '@screens/groups/EditGroupScreen';
import FriendsListScreen from '@screens/profile/FriendsListScreen';
import ChangePasswordScreen from '@screens/settings/ChangePasswordScreen';
import ChangeEmailScreen from '@screens/settings/ChangeEmailScreen';
import BlockedUsersScreen from '@screens/settings/BlockedUsersScreen';

const Stack = createStackNavigator();
const Tab   = createBottomTabNavigator();

const ONBOARDING_KEY = 'hasSeenOnboarding_v1';

// ─── Badge styles ─────────────────────────────────────────────────────────────
const nb = StyleSheet.create({
  badge:       { position: 'absolute', top: -2, right: -4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: '#6C5CE7', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1.5, borderColor: '#080808' },
  badgeTxt:    { fontSize: 9, fontWeight: '800', color: '#fff' },
  chatBadge:   { position: 'absolute', top: -2, right: -4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: '#7C3AED', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1.5, borderColor: '#080808' },
  chatBadgeTxt:{ fontSize: 9, fontWeight: '800', color: '#fff' },
});

const NotifTabIcon = ({ focused, color }: { focused: boolean; color: string }) => {
  const { unreadCount } = useNotificationStore();
  return (
    <View style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={focused ? 'notifications' : 'notifications-outline'} size={26} color={color} />
      {unreadCount > 0 && (
        <View style={nb.badge}>
          <Text style={nb.badgeTxt}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
        </View>
      )}
    </View>
  );
};

const ChatTabIcon = ({ focused, color }: { focused: boolean; color: string }) => {
  const { chatUnreadCount } = useChatUnreadStore();
  return (
    <View style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={focused ? 'chatbubbles' : 'chatbubbles-outline'} size={26} color={color} />
      {chatUnreadCount > 0 && (
        <View style={nb.chatBadge}>
          <Text style={nb.chatBadgeTxt}>{chatUnreadCount > 99 ? '99+' : chatUnreadCount}</Text>
        </View>
      )}
    </View>
  );
};

// ─── Tab Navigator ────────────────────────────────────────────────────────────
const MainTabNavigator = () => (
  <Tab.Navigator
    screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: theme.colors.primary[500],
      tabBarInactiveTintColor: theme.colors.neutral[500],
      tabBarLabelStyle: { fontSize: theme.typography.sizes.sm, fontWeight: '600', marginBottom: theme.spacing.xs },
      tabBarStyle: { position: 'absolute', borderTopWidth: 0, backgroundColor: theme.colors.surface.base, height: 84, paddingBottom: theme.spacing.sm, paddingTop: theme.spacing.sm, ...theme.shadows.lg },
    }}
  >
    <Tab.Screen name="Home" component={HomeScreen} options={{ tabBarLabel: 'Home', tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? 'home' : 'home-outline'} size={26} color={color} /> }} />
    <Tab.Screen name="Match" component={MatchScreen} options={{ tabBarLabel: 'Scopri', tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? 'compass' : 'compass-outline'} size={26} color={color} /> }} />
    <Tab.Screen name="Groups" component={GroupsScreen} options={{ tabBarLabel: 'Gruppi', tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? 'people' : 'people-outline'} size={26} color={color} /> }} />
    <Tab.Screen name="Chat" component={ChatListScreen} options={{ tabBarLabel: 'Chat', tabBarIcon: ChatTabIcon }} />
    <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarLabel: 'Profilo', tabBarIcon: ({ focused, color }) => <Ionicons name={focused ? 'person' : 'person-outline'} size={26} color={color} /> }} />
  </Tab.Navigator>
);

// ─── Root navigator ───────────────────────────────────────────────────────────
export const AppNavigator = () => {
  const { user } = useAuthStore();
  const isAuthenticated = !!user;

  const [hasSeenOnboarding, setHasSeenOnboarding] = useState<boolean | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_KEY).then(val => {
      setHasSeenOnboarding(val === 'true');
    });
  }, []);

  const handleOnboardingComplete = async () => {
    await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
    setHasSeenOnboarding(true);
  };

  useAppInit(user?.id);

  // Aspetta la lettura da AsyncStorage prima di renderizzare
  if (hasSeenOnboarding === null) return null;

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!isAuthenticated ? (
          <>
            {!hasSeenOnboarding && (
              <Stack.Screen name="Onboarding">
                {(props) => (
                  <OnboardingScreen {...props} onComplete={handleOnboardingComplete} />
                )}
              </Stack.Screen>
            )}
            <Stack.Screen name="Login"    component={LoginScreen} />
            <Stack.Screen name="Register" component={RegisterWizardScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="MainApp"            component={MainTabNavigator} />
            <Stack.Screen name="CreateGroup"        component={CreateGroupScreen} options={{ presentation: 'modal' }} />
            <Stack.Screen name="GroupDetail"        component={GroupDetailScreen} />
            <Stack.Screen name="GroupSearch"         component={GroupSearchScreen} options={{ presentation: 'modal' }} />
            <Stack.Screen name="UserProfile"        component={UserProfileScreen} />
            <Stack.Screen name="EditProfile"        component={EditProfileScreen} />
            <Stack.Screen name="Events"             component={EventsScreen} />
            <Stack.Screen name="EventDetail"        component={EventDetailScreen} />
            <Stack.Screen name="GroupItineraryDetail" component={GroupItineraryDetailScreen} />
            <Stack.Screen name="ChatList"           component={ChatListScreen} />
            <Stack.Screen name="ChatDetail"         component={ChatDetailScreen} />
            <Stack.Screen name="Notifications"      component={NotificationsScreen} />
            <Stack.Screen name="Connections"        component={ConnectionsScreen} />
            <Stack.Screen name="Badges"             component={BadgesScreen} />
            <Stack.Screen name="MapView"            component={MapViewScreen} />
            <Stack.Screen name="Settings"           component={SettingsScreen} />
            <Stack.Screen name="GlobalSearch"       component={GlobalSearchScreen} options={{ presentation: 'modal' }} />
            <Stack.Screen name="Tonight"            component={TonightScreen} />
            <Stack.Screen name="ItineraryGenerator" component={ItineraryGeneratorScreen} />
            <Stack.Screen name="SavedItineraries"   component={SavedItinerariesScreen} />
            <Stack.Screen name="Missions"           component={MissionsScreen} />
            <Stack.Screen name="ComingSoon"         component={ComingSoonScreen} />
            <Stack.Screen name="EditGroup"          component={EditGroupScreen} options={{ presentation: 'modal' }} />
            <Stack.Screen name="FriendsList"        component={FriendsListScreen} />
            <Stack.Screen name="ChangePassword"     component={ChangePasswordScreen} />
            <Stack.Screen name="ChangeEmail"        component={ChangeEmailScreen} />
            <Stack.Screen name="BlockedUsers"       component={BlockedUsersScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};
