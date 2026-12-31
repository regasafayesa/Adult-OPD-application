import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findEsvDiagnosisMatch,
  resolveScannerDiagnosis,
} from './scannerDiagnosisMatching.mjs';
import { ESV1_DIAGNOSES } from './esv1Diagnoses.js';

const diagnoses = [
  { id: 'typhoid', code: '1A07', name: 'Typhoid fever', active: true, official: true },
  { id: 'diabetes', code: '5A11', name: 'Type 2 diabetes mellitus', active: true, official: true },
  { id: 'pneumonia-a', code: 'CA40', name: 'Pneumonia, unspecified', active: true, official: true },
  { id: 'pneumonia-b', code: 'CA41', name: 'Pneumonia due to bacteria', active: true, official: true },
  { id: 'inactive', code: 'ZZ01', name: 'Inactive illness', active: false, official: true },
  { id: 'custom', code: 'CUST1', name: 'Facility-only diagnosis', active: true, official: false },
];

test('uses the written diagnosis before applying any ESV fallback', () => {
  const result = resolveScannerDiagnosis(diagnoses, {
    diagnosis: 'Typhoid fever',
    diagnosisCode: 'not-a-code',
    confidence: 0.94,
  });

  assert.equal(result.diagnosis.id, 'typhoid');
  assert.equal(result.diagnosisRecognitionMethod, 'Written Diagnosis');
  assert.equal(result.originalDiagnosisText, 'Typhoid fever');
  assert.equal(result.diagnosisConfirmed, true);
});

test('matches a clear OCR spelling error to an official ESV diagnosis for confirmation', () => {
  const result = resolveScannerDiagnosis(diagnoses, {
    diagnosis: 'Typhoid fevr',
    confidence: 0.71,
  });

  assert.equal(result.diagnosis.id, 'typhoid');
  assert.equal(result.diagnosisRecognitionMethod, 'ESV Match');
  assert.equal(result.diagnosisNeedsReview, true);
  assert.equal(result.diagnosisConfirmed, false);
  assert.equal(result.originalDiagnosisText, 'Typhoid fevr');
  assert.ok(result.diagnosisMatchConfidence >= 0.88);
});

test('requires confirmation when the written diagnosis match has low OCR confidence', () => {
  const result = resolveScannerDiagnosis(diagnoses, {
    diagnosis: 'Typhoid fever',
    confidence: 0.45,
  });

  assert.equal(result.diagnosisRecognitionMethod, 'Written Diagnosis');
  assert.equal(result.diagnosisNeedsReview, true);
  assert.equal(result.diagnosisConfirmed, false);
});

test('looks up exact ESV codes and excludes inactive and facility-only rows from fuzzy matching', () => {
  assert.equal(findEsvDiagnosisMatch(diagnoses, '', '1-A07').diagnosis.id, 'typhoid');
  assert.equal(findEsvDiagnosisMatch(diagnoses, 'Facility-only diagnois'), null);
  assert.equal(findEsvDiagnosisMatch(diagnoses, 'Inactive illnes'), null);
});

test('matches OCR variation against the application ESV catalog', () => {
  const result = findEsvDiagnosisMatch(ESV1_DIAGNOSES, 'Typhoid fevr');

  assert.equal(result.diagnosis.code, '1A07');
  assert.equal(result.diagnosis.name, 'Typhoid fever');
});

test('does not auto-select ambiguous or weak partial matches', () => {
  assert.equal(findEsvDiagnosisMatch(diagnoses, 'Pneumonia'), null);
  assert.equal(findEsvDiagnosisMatch(diagnoses, 'unrelated symptom'), null);
});

test('uses matching clinical context only to disambiguate diagnosis text', () => {
  const result = findEsvDiagnosisMatch(
    diagnoses,
    'Pneumonia',
    '',
    'Pneumonia due to bacteria'
  );

  assert.equal(result.diagnosis.id, 'pneumonia-b');
});

test('preserves OCR text and unresolved diagnoses for manual review', () => {
  const result = resolveScannerDiagnosis(diagnoses, { diagnosis: 'unreadable mark' });

  assert.equal(result.diagnosis, null);
  assert.equal(result.originalDiagnosisText, 'unreadable mark');
  assert.equal(result.diagnosisRecognitionMethod, 'Manual Review');
  assert.equal(result.diagnosisNeedsReview, true);
  assert.equal(result.diagnosisConfirmed, false);
});
