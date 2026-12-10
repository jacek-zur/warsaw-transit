// Pobiera GTFS ZTM i buduje public/data/lines.json: { "523": [ [[lat,lon],...], ... ] }
import { execSync } from "node:child_process";
import fs from "node:fs";
import rl from "node:readline";

const D = "/tmp/gtfs", OUT = "public/data";
const parse = (l) => {
  const o = []; let c = "", q = false;
  for (const ch of l) {
    if (ch === '"') q = !q;
    else if (ch === "," && !q) { o.push(c); c = ""; }
    else c += ch;
  }
  o.push(c); return o;
};
async function* rows(f) {
  let h;
  for await (const l of rl.createInterface({ input: fs.createReadStream(`${D}/${f}`) })) {
    const c = parse(l);
    if (!h) { h = c.map((x) => x.replace(/^\uFEFF/, "")); continue; }
    yield Object.fromEntries(h.map((k, i) => [k, c[i]]));
  }
}

fs.mkdirSync(D, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
try {
  execSync(`curl -sfL -o ${D}/g.zip https://gtfs.ztm.waw.pl/last && unzip -oq ${D}/g.zip -d ${D}`);
  const name = {};
  for await (const r of rows("routes.txt")) name[r.route_id] = r.route_short_name;

  // dla każdej linii i kierunku wybieramy najczęstszy wariant trasy
  const cnt = {};
  for await (const t of rows("trips.txt")) {
    const k = `${t.route_id}|${t.direction_id}|${t.shape_id}`;
    cnt[k] = (cnt[k] || 0) + 1;
  }
  const best = {};
  for (const [k, n] of Object.entries(cnt)) {
    const [r, d, s] = k.split("|"), g = r + "|" + d;
    if (!best[g] || n > best[g].n) best[g] = { n, s, r };
  }
  const want = new Set(Object.values(best).map((b) => b.s)), pts = {};
  for await (const p of rows("shapes.txt"))
    if (want.has(p.shape_id))
      (pts[p.shape_id] ??= []).push([+p.shape_pt_sequence, +(+p.shape_pt_lat).toFixed(4), +(+p.shape_pt_lon).toFixed(4)]);

  const out = {};
  for (const b of Object.values(best)) {
    const line = (pts[b.s] || []).sort((x, y) => x[0] - y[0]).map((p) => [p[1], p[2]]);
    if (line.length) (out[name[b.r]] ??= []).push(line);
  }
  fs.writeFileSync(`${OUT}/lines.json`, JSON.stringify(out));
  console.log("GTFS ok, linii:", Object.keys(out).length);
} catch (e) {
  console.warn("GTFS pominięty:", e.message);
  if (!fs.existsSync(`${OUT}/lines.json`)) fs.writeFileSync(`${OUT}/lines.json`, "{}");
}
