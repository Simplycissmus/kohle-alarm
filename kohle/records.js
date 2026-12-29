// One score and one finish time. Storage may be disabled, even in a top-level tab.
const session = new Map();
const key = duel => duel ? 'kohle.duel.ms' : 'kohle.arcade.points';

export function best(duel) {
  const k = key(duel);
  try {
    const n = Number(localStorage.getItem(k));
    if (Number.isSafeInteger(n) && n > 0) return n;
  } catch { /* Strict privacy settings. */ }
  return session.get(k) ?? 0;
}

export function record(duel, value) {
  if (!Number.isSafeInteger(value) || value <= 0) return false;
  const prior = best(duel);
  if (prior && (duel ? value >= prior : value <= prior)) return false;
  const k = key(duel);
  session.set(k, value);
  try { localStorage.setItem(k, String(value)); } catch { /* Keep this session's record. */ }
  return true;
}

// A challenge is a friendly target in the URL fragment. It cannot set a record.
export function challenge(hash) {
  const match = /^#beat=(\d{4,6})$/.exec(hash);
  return match && Number(match[1]) >= 1000 ? Number(match[1]) : null;
}
