import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { LecturerHomeSummary } from '../../services/types';

type UnitSubmissionCard = LecturerHomeSummary['universityUnitSubmissionCards'][number];

type Props = {
  unitCard: UnitSubmissionCard;
  width: number;
  onPress: () => void;
};

const deadlineColors = {
  overdue: '#f87171',
  soon: '#fb923c',
  upcoming: '#4ade80',
  none: '#9ca3af',
} as const;

export default function UniversityUnitSubmissionCard({ unitCard, width, onPress }: Props) {
  const deadlineColor = deadlineColors[unitCard.deadlineStatus];
  const submissionSummary = unitCard.submissions
    .map((submission) =>
      `${submission.assignmentTitle}, submitted by ${submission.studentOrGroupName}, ${
        submission.released ? 'graded' : 'to grade'
      }`
    )
    .join('; ');

  return (
    <TouchableOpacity
      style={[styles.card, { width }]}
      activeOpacity={0.78}
      accessibilityRole="button"
      accessibilityLabel={`${unitCard.university}, ${unitCard.unitCode} ${unitCard.unitName}, ${
        unitCard.submissionCount
      } submissions${submissionSummary ? `: ${submissionSummary}` : ''}`}
      onPress={onPress}
    >
      <View style={styles.countBadge}>
        <Text style={styles.countValue}>{unitCard.submissionCount}</Text>
        <Text style={styles.countLabel}>
          {unitCard.submissionCount === 1 ? 'SUBMISSION' : 'SUBMISSIONS'}
        </Text>
      </View>

      <Text style={styles.university}>{unitCard.university}</Text>
      <Text style={styles.unitCode}>{unitCard.unitCode}</Text>
      <Text style={styles.unitName}>{unitCard.unitName}</Text>

      {unitCard.submissions.length === 0 ? (
        <Text style={styles.noSubmissions}>No submissions yet</Text>
      ) : (
        <View style={styles.submissionList}>
          {unitCard.submissions.map((submission) => (
            <View key={submission.id} style={styles.submissionRow}>
              <View style={styles.submissionDetails}>
                <Text style={styles.assignmentTitle} numberOfLines={1}>
                  {submission.assignmentTitle}
                </Text>
                <Text style={styles.studentName} numberOfLines={1}>
                  {submission.studentOrGroupName}
                </Text>
                <Text style={styles.documentName} numberOfLines={1}>
                  {submission.documentName || submission.contentNote}
                </Text>
              </View>
              <View style={styles.submissionTags}>
                <Text
                  style={[
                    styles.submissionType,
                    submission.isGroup ? styles.groupSubmission : styles.individualSubmission,
                  ]}
                >
                  {submission.isGroup ? 'GROUP' : 'INDIVIDUAL'}
                </Text>
                <Text
                  style={[
                    styles.submissionStatus,
                    submission.released ? styles.releasedSubmission : styles.pendingSubmission,
                  ]}
                >
                  {submission.released ? 'GRADED' : 'TO GRADE'}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={styles.footer}>
        <View
          style={[
            styles.deadlineTag,
            {
              borderColor: `${deadlineColor}50`,
              backgroundColor: `${deadlineColor}15`,
            },
          ]}
        >
          <Ionicons name="time-outline" size={11} color={deadlineColor} />
          <Text style={[styles.deadlineText, { color: deadlineColor }]}>
            {unitCard.deadlineLabel}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#0c0c0c',
    borderRadius: 20,
    flexShrink: 0,
    padding: 16,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#fb923c40',
    backgroundColor: '#fb923c18',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  countValue: { color: '#fb923c', fontSize: 16, fontWeight: '800' },
  countLabel: { color: '#fb923c', fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  university: { color: '#a5b4fc', fontSize: 12, fontWeight: '600', marginTop: 14 },
  unitCode: { color: '#00ffd0', fontSize: 17, fontWeight: '800', marginTop: 8 },
  unitName: { color: '#ffffff', fontSize: 15, fontWeight: '600', marginTop: 2, minHeight: 40 },
  noSubmissions: { color: '#9ca3af', fontSize: 11, marginTop: 14 },
  submissionList: { marginTop: 12 },
  submissionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#23232a',
    paddingVertical: 9,
  },
  submissionDetails: { flex: 1, minWidth: 0 },
  assignmentTitle: { color: '#e5e7eb', fontSize: 11, fontWeight: '700' },
  studentName: { color: '#a1a1aa', fontSize: 10, marginTop: 2 },
  documentName: { color: '#71717a', fontSize: 9, marginTop: 2 },
  submissionTags: { alignItems: 'flex-end', gap: 4 },
  submissionType: { fontSize: 8, fontWeight: '800', letterSpacing: 0.3 },
  groupSubmission: { color: '#c084fc' },
  individualSubmission: { color: '#93c5fd' },
  submissionStatus: { fontSize: 8, fontWeight: '800', letterSpacing: 0.3 },
  releasedSubmission: { color: '#4ade80' },
  pendingSubmission: { color: '#fb923c' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: '#23232a',
    marginTop: 14,
    paddingTop: 10,
  },
  deadlineTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  deadlineText: { fontSize: 9, fontWeight: '700' },
});
