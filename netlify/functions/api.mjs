import { getStore } from "@netlify/blobs";

const J = (d, s = 200, c = "no-store") =>
  Response.json(d, { status: s, headers: { "cache-control": c } });

export default async (req) => {
  const u = new URL(req.url);
  const path = u.pathname.replace(/^\/api\//, "");

  // Pozycje pojazdów na żywo (type 1 = autobusy, 2 = tramwaje)
  if (path === "vehicles") {
    const key = process.env.WARSAW_API_KEY;
    if (!key) return J({ error: "Brak WARSAW_API_KEY" }, 500);
    const out = [];
    await Promise.all([1, 2].map(async (k) => {
      try {
        const r = await fetch(
          `https://api.um.warszawa.pl/api/action/busestrams_get/?resource_id=f2e5503e-927d-4ad3-9500-4ab9e55deb59&apikey=${key}&type=${k}`
        );
        const j = await r.json();
        if (Array.isArray(j.result))
          j.result.forEach((v) =>
            out.push({ l: String(v.Lines), n: String(v.VehicleNumber), b: v.Brigade, x: v.Lon, y: v.Lat, t: v.Time, k })
          );
      } catch {}
    }));
    return J(out, 200, "public, max-age=5");
  }

  // Synchronizacja ustawień po tajnym kodzie
  if (path === "sync") {
    const id = u.searchParams.get("id") || "";
    if (!/^[\w-]{16,64}$/.test(id)) return J({ error: "zły kod" }, 400);
    const store = getStore("sync");
    if (req.method === "PUT") {
      const body = await req.text();
      if (body.length > 300000) return J({ error: "za duże" }, 413);
      await store.set(id, body);
      return J({ ok: true });
    }
    return J((await store.get(id, { type: "json" })) || {});
  }

  return J({ error: "nie znaleziono" }, 404);
};

export const config = { path: "/api/*" };
