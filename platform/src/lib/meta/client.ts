import "server-only";
import { createHmac } from "node:crypto";
import { serverEnv } from "../env";
import { classifyMetaError, INSIGHT_FIELDS, type MetaInsightRow } from "./transform";

export function isMetaConfigured() {
  const e = serverEnv();
  return Boolean(e.metaAccessToken && e.metaAdAccountId);
}

export class MetaApiError extends Error {
  constructor(message: string, public kind: ReturnType<typeof classifyMetaError>, public code?: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Minimal Graph API client: official endpoints, token only on the server, paging + rate-limit backoff. */
export class MetaClient {
  private base: string;
  private token: string;
  private proof: string | null;
  readonly accountId: string;

  constructor() {
    const e = serverEnv();
    if (!e.metaAccessToken || !e.metaAdAccountId) throw new MetaApiError("Meta API is not configured", "auth");
    this.base = `https://graph.facebook.com/${e.metaApiVersion}`;
    this.token = e.metaAccessToken;
    this.accountId = e.metaAdAccountId;
    this.proof = e.metaAppSecret ? createHmac("sha256", e.metaAppSecret).update(this.token).digest("hex") : null;
  }

  private async request<T>(url: string, attempt = 0): Promise<T> {
    const u = new URL(url);
    u.searchParams.set("access_token", this.token);
    if (this.proof) u.searchParams.set("appsecret_proof", this.proof);
    const res = await fetch(u, { cache: "no-store" });
    const body = (await res.json().catch(() => ({}))) as { error?: { message: string; code?: number; error_subcode?: number } } & T;
    if (!res.ok || body.error) {
      const err = body.error ?? { message: `HTTP ${res.status}` };
      const kind = classifyMetaError(err.code, err.error_subcode);
      if (kind === "rate_limit" && attempt < 4) {
        await sleep(2 ** attempt * 15_000);
        return this.request<T>(url, attempt + 1);
      }
      // never include the token in error messages
      throw new MetaApiError(`Meta API: ${err.message}`.replace(this.token, "***"), kind, err.code);
    }
    return body;
  }

  private async all<T>(path: string, params: Record<string, string>): Promise<T[]> {
    const u = new URL(`${this.base}/${path}`);
    Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
    const out: T[] = [];
    let next: string | null = u.toString();
    for (let page = 0; next && page < 500; page++) {
      const body: { data: T[]; paging?: { next?: string } } = await this.request(next);
      out.push(...body.data);
      next = body.paging?.next ? stripToken(body.paging.next) : null;
    }
    return out;
  }

  account() {
    return this.request<{ id: string; name: string; currency: string; timezone_name: string; account_status: number }>(
      `${this.base}/act_${this.accountId}?fields=id,name,currency,timezone_name,account_status`,
    );
  }
  campaigns() {
    return this.all<{ id: string; name: string; objective?: string; status?: string; effective_status?: string }>(`act_${this.accountId}/campaigns`, { fields: "id,name,objective,status,effective_status", limit: "200" });
  }
  adsets() {
    return this.all<{ id: string; name: string; campaign_id: string; status?: string; effective_status?: string }>(`act_${this.accountId}/adsets`, { fields: "id,name,campaign_id,status,effective_status", limit: "200" });
  }
  ads() {
    return this.all<{ id: string; name: string; adset_id: string; campaign_id: string; status?: string; effective_status?: string }>(`act_${this.accountId}/ads`, { fields: "id,name,adset_id,campaign_id,status,effective_status", limit: "200" });
  }
  insights(since: string, until: string) {
    return this.all<MetaInsightRow>(`act_${this.accountId}/insights`, {
      level: "ad",
      time_increment: "1",
      time_range: JSON.stringify({ since, until }),
      fields: INSIGHT_FIELDS.join(","),
      action_report_time: "impression",
      use_account_attribution_setting: "true",
      limit: "500",
    });
  }
}

function stripToken(url: string) {
  const u = new URL(url);
  u.searchParams.delete("access_token");
  u.searchParams.delete("appsecret_proof");
  return u.toString();
}
