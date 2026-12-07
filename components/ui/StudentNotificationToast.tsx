import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi } from '../../context/ApiContext';
import { supabase } from '../../services/supabaseClient';

type LessonNotification = {
  id: string;
  unitId?: string;
  title: string;
  body: string;
  status: string;
  category: string;
};

export default function StudentNotificationToast({
  userId,
  role,
  enabled,
}: {
  userId?: string;
  role?: 'student' | 'lecturer' | null;
  enabled: boolean;
}) {
  const api = useApi();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [notification, setNotification] = useState<LessonNotification | null>(null);
  const activeRef = useRef(AppState.currentState === 'active');
  const translateY = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      activeRef.current = state === 'active';
    });
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (!enabled || !userId) return;
    const channel = supabase
      .channel(`student-lesson-toast-${userId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'user_notifications',
        filter: `recipient_user_id=eq.${userId}`,
      }, (event) => {
        const row = event.new as Record<string, any>;
        if (!activeRef.current || !row.id) return;
        const payload = row.payload && typeof row.payload === 'object' ? row.payload : {};
        setNotification({
          id: row.id,
          unitId: row.class_unit_id || undefined,
          title: row.title || 'New Skola alert',
          body: row.body || 'You have a new update.',
          status: payload.status || '',
          category: row.category || 'system',
        });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [enabled, userId]);

  useEffect(() => {
    if (!notification) return;
    const notificationId = notification.id;
    translateY.setValue(-120);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 5 }),
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();

    const dismissTimer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(translateY, { toValue: -120, duration: 220, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished) {
          setNotification((current) => current?.id === notificationId ? null : current);
        }
      });
    }, 4000);
    return () => clearTimeout(dismissTimer);
  }, [notification?.id, opacity, translateY]);

  if (!notification) return null;
  const accent = notification.status === 'no_class' ? '#f87171' : '#00d6b2';

  return (
    <View pointerEvents="box-none" style={styles.overlay}>
      <Animated.View
        style={[
          styles.animatedWrap,
          { top: insets.top + 8, opacity, transform: [{ translateY }] },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel={`${notification.title}. Tap to open.`}
          onPress={() => {
            const selected = notification;
            setNotification(null);
            void api.markAlertRead(selected.id).catch(() => undefined);
            if (selected.unitId) {
              router.push((role === 'lecturer'
                ? `/lecturer/units/${selected.unitId}`
                : `/student/unit/${selected.unitId}`) as any);
            } else {
              router.push((role === 'lecturer' ? '/lecturer/alerts' : '/student/alerts') as any);
            }
          }}
          style={[styles.card, { borderLeftColor: accent }]}
        >
          <View style={[styles.icon, { backgroundColor: `${accent}20` }]}>
            <Ionicons
              name={notification.status === 'no_class'
                ? 'close-circle-outline'
                : notification.category === 'assignment'
                  ? 'document-text-outline'
                  : notification.category === 'invite'
                    ? 'mail-outline'
                    : 'notifications-outline'}
              size={21}
              color={accent}
            />
          </View>
          <View style={styles.copy}>
            <Text numberOfLines={1} style={styles.title}>{notification.title}</Text>
            <Text numberOfLines={2} style={styles.body}>{notification.body}</Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color="#858b91" />
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 1000 },
  animatedWrap: { position: 'absolute', left: 14, right: 14 },
  card: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#34383b',
    borderLeftWidth: 3,
    backgroundColor: '#17191b',
    elevation: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
  },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 3 },
  title: { color: '#fff', fontSize: 13, fontWeight: '700' },
  body: { color: '#b2b7ba', fontSize: 12, lineHeight: 16 },
});
