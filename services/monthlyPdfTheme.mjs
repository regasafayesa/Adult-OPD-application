export function getMonthlyPdfTheme(hexColor = '#000000') {
  if (!/^#[0-9a-f]{6}$/i.test(hexColor)) {
    throw new TypeError('Choose a valid six-digit PDF color.');
  }

  if (hexColor.toUpperCase() === '#000000') {
    return {
      ink: [0, 0, 0],
      grid: [45, 45, 45],
      tally: [25, 25, 25],
      headerFill: [255, 255, 255],
    };
  }

  const ink = hexColor.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16));
  return {
    ink,
    grid: ink,
    tally: ink,
    headerFill: ink.map((channel) => Math.round(channel * 0.08 + 255 * 0.92)),
  };
}
