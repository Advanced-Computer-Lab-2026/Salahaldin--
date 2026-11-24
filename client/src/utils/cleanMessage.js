export function cleanMessage(text, fallback = 'Something went wrong.') {
  const cleaned = String(text ?? '')
    .replace(/\s*\((?:req|reqs)\s[\d,\s–-]+\)/gi, '')
    .trim();
  const result = cleaned || fallback;
  return /[.!?]$/.test(result) ? result : `${result}.`;
}

export const errorText = (err, fallback) => cleanMessage(err?.message, fallback);
