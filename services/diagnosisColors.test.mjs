import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDiagnosisColorMap,
  normalizeDiagnosisName,
} from './diagnosisColors.mjs';

test('normalizes diagnosis names before assigning colors', () => {
  const colors = createDiagnosisColorMap(['  Asthma  ', 'ASTHMA']);

  assert.equal(normalizeDiagnosisName('  Asthma\t'), 'asthma');
  assert.equal(colors.size, 1);
  assert.deepEqual(
    colors.get(normalizeDiagnosisName('  Asthma  ')),
    colors.get('asthma')
  );
});

test('keeps color assignments deterministic and distinct across diagnoses', () => {
  const names = [
    'Amoebiasis',
    'Asthma',
    'Dyspepsia',
    'Pneumonia',
    'Typhoid fever',
    ...Array.from({ length: 60 }, (_, index) => `Diagnosis ${index}`),
  ];
  const colors = createDiagnosisColorMap(names);
  const repeatedColors = createDiagnosisColorMap([...names].reverse());
  const textColors = [...colors.values()].map(({ text }) => text.join(','));

  assert.deepEqual(colors, repeatedColors);
  assert.equal(new Set(textColors).size, names.length);
  assert.ok(colors.get('amoebiasis').text[0] > colors.get('amoebiasis').text[1]);
  assert.ok(colors.get('asthma').text[2] > colors.get('asthma').text[0]);
  assert.ok(colors.get('dyspepsia').text[1] > colors.get('dyspepsia').text[2]);
  assert.ok(colors.get('pneumonia').text[0] > colors.get('pneumonia').text[1]);
  assert.ok(colors.get('pneumonia').text[2] > colors.get('pneumonia').text[1]);
  assert.ok(colors.get('typhoid fever').text[0] > colors.get('typhoid fever').text[1]);

  for (const { text, background } of colors.values()) {
    assert.ok(background.every((channel) => channel >= 230));
    assert.ok(text.every((channel) => channel < 180));
  }
});
