import type { MetadataRoute } from "next";

import { throwIfBudgetPaused } from "@/lib/budget/budget-level";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/database-unavailable";
import { SITE_URL } from "@/lib/config/site";
import { REGIONAL_CITIES } from "@/lib/config/regional-cities";
import { getAllBlogSlugs } from "@/lib/blog/posts";
import { getOperatorPages } from "@/lib/db/cached-queries";
import { getOperatorPageHref } from "@/features/charging/operator-pages";
import { omitDuplicateStations } from "@/features/charging/station-canonical";
import { loadFallbackStations } from "@/lib/fallback/stations-snapshot";

export const revalidate = 86400;

const STATIC_ROUTES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 0.8, changeFrequency: "daily" },
  { path: "/vehicles", priority: 0.8, changeFrequency: "daily" },
  { path: "/stations", priority: 0.8, changeFrequency: "daily" },
  { path: "/map", priority: 0.8, changeFrequency: "daily" },
  { path: "/insights", priority: 0.8, changeFrequency: "daily" },
  { path: "/provinces", priority: 0.8, changeFrequency: "daily" },
  { path: "/operators", priority: 0.8, changeFrequency: "daily" },
  { path: "/coverage", priority: 0.8, changeFrequency: "daily" },
  { path: "/corridors", priority: 0.8, changeFrequency: "daily" },
  { path: "/connectors", priority: 0.8, changeFrequency: "daily" },
  { path: "/trends", priority: 0.7, changeFrequency: "weekly" },
  { path: "/state-of-charging", priority: 0.7, changeFrequency: "weekly" },
  { path: "/reports", priority: 0.6, changeFrequency: "monthly" },
  { path: "/blog", priority: 0.8, changeFrequency: "weekly" },
  { path: "/contact", priority: 0.6, changeFrequency: "monthly" },
];

const CONNECTOR_TYPES = ["ccs2", "type2", "chademo"];

const loadSitemapRecords = async (): Promise<{
  stations: { id: string; updatedAt: Date }[];
  vehicles: { id: string; updatedAt: Date }[];
}> => {
  try {
    await throwIfBudgetPaused("all");
    const [stations, vehicles] = await Promise.all([
      prisma.chargingStation.findMany({
        select: { id: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.evModel.findMany({
        select: { id: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 5000,
      }),
    ]);
    return { stations, vehicles };
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.warn("sitemap: database unavailable, serving static routes only");
    return { stations: [], vehicles: [] };
  }
};

const loadOperatorSitemapEntries = async (): Promise<MetadataRoute.Sitemap> => {
  try {
    await throwIfBudgetPaused("all");
    const pages = await getOperatorPages();
    return pages.map((page) => ({
      url: `${SITE_URL}${getOperatorPageHref(page.slug)}`,
      changeFrequency: "weekly",
      priority: 0.7,
    }));
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.warn("sitemap: database unavailable, skipping operator pages");
    return [];
  }
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const connectorEntries: MetadataRoute.Sitemap = CONNECTOR_TYPES.map((type) => ({
    url: `${SITE_URL}/connectors/${type}`,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  const regionalCityEntries: MetadataRoute.Sitemap = REGIONAL_CITIES.map((city) => ({
    url: `${SITE_URL}/stations/${city.slug}`,
    changeFrequency: "weekly",
    priority: 0.75,
  }));

  const blogEntries: MetadataRoute.Sitemap = getAllBlogSlugs().map((slug) => ({
    url: `${SITE_URL}/blog/${slug}`,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  const { stations, vehicles } = await loadSitemapRecords();

  const snapshot = await loadFallbackStations().catch(() => null);
  const canonicalStations = snapshot ? omitDuplicateStations(snapshot, stations) : stations;
  const stationEntries: MetadataRoute.Sitemap = canonicalStations.map((station) => ({
    url: `${SITE_URL}/stations/${station.id}`,
    lastModified: station.updatedAt,
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  const vehicleEntries: MetadataRoute.Sitemap = vehicles.map((vehicle) => ({
    url: `${SITE_URL}/vehicles/${vehicle.id}`,
    lastModified: vehicle.updatedAt,
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  const operatorEntries = await loadOperatorSitemapEntries();

  return [...staticEntries, ...connectorEntries, ...regionalCityEntries, ...blogEntries, ...stationEntries, ...vehicleEntries, ...operatorEntries];
}
