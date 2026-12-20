/**
 * Database integration tests for the critical data-integrity and calculation
 * rules (acceptance criteria 2–13, 16, 17). They run the real migrations.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { addAd, addCreative, addLinkedCreative, createTestDb, deploy, seedTeam, TEST_DATABASE_URL, type Db } from "./harness";
import { deriveMetrics, normaliseTotals } from "@/lib/metrics";

const d = TEST_DATABASE_URL ? describe : describe.skip;

d("database integrity", () => {
  let db: Db;
  let team: Awaited<ReturnType<typeof seedTeam>>;

  beforeAll(async () => {
    db = await createTestDb();
    team = await seedTeam(db);
  });
  afterAll(async () => db?.close());

  const rollup = async (group: string, creativeId?: string, from?: string, to?: string) =>
    db.as(team.admin, async (c) => (await c.query("select * from public.performance_rollup($1, $2, $3, $4)", [group, from ?? null, to ?? null, creativeId ?? null])).rows);

  const stats = async (creativeId: string) =>
    db.as(team.admin, async (c) => (await c.query("select * from public.creative_deployment_stats where creative_id = $1", [creativeId])).rows[0]);

  describe("users and roles", () => {
    it("first user is admin, invited users get their invited role, others get none", async () => {
      const { rows } = await db.client.query("select email, role from public.profiles order by created_at");
      const byEmail = Object.fromEntries(rows.map((r) => [r.email, r.role]));
      expect(byEmail["owner@candii.test"]).toBe("admin");
      expect(byEmail["ads@candii.test"]).toBe("ads_manager");
      expect(byEmail["editor@candii.test"]).toBe("creative");
      expect(byEmail["stranger@example.test"]).toBeNull();
    });

    it("a user cannot give themselves a role", async () => {
      await expect(
        db.as(team.creative, (c) => c.query("update public.profiles set role = 'admin' where id = $1", [team.creative])),
      ).rejects.toThrow(/Only an admin/);
    });

    it("an uninvited user can read nothing", async () => {
      await addCreative(db, team.creative, team.product.GLO, "Visible only to members");
      const n = await db.as(team.stranger, async (c) => (await c.query("select count(*)::int as n from public.creatives")).rows[0].n);
      expect(n).toBe(0);
    });
  });

  describe("creative IDs", () => {
    it("are generated per product, sequential and never duplicated", async () => {
      const a = await addCreative(db, team.creative, team.product.CHI, "Chill one");
      const b = await addCreative(db, team.creative, team.product.CHI, "Chill two");
      const c = await addCreative(db, team.creative, team.product.AOD, "Odour one");
      expect(a.creative_code).toBe("CND-CHI-001");
      expect(b.creative_code).toBe("CND-CHI-002");
      expect(c.creative_code).toBe("CND-AOD-001");
      expect(a.status).toBe("received");
    });

    it("stay unique under concurrent uploads", async () => {
      const url = new URL(TEST_DATABASE_URL!);
      url.pathname = "/" + db.name;
      const clients = await Promise.all(
        Array.from({ length: 8 }, async () => {
          const cl = new Client({ connectionString: url.toString() });
          await cl.connect();
          return cl;
        }),
      );
      await Promise.all(
        clients.map(async (cl, i) => {
          await cl.query("begin");
          await cl.query("set local role authenticated");
          await cl.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: team.creative, role: "authenticated" })]);
          await cl.query(
            "insert into public.creatives (name, product_id, video_storage_path, original_filename, uploaded_by) values ($1, $2, $3, 'v.mp4', $4)",
            [`Concurrent ${i}`, team.product.AOD, `concurrent-${i}/video.mp4`, team.creative],
          );
          await cl.query("commit");
          await cl.end();
        }),
      );
      const { rows } = await db.client.query("select creative_code from public.creatives where name like 'Concurrent %'");
      const codes = rows.map((r) => r.creative_code);
      expect(new Set(codes).size).toBe(8);
      expect(codes.sort()[0]).toBe("CND-AOD-002");
      expect(codes.sort()[7]).toBe("CND-AOD-009");
    });

    it("grow past 999 without truncating", async () => {
      await db.client.query("update public.products set next_number = 999 where id = $1", [team.product.GLO]);
      const a = await addCreative(db, team.creative, team.product.GLO, "Glow 999");
      const b = await addCreative(db, team.creative, team.product.GLO, "Glow 1000");
      expect(a.creative_code).toBe("CND-GLO-999");
      expect(b.creative_code).toBe("CND-GLO-1000");
    });

    it("cannot be changed, and the product cannot be switched", async () => {
      const cr = await addCreative(db, team.admin, team.product.GLO, "Immutable");
      await expect(db.as(team.admin, (c) => c.query("update public.creatives set creative_code = 'CND-GLO-999' where id = $1", [cr.id]))).rejects.toThrow(/permanent/);
      await expect(db.as(team.admin, (c) => c.query("update public.creatives set product_id = $2 where id = $1", [cr.id, team.product.CHI]))).rejects.toThrow(/product/);
    });
  });

  describe("video links", () => {
    it("a linked creative gets the next Creative ID like an upload", async () => {
      const up = await addCreative(db, team.creative, team.product.CHI, "Uploaded chill");
      const ln = await addLinkedCreative(db, team.creative, team.product.CHI, "Linked chill", "https://drive.google.com/file/d/abc123/view");
      expect(Number(ln.creative_code.split("-")[2])).toBe(Number(up.creative_code.split("-")[2]) + 1);
    });

    it("needs exactly one video source and an https link", async () => {
      const id = "00000000-0000-4000-8000-000000000001";
      await expect(db.as(team.creative, (c) => c.query(
        "insert into public.creatives (id, name, product_id, video_storage_path, video_url, original_filename, uploaded_by) values ($1, 'Both', $2, $3, 'https://x.test/v', 'v.mp4', $4)",
        [id, team.product.GLO, `${id}/video.mp4`, team.creative]))).rejects.toThrow(/one_video_source/);
      await expect(db.as(team.creative, (c) => c.query(
        "insert into public.creatives (name, product_id, original_filename, uploaded_by) values ('Neither', $1, 'v.mp4', $2)",
        [team.product.GLO, team.creative]))).rejects.toThrow(/one_video_source/);
      await expect(addLinkedCreative(db, team.creative, team.product.GLO, "Plain http", "http://drive.google.com/x")).rejects.toThrow(/video_url/);
    });

    it("the link can be corrected but not removed; uploads can't become links; ads managers can't touch it", async () => {
      const ln = await addLinkedCreative(db, team.creative, team.product.AOD, "Fixable", "https://drive.google.com/file/d/old/view");
      await db.as(team.creative, (c) => c.query("update public.creatives set video_url = 'https://drive.google.com/file/d/new/view' where id = $1", [ln.id]));
      await expect(db.as(team.creative, (c) => c.query("update public.creatives set video_url = null where id = $1", [ln.id]))).rejects.toThrow(/one_video_source/);
      await expect(db.as(team.ads, (c) => c.query("update public.creatives set video_url = 'https://evil.test/x' where id = $1", [ln.id]))).rejects.toThrow(/Ads managers/);
      const up = await addCreative(db, team.creative, team.product.AOD, "Uploaded");
      await expect(db.as(team.admin, (c) => c.query("update public.creatives set video_storage_path = null, video_url = 'https://x.test/v' where id = $1", [up.id]))).rejects.toThrow(/cannot be replaced/);
      const { rows } = await db.client.query("select video_url from public.creatives where id = $1", [ln.id]);
      expect(rows[0].video_url).toBe("https://drive.google.com/file/d/new/view");
    });
  });

  describe("permissions on creatives", () => {
    it("creative team edits own uploads only and only review statuses", async () => {
      const own = await addCreative(db, team.creative, team.product.GLO, "Editor's own");
      const other = await addCreative(db, team.admin, team.product.GLO, "Admin's");
      await db.as(team.creative, (c) => c.query("update public.creatives set hook = 'New hook', status = 'approved' where id = $1", [own.id]));
      await expect(db.as(team.creative, (c) => c.query("update public.creatives set hook = 'x' where id = $1", [other.id]))).rejects.toThrow(/only edit creatives you uploaded/);
      await expect(db.as(team.creative, (c) => c.query("update public.creatives set status = 'winner' where id = $1", [own.id]))).rejects.toThrow(/review statuses/);
    });

    it("ads manager can change status but not details", async () => {
      const cr = await addCreative(db, team.creative, team.product.GLO, "For ads manager");
      await db.as(team.ads, (c) => c.query("update public.creatives set status = 'failed' where id = $1", [cr.id]));
      await expect(db.as(team.ads, (c) => c.query("update public.creatives set name = 'Renamed' where id = $1", [cr.id]))).rejects.toThrow(/not its details/);
    });

    it("creative team cannot create deployments or read performance", async () => {
      const cr = await addCreative(db, team.creative, team.product.GLO, "No deploy");
      const ad = await addAd(db, team.ads, { campaign: "1110001", adset: "2220001" });
      await expect(deploy(db, team.creative, cr.id, ad, "2026-12-01")).rejects.toThrow(/row-level security/);
      await db.as(team.ads, (c) =>
        c.query("insert into public.daily_performance (report_date, ad_id, spend, impressions, source) values ('2026-12-01', $1, 100, 1000, 'manual')", [ad]),
      );
      const n = await db.as(team.creative, async (c) => (await c.query("select count(*)::int n from public.daily_performance")).rows[0].n);
      expect(n).toBe(0);
    });

    it("every change is written to the activity log with its author", async () => {
      const { rows } = await db.client.query(
        "select a.action, p.email from public.activity_log a left join public.profiles p on p.id = a.actor_id where a.summary like '%For ads manager%' or a.action = 'creative.status_changed' order by a.id",
      );
      expect(rows.some((r) => r.action === "creative.uploaded" && r.email === "editor@candii.test")).toBe(true);
      expect(rows.some((r) => r.action === "creative.status_changed" && r.email === "ads@candii.test")).toBe(true);
    });
  });

  describe("deployments, tests, campaigns and ad sets", () => {
    it("one creative in three ads of one campaign = 3 tests, 1 campaign; another campaign adds a campaign", async () => {
      const cr = await addCreative(db, team.creative, team.product.GLO, "Doctor Explains Glow");
      const ad1 = await addAd(db, team.ads, { campaign: "5000001", adset: "6000001" });
      const ad2 = await addAd(db, team.ads, { campaign: "5000001", adset: "6000001" });
      const ad3 = await addAd(db, team.ads, { campaign: "5000001", adset: "6000002" });
      const d1 = await deploy(db, team.ads, cr.id, ad1, "2026-12-01");
      const d2 = await deploy(db, team.ads, cr.id, ad2, "2026-12-02");
      await deploy(db, team.ads, cr.id, ad3, "2026-12-03");
      expect([d1.deployment_number, d2.deployment_number]).toEqual([1, 2]);

      let s = await stats(cr.id);
      expect(Number(s.deployments_count)).toBe(3);
      expect(Number(s.campaigns_count)).toBe(1);
      expect(Number(s.adsets_count)).toBe(2);
      expect(Number(s.ads_count)).toBe(3);

      const ad4 = await addAd(db, team.ads, { campaign: "5000002", adset: "6000003" });
      await deploy(db, team.ads, cr.id, ad4, "2026-12-08");
      s = await stats(cr.id);
      expect(Number(s.deployments_count)).toBe(4);
      expect(Number(s.campaigns_count)).toBe(2);
      expect(s.first_launch_date.toISOString().slice(0, 10)).toBe("2026-12-01");
    });

    it("the same creative cannot be registered twice on the same ad", async () => {
      const cr = await addCreative(db, team.creative, team.product.GLO, "Dup deploy");
      const ad = await addAd(db, team.ads, { campaign: "5000003", adset: "6000004" });
      await deploy(db, team.ads, cr.id, ad, "2026-12-01");
      await expect(deploy(db, team.ads, cr.id, ad, "2026-12-05")).rejects.toThrow(/duplicate key/);
    });

    it("pause and resume keeps one deployment with several active periods", async () => {
      const cr = await addCreative(db, team.creative, team.product.CHI, "Pause resume");
      const ad = await addAd(db, team.ads, { campaign: "5000004", adset: "6000005" });
      const dep = await deploy(db, team.ads, cr.id, ad, "2026-11-01");
      await db.as(team.ads, async (c) => {
        await c.query("select public.change_deployment_status($1, 'paused', '2026-11-05', 'Low CTR')", [dep.id]);
        await c.query("select public.change_deployment_status($1, 'active', '2026-11-10')", [dep.id]);
        await c.query("select public.change_deployment_status($1, 'completed', '2026-11-12')", [dep.id]);
      });
      const periods = (await db.client.query("select started_on::text, ended_on::text from public.deployment_active_periods where deployment_id = $1 order by started_on", [dep.id])).rows;
      expect(periods).toEqual([
        { started_on: "2026-11-01", ended_on: "2026-11-05" },
        { started_on: "2026-11-10", ended_on: "2026-11-12" },
      ]);
      const s = await stats(cr.id);
      expect(Number(s.deployments_count)).toBe(1); // still one test
      expect(Number(s.days_live)).toBe(5 + 3);
      const dep2 = (await db.client.query("select deployment_status, end_date::text from public.deployments where id = $1", [dep.id])).rows[0];
      expect(dep2).toEqual({ deployment_status: "completed", end_date: "2026-11-12" });
    });

    it("days live is the union of overlapping deployments; deployment-days counts each", async () => {
      const cr = await addCreative(db, team.creative, team.product.CHI, "Overlap");
      const a1 = await addAd(db, team.ads, { campaign: "5000005", adset: "6000006" });
      const a2 = await addAd(db, team.ads, { campaign: "5000005", adset: "6000007" });
      const d1 = await deploy(db, team.ads, cr.id, a1, "2026-10-01");
      const d2 = await deploy(db, team.ads, cr.id, a2, "2026-10-03");
      await db.as(team.ads, async (c) => {
        await c.query("select public.change_deployment_status($1, 'completed', '2026-10-05')", [d1.id]);
        await c.query("select public.change_deployment_status($1, 'completed', '2026-10-06')", [d2.id]);
      });
      const s = await stats(cr.id);
      expect(Number(s.days_live)).toBe(6); // Oct 1–6
      expect(Number(s.deployment_days)).toBe(5 + 4);
    });

    it("creative status follows deployments but never overrides outcomes", async () => {
      const cr = await addCreative(db, team.creative, team.product.AOD, "Status auto", { status: "approved" });
      const ad = await addAd(db, team.ads, { campaign: "5000006", adset: "6000008" });
      const dep = await deploy(db, team.ads, cr.id, ad, "2026-12-01");
      const status = async () => (await db.client.query("select status from public.creatives where id = $1", [cr.id])).rows[0].status;
      expect(await status()).toBe("live");
      await db.as(team.ads, (c) => c.query("select public.change_deployment_status($1, 'paused', '2026-12-03')", [dep.id]));
      expect(await status()).toBe("paused");
      await db.as(team.ads, (c) => c.query("update public.creatives set status = 'winner' where id = $1", [cr.id]));
      await db.as(team.ads, (c) => c.query("select public.change_deployment_status($1, 'active', '2026-12-05')", [dep.id]));
      expect(await status()).toBe("winner");
    });

    it("deployments cannot be moved to another creative or ad", async () => {
      const cr = await addCreative(db, team.creative, team.product.AOD, "Move");
      const cr2 = await addCreative(db, team.creative, team.product.AOD, "Move 2");
      const ad = await addAd(db, team.ads, { campaign: "5000007", adset: "6000009" });
      const dep = await deploy(db, team.ads, cr.id, ad, "2026-12-01");
      await expect(db.as(team.ads, (c) => c.query("update public.deployments set creative_id = $2 where id = $1", [dep.id, cr2.id]))).rejects.toThrow(/same creative and ad/);
    });
  });

  describe("never tested", () => {
    it("approved creatives without deployments are listed", async () => {
      const waiting = await addCreative(db, team.creative, team.product.GLO, "Waiting approval", { status: "approved" });
      const { rows } = await db.as(team.admin, (c) =>
        c.query(`select c.creative_code from public.creatives c join public.creative_deployment_stats s on s.creative_id = c.id
                 where s.deployments_count = 0 and c.status in ('approved','ready_for_testing')`),
      );
      expect(rows.map((r) => r.creative_code)).toContain(waiting.creative_code);
    });
  });

  describe("performance import and lifetime metrics", () => {
    const row = (date: string, ad: string, name: string, m: Record<string, number | null>) => ({
      report_date: date, meta_campaign_id: "7000001", campaign_name: "Glow Testing", meta_adset_id: "7100001",
      adset_name: "Broad", meta_ad_id: ad, ad_name: name, currency: "INR", ...m,
    });
    let creativeId: string;

    it("imports rows, auto-matches the Creative ID in the ad name, and re-import does not double count", async () => {
      const cr = await addCreative(db, team.creative, team.product.GLO, "Lifetime maths");
      creativeId = cr.id;
      const name1 = `${cr.creative_code} | Lifetime maths | Test 01`;
      const name2 = `${cr.creative_code} | Lifetime maths | Test 02`;
      const rows = [
        row("2026-12-01", "8000000001", name1, { spend: 1000, impressions: 100000, reach: 80000, link_clicks: 1000, purchases: 10, purchase_conversion_value: 3000 }),
        row("2026-12-02", "8000000001", name1, { spend: 3000, impressions: 100000, reach: 70000, link_clicks: 500, purchases: 5, purchase_conversion_value: 4500 }),
        row("2026-12-02", "8000000002", name2, { spend: 1000, impressions: 50000, reach: 40000, link_clicks: 100, purchases: 0, purchase_conversion_value: 0 }),
        row("2026-12-02", "8000000003", "Unnamed ad", { spend: 999, impressions: 1000, reach: 900, link_clicks: 1, purchases: 0, purchase_conversion_value: 0 }),
      ];
      const first = await db.as(team.ads, async (c) => (await c.query("select public.upsert_performance_rows($1, 'csv_import') r", [JSON.stringify(rows)])).rows[0].r);
      expect(first).toEqual({ inserted: 4, updated: 0, unchanged: 0 });
      const matched = await db.as(team.ads, async (c) => (await c.query("select public.auto_match_ads() n")).rows[0].n);
      expect(matched).toBe(2);

      const again = await db.as(team.ads, async (c) => (await c.query("select public.upsert_performance_rows($1, 'csv_import') r", [JSON.stringify(rows)])).rows[0].r);
      expect(again).toEqual({ inserted: 0, updated: 0, unchanged: 4 });
      const n = (await db.client.query("select count(*)::int n, sum(spend)::numeric s from public.daily_performance where ad_id in (select id from public.ads where meta_ad_id like '800000000%')")).rows[0];
      expect(n.n).toBe(4);
      expect(Number(n.s)).toBe(5999);
    });

    it("computes lifetime ratios from totals (weighted), not averages", async () => {
      const [t] = await rollup("creative", creativeId);
      const m = deriveMetrics(normaliseTotals(t));
      expect(m.spend).toBe(5000);
      expect(m.purchases).toBe(15);
      expect(m.purchaseValue).toBe(7500);
      expect(m.roas).toBeCloseTo(1.5, 10);        // 7500 / 5000 (avg of daily ROAS would be 1.25)
      expect(m.cpa).toBeCloseTo(5000 / 15, 10);   // not the average of per-ad CPAs
      expect(m.ctr).toBeCloseTo((1600 / 250000) * 100, 10); // weighted, not mean of 1%, 0.5%, 0.2%
      expect(m.cpm).toBeCloseTo((5000 / 250000) * 1000, 10);
      expect(m.cpc).toBeCloseTo(5000 / 1600, 10);
      expect(m.daysWithSpend).toBe(2);
    });

    it("a correction re-import updates the stored row instead of adding one", async () => {
      const cr = (await db.client.query("select creative_code from public.creatives where id = $1", [creativeId])).rows[0];
      const corrected = [row("2026-12-01", "8000000001", `${cr.creative_code} | Lifetime maths | Test 01`, { spend: 1000, impressions: 100000, reach: 80000, link_clicks: 1000, purchases: 12, purchase_conversion_value: 3600 })];
      const r = await db.as(team.ads, async (c) => (await c.query("select public.upsert_performance_rows($1, 'csv_import') r", [JSON.stringify(corrected)])).rows[0].r);
      expect(r).toEqual({ inserted: 0, updated: 1, unchanged: 0 });
      const m = deriveMetrics(normaliseTotals((await rollup("creative", creativeId))[0]));
      expect(m.purchases).toBe(17);
      expect(m.spend).toBe(5000);
    });

    it("unmatched ads are listed and can be mapped manually; history then attaches", async () => {
      const unmatched = await db.as(team.ads, async (c) => (await c.query("select id, meta_ad_id from public.unmatched_ads where meta_ad_id = '8000000003'")).rows);
      expect(unmatched).toHaveLength(1);
      const target = await addCreative(db, team.creative, team.product.CHI, "Mapped later");
      await db.as(team.ads, (c) => c.query("select public.map_ad_to_creative($1, $2)", [unmatched[0].id, target.id]));
      const m = deriveMetrics(normaliseTotals((await rollup("creative", target.id))[0]));
      expect(m.spend).toBe(999);
      const dep = (await db.client.query("select start_date::text, match_source from public.deployments where creative_id = $1", [target.id])).rows[0];
      expect(dep).toEqual({ start_date: "2026-12-02", match_source: "import_mapping" });
    });

    it("account totals include unmatched ads; product totals never double count shared ads", async () => {
      const [all] = await rollup("all", undefined, "2026-12-01", "2026-12-02");
      expect(Number(all.spend)).toBeGreaterThanOrEqual(5999);
      // carousel: second creative of the SAME product on ad 8000000001
      const other = await addCreative(db, team.creative, team.product.GLO, "Carousel card 2");
      const ad = (await db.client.query("select id from public.ads where meta_ad_id = '8000000001'")).rows[0].id;
      await deploy(db, team.ads, other.id, ad, "2026-12-01");
      const products = await rollup("product", undefined, "2026-12-01", "2026-12-02");
      const glo = products.find((p) => p.group_key === team.product.GLO)!;
      expect(Number(glo.spend)).toBe(5000); // ad 8000000001 counted once for Glow
      const perCreative = deriveMetrics(normaliseTotals((await rollup("creative", other.id))[0]));
      expect(perCreative.spend).toBe(4000); // the shared ad is fully attributed to each of its creatives
    });

    it("missing metrics stay N/A (null) instead of becoming zero", async () => {
      const cr = await addCreative(db, team.creative, team.product.AOD, "Sparse data");
      const ad = await addAd(db, team.ads, { campaign: "7000002", adset: "7100002", name: `${cr.creative_code} sparse` });
      await deploy(db, team.ads, cr.id, ad, "2026-12-01");
      const metaAd = (await db.client.query("select meta_ad_id from public.ads where id = $1", [ad])).rows[0].meta_ad_id;
      await db.as(team.ads, (c) =>
        c.query("select public.upsert_performance_rows($1, 'csv_import')", [
          JSON.stringify([
            { report_date: "2026-12-01", meta_ad_id: metaAd, spend: 500, impressions: 20000 },
            { report_date: "2026-12-02", meta_ad_id: metaAd, spend: 500, impressions: 30000, link_clicks: 300 },
          ]),
        ]),
      );
      const m = deriveMetrics(normaliseTotals((await rollup("creative", cr.id))[0]));
      expect(m.purchases).toBeNull();
      expect(m.roas).toBeNull();
      expect(m.cpa).toBeNull();
      // CTR uses only the day that reported clicks: 300 / 30000
      expect(m.ctr).toBeCloseTo(1, 10);
      expect(m.cpc).toBeCloseTo(500 / 300, 10);
      expect(m.cpm).toBeCloseTo((1000 / 50000) * 1000, 10);
    });

    it("rejects negative values and duplicate daily keys at the database level", async () => {
      const ad = (await db.client.query("select id from public.ads where meta_ad_id = '8000000001'")).rows[0].id;
      await expect(
        db.as(team.ads, (c) => c.query("insert into public.daily_performance (report_date, ad_id, spend, impressions, source) values ('2026-12-01', $1, 1, 1, 'manual')", [ad])),
      ).rejects.toThrow(/daily_performance_unique/);
      await expect(
        db.as(team.ads, (c) => c.query("insert into public.daily_performance (report_date, ad_id, spend, impressions, source) values ('2026-12-09', $1, -1, 1, 'manual')", [ad])),
      ).rejects.toThrow(/check constraint/);
    });

    it("the Meta sync (service role) can write performance without a user", async () => {
      const r = await db.asService(async (c) =>
        (await c.query("select public.upsert_performance_rows($1, 'meta_api') r", [JSON.stringify([{ report_date: "2026-12-03", meta_ad_id: "8000000009", ad_name: "API ad", spend: 10, impressions: 100 }])])).rows[0].r,
      );
      expect(r.inserted).toBe(1);
    });
  });
});
