export function normalizeDiagnosisName(name) {
  return String(name ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

const preferredHues = new Map([
  ['amoebiasis', 0],
  ['asthma', 215],
  ['dyspepsia', 135],
  ['pneumonia', 275],
  ['typhoid fever', 28],
]);
const hueCount = 360;
const saturationLevels = [68, 58, 76, 63];
const lightnessLevels = [31, 36, 28, 33];
const paletteSize = hueCount * saturationLevels.length;

function hashName(name) {
  let hash = 2166136261;
  for (let index = 0; index < name.length; index += 1) {
    hash = Math.imul(hash ^ name.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function hslToRgb(hue, saturation, lightness) {
  const h = hue / 360;
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n) => {
    const k = (n + h * 12) % 12;
    const color = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * color);
  };
  return [channel(0), channel(8), channel(4)];
}

function colorsForSlot(slot) {
  const hue = slot % hueCount;
  const variation = Math.floor(slot / hueCount);
  return {
    text: hslToRgb(hue, saturationLevels[variation], lightnessLevels[variation]),
    background: hslToRgb(hue, 55 + variation * 4, 97 - (variation % 2)),
  };
}

export function createDiagnosisColorMap(diagnosisNames) {
  const names = [...new Set(
    diagnosisNames.map(normalizeDiagnosisName).filter(Boolean)
  )].sort();
  const assignedSlots = new Map();
  const occupiedSlots = new Set();
  const occupiedTextColors = new Set();

  names.forEach((name) => {
    if (!preferredHues.has(name)) return;
    const slot = preferredHues.get(name);
    assignedSlots.set(name, slot);
    occupiedSlots.add(slot);
    occupiedTextColors.add(colorsForSlot(slot).text.join(','));
  });

  names.forEach((name) => {
    if (assignedSlots.has(name)) return;
    let slot = hashName(name) % paletteSize;
    while (
      occupiedSlots.has(slot)
      || occupiedTextColors.has(colorsForSlot(slot).text.join(','))
    ) {
      slot = (slot + 1) % paletteSize;
    }
    assignedSlots.set(name, slot);
    occupiedSlots.add(slot);
    occupiedTextColors.add(colorsForSlot(slot).text.join(','));
  });

  return new Map(
    [...assignedSlots].map(([name, slot]) => [name, colorsForSlot(slot)])
  );
}
