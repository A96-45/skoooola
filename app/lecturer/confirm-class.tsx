import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useApi } from '../../context/ApiContext';
import LoadingIndicator from '../../components/ui/LoadingIndicator';
import type { LecturerUnitSummary, LessonStatus, WeeklyLesson } from '../../services/apiClient';

type Choice = 'online' | 'physical' | 'no_class';

export default function ConfirmClassScreen() {
  const { unitId, lessonId } = useLocalSearchParams<{ unitId: string; lessonId?: string }>();
  const router = useRouter();
  const api = useApi();

  const [unit, setUnit] = useState<LecturerUnitSummary | null>(null);
  const [lesson, setLesson] = useState<WeeklyLesson | null>(null);
  const [choice, setChoice] = useState<Choice>('physical');
  const [venue, setVenue] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadUnit = useCallback(() => {
    const request = unitId
      ? api.fetchLecturerUnitById(unitId)
      : Promise.reject(new Error('The unit could not be identified.'));
    return request
      .then((loadedUnit) => {
        if (!loadedUnit) throw new Error('This unit is unavailable to your lecturer account.');
        const loadedLesson =
          loadedUnit.lessons.find((item) => item.id === lessonId) ||
          loadedUnit.lessons[0] ||
          null;
        if (!loadedLesson) throw new Error('There is no lesson to confirm in this unit.');

        setLoadError(null);
        setUnit(loadedUnit);
        setLesson(loadedLesson);
        if (
          loadedLesson.status === 'online' ||
          loadedLesson.status === 'physical' ||
          loadedLesson.status === 'no_class'
        ) {
          setChoice(loadedLesson.status);
        }
        setVenue(loadedLesson.venue || '');
        setMeetingLink(loadedLesson.onlineLink || '');
      })
      .catch((error: unknown) => {
        setUnit(null);
        setLesson(null);
        setLoadError(error instanceof Error ? error.message : 'Could not load this lesson.');
      })
      .finally(() => setLoading(false));
  }, [api, lessonId, unitId]);

  useEffect(() => {
    void loadUnit();
  }, [loadUnit]);

  const handlePasteLink = async () => {
    const text = await Clipboard.getStringAsync();
    if (text) setMeetingLink(text.trim());
  };

  const handleSend = async () => {
    if (!unit || !lesson) return;
    setSaving(true);
    let saved = false;
    try {
      const nextVenue =
        choice === 'online'
          ? meetingLink.trim()
            ? 'Online – Link ready'
            : 'Online'
          : choice === 'physical'
          ? venue.trim() || lesson.venue
          : 'No class';

      const note =
        choice === 'no_class'
          ? [reason.trim(), comment.trim()].filter(Boolean).join(' · ') || 'Class cancelled'
          : choice === 'online' && meetingLink.trim()
          ? `${comment.trim() ? comment.trim() + ' · ' : ''}${meetingLink.trim()}`
          : comment.trim() || undefined;

      await api.updateLessonStatusByLecturer(
        unit.id,
        lesson.id,
        choice as LessonStatus,
        nextVenue,
        note
      );
      saved = true;
    } catch (error) {
      Alert.alert(
        'Confirmation Failed',
        error instanceof Error ? error.message : 'Could not update this lesson. Please try again.',
      );
    } finally {
      setSaving(false);
    }
    if (saved) {
      router.dismissTo('/lecturer/dashboard' as any);
    }
  };

  if (loading || !unit || !lesson) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        {loadError ? (
          <View style={{ alignItems: 'center', gap: 12, padding: 24 }}>
            <Text style={{ color: '#fca5a5', textAlign: 'center' }}>{loadError}</Text>
            <TouchableOpacity
              onPress={() => {
                setLoading(true);
                void loadUnit();
              }}
            >
              <Text style={{ color: '#00ffd0', fontWeight: '700' }}>Try again</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => router.dismissTo('/lecturer/dashboard' as any)}>
              <Text style={{ color: '#9ca3af' }}>Go to Home</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <LoadingIndicator />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={20} color="#ffffff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Confirm class</Text>
          <Text style={styles.headerSub}>
            {unit.code} · {lesson.day} · {lesson.startTime}–{lesson.endTime}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.capsule}>
          <Text style={styles.prompt}>How will this class take place?</Text>

          {/* 3 Option Cards */}
          <View style={styles.optionsRow}>
            <TouchableOpacity
              style={[styles.optionCard, choice === 'online' && styles.optionCardActive]}
              onPress={() => setChoice('online')}
              activeOpacity={0.8}
            >
              <Ionicons
                name="wifi"
                size={22}
                color={choice === 'online' ? '#00ffd0' : '#9ca3af'}
              />
              <Text
                style={[
                  styles.optionLabel,
                  choice === 'online' && styles.optionLabelActive,
                ]}
              >
                Online
              </Text>
              {choice === 'online' && (
                <Ionicons name="checkmark-circle" size={16} color="#00ffd0" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.optionCard, choice === 'physical' && styles.optionCardActive]}
              onPress={() => setChoice('physical')}
              activeOpacity={0.8}
            >
              <Ionicons
                name="location-outline"
                size={22}
                color={choice === 'physical' ? '#00ffd0' : '#9ca3af'}
              />
              <Text
                style={[
                  styles.optionLabel,
                  choice === 'physical' && styles.optionLabelActive,
                ]}
              >
                Physical
              </Text>
              {choice === 'physical' && (
                <Ionicons name="checkmark-circle" size={16} color="#00ffd0" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.optionCard, choice === 'no_class' && styles.optionCardActive]}
              onPress={() => setChoice('no_class')}
              activeOpacity={0.8}
            >
              <Ionicons
                name="ban-outline"
                size={22}
                color={choice === 'no_class' ? '#00ffd0' : '#9ca3af'}
              />
              <Text
                style={[
                  styles.optionLabel,
                  choice === 'no_class' && styles.optionLabelActive,
                ]}
              >
                No class
              </Text>
              {choice === 'no_class' && (
                <Ionicons name="checkmark-circle" size={16} color="#00ffd0" />
              )}
            </TouchableOpacity>
          </View>

          {/* Conditional Fields */}
          {choice === 'online' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Meeting link</Text>
              <TextInput
                style={styles.input}
                placeholder="https://meet.google.com/..."
                placeholderTextColor="#71717a"
                autoCapitalize="none"
                value={meetingLink}
                onChangeText={setMeetingLink}
              />
              <View style={styles.linkActions}>
                <TouchableOpacity onPress={handlePasteLink}>
                  <Text style={styles.linkActionText}>Paste link</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setMeetingLink('')}>
                  <Text style={styles.linkActionText}>Add link later</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {choice === 'physical' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Venue</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Lab 3 or LH 1"
                placeholderTextColor="#71717a"
                value={venue}
                onChangeText={setVenue}
              />
            </View>
          )}

          {choice === 'no_class' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Reason (optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Lecturer unavailable"
                placeholderTextColor="#71717a"
                value={reason}
                onChangeText={setReason}
              />
              <View style={styles.cancelWarning}>
                <Ionicons name="ban-outline" size={18} color="#f87171" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.cancelWarningTitle}>Cancel this class?</Text>
                  <Text style={styles.cancelWarningSub}>
                    Students will be told there is no class.
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* Comment for students */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Comment for students (optional)</Text>
            <TextInput
              style={[styles.input, { minHeight: 74, textAlignVertical: 'top' }]}
              placeholder="Enter a comment"
              placeholderTextColor="#71717a"
              multiline
              maxLength={200}
              value={comment}
              onChangeText={setComment}
            />
            <Text style={styles.charCount}>{comment.length} / 200</Text>
          </View>

          <Text style={styles.audienceText}>
            The updated lesson status will be available to students in {unit.code}.
          </Text>

          <TouchableOpacity
            style={[styles.sendBtn, saving && { opacity: 0.6 }]}
            onPress={handleSend}
            disabled={saving}
          >
            <Ionicons name="checkmark-circle-outline" size={18} color="#000" />
            <Text style={styles.sendBtnText}>
              {saving ? 'Sending...' : 'Send confirmation'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.cancelLink} onPress={() => router.back()}>
            <Text style={styles.cancelLinkText}>Cancel</Text>
          </TouchableOpacity>
        </View>
        <View style={{ height: 80 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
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
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#ffffff' },
  headerSub: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  body: { padding: 16 },
  capsule: {
    backgroundColor: '#0c0c0c',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  prompt: { fontSize: 16, fontWeight: '700', color: '#ffffff', marginBottom: 14 },
  optionsRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  optionCard: {
    flex: 1,
    backgroundColor: '#18181b',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: '#23232a',
  },
  optionCardActive: {
    borderColor: '#00ffd0',
    backgroundColor: '#00ffd012',
  },
  optionLabel: { fontSize: 13, fontWeight: '600', color: '#9ca3af' },
  optionLabelActive: { color: '#ffffff' },
  fieldGroup: { marginBottom: 14 },
  fieldLabel: { fontSize: 12, color: '#9ca3af', marginBottom: 6, fontWeight: '500' },
  input: {
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#23232a',
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#ffffff',
    fontSize: 14,
  },
  linkActions: { flexDirection: 'row', gap: 16, marginTop: 8 },
  linkActionText: { fontSize: 12, fontWeight: '600', color: '#00ffd0' },
  cancelWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#18181b',
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#f8717140',
  },
  cancelWarningTitle: { fontSize: 13, fontWeight: '700', color: '#ffffff' },
  cancelWarningSub: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  charCount: { fontSize: 11, color: '#71717a', marginTop: 4 },
  audienceText: { fontSize: 12, color: '#9ca3af', marginBottom: 14 },
  sendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#00ffd0',
    borderRadius: 14,
    paddingVertical: 14,
  },
  sendBtnText: { color: '#000000', fontSize: 14, fontWeight: '700' },
  cancelLink: { marginTop: 14, alignSelf: 'flex-start' },
  cancelLinkText: { color: '#00ffd0', fontSize: 13, fontWeight: '600' },
});
