const CUID = /^c[a-z0-9]{24}$/;
const CLOCK_MARGIN_MS = 60 * 60 * 1000;

export const mayExistAfterSnapshot = (
  id: string,
  generatedAt: string,
  now: number = Date.now(),
) => {
  if (!CUID.test(id)) return false;
  const createdAt = Number.parseInt(id.slice(1, 9), 36);
  return (
    createdAt >= Date.parse(generatedAt) - CLOCK_MARGIN_MS &&
    createdAt <= now + CLOCK_MARGIN_MS
  );
};
