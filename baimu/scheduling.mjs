// All intervals are half-open [start, end). Only civil dates and business
// hours use the supplied IANA zone. Instants crossing the API boundary are UTC.
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const iso = ms => new Date(ms).toISOString();

function civilDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000'))
    throw new RangeError('Expected YYYY-MM-DD');
  const ms = Date.parse(day + 'T00:00:00Z');
  if (!Number.isFinite(ms) || iso(ms).slice(0, 10) !== day) throw new RangeError('Invalid date');
  return ms;
}

function zoneClock(zone) {
  if (typeof zone !== 'string' || !/^[a-z][a-z0-9_+/-]{0,99}$/i.test(zone))
    throw new RangeError('Invalid IANA time zone');
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', calendar: 'iso8601', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  // Express local clock fields on a UTC scale for civil-day arithmetic, even
  // when the server runs in a third time zone. Precision is one second.
  return ms => {
    const parts = {};
    for (const { type, value } of format.formatToParts(ms))
      if (type !== 'literal') parts[type] = Number(value);
    const date = new Date(0);
    date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
    date.setUTCHours(parts.hour, parts.minute, parts.second, 0);
    return date.getTime();
  };
}

// Resolve both offsets around a clock change. A fold offers the first
// occurrence only. A gap has no candidate and must not create a phantom slot.
function resolveDay(day, clock) {
  const offsets = new Set();
  for (const probe of [day - DAY, day, day + DAY, day + 2 * DAY])
    offsets.add(clock(probe) - probe);
  const ordered = [...offsets].sort((a, b) => b - a);
  return hour => {
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new RangeError('Invalid hour');
    const target = day + hour * HOUR;
    for (const offset of ordered) {
      if (clock(target - offset) === target) return target - offset;
    }
    return null;
  };
}

export function instant(day, hour, zone) {
  const ms = resolveDay(civilDay(day), zoneClock(zone))(hour);
  if (ms === null) throw new RangeError('Nonexistent local hour');
  return iso(ms);
}

function boundary(day, clock) {
  const midnight = resolveDay(day, clock)(0);
  if (midnight !== null) return midnight;
  // Midnight can be skipped. Find the first real second of the new day.
  let lo = (day - DAY) / 1000;
  let hi = (day + DAY) / 1000;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (clock(mid * 1000) < day) lo = mid;
    else hi = mid;
  }
  return hi * 1000;
}

// Input dates are inclusive. Compute each boundary independently, because
// a local day can be shorter or longer than 24 hours.
export function range(from, to, zone) {
  const first = civilDay(from), last = civilDay(to);
  if (last < first) throw new RangeError('Reversed dates');
  const clock = zoneClock(zone);
  const start = boundary(first, clock);
  if (clock(start) >= first + DAY || clock(boundary(last, clock)) >= last + DAY)
    throw new RangeError('Nonexistent local day');
  return { start: iso(start), end: iso(boundary(last + DAY, clock)) };
}

function millis(value) {
  if (typeof value === 'string' && /T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value))
    value = Date.parse(value);
  if (value instanceof Date) value = value.getTime();
  if (!Number.isFinite(value)) throw new RangeError('Expected an absolute timestamp');
  return value;
}

function interval({ start, end }) {
  const a = millis(start), b = millis(end);
  if (b <= a) throw new RangeError('Invalid time interval');
  return { start: a, end: b };
}
const intersects = (a, b) => a.start < b.end && b.start < a.end;

export function overlaps(a, b) {
  return intersects(interval(a), interval(b));
}

export function slots(settings, blocks = [], now = Date.now()) {
  const { zone, days, hours, closed = [] } = settings;
  const clock = zoneClock(zone);
  const weekdays = new Set(days);
  const times = [...new Set(hours)].sort((a, b) => a - b);
  const excluded = new Set(closed.map(civilDay));
  const since = millis(now);
  const earliest = since + 8 * HOUR, horizon = since + 28 * DAY;
  // A single closure is an absolute hour, not a change to a recurring weekday.
  const singleClosures = (settings.blockedStarts || []).map(value => {
    const start = millis(value);
    return { start, end: start + HOUR };
  });
  const occupied = blocks.map(interval).concat(singleClosures).filter(x => x.end > earliest && x.start < horizon + HOUR);
  const result = [];
  const firstDay = Math.floor(clock(earliest) / DAY) * DAY;
  for (let day = firstDay; day <= horizon + DAY; day += DAY) {
    if (!weekdays.has(new Date(day).getUTCDay()) || excluded.has(day)) continue;
    const resolve = resolveDay(day, clock);
    for (const hour of times) {
      const start = resolve(hour);
      if (start === null || start < earliest || start >= horizon) continue;
      const slot = { start, end: start + HOUR };
      if (!occupied.some(block => intersects(slot, block))) result.push(iso(start));
    }
  }
  return result;
}

