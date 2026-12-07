/* global describe, beforeEach, afterEach, it, expect, jest */

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));
jest.mock('../database/LocalDatabase', () => ({
  getDatabase: jest.fn(),
  getLocalSession: jest.fn(),
}));
jest.mock('../sync/SyncQueue', () => ({ enqueueOutbox: jest.fn() }));
jest.mock('./ClassRepository', () => ({
  fetchCachedMyClassDetails: jest.fn(),
  fetchMyClassDetails: jest.fn(),
  hydrateClassDetail: jest.fn(),
}));
jest.mock('./access', () => ({
  assertLecturerUnitAccess: jest.fn(),
  assertUnitAccess: jest.fn(),
  getActiveAccount: jest.fn(),
}));
jest.mock('./groupMembership', () => ({
  ensureGroupWorkspace: jest.fn(),
  getCurrentUnitGroup: jest.fn(),
}));
jest.mock('../../config/env', () => ({ IS_DEV_TESTING: false }));
jest.mock('../supabaseClient', () => ({ supabase: { rpc: jest.fn() } }));

const { getDatabase } = require('../database/LocalDatabase');
const { supabase } = require('../supabaseClient');
const {
  fetchCachedMyClassDetails,
  fetchMyClassDetails,
} = require('./ClassRepository');
const {
  fetchCachedLecturerHomeSummary,
  fetchCachedLecturerUnits,
  updateLecturerLesson,
} = require('./UnitRepository');

describe('cached lecturer summaries', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not request server data when there is no local class cache', async () => {
    fetchCachedMyClassDetails.mockResolvedValue(null);

    await expect(fetchCachedLecturerHomeSummary()).resolves.toBeNull();
    await expect(fetchCachedLecturerUnits()).resolves.toBeNull();

    expect(fetchMyClassDetails).not.toHaveBeenCalled();
  });
});

describe('updateLecturerLesson', () => {
  let db;

  beforeEach(() => {
    jest.clearAllMocks();
    db = {
      getFirstAsync: jest
        .fn()
        .mockResolvedValueOnce({
          day: 'Mon',
          start_time: '09:30:00',
          end_time: '10:30:00',
          venue: 'Room 1',
          status: 'not_confirmed',
          online_link: null,
          status_note: null,
        })
        .mockResolvedValueOnce({ code: 'BIO101' }),
      runAsync: jest.fn().mockResolvedValue(undefined),
    };
    getDatabase.mockResolvedValue(db);
    supabase.rpc.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends PostgreSQL time values in the RPC format and updates the existing cache row', async () => {
    const cacheUpdated = await updateLecturerLesson('unit-1', 'lesson-1', {
      status: 'physical',
      venue: 'Room 2',
    });

    expect(cacheUpdated).toBe(true);
    expect(supabase.rpc).toHaveBeenCalledWith(
      'update_class_unit_lesson',
      expect.objectContaining({
        p_start_time: '09:30',
        p_end_time: '10:30',
      }),
    );
    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE lessons'),
      'Mon',
      '09:30:00',
      '10:30:00',
      'Room 2',
      'physical',
      null,
      null,
      expect.any(String),
      'lesson-1',
      'unit-1',
    );
    expect(fetchMyClassDetails).not.toHaveBeenCalled();
  });

  it('does not update the local lesson when the server RPC fails', async () => {
    supabase.rpc.mockResolvedValue({ error: { message: 'Not assigned to this unit.' } });

    await expect(
      updateLecturerLesson('unit-1', 'lesson-1', {
        status: 'physical',
        venue: 'Room 2',
      }),
    ).rejects.toThrow('Not assigned to this unit.');

    expect(db.runAsync).not.toHaveBeenCalled();
  });

  it('reports a local-cache failure after the server saves the lesson', async () => {
    db.runAsync.mockRejectedValue(new Error('Local database unavailable.'));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      updateLecturerLesson('unit-1', 'lesson-1', {
        status: 'physical',
        venue: 'Room 2',
      }),
    ).resolves.toBe(false);

    expect(supabase.rpc).toHaveBeenCalled();
  });
});
