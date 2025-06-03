import { Ionicons } from '@expo/vector-icons';
import { Stack, usePathname, useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type StudentPaths = '/student/dashboard' | '/student/units' | '/student/profile';

export default function StudentLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const currentPath = usePathname();

  const isActive = (path: StudentPaths) => {
    return currentPath.includes(path);
  };

  const handleNavigation = (path: StudentPaths) => {
    if (currentPath !== path) {
      router.push(path as any);
    }
  };

  return (
    <View style={styles.container}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          animationDuration: 200,
          contentStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Stack.Screen
          name="dashboard"
          options={{
            animation: 'fade',
            animationDuration: 200,
          }}
        />
        <Stack.Screen
          name="units"
          options={{
            animation: 'fade',
            animationDuration: 200,
          }}
        />
        <Stack.Screen
          name="profile"
          options={{
            animation: 'fade',
            animationDuration: 200,
          }}
        />
      </Stack>
      
      {/* Bottom Navigation */}
      <View style={[styles.bottomNav, { paddingBottom: insets.bottom }]}> 
        <TouchableOpacity 
          style={styles.navItem}
          onPress={() => handleNavigation('/student/units')}
        >
          <View style={styles.iconContainer}>
            <Ionicons 
              name="book" 
              size={24} 
              color={isActive('/student/units') ? "#4de1c1" : "#8E8E93"}
            />
            {isActive('/student/units') && <View style={styles.activeIndicator} />}
          </View>
          <Text style={[
            styles.navText, 
            isActive('/student/units') && styles.activeText
          ]}>Units</Text>
        </TouchableOpacity>

        {/* Dashboard Button (Centered) */}
        <TouchableOpacity 
          style={styles.navItem}
          onPress={() => handleNavigation('/student/dashboard')}
        >
          <View style={styles.iconContainer}>
            <Ionicons 
              name="home" 
              size={28} 
              color={isActive('/student/dashboard') ? "#4de1c1" : "#8E8E93"}
            />
            {isActive('/student/dashboard') && <View style={styles.activeIndicator} />}
          </View>
          <Text style={[
            styles.navText, 
            isActive('/student/dashboard') && styles.activeText
          ]}>Dashboard</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.navItem}
          onPress={() => handleNavigation('/student/profile')}
        >
          <View style={styles.iconContainer}>
            <Ionicons 
              name="person" 
              size={24} 
              color={isActive('/student/profile') ? "#4de1c1" : "#8E8E93"}
            />
            {isActive('/student/profile') && <View style={styles.activeIndicator} />}
          </View>
          <Text style={[
            styles.navText, 
            isActive('/student/profile') && styles.activeText
          ]}>Profile</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  bottomNav: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#18181b',
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  iconContainer: {
    alignItems: 'center',
    marginBottom: 4,
  },
  activeIndicator: {
    position: 'absolute',
    top: -8,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#4de1c1',
  },
  navText: {
    color: '#8E8E93',
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
  activeText: {
    color: '#4de1c1',
  },
}); 