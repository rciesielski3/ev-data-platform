import { GscAuthConfig } from './types';

export const getGscClient = (): GscAuthConfig => {
  const clientId = process.env.GOOGLE_GSC_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_GSC_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_GSC_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('GOOGLE_GSC_CLIENT_ID, GOOGLE_GSC_CLIENT_SECRET and GOOGLE_GSC_REFRESH_TOKEN must be set');
  }
  return { clientId, clientSecret, refreshToken };
};

export const validateGscConfig = (): boolean => {
  const required = [
    'GOOGLE_GSC_CLIENT_ID',
    'GOOGLE_GSC_CLIENT_SECRET',
    'GOOGLE_GSC_REFRESH_TOKEN',
    'GOOGLE_GSC_SITE_URL',
  ];
  return required.every((key) => process.env[key]);
};
