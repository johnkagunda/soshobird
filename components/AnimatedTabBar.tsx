import { Animated, Pressable, View, StyleSheet, Platform, useWindowDimensions, Text } from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useRef, useCallback } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MobileMenu from './MobileMenu';
import { useAuth } from '@/providers/AuthProvider';
import { router } from 'expo-router';
import { useTheme } from '@/providers/ThemeProvider';

// Exported so screens can call it to hide/show the tab bar
let _hideTabBar: (() => void) | null = null;
let _showTabBar: (() => void) | null = null;

export function hideTabBar() { _hideTabBar?.(); }
export function showTabBar() { _showTabBar?.(); }

const TAB_HEIGHT = 56;
const ADMIN_EMAIL = 'kagundajohn54@gmail.com';
const ACCENT = '#f5c518';

export default function AnimatedTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(0)).current;
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const { colors, isDark } = useTheme();

  // Hide entirely on desktop web (sidebar nav takes over)
  if (Platform.OS === 'web' && width >= 768) return null;

  _hideTabBar = useCallback(() => {
    Animated.spring(translateY, {
      toValue: TAB_HEIGHT + insets.bottom,
      useNativeDriver: true,
      bounciness: 0,
    }).start();
  }, [translateY, insets.bottom]);

  _showTabBar = useCallback(() => {
    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      bounciness: 4,
    }).start();
  }, [translateY]);

  const isAdmin = user?.email === ADMIN_EMAIL;

  const icons: Record<string, keyof typeof Feather.glyphMap> = {
    '(home)':      'home',
    discover:      'compass',
    plus:          'edit',
    notifications: 'bell',
    profile:       'user',
  };

  const bgColor = isDark ? '#0f0f0f' : '#ffffff';
  const borderColor = isDark ? '#2a2a2a' : '#e5e7eb';

  return (
    <Animated.View
      style={[
        styles.bar,
        {
          paddingBottom: insets.bottom || 8,
          height: TAB_HEIGHT + (insets.bottom || 8),
          transform: [{ translateY }],
          backgroundColor: bgColor,
          borderTopColor: borderColor,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const focused = state.index === index;

        // Hide plus tab for non-admins
        if (route.name === 'plus' && !isAdmin) return null;

        // Hide notifications tab for unauthenticated users
        if (route.name === 'notifications' && !user) return null;

        const icon = icons[route.name] ?? 'circle';

        const onPress = () => {
          // Profile tab: redirect unauthenticated users to login
          if (route.name === 'profile' && !user) {
            router.push('/(auth)/login');
            return;
          }
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        // For profile tab, show "Sign In" text and icon when not logged in
        const isProfileTab = route.name === 'profile';
        const displayIcon: keyof typeof Feather.glyphMap =
          isProfileTab && !user ? 'log-in' : icon;
        const tabColor = focused ? ACCENT : (isDark ? '#6b7280' : '#9ca3af');

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            style={styles.tab}
            hitSlop={8}
          >
            <Feather name={displayIcon} size={23} color={tabColor} />
            {isProfileTab && !user && (
              <Text style={{ color: tabColor, fontSize: 9, fontWeight: '700', marginTop: 2 }}>
                Sign In
              </Text>
            )}
          </Pressable>
        );
      })}

      {/* Hamburger menu */}
      <View style={styles.tab}>
        <MobileMenu />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    ...Platform.select({
      web: { boxShadow: '0 -2px 12px rgba(0,0,0,0.15)' } as any,
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
        elevation: 12,
      },
    }),
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 10,
  },
});
