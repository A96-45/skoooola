import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useApi } from '../../../context/ApiContext';
import { Badge } from '@/components/ui/badge';

// Class detail screen for a given classId.
// Shows class info, units, and join code (editable for class‑rep).
const ClassDetail = () => {
  const router = useRouter();
  const { classId } = useLocalSearchParams(); // expo-router provides params
  const api = useApi();
  const [classInfo, setClassInfo] = useState<any>(null);

  useEffect(() => {
    if (classId) {
      api.fetchClassDetails(classId as string).then(setClassInfo);
    }
  }, [classId]);

  if (!classInfo) return <Text>Loading class...</Text>;

  const isRep = classInfo.isRep;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.header}>{classInfo.name}</Text>
      {isRep && (
        <View style={styles.row}>
          <Text>Join Code:</Text>
          <Badge>{classInfo.joinCode}</Badge>
        </View>
      )}
      <Text style={styles.subHeader}>Units</Text>
      {classInfo.units.map((u: any) => (
        <View key={u.id} style={styles.unitItem}>
          <Text>{u.title}</Text>
        </View>
      ))}
    </ScrollView>
  );
};

export default ClassDetail;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 16 },
  header: { fontSize: 22, fontWeight: 'bold', marginBottom: 8 },
  subHeader: { fontSize: 18, fontWeight: '600', marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  unitItem: { paddingVertical: 6 },
});
