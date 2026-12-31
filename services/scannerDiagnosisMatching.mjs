function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeCode(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function editDistance(left, right) {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = previous[0];
    previous[0] = leftIndex;
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const above = previous[rightIndex];
      previous[rightIndex] = Math.min(
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + 1,
        diagonal + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1)
      );
      diagonal = above;
    }
  }
  return previous[right.length];
}

function tokenSimilarity(left, right) {
  if (left === right) return 1;
  if (Math.min(left.length, right.length) < 4) return 0;
  return 1 - editDistance(left, right) / Math.max(left.length, right.length);
}

function diagnosisSimilarity(query, candidate) {
  const queryTokens = normalizeText(query).split(' ').filter(Boolean);
  const candidateTokens = normalizeText(candidate).split(' ').filter(Boolean);
  if (!queryTokens.length || !candidateTokens.length) return 0;

  const matchedTokens = queryTokens.map((token) => Math.max(
    ...candidateTokens.map((candidateToken) => tokenSimilarity(token, candidateToken))
  ));
  const matchedWeight = matchedTokens.reduce((sum, score, index) =>
    sum + score * queryTokens[index].length, 0);
  const queryCoverage = matchedWeight / queryTokens.reduce((sum, token) => sum + token.length, 0);
  const candidateCoverage = matchedWeight / candidateTokens.reduce((sum, token) => sum + token.length, 0);
  return queryCoverage * 0.72 + candidateCoverage * 0.28;
}

export function findEsvDiagnosisMatch(diagnoses, text, code = '', clinicalContext = '') {
  const normalizedCode = normalizeCode(code);
  const officialDiagnoses = diagnoses.filter((diagnosis) =>
    diagnosis.official === true && diagnosis.active !== false
  );
  if (normalizedCode) {
    const codeMatch = officialDiagnoses.find((diagnosis) =>
      normalizeCode(diagnosis.code) === normalizedCode
    );
    if (codeMatch) return { diagnosis: codeMatch, confidence: 1, method: 'ESV Match' };
  }

  const query = normalizeText(text);
  if (!query) return null;
  const candidates = officialDiagnoses
    .map((diagnosis) => ({
      diagnosis,
      textConfidence: diagnosisSimilarity(query, diagnosis.name),
      contextConfidence: diagnosisSimilarity(clinicalContext, diagnosis.name),
    }))
    .map((candidate) => ({
      ...candidate,
      confidence: candidate.textConfidence >= 0.78 && candidate.contextConfidence >= 0.9
        ? Math.min(0.99, candidate.textConfidence + 0.12 * candidate.contextConfidence)
        : candidate.textConfidence,
    }))
    .filter((candidate) => candidate.textConfidence >= 0.78)
    .filter((candidate) => candidate.confidence >= 0.88)
    .sort((left, right) => right.confidence - left.confidence);

  if (!candidates.length) return null;
  if (candidates[1] && candidates[0].confidence - candidates[1].confidence < 0.06) return null;
  return { ...candidates[0], method: 'ESV Match' };
}

export function resolveScannerDiagnosis(diagnoses, row) {
  const currentText = String(row.diagnosis || '').trim();
  const originalDiagnosisText = String(row.originalDiagnosisText ?? currentText).trim();
  const activeDiagnoses = diagnoses.filter((diagnosis) => diagnosis.active !== false);
  const diagnosisById = activeDiagnoses.find((diagnosis) => diagnosis.id === row.diagnosisId);
  const writtenNameMatch = activeDiagnoses.find((diagnosis) =>
    currentText && normalizeText(diagnosis.name) === normalizeText(currentText)
  );
  const diagnosisByCode = activeDiagnoses.find((diagnosis) =>
    row.diagnosisCode && normalizeCode(diagnosis.code) === normalizeCode(row.diagnosisCode)
  );
  const directMatch = diagnosisById || writtenNameMatch;

  if (directMatch) {
    const matchConfidence = row.diagnosisMatchConfidence ?? (Number(row.confidence) || 0);
    const needsReview = row.diagnosisNeedsReview ?? matchConfidence < 0.7;
    return {
      diagnosis: directMatch,
      originalDiagnosisText,
      diagnosisRecognitionMethod: row.diagnosisRecognitionMethod || 'Written Diagnosis',
      diagnosisMatchConfidence: matchConfidence,
      diagnosisNeedsReview: needsReview,
      diagnosisConfirmed: row.diagnosisConfirmed ?? !needsReview,
    };
  }

  if (diagnosisByCode) {
    return {
      diagnosis: diagnosisByCode,
      originalDiagnosisText,
      diagnosisRecognitionMethod: row.diagnosisRecognitionMethod || 'ESV Match',
      diagnosisMatchConfidence: row.diagnosisMatchConfidence ?? 1,
      diagnosisNeedsReview: Boolean(row.diagnosisNeedsReview),
      diagnosisConfirmed: row.diagnosisConfirmed ?? !row.diagnosisNeedsReview,
    };
  }

  const esvMatch = findEsvDiagnosisMatch(
    diagnoses,
    currentText,
    row.diagnosisCode,
    row.diagnosisContext
  );
  if (esvMatch) {
    return {
      diagnosis: esvMatch.diagnosis,
      originalDiagnosisText,
      diagnosisRecognitionMethod: esvMatch.method,
      diagnosisMatchConfidence: esvMatch.confidence,
      diagnosisNeedsReview: true,
      diagnosisConfirmed: false,
    };
  }

  return {
    diagnosis: null,
    originalDiagnosisText,
    diagnosisRecognitionMethod: 'Manual Review',
    diagnosisMatchConfidence: 0,
    diagnosisNeedsReview: true,
    diagnosisConfirmed: false,
  };
}
