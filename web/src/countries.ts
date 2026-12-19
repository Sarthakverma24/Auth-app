/** Countries offered in the phone number picker: ISO code (for the flag), name and dial code. */
export interface Country {
  iso: string;
  name: string;
  dial: string;
}

export const COUNTRIES: Country[] = [
  { iso: 'in', name: 'India', dial: '91' },
  { iso: 'us', name: 'United States', dial: '1' },
  { iso: 'gb', name: 'United Kingdom', dial: '44' },
  { iso: 'ca', name: 'Canada', dial: '1' },
  { iso: 'au', name: 'Australia', dial: '61' },
  { iso: 'ae', name: 'United Arab Emirates', dial: '971' },
  { iso: 'sg', name: 'Singapore', dial: '65' },
  { iso: 'de', name: 'Germany', dial: '49' },
  { iso: 'fr', name: 'France', dial: '33' },
  { iso: 'it', name: 'Italy', dial: '39' },
  { iso: 'es', name: 'Spain', dial: '34' },
  { iso: 'nl', name: 'Netherlands', dial: '31' },
  { iso: 'se', name: 'Sweden', dial: '46' },
  { iso: 'ch', name: 'Switzerland', dial: '41' },
  { iso: 'ie', name: 'Ireland', dial: '353' },
  { iso: 'nz', name: 'New Zealand', dial: '64' },
  { iso: 'jp', name: 'Japan', dial: '81' },
  { iso: 'kr', name: 'South Korea', dial: '82' },
  { iso: 'cn', name: 'China', dial: '86' },
  { iso: 'hk', name: 'Hong Kong', dial: '852' },
  { iso: 'my', name: 'Malaysia', dial: '60' },
  { iso: 'id', name: 'Indonesia', dial: '62' },
  { iso: 'ph', name: 'Philippines', dial: '63' },
  { iso: 'th', name: 'Thailand', dial: '66' },
  { iso: 'vn', name: 'Vietnam', dial: '84' },
  { iso: 'pk', name: 'Pakistan', dial: '92' },
  { iso: 'bd', name: 'Bangladesh', dial: '880' },
  { iso: 'lk', name: 'Sri Lanka', dial: '94' },
  { iso: 'np', name: 'Nepal', dial: '977' },
  { iso: 'sa', name: 'Saudi Arabia', dial: '966' },
  { iso: 'qa', name: 'Qatar', dial: '974' },
  { iso: 'kw', name: 'Kuwait', dial: '965' },
  { iso: 'om', name: 'Oman', dial: '968' },
  { iso: 'bh', name: 'Bahrain', dial: '973' },
  { iso: 'il', name: 'Israel', dial: '972' },
  { iso: 'tr', name: 'Turkey', dial: '90' },
  { iso: 'za', name: 'South Africa', dial: '27' },
  { iso: 'ng', name: 'Nigeria', dial: '234' },
  { iso: 'ke', name: 'Kenya', dial: '254' },
  { iso: 'eg', name: 'Egypt', dial: '20' },
  { iso: 'br', name: 'Brazil', dial: '55' },
  { iso: 'mx', name: 'Mexico', dial: '52' },
  { iso: 'ar', name: 'Argentina', dial: '54' },
  { iso: 'cl', name: 'Chile', dial: '56' },
  { iso: 'co', name: 'Colombia', dial: '57' },
  { iso: 'pt', name: 'Portugal', dial: '351' },
  { iso: 'pl', name: 'Poland', dial: '48' },
  { iso: 'be', name: 'Belgium', dial: '32' },
  { iso: 'at', name: 'Austria', dial: '43' },
  { iso: 'no', name: 'Norway', dial: '47' },
  { iso: 'dk', name: 'Denmark', dial: '45' },
  { iso: 'fi', name: 'Finland', dial: '358' },
  { iso: 'ru', name: 'Russia', dial: '7' },
  { iso: 'ua', name: 'Ukraine', dial: '380' },
];

/** Splits "+919000011122" into its country and national digits, preferring the longest matching code. */
export function splitE164(e164: string): { country: Country; national: string } | null {
  const digits = e164.replace(/^\+/, '');
  const match = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find((c) => digits.startsWith(c.dial));
  return match ? { country: match, national: digits.slice(match.dial.length) } : null;
}

/** Country dial code plus what was typed, as E.164. A leading 0 (trunk prefix) is dropped. */
export function toE164(country: Country, typed: string): string {
  return `+${country.dial}${typed.replace(/\D/g, '').replace(/^0+/, '')}`;
}
