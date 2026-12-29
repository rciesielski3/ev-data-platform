// Google Search Console API response types
export interface GscQuery {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscDailyRow {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscPageQueryRow {
  page: string;
  query: string;
  clicks: number;
  impressions: number;
  position: number;
}

export interface GscApiRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscApiResponse {
  rows?: GscApiRow[];
}

export interface GscAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}
