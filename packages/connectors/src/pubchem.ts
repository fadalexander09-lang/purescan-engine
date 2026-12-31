import type { ProvenanceRecord } from '@purescan/core';
import {
  encodeSegment,
  trustedBase,
  fetchJsonWithRetry,
  TokenBucketRateLimiter,
  TtlCache,
  type FetchLike,
} from './http-resilience.js';

const CAS_REGEX = /^\d{2,7}-\d{2}-\d$/;

export interface PubChemConfig {
  baseUrl?: string;
  maxRequestsPerSecond?: number;
  cacheTtlMs?: number;
  fetchImpl?: FetchLike;
}

export interface PubChemCompoundResolution {
  query: string;
  cid: number;
  casRn: string | null;
  iupacName: string | null;
  molecularFormula: string | null;
  synonyms: string[];
  provenance: ProvenanceRecord;
}

interface RawCidResponse {
  IdentifierList?: { CID?: number[] };
}

interface RawSynonymsResponse {
  InformationList?: { Information?: Array<{ CID?: number; Synonym?: string[] }> };
}

interface RawPropsResponse {
  PropertyTable?: {
    Properties?: Array<{
      CID?: number;
      MolecularFormula?: string;
      IUPACName?: string;
    }>;
  };
}

// All instances in this process share the upstream rolling quota.
const upstream = new TokenBucketRateLimiter(5, 5);

export class PubChemConnector {
  private readonly baseUrl: string;
  private readonly limiter: TokenBucketRateLimiter;
  private readonly cache: TtlCache<PubChemCompoundResolution | null>;
  private readonly fetchImpl?: FetchLike;

  constructor(config: PubChemConfig = {}) {
    this.baseUrl = trustedBase('https://pubchem.ncbi.nlm.nih.gov/rest/pug', config.baseUrl, config.fetchImpl);
    if (config.maxRequestsPerSecond != null && !Number.isFinite(config.maxRequestsPerSecond)) {
      throw new RangeError('Invalid rate');
    }
    const rps = Math.min(5, config.maxRequestsPerSecond ?? 4);
    this.limiter = new TokenBucketRateLimiter(rps, rps, upstream);
    this.cache = new TtlCache<PubChemCompoundResolution | null>(
      config.cacheTtlMs ?? 30 * 24 * 60 * 60 * 1000
    );
    this.fetchImpl = config.fetchImpl;
  }

  async resolveChemicalName(name: string): Promise<PubChemCompoundResolution | null> {
    const clean = name.trim();
    if (!clean) return null;

    const cacheKey = clean.toLowerCase();
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) return cached;

    const cidUrl = `${this.baseUrl}/compound/name/${encodeSegment(clean)}/cids/JSON`;
    const cidResp = await fetchJsonWithRetry<RawCidResponse>(cidUrl, {
      fetchImpl: this.fetchImpl,
      rateLimiter: this.limiter,
    });

    const cid = cidResp.data?.IdentifierList?.CID?.[0];
    if (!cidResp.ok || typeof cid !== 'number' || !Number.isSafeInteger(cid) || cid <= 0) {
      if (cidResp.ok || cidResp.status === 404) this.cache.set(cacheKey, null, 60 * 60 * 1000); // Cache misses for 1h
      return null;
    }

    const [synResp, propResp] = await Promise.all([
      fetchJsonWithRetry<RawSynonymsResponse>(
        `${this.baseUrl}/compound/cid/${cid}/synonyms/JSON`,
        { fetchImpl: this.fetchImpl, rateLimiter: this.limiter }
      ),
      fetchJsonWithRetry<RawPropsResponse>(
        `${this.baseUrl}/compound/cid/${cid}/property/MolecularFormula,IUPACName/JSON`,
        { fetchImpl: this.fetchImpl, rateLimiter: this.limiter }
      ),
    ]);

    const synonyms = synResp.data?.InformationList?.Information?.[0]?.Synonym ?? [];
    const casRn = synonyms.find((s) => CAS_REGEX.test(s.trim()))?.trim() ?? null;
    const props = propResp.data?.PropertyTable?.Properties?.[0];

    const resolved: PubChemCompoundResolution = {
      query: clean,
      cid,
      casRn,
      iupacName: props?.IUPACName ?? null,
      molecularFormula: props?.MolecularFormula ?? null,
      synonyms: synonyms.slice(0, 15),
      provenance: {
        source: 'pubchem_pug_rest',
        record_id: String(cid),
        revision: null,
        retrieved_at: new Date().toISOString(),
      },
    };

    this.cache.set(cacheKey, resolved);
    return resolved;
  }
}
