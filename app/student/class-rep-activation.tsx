import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useApi } from '../../context/ApiContext';
import { useAuth } from '../../context/AuthContext';
import { useActiveClass } from '../../context/ActiveClassContext';
import { useAppTheme } from '../../context/ThemeContext';

const YEARS = ['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5'];

export default function StudentClassRepActivationScreen() {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const { setActiveClassId } = useActiveClass();
  const { theme } = useAppTheme();
  const [code, setCode] = useState('');
  const [programme, setProgramme] = useState('');
  const [university, setUniversity] = useState('');
  const [semester, setSemester] = useState('');
  const [year, setYear] = useState('');
  const [saving, setSaving] = useState(false);

  const activate = async () => {
    if (!code.trim() || !programme.trim() || !university.trim() || !semester.trim() || !year) {
      Alert.alert('Missing details', 'Complete each field to activate Class Rep access.');
      return;
    }
    setSaving(true);
    try {
      const result = await api.claimRepGrant({
        devCode: code,
        courseName: programme,
        university,
        year,
        semester,
        repName: user?.name,
      });
      if (!result.success || !result.classDetail) {
        Alert.alert('Activation failed', result.error || 'The code could not be verified.');
        return;
      }
      setActiveClassId(result.classDetail.id);
      await api.fetchMyClassDetails();
      router.replace('/student/units' as any);
    } catch (error) {
      Alert.alert('Activation failed', error instanceof Error ? error.message : 'Could not activate Class Rep access.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      {theme.isDark && <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backButton, { backgroundColor: theme.surface }]}>
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Class Rep access</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>Activate Class Rep</Text>
          <Text style={[styles.description, { color: theme.subtext }]}>
            Enter the administrator code and class details to unlock representative tools.
          </Text>
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            placeholder="Activation code"
            placeholderTextColor={theme.muted}
            value={code}
            onChangeText={(value) => setCode(value.toUpperCase())}
            autoCapitalize="characters"
          />
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            placeholder="Programme / course"
            placeholderTextColor={theme.muted}
            value={programme}
            onChangeText={setProgramme}
          />
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            placeholder="University"
            placeholderTextColor={theme.muted}
            value={university}
            onChangeText={setUniversity}
          />
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            placeholder="Semester"
            placeholderTextColor={theme.muted}
            value={semester}
            onChangeText={setSemester}
          />
          <Text style={[styles.fieldLabel, { color: theme.subtext }]}>Year of study</Text>
          <View style={styles.yearRow}>
            {YEARS.map((item) => {
              const selected = year === item;
              return (
                <TouchableOpacity
                  key={item}
                  onPress={() => setYear(item)}
                  style={[
                    styles.yearOption,
                    { backgroundColor: selected ? `${theme.accent}20` : theme.surface, borderColor: selected ? theme.accent : theme.border },
                  ]}
                >
                  <Text style={{ color: selected ? theme.accent : theme.subtext, fontSize: 12, fontWeight: '600' }}>{item}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity
            style={[styles.primaryButton, { backgroundColor: theme.accent, opacity: saving ? 0.6 : 1 }]}
            onPress={() => void activate()}
            disabled={saving}
          >
            <Text style={[styles.primaryButtonText, { color: theme.accentText }]}>
              {saving ? 'Activating...' : 'Activate access'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  backButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  content: { padding: 16, paddingBottom: 96 },
  card: { borderRadius: 18, padding: 18, borderWidth: 1 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 5 },
  description: { fontSize: 13, lineHeight: 19, marginBottom: 18 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 12, fontSize: 14, marginBottom: 11 },
  fieldLabel: { fontSize: 12, fontWeight: '600', marginBottom: 8 },
  yearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 18 },
  yearOption: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  primaryButton: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  primaryButtonText: { fontSize: 14, fontWeight: '700' },
});
