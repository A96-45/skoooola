import { useAuth } from '@/context/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  Animated,
  Dimensions,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import BlockingAuthModal from '../components/BlockingAuthModal';

const { width } = Dimensions.get('window');

const Welcome = () => {
  const { setActiveRole } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [selectedRole, setSelectedRole] = useState<'student' | 'lecturer' | null>(null);

  const scaleStudent = new Animated.Value(1);
  const scaleLecturer = new Animated.Value(1);

  const animatePress = (scale: Animated.Value) => {
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.97, duration: 100, useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 100, useNativeDriver: true }),
    ]).start();
  };

  const handleStudentSelect = () => {
    setSelectedRole('student');
    setShowAuthModal(true);
  };

  const handleLecturerSelect = () => {
    setSelectedRole('lecturer');
    setShowAuthModal(true);
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar barStyle="light-content" backgroundColor="#000000" />
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />

      {/* Background Glow */}
      <LinearGradient
        colors={['#6366f1', 'transparent']}
        style={styles.backgroundGlow}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
      />

      <View style={styles.content}>
        {/* Logo */}
        <View style={styles.logoContainer}>
          <LinearGradient
            colors={['#6366f1', '#818cf8']}
            style={styles.logoCircle}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          >
            <Ionicons name="school" size={32} color="white" />
          </LinearGradient>
        </View>

        {/* Title */}
        <View style={styles.headerContainer}>
          <Text style={styles.title}>Welcome to Skola</Text>
          <Text style={styles.subtitle}>Smart, simple, student-first.</Text>
        </View>

        {/* Interface Cards */}
        <View style={styles.cardsContainer}>
          <TouchableWithoutFeedback onPress={handleStudentSelect}>
            <Animated.View style={[styles.cardWrapper, { transform: [{ scale: scaleStudent }] }]}>
              <BlurView intensity={15} tint="dark" style={styles.card}>
                <View style={styles.cardContent}>
                  <View style={[styles.iconCircle, styles.studentIcon]}>
                    <Ionicons name="book" size={24} color="#60a5fa" />
                  </View>
                  <Text style={styles.cardTitle}>Student Interface</Text>
                  <Text style={styles.cardDescription}>
                    Access your courses and learning materials
                  </Text>
                </View>
              </BlurView>
            </Animated.View>
          </TouchableWithoutFeedback>

          <TouchableWithoutFeedback onPress={handleLecturerSelect}>
            <Animated.View style={[styles.cardWrapper, { transform: [{ scale: scaleLecturer }] }]}>
              <BlurView intensity={15} tint="dark" style={styles.card}>
                <View style={styles.cardContent}>
                  <View style={[styles.iconCircle, styles.lecturerIcon]}>
                    <Ionicons name="school" size={24} color="#818cf8" />
                  </View>
                  <Text style={styles.cardTitle}>Lecturer Interface</Text>
                  <Text style={styles.cardDescription}>
                    Manage your classes and resources
                  </Text>
                </View>
              </BlurView>
            </Animated.View>
          </TouchableWithoutFeedback>
        </View>
      </View>

      <BlockingAuthModal visible={showAuthModal} role={selectedRole} onClose={() => setShowAuthModal(false)} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: 'white',
    fontSize: 18,
  },
  backgroundGlow: {
    position: 'absolute',
    top: -100,
    left: -100,
    width: 300,
    height: 300,
    borderRadius: 150,
    opacity: 0.12,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  logoContainer: {
    marginBottom: 32,
  },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#6366f1',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: 40,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#c7d2fe',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: '#9ca3af',
  },
  cardsContainer: {
    width: '100%',
    maxWidth: 400,
    gap: 16,
  },
  cardWrapper: {
    width: '100%',
  },
  card: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(17, 24, 39, 0.4)',
    paddingHorizontal: 12,
    paddingVertical: 18,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  cardContent: {
    alignItems: 'center',
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  studentIcon: {
    backgroundColor: 'rgba(96, 165, 250, 0.12)',
  },
  lecturerIcon: {
    backgroundColor: 'rgba(129, 140, 248, 0.12)',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#f3f4f6',
    marginBottom: 6,
    textAlign: 'center',
  },
  cardDescription: {
    fontSize: 13,
    color: '#9ca3af',
    textAlign: 'center',
  },
});

export default Welcome;
