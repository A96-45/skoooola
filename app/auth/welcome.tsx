import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { expectAuthNavigation, logAuthStage } from '../../services/authDiagnostics';

export default function AuthWelcomeScreen() {
  const router = useRouter();
  const { role: paramRole, traceId } = useLocalSearchParams<{
    role?: string;
    traceId?: string;
  }>();
  const { role: authRole, user } = useAuth();

  const targetRole =
    paramRole === 'lecturer' || authRole === 'lecturer' ? 'lecturer' : 'student';

  const [animationValues] = useState(() => ({
    scale: new Animated.Value(0.65),
    opacity: new Animated.Value(0),
    glowScale: new Animated.Value(0.85),
    textTranslate: new Animated.Value(16),
  }));
  const { scale, opacity, glowScale, textTranslate } = animationValues;

  useEffect(() => {
    const entranceAnimation = Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        friction: 6,
        tension: 70,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 450,
        useNativeDriver: true,
      }),
      Animated.timing(textTranslate, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }),
    ]);
    const glowAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(glowScale, {
          toValue: 1.15,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(glowScale, {
          toValue: 0.9,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );

    glowAnimation.start();
    entranceAnimation.start(({ finished }) => {
      if (!finished) return;
      const dest =
        targetRole === 'lecturer' ? '/lecturer/dashboard' : '/student/dashboard';
      if (traceId) {
        logAuthStage(traceId, 'auth_welcome', 'navigating_to_dashboard', { dest });
        expectAuthNavigation(traceId, dest);
      }
      router.replace(dest);
    });

    return () => {
      entranceAnimation.stop();
      glowAnimation.stop();
    };
  }, [glowScale, opacity, router, scale, targetRole, textTranslate, traceId]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.center}>
        <Animated.View
          style={[
            styles.glowRing,
            {
              opacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.logoWrap,
            {
              opacity,
              transform: [{ scale }],
            },
          ]}
        >
          <LinearGradient
            colors={['#00ffd0', '#6366f1']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.logoCircle}
          >
            <Ionicons name="school" size={44} color="#000000" />
          </LinearGradient>
        </Animated.View>

        <Animated.View
          style={[
            styles.textBlock,
            {
              opacity,
              transform: [{ translateY: textTranslate }],
            },
          ]}
        >
          <Text style={styles.title}>Welcome to Skolar</Text>
          <Text style={styles.subtitle}>
            {user?.name ? `${user.name} · ` : ''}
            {targetRole === 'lecturer' ? 'Lecturer Workspace' : 'Student Workspace'}
          </Text>
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  glowRing: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(0, 255, 208, 0.14)',
  },
  logoWrap: {
    marginBottom: 24,
  },
  logoCircle: {
    width: 92,
    height: 92,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#00ffd0',
    shadowOpacity: 0.45,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
  },
  textBlock: {
    alignItems: 'center',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.3,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    fontWeight: '600',
    color: '#00ffd0',
  },
});
