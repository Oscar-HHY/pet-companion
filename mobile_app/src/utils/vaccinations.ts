import type { Vaccination } from '../services/PetDatabaseService';

export function currentVaccinations(rows: readonly Vaccination[]): Vaccination[] {
  const nameOf = (row: Vaccination) => (row.vaccine_name ?? '').trim().toLowerCase();
  const latest = new Map<string, string>();
  for (const row of rows) {
    const name = nameOf(row);
    if (!latest.has(name) || row.vaccine_date > latest.get(name)!) {
      latest.set(name, row.vaccine_date);
    }
  }
  return rows.filter(row => row.vaccine_date === latest.get(nameOf(row)));
}
