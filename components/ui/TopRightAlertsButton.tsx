import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useApi } from '../../context/ApiContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../services/supabaseClient';
import { realtime } from '../../services/realtimeMock';
import { ScalePressable } from './AnimatedMotion';

interface TopRightAlertsButtonProps {
  role: 'student' | 'lecturer';
}

export default function TopRightAlertsButton({ role }: TopRightAlertsButtonProps) {
  const router = useRouter();
  const api = useApi();
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const list =
        role === 'lecturer'
          ? await api.fetchLecturerAlerts()
          : await api.fetchAlerts();
      setUnreadCount(list.filter((a) => !a.read).length);
    } catch {
      // ignore
    }
  }, [api, role]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  useEffect(() => {
    const handler = () => refresh();
    realtime.on('alert', handler);
    return () => {
      realtime.off('alert', handler);
    };
  }, [refresh]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`alert-badge-${role}-${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'user_notifications',
        filter: `recipient_user_id=eq.${user.id}`,
      }, () => { void refresh(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [refresh, role, user?.id]);

  return (
    <ScalePressable
      onPress={() =>
        router.push((role === 'lecturer' ? '/lecturer/alerts' : '/student/alerts') as any)
      }
      style={styles.button}
      accessibilityLabel="Notifications"
      scaleTo={0.92}
    >
      <Ionicons name="notifications-outline" size={20} color="#ffffff" />
        {unreadCount > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
        </View>
      )}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#121216',
    borderWidth: 1,
    borderColor: '#27272f',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#000000',
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '800',
  },
});
