import { buildLevelEmail, parseLevel, shouldNotifyLevelChange, type LevelEmail } from "./alert";
import { isPeriodOver, parseStoreId } from "./helpers";
import { LIMIT_CU_HOURS, levelFromUsage, type BudgetLevel } from "./level";

const NEON_API = "https://console.neon.tech/api/v2";
const VERCEL_API = "https://api.vercel.com/v1/global-config";
const ITEM_KEY = "neon-budget";

const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
};

const readJson = async (response: Response, what: string): Promise<unknown> => {
  if (!response.ok) {
    throw new Error(`${what} failed with HTTP ${response.status} ${response.statusText}`);
  }
  return response.json();
};

type Consumption = { cuHours: number; periodStart: string | null; periodEnd: string | null };

const fetchConsumption = async (): Promise<Consumption> => {
  const projectId = requireEnv("NEON_PROJECT_ID");
  const orgId = process.env.NEON_ORG_ID;
  const query = orgId ? `?org_id=${encodeURIComponent(orgId)}` : "";
  const response = await fetch(`${NEON_API}/projects/${encodeURIComponent(projectId)}${query}`, {
    headers: { Authorization: `Bearer ${requireEnv("NEON_API_KEY")}`, Accept: "application/json" },
  });
  const body = (await readJson(response, "Neon project request")) as {
    project?: {
      compute_time_seconds?: unknown;
      consumption_period_start?: unknown;
      consumption_period_end?: unknown;
    };
  };
  const project = body.project;
  const seconds = project?.compute_time_seconds;
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    throw new Error("Neon response has no usable project.compute_time_seconds");
  }
  const asString = (value: unknown) => (typeof value === "string" ? value : null);
  return {
    cuHours: seconds / 3600,
    periodStart: asString(project?.consumption_period_start),
    periodEnd: asString(project?.consumption_period_end),
  };
};

const writeLevel = async (value: Record<string, unknown>): Promise<void> => {
  const storeId = parseStoreId(requireEnv("GLOBAL_CONFIG_ID"));
  const teamId = process.env.VERCEL_TEAM_ID;
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  const response = await fetch(`${VERCEL_API}/${storeId}/items${query}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${requireEnv("VERCEL_API_TOKEN")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ items: [{ operation: "upsert", key: ITEM_KEY, value }] }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { code?: unknown; message?: unknown } } | null;
    const code = typeof body?.error?.code === "string" ? body.error.code : "unknown";
    const message = typeof body?.error?.message === "string" ? body.error.message : "no message";
    throw new Error(`Vercel Global Config update failed with HTTP ${response.status} (${code}: ${message})`);
  }
};

const readPreviousLevel = async (): Promise<BudgetLevel | null> => {
  const storeId = parseStoreId(requireEnv("GLOBAL_CONFIG_ID"));
  const teamId = process.env.VERCEL_TEAM_ID;
  const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  const response = await fetch(`${VERCEL_API}/${storeId}/item/${ITEM_KEY}${query}`, {
    headers: { Authorization: `Bearer ${requireEnv("VERCEL_API_TOKEN")}` },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Previous level request failed with HTTP ${response.status}`);
  const body = (await response.json()) as { value?: { level?: unknown } };
  const level = parseLevel(body.value?.level);
  if (!level) throw new Error("Stored neon-budget item has no readable level");
  return level;
};

const sendLevelEmail = async ({ subject, text }: LevelEmail): Promise<boolean> => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.ALERT_EMAIL_FROM;
  const to = process.env.ALERT_EMAIL_TO;
  if (!apiKey || !from || !to) {
    console.error("Level email not sent: RESEND_API_KEY, ALERT_EMAIL_FROM or ALERT_EMAIL_TO is not set.");
    return false;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, text }),
    });
    if (!response.ok) console.error(`Level email failed with HTTP ${response.status}.`);
    return response.ok;
  } catch (error) {
    console.error(`Level email failed: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
};

const main = async (): Promise<void> => {
  const dryRun = process.env.DRY_RUN === "1";
  const consumption = await fetchConsumption();
  const periodOver = isPeriodOver(consumption.periodEnd, new Date());
  const cuHours = periodOver ? 0 : Math.round(consumption.cuHours * 100) / 100;
  const payload = {
    level: periodOver ? "normal" : levelFromUsage(consumption.cuHours, LIMIT_CU_HOURS),
    cuHours,
    limit: LIMIT_CU_HOURS,
    periodEnd: consumption.periodEnd,
    checkedAt: new Date().toISOString(),
  };

  console.log(`Consumption period: ${consumption.periodStart ?? "unknown"} -> ${consumption.periodEnd ?? "unknown"}`);
  console.log(`Level: ${payload.level} (${cuHours} of ${LIMIT_CU_HOURS} CU-h)`);
  console.log(`Payload: ${JSON.stringify({ key: ITEM_KEY, value: payload })}`);

  let previous: BudgetLevel | null = null;
  let previousKnown = true;
  try {
    previous = await readPreviousLevel();
  } catch (error) {
    previousKnown = false;
    console.warn(`Previous level unknown, no email will be sent: ${error instanceof Error ? error.message : String(error)}`);
  }
  const notify = previousKnown && shouldNotifyLevelChange(previous, payload.level);

  if (dryRun) {
    console.log(`DRY_RUN=1: nothing written. Previous level: ${previous ?? "unknown"}, email ${notify ? "would be sent" : "not needed"}.`);
    return;
  }
  await writeLevel(payload);
  console.log("Global Config updated.");
  if (notify && !(await sendLevelEmail(buildLevelEmail(previous, payload.level, cuHours, LIMIT_CU_HOURS)))) {
    process.exitCode = 1;
  }
};

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`neon-budget check failed, previous Global Config value left untouched: ${message}`);
  process.exit(1);
});
