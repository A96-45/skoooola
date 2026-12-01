import { useColorScheme } from '@/hooks/useColorScheme';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LogBox } from 'react-native';
import 'react-native-url-polyfill/auto';
import { AuthProvider } from '../context/AuthContext';
import { ApiProvider } from '../context/ApiContext';
import { ActiveClassProvider } from '../context/ActiveClassContext';
import { AppThemeProvider, useAppTheme } from '../context/ThemeContext';
import '../lib/polyfills';

// Ignore specific LogBox warnings
LogBox.ignoreLogs([
  'Warning: Async Storage has been extracted from react-native core',
  'Setting a timer for a long period of time',
]);

function RootNavigator() {
  const { theme } = useAppTheme();
  return (
    <ThemeProvider value={theme.isDark ? DarkTheme : DefaultTheme}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
        }}
      >
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="lecturer" options={{ headerShown: false }} />
        <Stack.Screen name="student" options={{ headerShown: false }} />
      </Stack>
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