import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fetchGscData, fetchGscDailyTotals, fetchGscPageQueries, resetTokenCache } from './client';

// Mock fetch globally
global.fetch = vi.fn() as unknown as typeof fetch;

describe('GSC Client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetTokenCache();
    process.env.GOOGLE_GSC_CLIENT_ID = 'client-id';
    process.env.GOOGLE_GSC_CLIENT_SECRET = 'client-secret';
    process.env.GOOGLE_GSC_REFRESH_TOKEN = 'refresh-token';
    process.env.GOOGLE_GSC_SITE_URL = 'https://evsource.pl';
  });

  it('should fetch GSC data for date range', async () => {
    const mockTokenResponse = {
      access_token: 'mock-token-123',
      expires_in: 3600,
    };
    const mockGscResponse = {
      rows: [
        { keys: ['stacje ładowania'], clicks: 5, impressions: 50, ctr: 0.1, position: 12 },
        { keys: ['mapa ładowarek'], clicks: 3, impressions: 40, ctr: 0.075, position: 15 },
      ],
    };

    const mockFetch = global.fetch as ReturnType<typeof vi.fn>;
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockTokenResponse,
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockGscResponse,
      });

    const startDate = new Date('2026-09-20');
    const endDate = new Date('2026-09-27');
    const data = await fetchGscData(startDate, endDate);

    const tokenCall = mockFetch.mock.calls[0];
    expect(tokenCall[0]).toBe('https://oauth2.googleapis.com/token');
    expect(String(tokenCall[1].body)).toContain('grant_type=refresh_token');
    expect(String(tokenCall[1].body)).toContain('refresh_token=refresh-token');
    expect(data).toHaveLength(2);
    expect(data[0].query).toBe('stacje ładowania');
    expect(data[0].clicks).toBe(5);
  });

  it('should throw on API error', async () => {
    const mockTokenResponse = {
      access_token: 'mock-token-123',
      expires_in: 3600,
    };

    const mockFetch = global.fetch as ReturnType<typeof vi.fn>;
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockTokenResponse,
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        json: async () => ({ error: 'Unauthorized' }),
      });

    const startDate = new Date('2026-09-20');
    const endDate = new Date('2026-09-27');

    await expect(fetchGscData(startDate, endDate)).rejects.toThrow('GSC API error');
  });

  it('should request daily totals by date', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>;
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'mock-token-123', expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          rows: [{ keys: ['2026-09-20'], clicks: 2, impressions: 80, ctr: 0.025, position: 30 }],
        }),
      });

    const data = await fetchGscDailyTotals(new Date('2026-09-20'), new Date('2026-09-27'));

    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({
      startDate: '2026-09-20',
      endDate: '2026-09-27',
      dimensions: ['date'],
      rowLimit: 1000,
    });
    expect(data).toEqual([
      { date: '2026-09-20', clicks: 2, impressions: 80, ctr: 0.025, position: 30 },
    ]);
  });

  it('should request queries per page', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>;
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'mock-token-123', expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          rows: [
            {
              keys: ['https://evsource.pl/map', 'mapa ładowarek'],
              clicks: 2,
              impressions: 80,
              ctr: 0.025,
              position: 30,
            },
          ],
        }),
      });

    const data = await fetchGscPageQueries(new Date('2026-09-20'), new Date('2026-09-27'));

    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({
      startDate: '2026-09-20',
      endDate: '2026-09-27',
      dimensions: ['page', 'query'],
      rowLimit: 5000,
    });
    expect(data).toStrictEqual([
      {
        page: 'https://evsource.pl/map',
        query: 'mapa ładowarek',
        clicks: 2,
        impressions: 80,
        position: 30,
      },
    ]);
  });
});
