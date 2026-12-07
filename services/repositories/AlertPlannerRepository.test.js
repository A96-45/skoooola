/* global describe, beforeEach, it, expect, jest */

jest.mock('../database/LocalDatabase', () => ({
  getDatabase: jest.fn(),
  getLocalSession: jest.fn(),
}));
jest.mock('./UnitRepository', () => ({ fetchLecturerInvites: jest.fn() }));
jest.mock('./ClassRepository', () => ({
  fetchCachedMyClassDetails: jest.fn(),
  fetchMyClassDetails: jest.fn(),
}));

const { getDatabase } = require('../database/LocalDatabase');
const {
  fetchCachedMyClassDetails,
  fetchMyClassDetails,
} = require('./ClassRepository');
const { globalSearch } = require('./AlertPlannerRepository');

describe('globalSearch', () => {
  let db;

  beforeEach(() => {
    jest.clearAllMocks();
    db = {
      getAllAsync: jest.fn().mockResolvedValue([]),
    };
    getDatabase.mockResolvedValue(db);
    fetchCachedMyClassDetails.mockResolvedValue([
      { units: [{ id: 'unit-1' }] },
    ]);
  });

  it('searches cached classes without refreshing from the server and ranks closer matches first', async () => {
    await globalSearch('  CS301  ');

    expect(fetchCachedMyClassDetails).toHaveBeenCalledTimes(1);
    expect(fetchMyClassDetails).not.toHaveBeenCalled();
    expect(db.getAllAsync).toHaveBeenCalledTimes(4);
    for (const [sql] of db.getAllAsync.mock.calls) {
      expect(sql).toContain('ORDER BY CASE');
    }
    expect(db.getAllAsync.mock.calls[0]).toEqual([
      expect.stringContaining('LOWER(u.code) = ?'),
      'unit-1',
      '%cs301%',
      '%cs301%',
      '%cs301%',
      'cs301',
      'cs301',
      'cs301%',
      'cs301%',
    ]);
  });

  it('returns no results when there is no local cache instead of fetching the network', async () => {
    fetchCachedMyClassDetails.mockResolvedValue(null);

    await expect(globalSearch('CS301')).resolves.toEqual([]);

    expect(fetchMyClassDetails).not.toHaveBeenCalled();
    expect(db.getAllAsync).not.toHaveBeenCalled();
  });
});
