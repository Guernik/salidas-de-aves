// Date wording shared by the build scripts, same as the page (app.js). Dates are
// YYYY-MM-DD in Buenos Aires time.
export const TZ = 'America/Argentina/Buenos_Aires';
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

const noon = (iso) => new Date(`${iso}T12:00:00Z`);
const fmt = (opts) => new Intl.DateTimeFormat('es-AR', { ...opts, timeZone: 'UTC' });
const fmtWeekday = fmt({ weekday: 'long' });
const fmtMonth = fmt({ month: 'long' });
const cap = (s) => s.charAt(0).toLocaleUpperCase('es') + s.slice(1);
export const longDay = (iso) => cap(`${fmtWeekday.format(noon(iso))} ${noon(iso).getUTCDate()} de ${fmtMonth.format(noon(iso))}`);
