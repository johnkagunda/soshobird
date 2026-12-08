import '../globals.css';
import { Stack } from 'expo-router';
import { ThemeProvider as NavThemeProvider, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { AuthProvider } from '@/providers/AuthProvider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NotificationsProvider from '@/providers/NotificationsProvider';
import { View, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { RootSiblingParent } from 'react-native-root-siblings';
import { NotificationBannerProvider } from '@/components/NotificationBanner';
import { useFonts } from 'expo-font';
import { useEffect } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import Ionicons from '@expo/vector-icons/Ionicons';
import Feather from '@expo/vector-icons/Feather';
import DesktopLayout from '@/components/DesktopLayout';
import { ThemeProvider, useTheme } from '@/providers/ThemeProvider';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
    ...Feather.font,
  });

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync();
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <RootSiblingParent>
      <ThemeProvider>
        <AppShellWithTheme />
      </ThemeProvider>
    </RootSiblingParent>
  );
}

function AppShellWithTheme() {
  const { isDark, colors } = useTheme();

  const navTheme = isDark
    ? { ...DarkTheme, colors: { ...DarkTheme.colors, primary: colors.accent, card: colors.bg2, background: colors.bg } }
    : { ...DefaultTheme, colors: { ...DefaultTheme.colors, primary: colors.accent, card: colors.card, background: colors.bg } };

  return (
    <NavThemeProvider value={navTheme}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <NotificationBannerProvider>
            <NotificationsProvider>
              <AppShell />
            </NotificationsProvider>
          </NotificationBannerProvider>
        </AuthProvider>
      </QueryClientProvider>
    </NavThemeProvider>
  );
}

function AppShell() {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const isDesktop = Platform.OS === 'web' && width >= 768;

  if (isDesktop) {
    return (
      <View style={[styles.desktopRoot, { backgroundColor: colors.bg }]}>
        <DesktopLayout>
          <RootStack />
        </DesktopLayout>
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <View style={styles.webOuter}>
        <View style={[styles.webInner, { backgroundColor: colors.bg }]}>
          <RootStack />
        </View>
      </View>
    );
  }

  return <RootStack />;
}

function RootStack() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(protected)" />
      <Stack.Screen name="auth" />
      <Stack.Screen
        name="footer-info"
        options={{ headerShown: false, animation: 'slide_from_bottom' }}
      />
      <Stack.Screen name="+not-found" />
    </Stack>
  );
}

const styles = StyleSheet.create({
  desktopRoot: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  webOuter: {
    flex: 1,
    backgroundColor: '#000',
    alignItems: 'center',
  },
  webInner: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    backgroundColor: '#0f0f0f',
  },
});
