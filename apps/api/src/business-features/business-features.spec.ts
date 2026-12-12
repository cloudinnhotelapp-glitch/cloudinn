// Unit tests for feature switches (owner requests 2026-12-09 and 2026-12-12): older features are on until switched off;
// any feature added after 2026-12-12 is hidden from every business until the Super Admin allows it.
import { BUSINESS_FEATURES, businessFeatureOn, storedBusinessFeatures, withBusinessFeatures, type BusinessFeatureDefinition, type Permission } from '@hms/shared';

// The features that existed before 2026-12-12. Do not add to this list: a feature added later must leave
// `shownByDefault` out, so it starts hidden until the Super Admin allows it for a business.
const SHOWN_BY_DEFAULT = ['enquiries', 'spinWheel', 'housekeeping', 'inventory', 'maintenance', 'assets', 'payouts', 'reports', 'attendance', 'salary', 'ads', 'offers', 'website', 'dataTransfer', 'helpCenter', 'aiAssistant'];

describe('business features', () => {
  it('keeps only the older features shown by default; every newer one starts hidden', () => {
    const features: readonly BusinessFeatureDefinition[] = BUSINESS_FEATURES;
    expect(features.filter((feature) => feature.shownByDefault).map((feature) => feature.key)).toEqual(SHOWN_BY_DEFAULT);
  });

  // A stand-in new feature (using two existing permissions) next to an older one.
  type Feature = { key: string; shownByDefault?: true; permissions: Permission[] };
  const older: Feature = { key: 'reports', shownByDefault: true, permissions: ['reports.view'] };
  const newer: Feature = { key: 'newThing', permissions: ['googleBusiness.view', 'googleBusiness.manage'] };
  const features = [older, newer];
  const all: Permission[] = ['dashboard.view', 'reports.view', 'googleBusiness.view', 'googleBusiness.manage'];

  it('hides a new feature until it is allowed, and an older one only when switched off', () => {
    expect(withBusinessFeatures(all, [], [], features)).toEqual(['dashboard.view', 'reports.view']);
    expect(withBusinessFeatures(all, [], ['newThing'], features)).toEqual(all);
    expect(withBusinessFeatures(all, ['reports'], ['newThing'], features)).toEqual(['dashboard.view', 'googleBusiness.view', 'googleBusiness.manage']);
    expect(withBusinessFeatures(all, ['reports'], [], features)).toEqual(['dashboard.view']);
    // Listing an older feature as allowed, or a new one as switched off, changes nothing.
    expect(withBusinessFeatures(all, ['newThing'], ['reports'], features)).toEqual(['dashboard.view', 'reports.view']);
    expect(businessFeatureOn(newer, [], [])).toBe(false);
    expect(businessFeatureOn(newer, [], ['newThing'])).toBe(true);
    expect(businessFeatureOn(older, [], [])).toBe(true);
    expect(businessFeatureOn(older, ['reports'], [])).toBe(false);
  });

  it('keeps every permission while every older feature is on and there is no new feature', () => {
    expect(withBusinessFeatures(['dashboard.view', 'reports.view', 'enquiries.manage'], [])).toEqual(['dashboard.view', 'reports.view', 'enquiries.manage']);
    expect(withBusinessFeatures(['reports.view', 'enquiries.manage'], ['enquiries'])).toEqual(['reports.view']);
  });

  it('stores the features to have off in the right list', () => {
    expect(storedBusinessFeatures([])).toEqual({ disabledFeatures: [], enabledFeatures: BUSINESS_FEATURES.filter((f: BusinessFeatureDefinition) => !f.shownByDefault).map((f) => f.key) });
    expect(storedBusinessFeatures(['website', 'salary']).disabledFeatures).toEqual(['salary', 'website']);
  });
});
