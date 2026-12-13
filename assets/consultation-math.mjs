// Pure arithmetic: cents and whole seconds keep half-cent rounding predictable.
export const limits = Object.freeze({ rate: 10000, minutes: 1440, seconds: 59, intro: 1440, balance: 1000000, packagePrice: 1000000, packageSessions: 1000 });

export function parseNumber(value, name, { min = 0, max, precision = 0 } = {}) {
  const text = String(value).trim();
  if (!text || !/^\d+(?:\.\d+)?$/.test(text)) throw new RangeError(`Enter a valid ${name}.`);
  const number = Number(text);
  if (!Number.isFinite(number) || number < min || (max != null && number > max)) throw new RangeError(`Enter ${name} between ${min} and ${max}.`);
  const fraction = (text.split('.')[1] || '').replace(/0+$/, '');
  if (fraction.length > precision) throw new RangeError(precision ? `Use up to ${precision} decimal places for ${name}.` : `Use a whole number for ${name}.`);
  return number;
}

function money(value, name, max) {
  return Math.round(parseNumber(value, name, { max, precision: 2 }) * 100);
}

export function calculateConsultation(values) {
  const rateUnit = values.rateUnit == null ? 'minute' : values.rateUnit;
  if (!['minute','hour'].includes(rateUnit)) throw new RangeError('Choose a per-minute or hourly rate.');
  const rateSeconds = rateUnit === 'hour' ? 3600 : 60;
  const rateCents = money(values.rate, 'the rate', limits.rate);
  const minutes = parseNumber(values.minutes, 'minutes', { max: limits.minutes });
  const seconds = parseNumber(values.seconds, 'seconds', { max: limits.seconds });
  const introMinutes = parseNumber(values.intro, 'intro minutes', { max: limits.intro });
  const balanceCents = money(values.balance, 'the balance', limits.balance);
  const totalSeconds = minutes * 60 + seconds;
  const introSeconds = Math.min(totalSeconds, introMinutes * 60);
  const billedSeconds = totalSeconds - introSeconds;
  const chargeCents = Math.floor((rateCents * billedSeconds + rateSeconds / 2) / rateSeconds);
  return Object.freeze({ rateCents, rateUnit, totalSeconds, introSeconds, billedSeconds, chargeCents, balanceCents, remainingCents: Math.max(0, balanceCents - chargeCents), unfundedCents: Math.max(0, chargeCents - balanceCents) });
}

export function calculatePackage(values) {
  const priceCents = money(values.packagePrice, 'the package price', limits.packagePrice);
  const sessions = parseNumber(values.packageSessions, 'the number of sessions', { min: 1, max: limits.packageSessions });
  return Object.freeze({ priceCents, sessions, averageCents: Math.floor((priceCents + sessions / 2) / sessions), evenlyDivisible: priceCents % sessions === 0 });
}

export function formatMoney(cents) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(cents / 100); }
export function formatDuration(seconds) { const m = Math.floor(seconds / 60); const s = seconds % 60; return s ? `${m} min ${s} sec` : `${m} min`; }
