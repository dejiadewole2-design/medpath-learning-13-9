const MIN_CONFIDENCE = 0.9;
const MAX_COORDINATE = 1000;

export function validateImageAnnotations(value, allowedLabels = []) {
  const allowed = new Map(allowedLabels.map(label => [String(label).trim().toLocaleLowerCase(), String(label).trim()]));
  const annotations = [];
  const used = new Set();
  const occupiedLabelBoxes = [];
  const source = Array.isArray(value?.annotations) ? value.annotations : [];

  for (const item of source.slice(0, 20)) {
    const key = String(item?.label || '').trim().toLocaleLowerCase();
    const label = allowed.get(key);
    if (!label || used.has(key)) continue;
    const anchor = item?.anchor || {};
    const position = item?.labelPosition || {};
    const coordinates = [anchor.x, anchor.y, position.x, position.y].map(Number);
    if (!coordinates.every(n => Number.isFinite(n) && n >= 0 && n <= MAX_COORDINATE)) continue;
    const confidence = Number(item?.confidence);
    if (!Number.isFinite(confidence) || confidence < MIN_CONFIDENCE || confidence > 1) continue;
    if (Math.hypot(coordinates[0] - coordinates[2], coordinates[1] - coordinates[3]) < 45) continue;
    const boxWidth = Math.max(110, Math.min(250, label.length * 11 + 24));
    const overlaps = occupiedLabelBoxes.some(box => Math.abs(coordinates[2] - box.x) < (boxWidth + box.width) / 2 + 8 && Math.abs(coordinates[3] - box.y) < 48);
    if (overlaps) continue;
    occupiedLabelBoxes.push({ x: coordinates[2], y: coordinates[3], width: boxWidth });
    used.add(key);
    annotations.push({
      label,
      anchor: { x: Math.round(coordinates[0]), y: Math.round(coordinates[1]) },
      labelPosition: { x: Math.round(coordinates[2]), y: Math.round(coordinates[3]) },
      confidence: Math.round(confidence * 100) / 100
    });
  }

  return {
    annotations,
    unplacedLabels: allowedLabels.filter(label => !used.has(String(label).trim().toLocaleLowerCase()))
  };
}
