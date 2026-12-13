import { useColorScheme } from '@/hooks/useColorScheme';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, LogBox } from 'react-native';
import 'react-native-url-polyfill/auto';
import { AuthProvider } from '../context/AuthContext';
import { ApiProvider } from '../context/ApiContext';
import { ActiveClassProvider } from '../context/ActiveClassContext';
import { AppThemeProvider, useAppTheme } from '../context/ThemeContext';
import { observeAuthNavigationPath } from '../services/authDiagnostics';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../context/ApiContext';
import { supabase } from '../services/supabaseClient';
import * as Notifications from 'expo-notifications';
import * as Network from 'expo-network';
import { registerPushNotifications } from '../services/PushNotifications';
import { flushOutboxToSupabase } from '../services/sync/SupabaseSyncService';
import { registerStudentBackgroundSync, syncStudentData } from '../services/sync/BackgroundSync';
import StudentNotificationToast from '../components/ui/StudentNotificationToast';
import '../lib/polyfills';

// Ignore specific LogBox warnings
LogBox.ignoreLogs([
  'Warning: Async Storage has been extracted from react-native core',
  'Setting a timer for a long period of time',
]);

function RootNavigator() {
  const { theme } = useAppTheme();
  const { user, role } = useAuth();
  const api = useApi();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    observeAuthNavigationPath(pathname);
  }, [pathname]);

  useEffect(() => {
    if (!user?.id) return;
    void registerPushNotifications(user.id).catch(() => undefined);
    if (role === 'student') {
      void registerStudentBackgroundSync().catch((error) => {
        console.warn('Could not schedule student background sync:', error);
      });
    }
    const flushWhenReachable = async () => {
      const state = await Network.getNetworkStateAsync().catch(() => null);
      if (state?.isConnected === false || state?.isInternetReachable === false) return;
      if (role === 'student') void syncStudentData();
      else void flushOutboxToSupabase();
    };
    void flushWhenReachable();
    const networkListener = Network.addNetworkStateListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) {
        if (role === 'student') void syncStudentData();
        else void flushOutboxToSupabase();
      }
    });
    const notificationResponse = (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data as Record<string, unknown>;
      const notificationId = typeof data.notificationId === 'string' ? data.notificationId : null;
      if (notificationId) void api.markAlertRead(notificationId).catch(() => undefined);
      const unitId = typeof data.unitId === 'string' ? data.unitId : null;
      if (unitId) {
        router.push((role === 'lecturer' ? `/lecturer/units/${unitId}` : `/student/unit/${unitId}`) as any);
      } else {
        router.push((role === 'lecturer' ? '/lecturer/alerts' : '/student/alerts') as any);
      }
    };
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(notificationResponse);
    const receivedSubscription = Notifications.addNotificationReceivedListener((notification) => {
      void api.fetchAlerts().catch(() => undefined);
      const data = notification.request.content.data as Record<string, unknown>;
      if (typeof data.unitId === 'string') {
        void api.fetchMyClassDetails().catch(() => undefined);
      }
    });
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) notificationResponse(response);
      void Notifications.clearLastNotificationResponseAsync();
    });
    const appStateListener = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void flushWhenReachable();
        void registerPushNotifications(user.id, false).catch(() => undefined);
      }
    });
    const channel = supabase
      .channel(`app-notifications-${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'user_notifications',
        filter: `recipient_user_id=eq.${user.id}`,
      }, () => { void api.fetchAlerts(); })
      .subscribe();
    return () => {
      appStateListener.remove();
      networkListener.remove();
      responseSubscription.remove();
      receivedSubscription.remove();
      void supabase.removeChannel(channel);
    };
  }, [api, role, router, user?.id]);

  return (
    <ThemeProvider value={theme.isDark ? DarkTheme : DefaultTheme}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
        }}
      >
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="auth/welcome" options={{ headerShown: false }} />
        <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
        <Stack.Screen
          name="auth/lecturer-activate"
          options={{
            headerShown: false,
            presentation: 'transparentModal',
            animation: 'fade',
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen name="lecturer" options={{ headerShown: false }} />
        <Stack.Screen name="student" options={{ headerShown: false }} />
      </Stack>
      <StudentNotificationToast userId={user?.id} role={role} enabled={!!role} />
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const _colorScheme = useColorScheme();
  const [loaded] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  if (!loaded) {
    // Async font loading only occurs in development.
    return null;
  }

  return (
    <AppThemeProvider>
      <AuthProvider>
        <ApiProvider>
          <ActiveClassProvider>
            <RootNavigator />
          </ActiveClassProvider>
        </ApiProvider>
      </AuthProvider>
    </AppThemeProvider>
  );
}
