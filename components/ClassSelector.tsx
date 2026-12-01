import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useApi } from '../context/ApiContext';
import { useActiveClass } from '../context/ActiveClassContext';
import type { ClassSummary } from '../services/apiClient';

// Simple selector that lets a student choose among their classes.
// For a class‑rep the UI could expose extra controls – we leave a comment placeholder.
const ClassSelector = () => {
  const api = useApi();
  const { activeClassId, setActiveClassId } = useActiveClass();
  const [classes, setClasses] = useState<ClassSummary[]>([]);

  useEffect(() => {
    let active = true;
    api.fetchMyClasses().then((items) => {
      if (active) setClasses(items);
    });
    return () => {
      active = false;
    };
  }, [api]);

  if (classes.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Current Class:</Text>
      <View style={styles.list}>
        {classes.map((c) => (
          <TouchableOpacity
            key={c.id}
            style={[styles.item, activeClassId === c.id && styles.itemActive]}
            onPress={() => setActiveClassId(c.id)}
          >
            <Text style={styles.itemText}>{c.name}</Text>
            {/* If the user is a class‑rep we could show edit controls here */}
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

export default ClassSelector;

const styles = StyleSheet.create({
  container: { marginBottom: 12 },
  label: { fontSize: 14, fontWeight: '600', marginBottom: 4 },
  list: { flexDirection: 'row', flexWrap: 'wrap' },
  item: { padding: 8, borderRadius: 4, backgroundColor: '#eee', marginRight: 8, marginBottom: 4 },
  itemActive: { backgroundColor: '#cce5ff' },
  itemText: { fontSize: 13 },
});
