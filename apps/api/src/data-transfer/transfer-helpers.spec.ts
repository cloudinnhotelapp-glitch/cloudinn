// Unit tests for the import helpers that read ID types: Aadhaar words map to the Aadhaar type (owner request 2026-11-19
// "include adhar"), and an Aadhaar number that is not 12 digits (for example a masked one) falls back to National ID.
import { describe, expect, it } from 'vitest';
import { ID_TYPE_WORDS, fitAadhaar } from './transfer-helpers.js';

describe('Aadhaar on import', () => {
  // Proves the common spellings of Aadhaar in old files are read as the Aadhaar type.
  it('reads the usual spellings as Aadhaar', () => {
    for (const word of ['aadhaar', 'aadhar', 'adhar', 'adhaar', 'aadhaarcard', 'aadharcard', 'adharcard', 'uid', 'uidai']) expect(ID_TYPE_WORDS[word]).toBe('AADHAAR');
    expect(ID_TYPE_WORDS.passport).toBe('PASSPORT');
  });

  // Proves a 12-digit number is kept as Aadhaar without spaces or dashes.
  it('keeps a 12-digit number as Aadhaar, digits only', () => {
    const input = { idDocumentType: 'AADHAAR', idDocumentNumber: '1234 5678-9012' };
    fitAadhaar(input);
    expect(input).toEqual({ idDocumentType: 'AADHAAR', idDocumentNumber: '123456789012' });
  });

  // Proves a masked or short number is kept unchanged as a National ID, so the old row is not refused.
  it('keeps other numbers as a National ID', () => {
    for (const idDocumentNumber of ['XXXX XXXX 9012', '1234 5678 901', '1234567890123']) {
      const input = { idDocumentType: 'AADHAAR', idDocumentNumber };
      fitAadhaar(input);
      expect(input).toEqual({ idDocumentType: 'NATIONAL_ID', idDocumentNumber });
    }
  });

  // Proves other ID types are left alone.
  it('leaves other ID types alone', () => {
    const input = { idDocumentType: 'PASSPORT', idDocumentNumber: '1234 5678 9012' };
    fitAadhaar(input);
    expect(input).toEqual({ idDocumentType: 'PASSPORT', idDocumentNumber: '1234 5678 9012' });
  });
});
