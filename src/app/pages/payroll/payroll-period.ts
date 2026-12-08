/** YYYY-MM of a spoken month (1–12; 0: this month) near today: one more than 6 months back is next year's. */
export function periodFor(month: number, today: Date): string {
  const y = today.getFullYear();
  const m = today.getMonth() + 1;
  if (!month) return `${y}-${String(m).padStart(2, '0')}`;
  const year = month < m - 6 ? y + 1 : month > m + 5 ? y - 1 : y;
  return `${year}-${String(month).padStart(2, '0')}`;
}
