// Days are stored as plain "YYYY-MM-DD" strings, so a register never moves to another day because of time zones.

export const toDay = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const fromDay = (s) => new Date(`${s}T12:00:00`);

export const weekday = (s) => fromDay(s).getDay(); // 1 = Monday ... 5 = Friday

export const addDays = (s, n) => {
  const d = fromDay(s);
  d.setDate(d.getDate() + n);
  return toDay(d);
};

// today, or the Friday before if it's the weekend
export function schoolDay() {
  let day = toDay(new Date());
  while ([0, 6].includes(weekday(day))) day = addDays(day, -1);
  return day;
}

// the last n school days, oldest first
export function lastSchoolDays(n, end = schoolDay()) {
  const days = [];
  for (let day = end; days.length < n; day = addDays(day, -1))
    if (![0, 6].includes(weekday(day))) days.unshift(day);
  return days;
}

export const TERM = 'Autumn';
export const TERM_DAYS = 60; // 12 weeks