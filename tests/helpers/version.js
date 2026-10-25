function toParts(value) {
  const parts = String(value || '').split('.').map((part) => Number.parseInt(part, 10));
  if (!parts.length || parts.some((part) => !Number.isInteger(part) || part < 0)) throw new Error(`Invalid extension version: ${value}`);
  while (parts.length < 4) parts.push(0);
  return parts.slice(0, 4);
}

function compareVersions(left, right) {
  const a = toParts(left);
  const b = toParts(right);
  for (let index = 0; index < 4; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

function atLeast(version, minimum) {
  return compareVersions(version, minimum) >= 0;
}

module.exports = { compareVersions, atLeast };
