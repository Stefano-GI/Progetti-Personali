# OutCircle - Architettura Tecnica

## 📐 Overview Architetturale

OutCircle segue un'architettura **feature-based modulare** con separazione delle responsabilità, state management centralizzato e servizi isolati.

---

## 🏛️ Principi Architetturali

### 1. Separation of Concerns
Ogni modulo ha una responsabilità specifica:
- **Components**: UI pura, presentational
- **Screens**: Logica di schermata, composition
- **Services**: Business logic, API calls
- **Store**: State management globale
- **Utils**: Funzioni pure, helpers

### 2. Single Responsibility Principle
Ogni file/classe/funzione ha un unico scopo ben definito.

### 3. DRY (Don't Repeat Yourself)
Componenti riutilizzabili, utility functions condivise.

### 4. Type Safety
TypeScript strict mode per prevenire errori a runtime.

---

## 🗂️ Layer Architecture

```
┌─────────────────────────────────────────┐
│         Presentation Layer              │
│  (Screens, Components, Navigation)      │
├─────────────────────────────────────────┤
│         Business Logic Layer            │
│     (Services, Features, Hooks)         │
├─────────────────────────────────────────┤
│         Data Layer                      │
│  (Store, Firebase, API, Cache)          │
├─────────────────────────────────────────┤
│         Infrastructure Layer            │
│    (Utils, Config, Constants)           │
└─────────────────────────────────────────┘
```

---

## 📦 Moduli Principali

### 1. **Components Module**

```
components/
├── common/              # Componenti base riutilizzabili
│   ├── Button.tsx
│   ├── Input.tsx
│   ├── Modal.tsx
│   └── ...
├── cards/               # Card components
│   ├── UserCard.tsx
│   ├── GroupCard.tsx
│   └── ...
└── animations/          # Animated components
    └── ...
```

**Responsabilità**: UI components puri, stateless quando possibile.

**Regole**:
- No business logic
- Props ben tipizzati
- Documentazione inline
- Test unitari

---

### 2. **Screens Module**

```
screens/
├── auth/               # Authentication flows
├── social/             # Social features
├── groups/             # Group management
├── chat/               # Messaging
├── profile/            # User profile
└── missions/           # Gamification
```

**Responsabilità**: Orchestrazione componenti, logica di schermata.

**Pattern**:
```tsx
export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  // 1. Hooks (state, store, services)
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(false);
  
  // 2. Effects
  useEffect(() => {
    fetchData();
  }, []);
  
  // 3. Handlers
  const handleAction = () => { ... };
  
  // 4. Render
  return <View>...</View>;
};
```

---

### 3. **Services Module**

```
services/
├── firebase/           # Firebase integration
│   ├── config.ts
│   ├── authService.ts
│   └── ...
├── matching/           # Matching algorithm
│   └── matchingService.ts
└── itinerary/          # Itinerary generation
    └── itineraryService.ts
```

**Responsabilità**: Business logic, API calls, data transformation.

**Pattern**:
```typescript
export class AuthService {
  static async login(email: string, password: string) {
    // Implementation
  }
  
  static async register(...) {
    // Implementation
  }
}
```

---

### 4. **Store Module (Zustand)**

```
store/
└── index.ts           # All stores
    ├── authStore
    ├── socialStore
    ├── groupStore
    └── ...
```

**Responsabilità**: State management globale.

**Pattern**:
```typescript
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
  logout: () => set({ user: null }),
}));
```

**Quando usare lo Store**:
- ✅ Dati condivisi tra schermate
- ✅ User profile, auth state
- ✅ Cache di dati fetched
- ❌ Local UI state (usa useState)
- ❌ Form state (usa local state)

---

## 🔄 Data Flow

### Pattern: Unidirectional Data Flow

```
User Action → Screen Handler → Service Call → 
→ Update Store → Re-render Components
```

### Esempio: Login Flow

```typescript
// 1. User presses login button
<Button onPress={handleLogin} />

// 2. Screen handler
const handleLogin = async () => {
  setLoading(true);
  
  // 3. Service call
  const firebaseUser = await AuthService.login(email, password);
  const userProfile = await AuthService.getUserProfile(firebaseUser.uid);
  
  // 4. Update store
  setUser(userProfile);
  
  setLoading(false);
};

// 5. Components re-render with new state
const { user } = useAuthStore();
```

---

## 🔐 Firebase Architecture

### Collections Structure

```
users/                       # User profiles
  {userId}/
    - User data

groups/                      # Groups
  {groupId}/
    - Group data
    
connections/                 # User connections
  {connectionId}/
    - Connection data

matches/                     # Match suggestions
  {matchId}/
    - Match data with compatibility

outings/                     # Planned outings
  {outingId}/
    - Outing details with itinerary

chats/                       # Chat conversations
  {chatId}/
    - Chat metadata
    /messages/
      {messageId}/
        - Message data

notifications/               # User notifications
  {userId}/
    /notifications/
      {notificationId}/
        - Notification data
```

### Security Rules Philosophy

**Principle**: Least privilege access

```javascript
// Users can read/write their own data
allow read: if request.auth != null;
allow write: if request.auth.uid == userId;

// Group members can read group data
allow read: if request.auth.uid in resource.data.members;
```

---

## 🚀 Performance Optimizations

### 1. Lazy Loading
```typescript
const LazyScreen = React.lazy(() => import('./HeavyScreen'));
```

### 2. Memoization
```typescript
const MemoizedCard = React.memo(UserCard);

const expensiveValue = useMemo(() => {
  return calculateComplexValue(data);
}, [data]);
```

### 3. Virtualized Lists
```tsx
<FlatList
  data={items}
  renderItem={renderItem}
  removeClippedSubviews
  maxToRenderPerBatch={10}
  windowSize={5}
/>
```

### 4. Image Optimization
- Lazy loading images
- Progressive loading
- Caching strategies

---

## 🧪 Testing Strategy

### Unit Tests
```typescript
// Utils and pure functions
describe('calculateAge', () => {
  it('should calculate age correctly', () => {
    expect(calculateAge(new Date('1995-05-15'))).toBe(28);
  });
});
```

### Integration Tests
```typescript
// Services with mocked dependencies
describe('AuthService', () => {
  it('should login user', async () => {
    const user = await AuthService.login('test@test.com', 'password');
    expect(user).toBeDefined();
  });
});
```

### Component Tests
```typescript
// React components with React Testing Library
describe('Button', () => {
  it('should call onPress when clicked', () => {
    const onPress = jest.fn();
    render(<Button onPress={onPress} title="Click" />);
    fireEvent.press(screen.getByText('Click'));
    expect(onPress).toHaveBeenCalled();
  });
});
```

---

## 🔌 API Integration Patterns

### REST API Pattern (Future)
```typescript
class ApiService {
  private baseURL = 'https://api.outcircle.com';
  
  async get<T>(endpoint: string): Promise<T> {
    const response = await fetch(`${this.baseURL}${endpoint}`);
    return response.json();
  }
  
  async post<T>(endpoint: string, data: any): Promise<T> {
    // Implementation
  }
}
```

### GraphQL Pattern (Future)
```typescript
const QUERY = gql`
  query GetUser($id: ID!) {
    user(id: $id) {
      id
      name
      interests
    }
  }
`;
```

---

## 🎨 Styling Architecture

### Theme System
Centralized theme configuration:
```typescript
// src/theme/theme.ts
export const theme = {
  colors: { ... },
  typography: { ... },
  spacing: { ... },
  borderRadius: { ... },
  shadows: { ... },
};
```

### Styling Pattern
```typescript
const styles = StyleSheet.create({
  container: {
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.background.light,
  },
  title: {
    fontSize: theme.typography.sizes['2xl'],
    fontWeight: '700',
    color: theme.colors.neutral[900],
  },
});
```

---

## 📱 Navigation Architecture

### Stack Pattern
```typescript
<Stack.Navigator>
  <Stack.Screen name="Home" component={HomeScreen} />
  <Stack.Screen name="Detail" component={DetailScreen} />
</Stack.Navigator>
```

### Tab Pattern
```typescript
<Tab.Navigator>
  <Tab.Screen name="Home" component={HomeScreen} />
  <Tab.Screen name="Match" component={MatchScreen} />
</Tab.Navigator>
```

### Deep Linking
```typescript
const linking = {
  prefixes: ['outcircle://', 'https://outcircle.app'],
  config: {
    screens: {
      UserProfile: 'user/:userId',
      GroupDetail: 'group/:groupId',
    },
  },
};
```

---

## 🔄 State Synchronization

### Real-time Updates (Firebase)
```typescript
// Listen to Firestore changes
onSnapshot(doc(db, 'users', userId), (doc) => {
  const userData = doc.data();
  setUser(userData);
});
```

### Optimistic Updates
```typescript
// Update UI immediately, then sync with backend
const handleLike = async () => {
  // Optimistic update
  setLiked(true);
  
  try {
    await likePost(postId);
  } catch (error) {
    // Revert on error
    setLiked(false);
  }
};
```

---

## 🛡️ Error Handling

### Global Error Boundary
```typescript
class ErrorBoundary extends React.Component {
  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Log to error tracking service
    logErrorToService(error, errorInfo);
  }
  
  render() {
    if (this.state.hasError) {
      return <ErrorScreen />;
    }
    return this.props.children;
  }
}
```

### Service Error Handling
```typescript
try {
  const result = await someAsyncOperation();
  return result;
} catch (error) {
  if (error.code === 'auth/user-not-found') {
    throw new AuthError('Utente non trovato');
  }
  throw new AppError('Errore generico');
}
```

---

## 📊 Analytics Architecture

### Event Tracking
```typescript
// Track user actions
analytics.logEvent('user_joined_group', {
  groupId: group.id,
  groupName: group.name,
  timestamp: Date.now(),
});
```

### Screen Tracking
```typescript
// Auto-track screen views
useEffect(() => {
  analytics.logScreenView({
    screen_name: 'HomeScreen',
    screen_class: 'HomeScreen',
  });
}, []);
```

---

## 🚀 Deployment Architecture

### Build Pipeline
```
1. Code Push → GitHub
2. CI/CD (GitHub Actions)
   ├── Lint & Format
   ├── Type Check
   ├── Unit Tests
   └── Build
3. Deploy to App Stores
   ├── iOS (TestFlight → App Store)
   └── Android (Internal Testing → Production)
```

### Environment Configuration
```typescript
const config = {
  development: {
    apiUrl: 'http://localhost:3000',
    firebaseConfig: devFirebaseConfig,
  },
  production: {
    apiUrl: 'https://api.outcircle.app',
    firebaseConfig: prodFirebaseConfig,
  },
};
```

---

## 📈 Scalability Considerations

### 1. Code Splitting
Separate feature modules for lazy loading.

### 2. Database Indexing
```javascript
// Firestore indexes for common queries
users: ['age', 'location', 'interests']
groups: ['isActive', 'location', 'members']
```

### 3. Caching Strategy
- In-memory cache for frequently accessed data
- Firestore persistence for offline support

### 4. Image CDN
Use Firebase Storage with CDN for image delivery.

---

## 🔐 Security Best Practices

1. **Never commit secrets** - Use environment variables
2. **Validate all inputs** - Client and server side
3. **Use HTTPS only** - No plain HTTP requests
4. **Implement rate limiting** - Prevent abuse
5. **Sanitize user data** - Prevent XSS
6. **Use Firebase Security Rules** - Protect data

---

## 📚 Documentation Standards

### Code Documentation
```typescript
/**
 * Calculate compatibility between two users
 * 
 * @param user1 - First user object
 * @param user2 - Second user object
 * @returns Compatibility score with breakdown
 */
export const calculateCompatibility = (
  user1: User,
  user2: User
): CompatibilityScore => {
  // Implementation
};
```

### README per Feature
Ogni feature module dovrebbe avere un README.md con:
- Purpose
- API
- Usage examples
- Dependencies

---

## 🎯 Future Architecture Enhancements

1. **Microservices Backend** - Separate Node.js/Express services
2. **GraphQL API** - More efficient data fetching
3. **Redis Cache** - Faster data access
4. **Elasticsearch** - Advanced search capabilities
5. **WebSockets** - Real-time notifications
6. **ML Service** - AI-powered matching
7. **CDN** - Global content delivery

---

**Document Version**: 1.0  
**Last Updated**: February 2026  
**Maintainer**: OutCircle Dev Team
