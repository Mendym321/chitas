// Saving the coming days for reading offline (index.html, _saveAhead): the app
// asks for each day's guides ahead of time, with this header. Such a request
// only ever gets what is already made (saved, or written ahead by hand): it
// never starts the AI, so saving days ahead can't cost anything.
//
// A header, not a ?query, so the address stays the same as when you read that
// day: the service worker keeps the answer under that address, for offline.
export const AHEAD_HEADER = 'x-chitas-ahead';
export const isAhead = req => String(req?.headers?.[AHEAD_HEADER] || '') === '1';

// "Nothing made yet for this": not kept by Vercel's edge or the phone
export function notMadeYet(res, what) {
  res.setHeader?.('Cache-Control', 'no-store');
  return res.status(404).json({ error: 'no ' + what + ' is ready yet', ahead: true });
}
