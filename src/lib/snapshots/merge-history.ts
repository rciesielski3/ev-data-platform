type DatedEntry = { date: string };

/** Never drops a date, so rows lost in the database survive in the committed copy. */
export const mergeSnapshotHistory = <T extends DatedEntry>(committed: T[], current: T[]): T[] =>
  [...new Map([...committed, ...current].map((entry) => [entry.date, entry])).values()].sort(
    (left, right) => left.date.localeCompare(right.date),
  );
