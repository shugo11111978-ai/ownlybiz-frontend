import { calculateConsultation, calculatePackage, formatMoney, formatDuration } from './consultation-math.mjs';

const byId = id => document.getElementById(id);
const sessionForm = byId('session-form');
const packageForm = byId('package-form');

function validate(form) {
  let valid = true;
  for (const field of form.querySelectorAll('input')) {
    let error = '';
    if (field.validity.badInput || field.value === '') error = 'Enter a number.';
    else if (field.validity.rangeUnderflow || field.validity.rangeOverflow) error = `Use a number from ${field.min} to ${field.max}.`;
    else if (field.validity.stepMismatch) error = field.step === '1' ? 'Use a whole number.' : 'Use up to 2 decimal places.';
    field.setAttribute('aria-invalid', error ? 'true' : 'false');
    byId(`${field.id}-error`).textContent = error;
    if (error) valid = false;
  }
  return valid;
}

function values(form) { return Object.fromEntries(new FormData(form).entries()); }
function showStatus(resultId, statusId, message) { byId(resultId).hidden = true; byId(statusId).hidden = false; byId(statusId).textContent = message; }

function updateSession() {
  if (!validate(sessionForm)) { showStatus('session-result', 'result-status', 'Check the highlighted fields to calculate the charge.'); return; }
  try {
    const result = calculateConsultation(values(sessionForm));
    byId('charge').textContent = formatMoney(result.chargeCents);
    byId('equation').textContent = `${formatDuration(result.billedSeconds)} billed × ${formatMoney(result.rateCents)}/${result.rateUnit === 'hour' ? 'hour' : 'min'}`;
    byId('intro-time').textContent = `${formatDuration(result.introSeconds)} free intro`;
    byId('billed-time').textContent = `${formatDuration(result.billedSeconds)} billed`;
    byId('intro-bar').style.width = result.totalSeconds ? `${100 * result.introSeconds / result.totalSeconds}%` : '0%';
    byId('billed-bar').style.width = result.totalSeconds ? `${100 * result.billedSeconds / result.totalSeconds}%` : '0%';
    byId('starting-balance').textContent = formatMoney(result.balanceCents);
    byId('remaining-balance').textContent = formatMoney(result.remainingCents);
    byId('unfunded-balance').textContent = formatMoney(result.unfundedCents);
    byId('balance-note').textContent = result.unfundedCents ? `${formatMoney(result.unfundedCents)} of this planned charge is not covered by the starting balance.` : 'The starting balance covers this estimated charge.';
    byId('session-result').hidden = false;
    byId('result-status').hidden = true;
  } catch (error) { showStatus('session-result', 'result-status', error.message); }
}

function updatePackage() {
  if (!validate(packageForm)) { showStatus('package-result', 'package-status', 'Check the highlighted fields to calculate the package average.'); return; }
  try {
    const result = calculatePackage(values(packageForm));
    byId('package-average').textContent = formatMoney(result.averageCents);
    byId('package-equation').textContent = `${formatMoney(result.priceCents)} ÷ ${result.sessions} ${result.sessions === 1 ? 'session' : 'sessions'}`;
    byId('package-rounding').hidden = result.evenlyDivisible;
    byId('package-result').hidden = false;
    byId('package-status').hidden = true;
  } catch (error) { showStatus('package-result', 'package-status', error.message); }
}

sessionForm.addEventListener('input', updateSession);
sessionForm.addEventListener('change', updateSession);
packageForm.addEventListener('input', updatePackage);
for (const form of [sessionForm, packageForm]) form.addEventListener('submit', event => event.preventDefault());
for (const button of document.querySelectorAll('[data-preset]')) {
  button.addEventListener('click', () => {
    const presets = {consulting:{rateUnit:'minute',rate:'4',minutes:'12',seconds:'0',intro:'0',balance:'0'}, followup:{rateUnit:'minute',rate:'3',minutes:'8',seconds:'0',intro:'2',balance:'30'}, hourly:{rateUnit:'hour',rate:'100',minutes:'30',seconds:'0',intro:'0',balance:'0'}};
    const preset = presets[button.dataset.preset];
    if (!preset) return;
    for (const [key, value] of Object.entries(preset)) byId(key).value = value;
    updateSession();
  });
}
updateSession();
updatePackage();
