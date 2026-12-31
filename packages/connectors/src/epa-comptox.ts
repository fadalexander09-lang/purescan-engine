import type { ProvenanceRecord } from '@purescan/core';
import {
  fetchJsonWithRetry,
  TtlCache,
  type FetchLike,
} from './http-resilience.js';

export interface EpaCompToxConfig {
  apiKey?: string;
  baseUrl?: string;
  cacheTtlMs?: number;
  fetchImpl?: FetchLike;
}

export interface CompToxChemicalSummary {
  dtxsid: string;
  casrn: string | null;
  preferredName: string;
  hazardRecordsCount: number;
  provenance: ProvenanceRecord;
}

interface RawCtxSearchItem {
  dtxsid?: string;
  casrn?: string;
  preferredName?: string;
}

/**
 * US EPA CompTox CTX APIs v1.2 Connector (2026 baseline).
 * Requires a free EPA CCTE API key via `EPA_CTX_API_KEY` env var or config.
 * Degrades gracefully (returns null) when no API key is configured.
 */
export class EpaCompToxConnector {
  private readonly apiKey: string | null;
  private readonly baseUrl: string;
  private readonly cache: TtlCache<CompToxChemicalSummary | null>;
  private readonly fetchImpl?: FetchLike;

  constructor(config: EpaCompToxConfig = {}) {
    this.apiKey = config.apiKey?.trim() || process.env['EPA_CTX_API_KEY']?.trim() || null;
    this.baseUrl = config.baseUrl ?? 'https://api-ccte.epa.gov';
    this.cache = new TtlCache<CompToxChemicalSummary | null>(
      config.cacheTtlMs ?? 30 * 24 * 60 * 60 * 1000
    );
    this.fetchImpl = config.fetchImpl;
  }

  get isConfigured(): boolean {
    return this.apiKey !== null;
  }

  async lookupByCasOrName(query: string): Promise<CompToxChemicalSummary | null> {
    if (!this.apiKey) return null;
    const clean = query.trim();
    if (!clean) return null;

    const cacheKey = clean.toLowerCase();
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) return cached;

    const searchUrl = `${this.baseUrl}/chemical/search/equal/${encodeURIComponent(clean)}`;
    const searchResp = await fetchJsonWithRetry<RawCtxSearchItem[]>(searchUrl, {
      headers: { 'x-api-key': this.apiKey },
      fetchImpl: this.fetchImpl,
    });

    const first = searchResp.data?.[0];
    if (!searchResp.ok || !first?.dtxsid) {
      this.cache.set(cacheKey, null, 60 * 60 * 1000);
      return null;
    }

    const hazardUrl = `${this.baseUrl}/hazard/all/search/by-dtxsid/${encodeURIComponent(first.dtxsid)}`;
    const hazardResp = await fetchJsonWithRetry<unknown[]>(hazardUrl, {
      headers: { 'x-api-key': this.apiKey },
      fetchImpl: this.fetchImpl,
    });

    const summary: CompToxChemicalSummary = {
      dtxsid: first.dtxsid,
      casrn: first.casrn ?? null,
      preferredName: first.preferredName ?? clean,
      hazardRecordsCount: Array.isArray(hazardResp.data) ? hazardResp.data.length : 0,
      provenance: {
        source: 'epa_comptox_ctx_v1_2',
        record_id: first.dtxsid,
        revision: '1.2.0',
        retrieved_at: new Date().toISOString(),
      },
    };

    this.cache.set(cacheKey, summary);
    return summary;
  }
}
