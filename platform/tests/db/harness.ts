/**
 * Test harness: builds a throw-away database from the real migrations on any
 * PostgreSQL (16+), with a small stand-in for Supabase's auth/storage schemas.
 * Set TEST_DATABASE_URL (e.g. postgres://postgres@127.0.0.1:55432/postgres).
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { randomUUID } from "node:crypto";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const root = path.resolve(__dirname, "../../supabase");

export interface Db {
  client: Client;
  name: string;
  close(): Promise<void>;
  /** run fn inside a transaction as an authenticated user (RLS applies) */
  as<T>(userId: string, fn: (c: Client) => Promise<T>): Promise<T>;
  /** run as the service role (bypasses RLS, like the server-side Meta sync) */
  asService<T>(fn: (c: Client) => Promise<T>): Promise<T>;
  createUser(email: string, name?: string): Promise<string>;
}

export async function createTestDb(): Promise<Db> {
  if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL not set");
  const admin = new Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  const name = "candii_t_" + randomUUID().replace(/-/g, "").slice(0, 12);
  await admin.query(`create database ${name}`);
  await admin.end();

  const url = new URL(TEST_DATABASE_URL);
  url.pathname = "/" + name;
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  await client.query(readFileSync(path.join(root, "tests/supabase_stub.sql"), "utf8"));
  for (const f of readdirSync(path.join(root, "migrations")).sort()) {
    await client.query(readFileSync(path.join(root, "migrations", f), "utf8"));
  }

  const run = async <T>(claims: object, role: string, fn: (c: Client) => Promise<T>) => {
    await client.query("begin");
    try {
      await client.query(`set local role ${role}`);
      await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      const out = await fn(client);
      await client.query("commit");
      return out;
    } catch (e) {
      await client.query("rollback");
      throw e;
    }
  };

  return {
    client,
    name,
    async close() {
      await client.end();
      const a = new Client({ connectionString: TEST_DATABASE_URL });
      await a.connect();
      await a.query(`drop database if exists ${name} with (force)`);
      await a.end();
    },
    as: (userId, fn) => run({ sub: userId, role: "authenticated" }, "authenticated", fn),
    asService: (fn) => run({ role: "service_role" }, "service_role", fn),
    async createUser(email, nm) {
      const { rows } = await client.query(
        "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
        [email, JSON.stringify(nm ? { name: nm } : {})],
      );
      return rows[0].id as string;
    },
  };
}

/** Sets up an admin, an ads manager and a creative-team user. */
export async function seedTeam(db: Db) {
  const admin = await db.createUser("owner@candii.test", "Owner");
  await db.as(admin, (c) =>
    c.query("insert into public.invitations (email, role, invited_by) values ('ads@candii.test','ads_manager',$1), ('editor@candii.test','creative',$1)", [admin]),
  );
  const ads = await db.createUser("ads@candii.test", "Ads Manager");
  const creative = await db.createUser("editor@candii.test", "Editor");
  const stranger = await db.createUser("stranger@example.test", "Stranger");
  const products = (await db.client.query("select id, code from public.products")).rows as { id: string; code: string }[];
  const product = Object.fromEntries(products.map((p) => [p.code, p.id])) as Record<"GLO" | "CHI" | "AOD", string>;
  return { admin, ads, creative, stranger, product };
}

export async function addCreative(db: Db, userId: string, productId: string, name: string, extra: Record<string, unknown> = {}) {
  return db.as(userId, async (c) => {
    const id = randomUUID();
    const { rows } = await c.query(
      `insert into public.creatives (id, name, product_id, video_storage_path, original_filename, uploaded_by, angle, status)
       values ($1, $2, $3, $4, 'video.mp4', $5, $6, coalesce($7::public.creative_status, 'received')) returning *`,
      [id, name, productId, `${id}/video.mp4`, userId, extra.angle ?? null, extra.status ?? null],
    );
    return rows[0] as { id: string; creative_code: string; status: string };
  });
}

export async function addLinkedCreative(db: Db, userId: string, productId: string, name: string, url: string) {
  return db.as(userId, async (c) => {
    const { rows } = await c.query(
      `insert into public.creatives (name, product_id, video_url, original_filename, uploaded_by)
       values ($1, $2, $3, 'Linked video', $4) returning *`,
      [name, productId, url, userId],
    );
    return rows[0] as { id: string; creative_code: string; status: string; video_url: string };
  });
}

let adSeq = 0;
/** Creates campaign / ad set / ad rows; returns the ad's uuid. */
export async function addAd(db: Db, userId: string, opts: { campaign: string; adset: string; ad?: string; name?: string }) {
  return db.as(userId, async (c) => {
    const camp = await c.query(
      `insert into public.campaigns (meta_campaign_id, campaign_name) values ($1, $2)
       on conflict (meta_campaign_id) do update set campaign_name = excluded.campaign_name returning id`,
      [opts.campaign, "Campaign " + opts.campaign],
    );
    const set = await c.query(
      `insert into public.adsets (meta_adset_id, campaign_id, adset_name) values ($1, $2, $3)
       on conflict (meta_adset_id) do update set adset_name = excluded.adset_name returning id`,
      [opts.adset, camp.rows[0].id, "Ad set " + opts.adset],
    );
    const adId = opts.ad ?? String(900000000000 + ++adSeq);
    const ad = await c.query(
      "insert into public.ads (meta_ad_id, adset_id, ad_name) values ($1, $2, $3) returning id",
      [adId, set.rows[0].id, opts.name ?? "Ad " + adId],
    );
    return ad.rows[0].id as string;
  });
}

export async function deploy(db: Db, userId: string, creativeId: string, adId: string, startDate: string, status = "active") {
  return db.as(userId, async (c) => {
    const { rows } = await c.query(
      "insert into public.deployments (creative_id, ad_id, start_date, deployment_status) values ($1,$2,$3,$4) returning *",
      [creativeId, adId, startDate, status],
    );
    return rows[0] as { id: string; deployment_number: number };
  });
}
