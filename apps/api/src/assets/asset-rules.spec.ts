// Unit tests for the hotel asset rules (owner request 2026-11-30): where a warranty / guarantee stands, the end date from
// a length in months, and the checks on dates.
import { describe, expect, it } from 'vitest';
import { assetCoverageState, coverageEndFromMonths } from '@hms/shared';
import { assetProblems, coverageWhere } from './assets.service.js';

describe('assetCoverageState', () => {
  const today = '2026-11-30';

  it('is none without an end date', () => {
    expect(assetCoverageState(null, today)).toBe('NONE');
  });

  it('is expired the day after the end date', () => {
    expect(assetCoverageState('2026-11-29', today)).toBe('EXPIRED');
  });

  it('is ending soon from the end date itself to 30 days ahead', () => {
    expect(assetCoverageState('2026-11-30', today)).toBe('EXPIRING');
    expect(assetCoverageState('2026-12-30', today)).toBe('EXPIRING');
  });

  it('is covered more than 30 days ahead', () => {
    expect(assetCoverageState('2026-12-31', today)).toBe('ACTIVE');
  });
});

describe('coverageWhere matches assetCoverageState at the edges', () => {
  const today = '2026-11-30';
  // Applies a where clause on coverageEndsOn to one date (enough for the clauses coverageWhere builds).
  function matches(state: Parameters<typeof coverageWhere>[0], date: string | null): boolean {
    const clause = coverageWhere(state, today).coverageEndsOn as null | { lt?: Date; gt?: Date; gte?: Date; lte?: Date };
    if (clause === null) return date === null;
    if (date === null) return false;
    const value = new Date(`${date}T00:00:00.000Z`).getTime();
    if (clause.lt && !(value < clause.lt.getTime())) return false;
    if (clause.gt && !(value > clause.gt.getTime())) return false;
    if (clause.gte && !(value >= clause.gte.getTime())) return false;
    if (clause.lte && !(value <= clause.lte.getTime())) return false;
    return true;
  }

  it('puts every date in exactly the state assetCoverageState gives', () => {
    for (const date of [null, '2026-11-29', '2026-11-30', '2026-12-30', '2026-12-31', '2027-06-01']) {
      const expected = assetCoverageState(date, today);
      for (const state of ['ACTIVE', 'EXPIRING', 'EXPIRED', 'NONE'] as const) expect(matches(state, date), `${date} ${state}`).toBe(state === expected);
    }
  });
});

describe('coverageEndFromMonths', () => {
  it('ends the day before the same date after the months', () => {
    expect(coverageEndFromMonths('2026-01-15', 12)).toBe('2027-01-14');
    expect(coverageEndFromMonths('2026-11-30', 24)).toBe('2028-11-29');
  });

  it('uses the last day of a shorter month', () => {
    expect(coverageEndFromMonths('2026-01-31', 1)).toBe('2026-02-27');
  });
});

describe('assetProblems', () => {
  const base = { name: 'Split AC', category: 'AIR_CONDITIONER' as const };
  const today = '2026-11-30';

  it('accepts an asset without purchase or warranty details', () => {
    expect(assetProblems(base, today)).toEqual([]);
  });

  it('needs both the cover type and its end date', () => {
    expect(assetProblems({ ...base, coverageEndsOn: '2027-11-29' }, today)).toEqual(['Choose Warranty or Guarantee for the end date.']);
    expect(assetProblems({ ...base, coverageType: 'WARRANTY' }, today)).toEqual(['Enter the date the warranty / guarantee ends.']);
  });

  it('refuses a future purchase date and a cover ending before the purchase', () => {
    expect(assetProblems({ ...base, purchaseDate: '2026-12-01' }, today)).toEqual(['The purchase date cannot be in the future.']);
    expect(assetProblems({ ...base, purchaseDate: '2026-11-01', coverageType: 'GUARANTEE', coverageEndsOn: '2026-10-31' }, today)).toEqual(['The warranty / guarantee cannot end before the purchase date.']);
  });
});
