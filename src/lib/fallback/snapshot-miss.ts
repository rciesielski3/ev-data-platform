// Assumes Prisma cuid() v1 ids: "c" + 8-char base36 ms timestamp. Revisit if a model moves to cuid(2).
const CUID = /^c[a-z0-9]{24}$/;
const CLOCK_MARGIN_MS = 60 * 60 * 1000;
const FUTURE_MARGIN_MS = 5 * 60 * 1000;

export const mayExistAfterSnapshot = (
  id: string,
  generatedAt: string,
  now: number = Date.now(),
) => {
  if (!CUID.test(id)) return false;
  const createdAt = Number.parseInt(id.slice(1, 9), 36);
  return (
    createdAt >= Date.parse(generatedAt) - CLOCK_MARGIN_MS &&
    createdAt <= now + FUTURE_MARGIN_MS
  );
};
