// Unit tests for the Business Referral & Cashback Program's shared rules (owner request 2026-12-12): codes, cashback and
// joining-offer amounts, subscription length, and payment eligibility.
import { normalizeReferralCode, referralCashbackAmount, referralOfferDiscount, referralOfferText, referralPaymentProblems, subscriptionMonths, REFERRAL_CODE_ALPHABET } from '@hms/shared';

describe('referral rules', () => {
  // Proves codes from links and forms are tidied, and anything that cannot be a code is refused.
  it('normalises referral codes', () => {
    expect(normalizeReferralCode(' k7m2q9rt ')).toBe('K7M2Q9RT');
    expect(normalizeReferralCode('AB12')).toBeNull();
    expect(normalizeReferralCode('ABC-1234')).toBeNull();
    expect(normalizeReferralCode(null)).toBeNull();
    expect(REFERRAL_CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  // Proves a fixed cashback is its amount and a percentage is of the payment, rounded half up and capped by the limit.
  it('works out the cashback', () => {
    expect(referralCashbackAmount({ cashbackType: 'FIXED', cashbackValue: '500', cashbackMaxAmount: null }, '9000.00')).toBe('500.00');
    expect(referralCashbackAmount({ cashbackType: 'PERCENT', cashbackValue: '10', cashbackMaxAmount: null }, '6000.00')).toBe('600.00');
    expect(referralCashbackAmount({ cashbackType: 'PERCENT', cashbackValue: '10', cashbackMaxAmount: '400.00' }, '6000.00')).toBe('400.00');
    expect(referralCashbackAmount({ cashbackType: 'PERCENT', cashbackValue: '2.5', cashbackMaxAmount: null }, '99.99')).toBe('2.50');
  });

  // Proves a percentage offer is worked back from the amount received (9,000 after 10% off was 10,000 before).
  it('works out the joining offer discount from the amount received', () => {
    expect(referralOfferDiscount({ type: 'PERCENT', value: '10' }, '9000.00')).toBe('1000.00');
    expect(referralOfferDiscount({ type: 'PERCENT', value: '25' }, '7500.00')).toBe('2500.00');
    expect(referralOfferDiscount({ type: 'FIXED', value: '750' }, '9000.00')).toBe('750.00');
    expect(referralOfferDiscount({ type: 'FREE_DAYS', value: '30' }, '9000.00')).toBe('0.00');
    expect(referralOfferDiscount({ type: 'NONE', value: '0' }, '9000.00')).toBe('0.00');
    expect(referralOfferText({ type: 'FREE_DAYS', value: '30.00', currency: 'INR' })).toBe('30 free days on the first subscription');
    expect(referralOfferText({ type: 'PERCENT', value: '10.00', currency: 'INR' })).toBe('10% off the first subscription');
  });

  // Proves the length of a subscription counts whole months between its first and last day.
  it('counts subscription months', () => {
    expect(subscriptionMonths('2027-01-01', '2027-12-31')).toBe(12);
    expect(subscriptionMonths('2027-01-11', '2028-01-10')).toBe(12);
    expect(subscriptionMonths('2027-01-11', '2027-02-10')).toBe(1);
    expect(subscriptionMonths('2027-01-11', '2027-02-09')).toBe(0);
    expect(subscriptionMonths('2027-01-31', '2027-02-27')).toBe(0);
    expect(subscriptionMonths('2027-01-31', '2027-02-28')).toBe(1);
  });

  // Proves a payment qualifies only for an eligible plan, length, and amount.
  it('checks payment eligibility', () => {
    const rules = { eligiblePlans: ['YEARLY' as const], minTermMonths: 12, minPaymentAmount: '1000.00' };
    expect(referralPaymentProblems(rules, { plan: 'YEARLY', startDate: '2027-01-01', endDate: '2027-12-31', amount: '9000.00' })).toEqual([]);
    expect(referralPaymentProblems(rules, { plan: 'MONTHLY', startDate: '2027-01-01', endDate: '2027-01-31', amount: '999.99' })).toEqual([
      'The plan is not one of the eligible plans.',
      'The subscription is shorter than 12 months.',
      'The payment is below the minimum of 1000.00.',
    ]);
    expect(referralPaymentProblems({ eligiblePlans: [], minTermMonths: 1, minPaymentAmount: null }, { plan: 'CUSTOM', startDate: '2027-01-01', endDate: '2027-01-31', amount: '1.00' })).toEqual([]);
  });
});
