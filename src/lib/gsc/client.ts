import {
  GscQuery,
  GscDailyRow,
  GscPageQueryRow,
  GscAuthConfig,
  GscApiRow,
  GscApiResponse,
} from './types';
import { getGscClient } from './auth';

const GSC_API_URL = 'https://www.googleapis.com/webmasters/v3/sites';
const TOKEN_CACHE: { token: string; expiresAt: number } = { token: '', expiresAt: 0 };

export class GscClientError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = 'GscClientError';
  }
}

// For testing purposes only
export const resetTokenCache = () => {
  TOKEN_CACHE.token = '';
  TOKEN_CACHE.expiresAt = 0;
};

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const getAccessToken = async (): Promise<string> => {
  const now = Date.now();
  if (TOKEN_CACHE.token && TOKEN_CACHE.expiresAt > now + 60000) {
    return TOKEN_CACHE.token;
  }

  const credentials: GscAuthConfig = getGscClient();

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      refresh_token: credentials.refreshToken,
    }).toString(),
  });

  if (!response.ok) {
    throw new GscClientError(`Failed to get access token: ${response.statusText}`, response.status);
  }

  const data = (await response.json()) as { access_token: string; expires_in: number };
  TOKEN_CACHE.token = data.access_token;
  TOKEN_CACHE.expiresAt = Date.now() + data.expires_in * 1000;

  return data.access_token;
};

const querySearchAnalytics = async (
  startDate: Date,
  endDate: Date,
  dimensions: string[],
  rowLimit: number
): Promise<GscApiRow[]> => {
  const siteUrl = process.env.GOOGLE_GSC_SITE_URL;
  if (!siteUrl) {
    throw new GscClientError('GOOGLE_GSC_SITE_URL not set');
  }

  const token = await getAccessToken();
  const encodedSite = encodeURIComponent(siteUrl);
  const url = `${GSC_API_URL}/${encodedSite}/searchAnalytics/query`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      startDate: startDate.toISOString().split('T')[0],
      endDate: endDate.toISOString().split('T')[0],
      dimensions,
      rowLimit,
    }),
  });

  if (!response.ok) {
    throw new GscClientError(`GSC API error: ${response.statusText}`, response.status);
  }

  const data = (await response.json()) as GscApiResponse;
  return data.rows ?? [];
};

export const fetchGscData = async (startDate: Date, endDate: Date): Promise<GscQuery[]> => {
  const rows = await querySearchAnalytics(startDate, endDate, ['query'], 10000);
  return rows.map(({ keys, clicks, impressions, ctr, position }) => ({
    query: keys[0],
    clicks,
    impressions,
    ctr,
    position,
  }));
};

export const fetchGscDailyTotals = async (startDate: Date, endDate: Date): Promise<GscDailyRow[]> => {
  const rows = await querySearchAnalytics(startDate, endDate, ['date'], 1000);
  return rows.map(({ keys, clicks, impressions, ctr, position }) => ({
    date: keys[0],
    clicks,
    impressions,
    ctr,
    position,
  }));
};

export const fetchGscPageQueries = async (startDate: Date, endDate: Date): Promise<GscPageQueryRow[]> => {
  const rows = await querySearchAnalytics(startDate, endDate, ['page', 'query'], 5000);
  return rows.map(({ keys, clicks, impressions, position }) => ({
    page: keys[0],
    query: keys[1],
    clicks,
    impressions,
    position,
  }));
};
