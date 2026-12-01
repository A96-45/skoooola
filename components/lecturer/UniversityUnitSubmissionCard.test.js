import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import UniversityUnitSubmissionCard from './UniversityUnitSubmissionCard';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: () => null,
}));

const makeUnitCard = (overrides = {}) => ({
  id: 'uni-1::unit-1',
  university: 'Machakos University',
  unitId: 'unit-1',
  unitCode: 'CS301',
  unitName: 'Data Structures',
  submissionCount: 1,
  submissions: [
    {
      id: 'submission-1',
      assignmentTitle: 'Trees assignment',
      studentOrGroupName: 'Amina Hassan',
      isGroup: false,
      documentName: 'trees.pdf',
      contentNote: 'Attached file',
      released: false,
    },
  ],
  deadlineLabel: '2d left',
  deadlineStatus: 'upcoming',
  ...overrides,
});

describe('UniversityUnitSubmissionCard', () => {
  it('lists each submission and the university/unit context in the expanded card', async () => {
    const unitCard = makeUnitCard({
      submissionCount: 2,
      submissions: [
        ...makeUnitCard().submissions,
        {
          id: 'submission-2',
          assignmentTitle: 'Database project',
          studentOrGroupName: 'Group 2',
          isGroup: true,
          documentName: 'database.zip',
          contentNote: 'Attached file',
          released: true,
        },
      ],
    });
    await render(
      <UniversityUnitSubmissionCard unitCard={unitCard} width={320} onPress={() => {}} />
    );

    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByText('SUBMISSIONS')).toBeTruthy();
    expect(screen.getByText('Machakos University')).toBeTruthy();
    expect(screen.getByText('CS301')).toBeTruthy();
    expect(screen.getByText('Data Structures')).toBeTruthy();
    expect(screen.getByText('Trees assignment')).toBeTruthy();
    expect(screen.getByText('Amina Hassan')).toBeTruthy();
    expect(screen.getByText('trees.pdf')).toBeTruthy();
    expect(screen.getByText('INDIVIDUAL')).toBeTruthy();
    expect(screen.getByText('Group 2')).toBeTruthy();
    expect(screen.getByText('database.zip')).toBeTruthy();
    expect(screen.getByText('GROUP')).toBeTruthy();
    expect(screen.getByText('GRADED')).toBeTruthy();
    expect(screen.getByText('TO GRADE')).toBeTruthy();
    expect(screen.getByText('2d left')).toBeTruthy();
  });

  it('shows the empty state when a unit has no submissions', async () => {
    await render(
      <UniversityUnitSubmissionCard
        unitCard={makeUnitCard({ submissionCount: 0, submissions: [] })}
        width={320}
        onPress={() => {}}
      />
    );

    expect(screen.getByText('No submissions yet')).toBeTruthy();
    expect(screen.queryByText('TO GRADE')).toBeNull();
  });

  it('opens the supplied unit destination when pressed', async () => {
    const onPress = jest.fn();
    await render(
      <UniversityUnitSubmissionCard unitCard={makeUnitCard()} width={320} onPress={onPress} />
    );

    fireEvent.press(screen.getByRole('button'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
