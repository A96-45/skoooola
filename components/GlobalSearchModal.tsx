import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useApi } from '../context/ApiContext';
import type { GlobalSearchResult } from '../services/apiClient';

interface GlobalSearchModalProps {
  visible: boolean;
  role: 'student' | 'lecturer';
  onClose: () => void;
}

const kindColor: Record<GlobalSearchResult['kind'], string> = {
  unit: '#00ffd0',
  assignment: '#fb923c',
  resource: '#60a5fa',
  assessment: '#818cf8',
};

const kindIcon: Record<GlobalSearchResult['kind'], keyof typeof Ionicons.glyphMap> = {
  unit: 'book-outline',
  assignment: 'document-text-outline',
  resource: 'folder-open-outline',
  assessment: 'school-outline',
};

export default function GlobalSearchModal({
  visible,
  role,
  onClose,
}: GlobalSearchModalProps) {
  const api = useApi();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const timer = setTimeout(async () => {
      if (!query.trim()) {
        setResults([]);
        setError(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await api.globalSearch(query);
        if (active) setResults(res);
      } catch (searchError) {
        if (active) {
          setResults([]);
          setError(
            searchError instanceof Error ? searchError.message : 'Search could not be completed.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, query, visible]);

  const handleClose = () => {
    setQuery('');
    setResults([]);
    setError(null);
    setLoading(false);
    onClose();
  };

  const handleOpenResult = (item: GlobalSearchResult) => {
    handleClose();
    if (role === 'lecturer') {
      const tabParam =
        item.tab === 'topics_notes'
          ? 'topics_notes'
          : item.tab === 'assignments'
          ? 'assignments'
          : item.tab === 'assessments'
          ? 'assessments'
          : 'topics_notes';
      router.push(`/lecturer/units/${item.unitId}?tab=${tabParam}` as any);
    } else {
      router.push(
        `/student/unit/${item.unitId}${item.tab ? `?tab=${item.tab}` : ''}` as any
      );
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={18} color="#00ffd0" />
            <TextInput
              style={styles.input}
              placeholder="Search units, notes, assignments, CATs..."
              placeholderTextColor="#71717a"
              value={query}
              onChangeText={setQuery}
              autoFocus
            />
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#9ca3af" />
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator size="small" color="#00ffd0" style={{ marginVertical: 24 }} />
          ) : !query.trim() ? (
            <Text style={styles.hint}>
              Type a unit code (e.g. CS301), assignment title, PDF name, or exam...
            </Text>
          ) : error ? (
            <Text style={styles.hint}>{error}</Text>
          ) : results.length === 0 ? (
            <Text style={styles.hint}>No matching items found.</Text>
          ) : (
            <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
              {results.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.row}
                  onPress={() => handleOpenResult(item)}
                  activeOpacity={0.75}
                >
                  <View
                    style={[
                      styles.iconWrap,
                      { backgroundColor: kindColor[item.kind] + '18' },
                    ]}
                  >
                    <Ionicons
                      name={kindIcon[item.kind]}
                      size={18}
                      color={kindColor[item.kind]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {item.subtitle}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.kindTag,
                      { backgroundColor: kindColor[item.kind] + '20' },
                    ]}
                  >
                    <Text style={[styles.kindText, { color: kindColor[item.kind] }]}>
                      {item.kind.toUpperCase()}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    padding: 16,
    paddingTop: 64,
  },
  card: {
    backgroundColor: '#0c0c0c',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#23232a',
    padding: 14,
    maxHeight: '78%',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#23232a',
    paddingHorizontal: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    color: '#ffffff',
    fontSize: 14,
    paddingVertical: 12,
  },
  closeBtn: { padding: 4 },
  hint: {
    color: '#71717a',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 28,
  },
  list: { marginTop: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#1f1f26',
    gap: 10,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  sub: { color: '#9ca3af', fontSize: 12, marginTop: 2 },
  kindTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  kindText: { fontSize: 9, fontWeight: '700' },
});
