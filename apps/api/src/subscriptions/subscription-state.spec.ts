// Unit tests for the shared subscription rules: where a business stands on a given day, and plan end dates.
import { daysBetween, nextDay, subscriptionPlanEndDate, subscriptionPlanLabel, subscriptionRenewalOf, subscriptionYears, subscriptionStateOf, subscriptionToday, type SubscriptionPeriod } from '@hms/shared';

// A period with a made-up ID.
const p = (id: string, status: SubscriptionPeriod['status'], startDate: string, endDate: string): SubscriptionPeriod => ({ id, status, startDate, endDate });
const TODAY = '2026-12-04';

describe('subscriptionStateOf', () => {
  it('is NONE without any subscription', () => {
    expect(subscriptionStateOf([], TODAY)).toEqual({ state: 'NONE', current: null, previousEndDate: null });
  });

  it('is ACTIVE from the first through the last day, both included', () => {
    expect(subscriptionStateOf([p('a', 'ACTIVE', TODAY, '2027-01-03')], TODAY).state).toBe('ACTIVE');
    expect(subscriptionStateOf([p('a', 'ACTIVE', '2026-11-04', TODAY)], TODAY).state).toBe('ACTIVE');
  });

  it('is EXPIRED the day after the end date, with that end date as the previous one', () => {
    expect(subscriptionStateOf([p('a', 'ACTIVE', '2026-11-03', '2026-12-03')], TODAY)).toMatchObject({ state: 'EXPIRED', previousEndDate: '2026-12-03' });
  });

  it('is NOT_STARTED before an Active subscription starts, and PENDING for a pending one', () => {
    expect(subscriptionStateOf([p('a', 'ACTIVE', '2026-12-05', '2027-01-04')], TODAY).state).toBe('NOT_STARTED');
    expect(subscriptionStateOf([p('a', 'PENDING', TODAY, '2027-01-03')], TODAY).state).toBe('PENDING');
    expect(subscriptionStateOf([p('a', 'PENDING', '2026-12-10', '2027-01-03')], TODAY).state).toBe('PENDING');
  });

  it('is SUSPENDED for a suspended subscription covering today, or a suspended business', () => {
    expect(subscriptionStateOf([p('a', 'SUSPENDED', '2026-12-01', '2027-01-03')], TODAY).state).toBe('SUSPENDED');
    expect(subscriptionStateOf([p('a', 'ACTIVE', '2026-12-01', '2027-01-03')], TODAY, true).state).toBe('SUSPENDED');
  });

  it('lets an Active subscription win next to a suspended or expired one', () => {
    const result = subscriptionStateOf([p('old', 'EXPIRED', '2026-01-01', '2026-06-30'), p('s', 'SUSPENDED', '2026-12-01', '2027-01-03'), p('new', 'ACTIVE', TODAY, '2027-12-03')], TODAY);
    expect(result).toMatchObject({ state: 'ACTIVE', current: { id: 'new' }, previousEndDate: '2026-06-30' });
  });

  it('treats a stored Expired status as ended even if its dates still run', () => {
    expect(subscriptionStateOf([p('a', 'EXPIRED', '2026-12-01', '2027-01-03')], TODAY).state).toBe('EXPIRED');
  });
});

describe('subscriptionPlanEndDate', () => {
  it('ends the day before the same date one, three, six, or twelve months later', () => {
    expect(subscriptionPlanEndDate('MONTHLY', '2026-12-04')).toBe('2027-01-03');
    expect(subscriptionPlanEndDate('QUARTERLY', '2026-12-04')).toBe('2027-03-03');
    expect(subscriptionPlanEndDate('HALF_YEARLY', '2026-12-04')).toBe('2027-06-03');
    expect(subscriptionPlanEndDate('YEARLY', '2026-12-04')).toBe('2027-12-03');
    expect(subscriptionPlanEndDate('YEARLY', '2026-01-01')).toBe('2026-12-31');
  });

  it('stays inside short months and leaves Custom to the user', () => {
    expect(subscriptionPlanEndDate('MONTHLY', '2027-01-31')).toBe('2027-02-28');
    expect(subscriptionPlanEndDate('MONTHLY', '2028-01-31')).toBe('2028-02-29');
    expect(subscriptionPlanEndDate('MONTHLY', '2027-01-28')).toBe('2027-02-27');
    expect(subscriptionPlanEndDate('CUSTOM', '2026-12-04')).toBeNull();
    expect(subscriptionPlanEndDate('CUSTOM', '2026-12-04', 3)).toBeNull();
    expect(subscriptionPlanEndDate('MONTHLY', 'not a date')).toBeNull();
  });
});

describe('dates', () => {
  it('uses the UTC date of the server clock and steps over month and year ends', () => {
    expect(subscriptionToday(new Date('2026-12-04T23:59:59Z'))).toBe('2026-12-04');
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
    expect(nextDay('2028-02-28')).toBe('2028-02-29');
  });
});

// The renewal notice in the business header (owner request 2026-12-04).
describe('subscriptionRenewalOf', () => {
  const renewalOf = (periods: SubscriptionPeriod[]) => {
    const { state, current } = subscriptionStateOf(periods, TODAY);
    return subscriptionRenewalOf(periods, state, current, TODAY);
  };

  it('counts whole days to the end date, 0 on the last day', () => {
    expect(daysBetween(TODAY, TODAY)).toBe(0);
    expect(daysBetween(TODAY, '2027-01-03')).toBe(30);
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
  });

  it('is due from 30 days before the end date through the last day, not earlier', () => {
    expect(renewalOf([p('a', 'ACTIVE', '2026-01-01', '2027-01-04')])).toEqual({ daysLeft: 31, renewalDue: false });
    expect(renewalOf([p('a', 'ACTIVE', '2026-01-01', '2027-01-03')])).toEqual({ daysLeft: 30, renewalDue: true });
    expect(renewalOf([p('a', 'ACTIVE', '2026-01-01', TODAY)])).toEqual({ daysLeft: 0, renewalDue: true });
  });

  it('is not due once a renewal (Active or Pending, after the end date) is recorded', () => {
    expect(renewalOf([p('a', 'ACTIVE', '2026-01-01', '2026-12-10'), p('b', 'ACTIVE', '2026-12-11', '2027-12-10')]).renewalDue).toBe(false);
    expect(renewalOf([p('a', 'ACTIVE', '2026-01-01', '2026-12-10'), p('b', 'PENDING', '2026-12-11', '2027-12-10')]).renewalDue).toBe(false);
    // A suspended later period is not a renewal.
    expect(renewalOf([p('a', 'ACTIVE', '2026-01-01', '2026-12-10'), p('b', 'SUSPENDED', '2026-12-11', '2027-12-10')]).renewalDue).toBe(true);
  });

  it('says nothing unless the subscription is Active', () => {
    expect(renewalOf([p('a', 'ACTIVE', '2026-11-03', '2026-12-03')])).toEqual({ daysLeft: null, renewalDue: false });
    expect(renewalOf([p('a', 'PENDING', TODAY, '2026-12-10')])).toEqual({ daysLeft: null, renewalDue: false });
    expect(renewalOf([])).toEqual({ daysLeft: null, renewalDue: false });
  });
});

// Owner request 2026-12-11: Yearly subscriptions for 1 year or more.
describe('multi-year Yearly terms', () => {
  it('ends the day before the same date that many years later', () => {
    expect(subscriptionPlanEndDate('YEARLY', '2026-12-04', 1)).toBe('2027-12-03');
    expect(subscriptionPlanEndDate('YEARLY', '2026-12-04', 3)).toBe('2029-12-03');
    expect(subscriptionPlanEndDate('YEARLY', '2026-01-01', 10)).toBe('2035-12-31');
    // From 29 February, a term ending in a year without one runs to the end of February.
    expect(subscriptionPlanEndDate('YEARLY', '2028-02-29', 1)).toBe('2029-02-28');
    expect(subscriptionPlanEndDate('YEARLY', '2028-02-29', 4)).toBe('2032-02-28');
  });

  it('keeps the years within 1 to 10 and ignores them on other plans', () => {
    expect(subscriptionPlanEndDate('YEARLY', '2026-12-04', 0)).toBe('2027-12-03');
    expect(subscriptionPlanEndDate('YEARLY', '2026-12-04', 25)).toBe('2036-12-03');
    expect(subscriptionPlanEndDate('MONTHLY', '2026-12-04', 3)).toBe('2027-01-03');
  });

  it('names the term', () => {
    expect(subscriptionYears('YEARLY', null)).toBe(1);
    expect(subscriptionYears('YEARLY', 4)).toBe(4);
    expect(subscriptionYears('MONTHLY', null)).toBeNull();
    expect(subscriptionPlanLabel('YEARLY', null)).toBe('Yearly');
    expect(subscriptionPlanLabel('YEARLY', 1)).toBe('Yearly');
    expect(subscriptionPlanLabel('YEARLY', 3)).toBe('3 Years');
    expect(subscriptionPlanLabel('QUARTERLY', null)).toBe('Quarterly');
  });
});
