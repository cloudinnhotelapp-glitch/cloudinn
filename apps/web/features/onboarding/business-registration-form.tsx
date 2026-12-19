// Public business registration form (/register-business, owner request 2026-12-18: "Allow hotel owners and business
// customers to fill out an online business registration form"). One page, no steps (owner request 2026-12-18 "NO NEED
// STEPS JUST BASIC DETAILS ONLY"), in sections with what the platform needs to set the business up (owner request
// 2026-12-18): business name, contact number, GSTIN, tax rate, GRC number format, and check-out type; every location
// (branch) with its address, rooms, floors, and room types. Phone numbers use
// the country code picker of the other phone fields. A referral link's code (?ref=CODE) is sent along. After sending, the
// applicant gets a reference number. The header has the logo only, no Log in link (owner request 2026-12-18). Sent to POST /public/business-applications (the server checks everything again).
'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  GRC_LIMITS,
  GRC_NUMBERING_LABELS,
  GRC_NUMBERING_MODES,
  GRC_PREFIX_PATTERN,
  GSTIN_PATTERN,
  HH_MM_PATTERN,
  ONBOARDING_LIMITS,
  PROPERTY_TYPE_LABELS,
  PROPERTY_TYPES,
  STAY_TIMING_LABELS,
  STAY_TIMING_POLICIES,
  formatCustomGrc,
  type GrcNumberingMode,
  type PropertyType,
  type StayTimingPolicy,
} from '@hms/shared';
import { CloudInnLogo, CloudInnWordmark, PRODUCT_NAME } from '@/components/brand/cloudinn-brand';
import { Button } from '@/components/ui/button';
import { Field, FormErrors, inputClass } from '@/components/ui/fields';
import { Icon, type IconName } from '@/components/ui/icons';
import { PhoneInput } from '@/components/ui/phone-input';
import { apiRequest, errorMessages } from '@/lib/api-client';
import { COUNTRY_CODES } from '@/lib/country-codes';

// States and union territories of India.
export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

// The check-out types, as the owner named them (the full explanation is read out too); the fixed one reads "Fixed check-in
// and check-out" (owner request 2026-12-18 "change text to fixed check-in and check-out").
const CHECKOUT_TYPE_LABELS: Record<StayTimingPolicy, string> = { FIXED_TIMES: 'Fixed check-in and check-out', TWENTY_FOUR_HOURS: 'Arrival time (24 hours)' };

// The form as typed (numbers as text until sent).
interface RoomTypeValues {
  name: string;
  rooms: string;
  rate: string;
}
interface BranchValues {
  name: string;
  address: string;
  rooms: string;
  floors: string;
  roomTypes: RoomTypeValues[];
}
interface Values {
  businessName: string;
  propertyType: PropertyType | '';
  businessPhone: string;
  gstin: string;
  city: string;
  state: string;
  country: string;
  ownerName: string;
  phone: string;
  email: string;
  taxRate: string;
  grcMode: GrcNumberingMode;
  grcPrefix: string;
  grcStartNumber: string;
  grcDigits: string;
  stayTimingPolicy: StayTimingPolicy;
  checkInTime: string;
  checkOutTime: string;
  branches: BranchValues[];
  notes: string;
  acceptTerms: boolean;
}

const EMPTY_ROOM_TYPE: RoomTypeValues = { name: '', rooms: '', rate: '' };
const newBranch = (): BranchValues => ({ name: '', address: '', rooms: '', floors: '', roomTypes: [{ ...EMPTY_ROOM_TYPE }] });
const INITIAL: Values = {
  businessName: '',
  propertyType: '',
  businessPhone: '',
  gstin: '',
  city: '',
  state: '',
  country: 'India',
  ownerName: '',
  phone: '',
  email: '',
  taxRate: '',
  grcMode: 'STANDARD',
  grcPrefix: 'GRC-',
  grcStartNumber: '1',
  grcDigits: '4',
  stayTimingPolicy: 'FIXED_TIMES',
  checkInTime: '12:00',
  checkOutTime: '11:00',
  branches: [newBranch()],
  notes: '',
  acceptTerms: false,
};

const PHONE = /^\+?[0-9][0-9\s().-]{5,38}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const RATE = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;
const WHOLE = /^\d+$/;
const taxId = (value: string) => value.replace(/\s+/g, '').toUpperCase();
const wholeIn = (value: string, min: number, max: number) => WHOLE.test(value) && Number(value) >= min && Number(value) <= max;
// A room type row left completely empty is ignored.
const blankType = (type: RoomTypeValues) => !type.name.trim() && !type.rooms && !type.rate.trim();

type Errors = Record<string, string>;

// The problems of the form, keyed by field ("branches.0.name", …), in the order the fields appear.
function formErrors(v: Values): Errors {
  const e: Errors = {};
  const need = (key: string, ok: boolean, message: string) => {
    if (!ok) e[key] = message;
  };
  need('businessName', v.businessName.trim().length >= 2, 'Enter the business name.');
  need('propertyType', v.propertyType !== '', 'Choose the type of property.');
  need('businessPhone', PHONE.test(v.businessPhone.trim()), 'Enter the business contact number.');
  need('gstin', !v.gstin.trim() || GSTIN_PATTERN.test(taxId(v.gstin)), 'Enter a valid GSTIN: 15 characters, for example 32ABCDE1234F1Z5.');
  need('city', v.city.trim().length >= 2, 'Enter the city or town.');
  need('country', v.country.trim().length >= 2, 'Choose the country.');
  need('state', v.state.trim().length >= 2, v.country === 'India' ? 'Choose the state.' : 'Enter the state or region.');
  need('ownerName', v.ownerName.trim().length >= 2, 'Enter the owner’s full name.');
  need('phone', PHONE.test(v.phone.trim()), 'Enter a valid mobile number.');
  need('email', EMAIL.test(v.email.trim()), 'Enter a valid email address.');
  need('taxRate', RATE.test(v.taxRate.trim()), 'Enter the tax rate as a number from 0 to 100.');
  if (v.grcMode === 'CUSTOM') {
    need('grcPrefix', GRC_PREFIX_PATTERN.test(v.grcPrefix.trim().toUpperCase()), 'Capital letters, digits, and - / _ . (up to 20).');
    need('grcStartNumber', wholeIn(v.grcStartNumber, GRC_LIMITS.minStart, GRC_LIMITS.maxStart), 'A whole number from 1.');
    need('grcDigits', wholeIn(v.grcDigits, GRC_LIMITS.minDigits, GRC_LIMITS.maxDigits), `${GRC_LIMITS.minDigits} to ${GRC_LIMITS.maxDigits}.`);
  }
  if (v.stayTimingPolicy === 'FIXED_TIMES') {
    need('checkInTime', HH_MM_PATTERN.test(v.checkInTime), 'Choose the check-in time.');
    need('checkOutTime', HH_MM_PATTERN.test(v.checkOutTime), 'Choose the check-out time.');
    if (!e.checkOutTime && v.checkInTime === v.checkOutTime) e.checkOutTime = 'The check-in and check-out times must be different.';
  }
  const branchNames = new Set<string>();
  v.branches.forEach((branch, b) => {
    const key = (field: string) => `branches.${b}.${field}`;
    const name = branch.name.trim().toLowerCase();
    if (name.length < 2) e[key('name')] = 'Enter the location name.';
    else if (branchNames.has(name)) e[key('name')] = 'Each location needs a different name.';
    branchNames.add(name);
    need(key('address'), branch.address.trim().length >= 5, 'Enter the location address.');
    need(key('rooms'), wholeIn(branch.rooms, 1, ONBOARDING_LIMITS.roomsMax), 'At least 1 room.');
    need(key('floors'), !branch.floors || wholeIn(branch.floors, 1, ONBOARDING_LIMITS.floorsMax), 'At least 1 floor.');
    const typeNames = new Set<string>();
    branch.roomTypes.forEach((type, t) => {
      if (blankType(type)) return;
      const tk = (field: string) => key(`roomTypes.${t}.${field}`);
      const typeName = type.name.trim().toLowerCase();
      if (!typeName) e[tk('name')] = 'Enter the room type.';
      else if (typeNames.has(typeName)) e[tk('name')] = 'Each room type needs a different name.';
      typeNames.add(typeName);
      need(tk('rooms'), wholeIn(type.rooms, 1, ONBOARDING_LIMITS.roomsMax), 'At least 1.');
      need(tk('rate'), MONEY.test(type.rate.trim()), 'For example 2500.');
    });
    const inTypes = branch.roomTypes.reduce((sum, type) => sum + (blankType(type) || !WHOLE.test(type.rooms) ? 0 : Number(type.rooms)), 0);
    if (!e[key('rooms')] && inTypes > Number(branch.rooms)) e[key('rooms')] = `The room types add up to ${inTypes} rooms, more than ${branch.rooms}.`;
  });
  need('acceptTerms', v.acceptTerms, 'Accept the terms to send the registration.');
  return e;
}

// The body sent to the server.
function toBody(v: Values, referralCode: string) {
  const text = (value: string) => value.trim() || null;
  const fixed = v.stayTimingPolicy === 'FIXED_TIMES';
  const custom = v.grcMode === 'CUSTOM';
  const branches = v.branches.map((branch) => ({
    name: branch.name.trim(),
    address: branch.address.trim(),
    rooms: Number(branch.rooms),
    floors: branch.floors ? Number(branch.floors) : null,
    roomTypes: branch.roomTypes.filter((type) => !blankType(type)).map((type) => ({ name: type.name.trim(), rooms: Number(type.rooms), rate: type.rate.trim() })),
  }));
  return {
    businessName: v.businessName.trim(),
    propertyType: v.propertyType,
    businessPhone: v.businessPhone.trim(),
    gstin: text(taxId(v.gstin)),
    city: v.city.trim(),
    state: v.state.trim(),
    country: v.country.trim(),
    ownerName: v.ownerName.trim(),
    phone: v.phone.trim(),
    email: v.email.trim(),
    gstRatePercent: v.taxRate.trim(),
    grcMode: v.grcMode,
    grcPrefix: custom ? v.grcPrefix.trim().toUpperCase() : null,
    grcStartNumber: custom ? Number(v.grcStartNumber) : null,
    grcDigits: custom ? Number(v.grcDigits) : null,
    stayTimingPolicy: v.stayTimingPolicy,
    checkInTime: fixed ? v.checkInTime : null,
    checkOutTime: fixed ? v.checkOutTime : null,
    branches,
    totalRooms: branches.reduce((sum, branch) => sum + branch.rooms, 0),
    notes: text(v.notes),
    referralCode: text(referralCode),
    acceptTerms: v.acceptTerms,
  };
}

export function BusinessRegistrationForm() {
  const uid = useId();
  const id = (name: string) => `${uid}-${name.replace(/\./g, '-')}`;
  const [values, setValues] = useState<Values>(INITIAL);
  const [errors, setErrors] = useState<Errors>({});
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ referenceNumber: string; email: string } | null>(null);
  const [referralCode, setReferralCode] = useState('');
  const [website, setWebsite] = useState('');
  const top = useRef<HTMLDivElement>(null);

  // A referral link's code.
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the page address once
    if (ref) setReferralCode(ref.trim().slice(0, 20));
  }, []);

  // Clears a field's message once it is changed.
  function clear(key: string) {
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }
  // Removing a row renumbers the rows after it, so their messages are cleared (they show again on the next send).
  function clearPrefix(prefix: string) {
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(prefix))));
  }
  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    clear(key);
  }
  function setBranch(b: number, field: keyof Omit<BranchValues, 'roomTypes'>, value: string) {
    setValues((current) => ({ ...current, branches: current.branches.map((branch, i) => (i === b ? { ...branch, [field]: value } : branch)) }));
    clear(`branches.${b}.${field}`);
  }
  function setRoomTypes(b: number, change: (types: RoomTypeValues[]) => RoomTypeValues[]) {
    setValues((current) => ({ ...current, branches: current.branches.map((branch, i) => (i === b ? { ...branch, roomTypes: change(branch.roomTypes) } : branch)) }));
  }
  function setRoomType(b: number, t: number, field: keyof RoomTypeValues, value: string) {
    setRoomTypes(b, (types) => types.map((type, j) => (j === t ? { ...type, [field]: value } : type)));
    clear(`branches.${b}.roomTypes.${t}.${field}`);
    if (field === 'rooms') clear(`branches.${b}.rooms`);
  }

  async function send() {
    const problems = formErrors(values);
    setErrors(problems);
    if (Object.keys(problems).length > 0) {
      window.setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    setSending(true);
    setServerErrors([]);
    try {
      const result = await apiRequest<{ referenceNumber: string }>('POST', '/public/business-applications', { body: { ...toBody(values, referralCode), ...(website ? { website } : {}) } });
      setSent({ referenceNumber: result.referenceNumber, email: values.email.trim() });
      top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      setServerErrors(errorMessages(error));
    } finally {
      setSending(false);
    }
  }

  const v = values;
  const err = (key: string) => errors[key];
  const invalid = (key: string) => (errors[key] ? { 'aria-invalid': true as const, 'aria-describedby': `${id(key)}-error` } : {});
  // Room type boxes: less side padding on phones, where the three share one line. Location fields use the same grey
  // fields as the rest of the form now that locations have no box of their own (owner request 2026-12-19).
  const compact = `${inputClass} px-2.5! sm:px-4!`;
  const totalRooms = v.branches.reduce((sum, branch) => sum + (WHOLE.test(branch.rooms) ? Number(branch.rooms) : 0), 0);
  const grcPreview =
    wholeIn(v.grcStartNumber, GRC_LIMITS.minStart, GRC_LIMITS.maxStart) && wholeIn(v.grcDigits, GRC_LIMITS.minDigits, GRC_LIMITS.maxDigits) ? formatCustomGrc(v.grcPrefix.trim().toUpperCase(), Number(v.grcDigits), Number(v.grcStartNumber)) : '';

  return (
    // Page background is the business sidebar's light green (owner request 2026-12-18 "left side bar green form outer bg").
    <div className="registration-page light-surface min-h-screen bg-[#f2faf6] font-sans text-slate-800" ref={top}>
      {/* The dropdown list scrollbar: a 6px rounded green bar with no arrow buttons, inset from the
          rounded corners and the edge (owner requests 2026-12-18 "remove arrows from scrollbar", "scroll shouldbe inside box fit"), shown
          only while the pointer is over the list ("scroll hide default when hover only disply"). Kept here because the app CSS build rejects these selectors; browsers without them ignore it. */}
      <style>{PICKER_SCROLLBAR_CSS}</style>
      <header className="border-b border-slate-100 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
          {/* Just the logo, not a link (owner request 2026-12-18 "remove home link from logo"). */}
          <div className="flex items-center gap-2">
            <CloudInnLogo inverted className="h-8 w-8 rounded-xl! border border-slate-100 p-1" />
            <CloudInnWordmark className="text-lg" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        {sent ? (
          <Success referenceNumber={sent.referenceNumber} email={sent.email} />
        ) : (
          <>
            <div className="mb-8 text-center">
              <p className="m-0 mb-2 text-xs font-bold uppercase tracking-widest text-[#2d7d62]">Business registration</p>
              {/* A little smaller on phones (owner request 2026-12-18 "reduce font size little bit on mobile"): heading 26px (was 30px), intro 14px (was 16px). */}
              <h1 className="m-0 text-[26px] font-black leading-tight text-slate-900 sm:text-4xl">Register your property</h1>
              <p className="m-0 mx-auto mt-3 max-w-xl text-sm text-slate-600 sm:text-base">Tell us about your business so we can set up your account. Our team checks the details, calls you, and sends you the login. Fields marked * are required.</p>
            </div>

            <form
              noValidate
              aria-label="Business registration"
              className="flex flex-col gap-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              {/* A field people never see or fill in (a bot trap). */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label>
                  Website
                  <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </label>
              </div>

              <Section title="Business details" icon="building">
                <Field id={id('businessName')} label="Business / hotel name" required error={err('businessName')}>
                  <input id={id('businessName')} className={inputClass} maxLength={160} autoComplete="organization" placeholder="Green Valley Residency" value={v.businessName} onChange={(e) => set('businessName', e.target.value)} {...invalid('businessName')} />
                </Field>
                <Field id={id('propertyType')} label="Type of property" required error={err('propertyType')}>
                  <select id={id('propertyType')} className={inputClass} value={v.propertyType} onChange={(e) => set('propertyType', e.target.value as PropertyType | '')} {...invalid('propertyType')}>
                    <option value="">Choose the type</option>
                    {PROPERTY_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {PROPERTY_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id={id('businessPhone')} label="Business contact number" required error={err('businessPhone')}>
                  <PhoneInput id={id('businessPhone')} maxLength={40} autoComplete="tel" value={v.businessPhone} onChange={(phone) => set('businessPhone', phone)} {...invalid('businessPhone')} />
                </Field>
                {/* City and state come right after the contact number (owner request 2026-12-18 "move after phone number"). */}
                <Field id={id('city')} label="City or town" required error={err('city')}>
                  <input id={id('city')} className={inputClass} maxLength={100} autoComplete="address-level2" value={v.city} onChange={(e) => set('city', e.target.value)} {...invalid('city')} />
                </Field>
                <Field id={id('state')} label={v.country === 'India' ? 'State' : 'State or region'} required error={err('state')}>
                  {v.country === 'India' ? (
                    <select id={id('state')} className={inputClass} value={v.state} onChange={(e) => set('state', e.target.value)} {...invalid('state')}>
                      <option value="">Choose the state</option>
                      {INDIAN_STATES.map((state) => (
                        <option key={state}>{state}</option>
                      ))}
                    </select>
                  ) : (
                    <input id={id('state')} className={inputClass} maxLength={100} autoComplete="address-level1" value={v.state} onChange={(e) => set('state', e.target.value)} {...invalid('state')} />
                  )}
                </Field>
                {/* Owner request 2026-12-18 "add country here": India is chosen at first; another country makes the state a typed box. */}
                <Field id={id('country')} label="Country" required error={err('country')}>
                  <select
                    id={id('country')}
                    className={inputClass}
                    autoComplete="country-name"
                    value={v.country}
                    onChange={(e) => {
                      const country = e.target.value;
                      setValues((current) => ({ ...current, country, state: country === current.country ? current.state : '' }));
                      clear('country');
                    }}
                    {...invalid('country')}
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.iso} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id={id('gstin')} label="GST number" error={err('gstin')} hint="Leave empty if not registered.">
                  <input id={id('gstin')} className={`${inputClass} uppercase`} maxLength={20} value={v.gstin} onChange={(e) => set('gstin', e.target.value)} {...invalid('gstin')} />
                </Field>
                {/* Tax rate sits beside the GST number (owner request 2026-12-18 "tax rate and gstnumber together tax rate move to top"). */}
                <Field id={id('taxRate')} label="Tax rate (%)" required error={err('taxRate')}>
                  <input id={id('taxRate')} inputMode="decimal" className={inputClass} maxLength={6} placeholder="12" value={v.taxRate} onChange={(e) => set('taxRate', e.target.value.replace(/[^\d.]/g, ''))} {...invalid('taxRate')} />
                </Field>
              </Section>

              <Section title="Owner" icon="user" intro="The owner gets the first Admin login.">
                <Field id={id('ownerName')} label="Owner name" required error={err('ownerName')}>
                  <input id={id('ownerName')} className={inputClass} maxLength={120} autoComplete="name" value={v.ownerName} onChange={(e) => set('ownerName', e.target.value)} {...invalid('ownerName')} />
                </Field>
                <Field id={id('phone')} label="Mobile number" required error={err('phone')}>
                  <PhoneInput id={id('phone')} maxLength={40} autoComplete="tel" value={v.phone} onChange={(phone) => set('phone', phone)} {...invalid('phone')} />
                </Field>
                <div className="sm:col-span-2">
                  <Field id={id('email')} label="Email address" required error={err('email')}>
                    <input id={id('email')} type="email" className={inputClass} maxLength={254} autoComplete="email" value={v.email} onChange={(e) => set('email', e.target.value)} {...invalid('email')} />
                  </Field>
                </div>
              </Section>

              <Section title="Billing and check-out" icon="receipt">
                <Field id={id('grcMode')} label="GRC number format" required>
                  <select id={id('grcMode')} className={inputClass} value={v.grcMode} onChange={(e) => set('grcMode', e.target.value as GrcNumberingMode)}>
                    {GRC_NUMBERING_MODES.map((mode) => (
                      <option key={mode} value={mode}>
                        {GRC_NUMBERING_LABELS[mode]}
                      </option>
                    ))}
                  </select>
                </Field>
                {v.grcMode === 'CUSTOM' && (
                  <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                    <Field id={id('grcPrefix')} label="GRC prefix" error={err('grcPrefix')}>
                      <input id={id('grcPrefix')} className={`${inputClass} uppercase`} maxLength={GRC_LIMITS.maxPrefixLength} value={v.grcPrefix} onChange={(e) => set('grcPrefix', e.target.value)} {...invalid('grcPrefix')} />
                    </Field>
                    <Field id={id('grcStartNumber')} label="Starting number" required error={err('grcStartNumber')}>
                      <input id={id('grcStartNumber')} inputMode="numeric" className={inputClass} maxLength={9} value={v.grcStartNumber} onChange={(e) => set('grcStartNumber', e.target.value.replace(/\D/g, ''))} {...invalid('grcStartNumber')} />
                    </Field>
                    <Field id={id('grcDigits')} label="Digits" required error={err('grcDigits')}>
                      <input id={id('grcDigits')} inputMode="numeric" className={inputClass} maxLength={1} value={v.grcDigits} onChange={(e) => set('grcDigits', e.target.value.replace(/\D/g, ''))} {...invalid('grcDigits')} />
                    </Field>
                    {grcPreview && (
                      <p className="col-span-3 m-0 text-sm text-slate-500" data-testid="grc-preview">
                        First GRC number: <span className="font-semibold text-slate-800">{grcPreview}</span>
                      </p>
                    )}
                  </div>
                )}
                {/* No visible "Check-out type" heading (owner request 2026-12-18 "remove this"); screen readers still hear it. */}
                <fieldset className="m-0 border-0 p-0 sm:col-span-2">
                  <legend className="sr-only">Check-out type</legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {STAY_TIMING_POLICIES.map((policy) => (
                      <label key={policy} title={STAY_TIMING_LABELS[policy]} className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${v.stayTimingPolicy === policy ? 'border-[#2d7d62] bg-emerald-50 text-emerald-900' : 'border-slate-200 text-slate-700 hover:border-slate-300'}`}>
                        <input type="radio" name={id('stayTimingPolicy')} className="h-4 w-4 accent-[#2d7d62]" checked={v.stayTimingPolicy === policy} onChange={() => set('stayTimingPolicy', policy)} />
                        {CHECKOUT_TYPE_LABELS[policy]}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {v.stayTimingPolicy === 'FIXED_TIMES' ? (
                  // Side by side on every screen (owner request 2026-12-19 "align in single line on mobile").
                  <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:gap-4 [&>*]:min-w-0">
                    <Field id={id('checkInTime')} label="Check-in time" required error={err('checkInTime')}>
                      <input id={id('checkInTime')} type="time" className={inputClass} value={v.checkInTime} onChange={(e) => set('checkInTime', e.target.value)} {...invalid('checkInTime')} />
                    </Field>
                    <Field id={id('checkOutTime')} label="Check-out time" required error={err('checkOutTime')}>
                      <input id={id('checkOutTime')} type="time" className={inputClass} value={v.checkOutTime} onChange={(e) => set('checkOutTime', e.target.value)} {...invalid('checkOutTime')} />
                    </Field>
                  </div>
                ) : (
                  <p className="m-0 text-sm text-slate-500 sm:col-span-2">Each day is counted 24 hours from the guest’s arrival time.</p>
                )}
              </Section>

              <Section title="Locations" icon="mapPin" intro={`Each hotel or branch, with its rooms. ${totalRooms} room${totalRooms === 1 ? '' : 's'} in total.`}>
                <div className="flex flex-col gap-4 sm:col-span-2">
                  {v.branches.map((branch, b) => {
                    const key = (field: string) => `branches.${b}.${field}`;
                    return (
                      <section key={b} aria-label={`Location ${b + 1}`} className="border-t border-slate-200 pt-4 first:border-t-0 first:pt-0">
                        {/* No box around each location (owner request 2026-12-19); a thin line separates a second location from the first. */}
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <h3 className="m-0 text-sm font-extrabold uppercase tracking-wide text-slate-600">Location {b + 1}</h3>
                          {v.branches.length > 1 && (
                            <Button
                              variant="softDanger"
                              size="sm"
                              aria-label={`Remove location ${b + 1}`}
                              onClick={() => {
                                setValues((current) => ({ ...current, branches: current.branches.filter((_, i) => i !== b) }));
                                clearPrefix('branches.');
                              }}
                            >
                              <Icon name="minus" className="h-4 w-4" />
                              Remove
                            </Button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <Field id={id(key('name'))} label="Location name" required error={err(key('name'))}>
                            <input id={id(key('name'))} className={inputClass} maxLength={160} placeholder={b === 0 ? 'Green Valley Munnar' : ''} value={branch.name} onChange={(e) => setBranch(b, 'name', e.target.value)} {...invalid(key('name'))} />
                          </Field>
                          {/* Number of rooms gets the wider column, so its label stays on one line on phones and both boxes line up (owner request 2026-12-18 "fix alignment in mobile"). */}
                          <div className="grid grid-cols-[3fr_2fr] gap-3 [&>*]:min-w-0">
                            <Field id={id(key('rooms'))} label="Number of rooms" required error={err(key('rooms'))}>
                              <input id={id(key('rooms'))} inputMode="numeric" className={inputClass} maxLength={5} value={branch.rooms} onChange={(e) => setBranch(b, 'rooms', e.target.value.replace(/\D/g, ''))} {...invalid(key('rooms'))} />
                            </Field>
                            <Field id={id(key('floors'))} label="Floors" error={err(key('floors'))}>
                              <input id={id(key('floors'))} inputMode="numeric" className={inputClass} maxLength={3} value={branch.floors} onChange={(e) => setBranch(b, 'floors', e.target.value.replace(/\D/g, ''))} {...invalid(key('floors'))} />
                            </Field>
                          </div>
                          <div className="sm:col-span-2">
                            <Field id={id(key('address'))} label="Location address" required error={err(key('address'))}>
                              <textarea id={id(key('address'))} rows={2} className={`${inputClass} min-h-20 resize-y`} maxLength={300} value={branch.address} onChange={(e) => setBranch(b, 'address', e.target.value)} {...invalid(key('address'))} />
                            </Field>
                          </div>
                        </div>
                        <h4 className="m-0 mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Room types</h4>
                        <ul className="m-0 flex list-none flex-col gap-2 p-0">
                          {branch.roomTypes.map((type, t) => {
                            const tk = (field: string) => key(`roomTypes.${t}.${field}`);
                            return (
                              <li key={t} role="group" aria-label={`Location ${b + 1} room type ${t + 1}`} className={`grid items-start gap-1.5 sm:gap-2 [&>*]:min-w-0 ${branch.roomTypes.length > 1 ? 'grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1.3fr)_68px] sm:grid-cols-[2fr_1fr_1fr_92px]' : 'grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.3fr)_32px] sm:grid-cols-[2fr_1fr_1fr_42px]'}`}>
                                {/* One line on every screen (owner request 2026-12-19 "align all fields in one row reduce plus button size"): on phones the boxes have less side padding, the price label is shortened, the room type box is the widest, and the -/+ buttons are 32px (42px from 640px). The buttons column is only as wide as the buttons the location shows (just + with one room type), and the same for all its rows, so they line up. */}
                                <div>
                                  <Field id={id(tk('name'))} label="Room type" error={err(tk('name'))}>
                                    <input id={id(tk('name'))} className={compact} maxLength={80} placeholder="Deluxe" value={type.name} onChange={(e) => setRoomType(b, t, 'name', e.target.value)} {...invalid(tk('name'))} />
                                  </Field>
                                </div>
                                <Field id={id(tk('rooms'))} label="Rooms" error={err(tk('rooms'))}>
                                  <input id={id(tk('rooms'))} inputMode="numeric" className={compact} maxLength={5} value={type.rooms} onChange={(e) => setRoomType(b, t, 'rooms', e.target.value.replace(/\D/g, ''))} {...invalid(tk('rooms'))} />
                                </Field>
                                <div>
                                  <Field id={id(tk('rate'))} label={<><span className="sm:hidden">Price (₹)</span><span className="hidden sm:inline">Price / night (₹)</span></>} error={err(tk('rate'))}>
                                    <input id={id(tk('rate'))} inputMode="decimal" className={compact} maxLength={11} placeholder="2500" value={type.rate} onChange={(e) => setRoomType(b, t, 'rate', e.target.value.replace(/[^\d.]/g, ''))} {...invalid(tk('rate'))} />
                                  </Field>
                                </div>
                                {/* Just a + button beside the last price, level with the boxes (owner requests 2026-12-18 "only plus button align
                                    besides price field", "fix alignment": 22px is the label height plus its gap; on phones too). */}
                                <div className="flex justify-end gap-1 pt-[26px] sm:gap-2 sm:pt-[22px]">
                                  {branch.roomTypes.length > 1 && (
                                    <Button
                                      variant="softDanger"
                                      size="sm"
                                      className="h-8 w-8 justify-center p-0! sm:h-[42px] sm:w-[42px]"
                                      aria-label={`Remove location ${b + 1} room type ${t + 1}`}
                                      onClick={() => {
                                        setRoomTypes(b, (types) => types.filter((_, j) => j !== t));
                                        clearPrefix(key('roomTypes.'));
                                      }}
                                    >
                                      <Icon name="minus" className="h-4 w-4" />
                                    </Button>
                                  )}
                                  {t === branch.roomTypes.length - 1 && branch.roomTypes.length < ONBOARDING_LIMITS.roomTypesMax && (
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      className="h-8 w-8 justify-center p-0! sm:h-[42px] sm:w-[42px]"
                                      aria-label={`Add room type to location ${b + 1}`}
                                      title="Add room type"
                                      onClick={() => setRoomTypes(b, (types) => [...types, { ...EMPTY_ROOM_TYPE }])}
                                    >
                                      <Icon name="plus" className="h-5 w-5" />
                                    </Button>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    );
                  })}
                  {v.branches.length < ONBOARDING_LIMITS.branchesMax && (
                    <Button variant="secondary" className="w-fit" onClick={() => setValues((current) => ({ ...current, branches: [...current.branches, newBranch()] }))}>
                      <Icon name="plus" className="h-4 w-4" />
                      Add location
                    </Button>
                  )}
                </div>
              </Section>

              {/* No "Business users" part (owner request 2026-12-18 "remove this option"): the owner adds staff after setup. */}

              {/* No feature checkboxes (owner request 2026-12-18 "remove this also"): the Super Admin picks the features at setup. */}
              {/* No plan choice (owner request 2026-12-18 "remove plan from here"); the Super Admin sets the plan. */}
              <Section title="Message" icon="sparkles">
                <div className="sm:col-span-2">
                  <Field id={id('notes')} label="Message">
                    <textarea id={id('notes')} rows={3} className={`${inputClass} resize-y`} maxLength={2000} placeholder="Best time to call, questions, anything else…" value={v.notes} onChange={(e) => set('notes', e.target.value)} />
                  </Field>
                </div>
              </Section>

              <div className="border-t border-slate-200 pt-8">
                {referralCode && (
                  <p className="m-0 mb-4 text-sm text-slate-500" data-testid="registration-referral">
                    Referral code: <span className="font-semibold text-slate-700">{referralCode.toUpperCase()}</span>
                  </p>
                )}
                <label htmlFor={id('acceptTerms')} className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">
                  <input id={id('acceptTerms')} type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#2d7d62]" checked={v.acceptTerms} onChange={(e) => set('acceptTerms', e.target.checked)} {...invalid('acceptTerms')} />
                  <span>I agree that the {PRODUCT_NAME} team may contact me by phone, WhatsApp, and email to set up my account. My details are used only for this.</span>
                </label>
                {err('acceptTerms') && <FieldError id={`${id('acceptTerms')}-error`}>{err('acceptTerms')}</FieldError>}
                <FormErrors messages={serverErrors} />
                <div className="mt-5 flex justify-end">
                  <Button type="submit" busy={sending} className="w-full sm:w-auto">
                    <Icon name="send" className="h-[18px] w-[18px]" />
                    Send Registration
                  </Button>
                </div>
              </div>
            </form>
          </>
        )}
      </main>
    </div>
  );
}

// One titled part of the form, with a two-column grid of fields. All parts sit in one white card (owner request
// 2026-12-18 "no need seperation": no separate card per part), with a thin line between parts ("add line seperation").
function Section({ title, icon, intro, children }: { title: string; icon: IconName; intro?: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="border-t border-slate-200 pt-8 first-of-type:border-t-0 first-of-type:pt-0">
      {/* The icon is centred on the title (and intro) beside it (owner request 2026-12-19 "fix icon text alignment"). */}
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-[#2d7d62]">
          <Icon name={icon} className="h-5 w-5" />
        </span>
        <div>
          <h2 id={headingId} className="m-0 text-lg font-extrabold text-slate-900">
            {title}
          </h2>
          {intro && <p className="m-0 mt-0.5 text-sm text-slate-500">{intro}</p>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">{children}</div>
    </section>
  );
}

const PICKER_SCROLLBAR_CSS = [
  '.registration-page select::picker(select)::-webkit-scrollbar{width:12px}',
  '.registration-page select::picker(select)::-webkit-scrollbar-track{background:transparent;margin-block:16px}',
  '.registration-page select::picker(select)::-webkit-scrollbar-thumb{border:3px solid transparent;border-radius:999px;background:transparent content-box}',
  '.registration-page select::picker(select):hover::-webkit-scrollbar-thumb{background-color:rgba(45,125,98,.45)}',
  '.registration-page select::picker(select)::-webkit-scrollbar-button{display:none;height:0}',
].join('');

function Success({ referenceNumber, email }: { referenceNumber: string; email: string }) {
  return (
    <section aria-labelledby="registration-sent" className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-[#2d7d62]">
        <Icon name="checkCircle" className="h-9 w-9" />
      </span>
      <h1 id="registration-sent" className="m-0 mt-4 text-2xl font-black text-slate-900 sm:text-3xl">
        Thank you! Your registration is in.
      </h1>
      <p className="m-0 mt-3 text-slate-600">Your reference number</p>
      <p className="m-0 mt-1 text-2xl font-black tracking-wide text-[#2d7d62]" data-testid="registration-reference">
        {referenceNumber}
      </p>
      <ol className="m-0 mx-auto mt-6 flex max-w-md list-none flex-col gap-3 p-0 text-left text-sm text-slate-700">
        {[
          'Our team reviews your details, usually within one working day, and may call you.',
          'We set up your property, rooms, prices, and tax with you.',
          `You get your Admin login at ${email}, and we help you start.`,
        ].map((line, i) => (
          <li key={line} className="flex items-start gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2d7d62] text-xs font-bold text-white">{i + 1}</span>
            {line}
          </li>
        ))}
      </ol>
      <p className="m-0 mt-6 text-xs text-slate-400">Keep the reference number for any questions about your registration.</p>
      {/* No "Back to CloudMyHotel" button here (owner request 2026-12-18 "remove this button"). */}
    </section>
  );
}

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="m-0 mt-1.5 flex items-center gap-1 text-[12px] font-medium text-red-600">
      <Icon name="error" className="h-3.5 w-3.5" />
      {children}
    </p>
  );
}
