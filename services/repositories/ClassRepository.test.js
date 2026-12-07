/* global describe, beforeEach, it, expect, jest */

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));
jest.mock('../database/LocalDatabase', () => ({ getDatabase: jest.fn() }));
jest.mock('../sync/SyncQueue', () => ({ enqueueOutbox: jest.fn() }));
jest.mock('./groupMembership', () => ({ getCurrentUnitGroup: jest.fn() }));
jest.mock('../../config/env', () => ({ IS_DEV_TESTING: false }));
jest.mock('../supabaseClient', () => ({
  supabase: {
    auth: { getUser: jest.fn() },
    from: jest.fn(),
  },
}));
jest.mock('./access', () => ({ assertLecturerUnitAccess: jest.fn() }));

const { getDatabase } = require('../database/LocalDatabase');
const { supabase } = require('../supabaseClient');
const { fetchMyClassDetails } = require('./ClassRepository');

describe('fetchMyClassDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const query = {
      select: jest.fn(() => query),
      eq: jest.fn(() => query),
      is: jest.fn(() => query),
      in: jest.fn(() => query),
      then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
    };
    supabase.from.mockReturnValue(query);
    getDatabase.mockResolvedValue({
      getFirstAsync: jest.fn().mockResolvedValue({
        user_id: 'student-1',
        role: 'student',
        name: 'Student',
      }),
      withTransactionAsync: jest.fn(async (operation) => operation()),
      runAsync: jest.fn().mockResolvedValue(undefined),
    });
  });

  it('shares an in-flight refresh so simultaneous screens do not nest SQLite transactions', async () => {
    const [first, second] = await Promise.all([
      fetchMyClassDetails(),
      fetchMyClassDetails(),
    ]);

    expect(first).toEqual([]);
    expect(second).toEqual([]);
    expect(supabase.from).toHaveBeenCalledTimes(1);
    const db = await getDatabase();
    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
  });
});
