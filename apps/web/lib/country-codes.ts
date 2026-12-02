// Country calling codes for phone fields (owner request 2026-12-01: a country code section on every phone number field).
// Each entry is the ISO country code, the calling code without "+", and the country's name.

export interface CountryCode {
  iso: string;
  dial: string;
  name: string;
}

// The code a new phone number starts with (the hotels are in India).
export const DEFAULT_COUNTRY = 'IN';

const LIST =
  'IN 91 India|AE 971 United Arab Emirates|US 1 United States|GB 44 United Kingdom|AF 93 Afghanistan|AL 355 Albania|DZ 213 Algeria|' +
  'AD 376 Andorra|AO 244 Angola|AR 54 Argentina|AM 374 Armenia|AU 61 Australia|AT 43 Austria|AZ 994 Azerbaijan|BH 973 Bahrain|' +
  'BD 880 Bangladesh|BY 375 Belarus|BE 32 Belgium|BZ 501 Belize|BJ 229 Benin|BT 975 Bhutan|BO 591 Bolivia|BA 387 Bosnia and Herzegovina|' +
  'BW 267 Botswana|BR 55 Brazil|BN 673 Brunei|BG 359 Bulgaria|BF 226 Burkina Faso|BI 257 Burundi|KH 855 Cambodia|CM 237 Cameroon|' +
  'CA 1 Canada|CV 238 Cape Verde|CF 236 Central African Republic|TD 235 Chad|CL 56 Chile|CN 86 China|CO 57 Colombia|KM 269 Comoros|' +
  'CG 242 Congo|CD 243 Congo (DRC)|CR 506 Costa Rica|CI 225 Côte d’Ivoire|HR 385 Croatia|CU 53 Cuba|CY 357 Cyprus|CZ 420 Czechia|' +
  'DK 45 Denmark|DJ 253 Djibouti|EC 593 Ecuador|EG 20 Egypt|SV 503 El Salvador|GQ 240 Equatorial Guinea|ER 291 Eritrea|EE 372 Estonia|' +
  'SZ 268 Eswatini|ET 251 Ethiopia|FJ 679 Fiji|FI 358 Finland|FR 33 France|GA 241 Gabon|GM 220 Gambia|GE 995 Georgia|DE 49 Germany|' +
  'GH 233 Ghana|GR 30 Greece|GT 502 Guatemala|GN 224 Guinea|GY 592 Guyana|HT 509 Haiti|HN 504 Honduras|HK 852 Hong Kong|HU 36 Hungary|' +
  'IS 354 Iceland|ID 62 Indonesia|IR 98 Iran|IQ 964 Iraq|IE 353 Ireland|IL 972 Israel|IT 39 Italy|JM 1 Jamaica|JP 81 Japan|JO 962 Jordan|' +
  'KZ 7 Kazakhstan|KE 254 Kenya|KW 965 Kuwait|KG 996 Kyrgyzstan|LA 856 Laos|LV 371 Latvia|LB 961 Lebanon|LS 266 Lesotho|LR 231 Liberia|' +
  'LY 218 Libya|LI 423 Liechtenstein|LT 370 Lithuania|LU 352 Luxembourg|MO 853 Macau|MG 261 Madagascar|MW 265 Malawi|MY 60 Malaysia|' +
  'MV 960 Maldives|ML 223 Mali|MT 356 Malta|MR 222 Mauritania|MU 230 Mauritius|MX 52 Mexico|MD 373 Moldova|MC 377 Monaco|MN 976 Mongolia|' +
  'ME 382 Montenegro|MA 212 Morocco|MZ 258 Mozambique|MM 95 Myanmar|NA 264 Namibia|NP 977 Nepal|NL 31 Netherlands|NZ 64 New Zealand|' +
  'NI 505 Nicaragua|NE 227 Niger|NG 234 Nigeria|KP 850 North Korea|MK 389 North Macedonia|NO 47 Norway|OM 968 Oman|PK 92 Pakistan|' +
  'PS 970 Palestine|PA 507 Panama|PG 675 Papua New Guinea|PY 595 Paraguay|PE 51 Peru|PH 63 Philippines|PL 48 Poland|PT 351 Portugal|' +
  'QA 974 Qatar|RO 40 Romania|RU 7 Russia|RW 250 Rwanda|SA 966 Saudi Arabia|SN 221 Senegal|RS 381 Serbia|SC 248 Seychelles|' +
  'SL 232 Sierra Leone|SG 65 Singapore|SK 421 Slovakia|SI 386 Slovenia|SO 252 Somalia|ZA 27 South Africa|KR 82 South Korea|' +
  'SS 211 South Sudan|ES 34 Spain|LK 94 Sri Lanka|SD 249 Sudan|SR 597 Suriname|SE 46 Sweden|CH 41 Switzerland|SY 963 Syria|TW 886 Taiwan|' +
  'TJ 992 Tajikistan|TZ 255 Tanzania|TH 66 Thailand|TL 670 Timor-Leste|TG 228 Togo|TT 1 Trinidad and Tobago|TN 216 Tunisia|TR 90 Türkiye|' +
  'TM 993 Turkmenistan|UG 256 Uganda|UA 380 Ukraine|UY 598 Uruguay|UZ 998 Uzbekistan|VE 58 Venezuela|VN 84 Vietnam|YE 967 Yemen|' +
  'ZM 260 Zambia|ZW 263 Zimbabwe';

// Every country, India first, then the Gulf, US and UK (common for Indian hotels), then the rest by name.
export const COUNTRY_CODES: CountryCode[] = LIST.split('|').map((entry) => {
  const [iso, dial, ...name] = entry.split(' ');
  return { iso: iso!, dial: dial!, name: name.join(' ') };
});

// The country picked by an ISO code (the default when unknown).
export function countryByIso(iso: string): CountryCode {
  return COUNTRY_CODES.find((c) => c.iso === iso) ?? COUNTRY_CODES.find((c) => c.iso === DEFAULT_COUNTRY)!;
}

// Splits a stored phone number into its country and the rest: "+971 50 123 4567" → UAE and "50 123 4567". A number without
// a leading + (older records) keeps the preferred country. Of countries sharing a code (+1, +7), the preferred one wins.
export function splitPhone(value: string, preferredIso: string = DEFAULT_COUNTRY): { country: CountryCode; number: string } {
  const preferred = countryByIso(preferredIso);
  const text = value.trimStart();
  if (!text.startsWith('+')) return { country: preferred, number: text };
  const digits = text.slice(1).replace(/[\s()-]/g, '');
  let best: CountryCode | null = null;
  for (const c of COUNTRY_CODES) {
    if (!digits.startsWith(c.dial)) continue;
    if (!best || c.dial.length > best.dial.length || (c.dial === best.dial && c.iso === preferred.iso)) best = c;
  }
  if (!best) return { country: preferred, number: text };
  // Drops "+", the code's digits (with any separators between them), and the space after it.
  let rest = text.slice(1);
  for (let matched = 0; matched < best.dial.length; ) {
    if (/\d/.test(rest[0]!)) matched++;
    rest = rest.slice(1);
  }
  return { country: best, number: rest.replace(/^[\s-]+/, '') };
}

// Joins a country and the typed number into the stored form "+91 98450 11223" (empty when no number is typed).
export function joinPhone(country: CountryCode, number: string): string {
  return number.trim() ? `+${country.dial} ${number.trimStart()}` : '';
}

// A stored number with the default country code added when it has none (owner report 2026-12-02: a guest saved as
// "1234567890" showed +91 in the WhatsApp popup but was refused for having no country code). A leading trunk 0 is
// dropped ("098450 11223" → "+91 98450 11223"); numbers already starting with + or 00 are kept as they are.
export function withCountryCode(value: string | null | undefined, iso: string = DEFAULT_COUNTRY): string {
  const text = (value ?? '').trim();
  if (!text || text.startsWith('+') || text.startsWith('00')) return text;
  return joinPhone(countryByIso(iso), text.replace(/^0+/, ''));
}
