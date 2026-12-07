import React, { useCallback, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useApi } from '../../context/ApiContext';
import LoadingIndicator from '../../components/ui/LoadingIndicator';

type FilterType = 'all' | 'lesson' | 'assignment' | 'exam';

const typeColors: Record<string, string> = {
  lesson: '#00ffd0',
  assignment: '#fb923c',
  exam: '#f87171',
  study: '#818cf8',
};

const typeIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
  lesson: 'calendar-outline',
  assignment: 'document-text-outline',
  exam: 'school-outline',
  study: 'book-outline',
};

export default function StudentPlannerScreen() {
  const api = useApi();
  const router = useRouter();
  const [items, setItems] = useState<Array<{
    id: string;
    title: string;
    description: string;
    date: string;
    time: string;
    type: string;
    unitId?: string;
    unitCode?: string;
  }> | null>(null);
  const [filter, setFilter] = useState<FilterType>('all');
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadPlanner = useCallback(async (isActive: () => boolean = () => true) => {
    setLoadError(null);
    try {
      const cached = await api.fetchCachedPlanner();
      if (cached && isActive()) {
        setItems(cached);
      }
    } catch (error) {
      if (isActive()) {
        setLoadError(error instanceof Error ? error.message : 'Could not load saved planner data.');
      }
    }

    try {
      const latest = await api.fetchPlanner();
      if (isActive()) {
        setItems(latest);
        setLoadError(null);
      }
    } catch (error) {
      if (isActive()) {
        setLoadError(error instanceof Error ? error.message : 'Could not refresh planner data.');
      }
    }
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadPlanner(() => active);
      return () => {
        active = false;
      };
    }, [loadPlanner])
  );

  const filtered = (items || []).filter((i) =>
    filter === 'all' ? true : i.type === filter
  );

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#ffffff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Academic Planner</Text>
          <Text style={styles.subtitle}>Lessons, deadlines & CAT/Exam schedule</Text>
        </View>
      </View>

      {/* Filter Slider */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterBar}
        contentContainerStyle={styles.filterContent}
      >
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'lesson', label: 'Lessons' },
            { key: 'assignment', label: 'Deadlines' },
            { key: 'exam', label: 'Exams & CATs' },
          ] as { key: FilterType; label: string }[]
        ).map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[styles.filterPill, filter === f.key && styles.filterPillActive]}
            onPress={() => setFilter(f.key)}
          >
            <Text
              style={[
                styles.filterText,
                filter === f.key && styles.filterTextActive,
              ]}
            >
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {loadError && items && (
          <Text style={{ color: '#fca5a5', marginBottom: 10 }}>
            Showing saved information. {loadError}
          </Text>
        )}
        {!items ? (
          loadError ? (
            <View style={styles.capsule}>
              <Text style={styles.emptyText}>{loadError}</Text>
              <TouchableOpacity onPress={() => void loadPlanner()}>
                <Text style={{ color: '#00ffd0', fontWeight: '700' }}>Try again</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <LoadingIndicator style={{ marginTop: 40 }} />
          )
        ) : filtered.length === 0 ? (
          <View style={styles.capsule}>
            <Text style={styles.emptyText}>No items match this filter.</Text>
          </View>
        ) : (
          filtered.map((item) => {
            const color = typeColors[item.type] || '#00ffd0';
            const icon = typeIcons[item.type] || 'calendar-outline';
            return (
              <TouchableOpacity
                key={item.id}
                style={styles.capsule}
                activeOpacity={0.75}
                onPress={() => {
                  if (item.unitId) {
                    const tab =
                      item.type === 'assignment'
                        ? 'assignments'
                        : item.type === 'exam'
                        ? 'assessments'
                        : 'overview';
                    router.push(`/student/unit/${item.unitId}?tab=${tab}` as any);
                  }
                }}
              >
                <View style={styles.row}>
                  <View style={[styles.iconBox, { backgroundColor: color + '18' }]}>
                    <Ionicons name={icon} size={18} color={color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{item.title}</Text>
                    <Text style={styles.itemDesc}>{item.description}</Text>
                    <Text style={[styles.itemMeta, { color }]}>
                      {item.date} · {item.time}
                    </Text>
                  </View>
                  {item.unitId && (
                    <Ionicons name="chevron-forward" size={16} color="#71717a" />
                  )}
                </View>
              </TouchableOpacity>
            );
          })
        )}
        <View style={{ height: 88 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  backBtn: {
    padding: 8,
    backgroundColor: '#18181b',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  title: { fontSize: 20, fontWeight: '700', color: '#ffffff' },
  subtitle: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  filterBar: { maxHeight: 48 },
  filterContent: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#23232a',
  },
  filterPillActive: { backgroundColor: '#00ffd020', borderColor: '#00ffd0' },
  filterText: { fontSize: 12, fontWeight: '600', color: '#9ca3af' },
  filterTextActive: { color: '#00ffd0' },
  body: { padding: 16 },
  capsule: {
    backgroundColor: '#0c0c0c',
    borderRadius: 18,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: { fontSize: 14, fontWeight: '700', color: '#ffffff' },
  itemDesc: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  itemMeta: { fontSize: 11, fontWeight: '600', marginTop: 4 },
  emptyText: { fontSize: 13, color: '#71717a', textAlign: 'center', paddingVertical: 12 },
});
