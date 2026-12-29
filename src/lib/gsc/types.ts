// Google Search Console API response types
export interface GscQuery {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscApiResponse {
  rows: GscQuery[];
}

export interface GscAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}
