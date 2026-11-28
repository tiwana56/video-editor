// ProCut — Cloudflare image proxy WITH shared-secret auth (DRAFT — Phase 2 prep)
//
// *** PREP ONLY — YE FILE ABHI DEPLOY NAHI HUI. ***
// Current Worker (cf-worker.js, Build 143 jaisa) se farq — SIRF ye 3 cheezein
// badli hain, baqi sab byte-jaisa waisa hi hai:
//   1. Upar EXPECTED_AUTH constant add hua (placeholder — neeche dekhein).
//   2. Har request se pehle auth check: POST mein JSON body field `auth`,
//      GET mein query param `?auth=` — ghalat/missing ho to 401, AI call
//      hoti hi nahi (neuron spend zero).
//   3. 401 reply: {ok:false, error:"unauthorized"} — app is ko "Worker key
//      ghalat hai" ke tor par dikhaye ga (Phase 2 app side).
//
// ⚠️⚠️⚠️ DEPLOY SE PEHLE LAZMI — PLACEHOLDER BADALNA HAI ⚠️⚠️⚠️
//   Neeche wali line mein "REPLACE_WITH_APP_CF_WORKER_AUTH" ki jagah ASAL
//   secret likhna hai. Wo asal secret app ke constant `CF_WORKER_AUTH` ke
//   BARABAR hona chahiye (Phase 1, item F — Build 145 mein app mein aaye ga).
//   Placeholder wali file deploy ki to IMAGE GENERATION DONO PHONES PAR
//   BAND HO JAYE GI (har request 401). Is liye deploy se pehle Muse se
//   reconcile karwayein: app constant == is file ki value.
//   Secret ki value kabhi chat / repo / screenshot mein nahi aani chahiye —
//   Saif khud dashboard mein paste karein ge, ya Muse ko secure tareeqe se
//   dein ge. (Behtar tareeqa — Phase 2 mein Workers Secret variable mein
//   rakhna — is draft mein task ke mutabiq code mein placeholder hai.)
//
// *** BUILD 172 — STEPS/GUIDANCE VERSION (deploy-ready, Saif ke deploy steps CHANGES172.md mein) ***
// Base: phase2-prep/cf-worker-with-auth.js (EXPECTED_AUTH placeholder + seed logic
// byte-jaisa waisa hi — SIRF ye cheezein badli hain:
//   1. POST body (aur GET query) se `steps` / `guidance` parhe jate hain.
//   2. klein-4b (refUrl ho to): multipart mein `guidance` tabhi append hota hai jab
//      value ho (1-20 number); `steps` klein ko KABHI NAHI bheja jata (fixed 4,
//      cannot be adjusted — Cloudflare changelog 15 Jan 2026).
//   3. schnell (refUrl na ho to): JSON body mein `steps` tabhi bheja jata hai jab
//      integer 1-8 ho; `guidance` schnell ko KABHI NAHI bheja jata.
//   4. Purana Worker (cf-worker-with-auth.js jaisa) `steps`/`guidance` fields ko
//      ignore karta hai — app Build 172 deploy se pehle bhi kuch tootega nahi;
//      Cloudflare par steps/guidance ka asar sirf is file ke deploy ke baad hoga.
//      Pollinations guidance foran kaam karega (wo direct API hai, Worker nahi).
// CONFLICT NOTE: is file mein neeche schnell branch par purana comment hai
// ("live test: API rejects seed/steps fields") — ye Cloudflare ke official model
// page (flux-1-schnell: Parameters mein prompt + steps, default 4, max 8) se
// takrata hai. Agar deploy ke baad schnell 400 de to schnell branch se steps
// hatana aik line ka kaam hai (neeche `steps` wali line delete karein).
// Neuron cost: schnell 8 steps ~96 neurons/image vs 57.6 at 4 steps (1024x1024).
//
// DEPLOY (phone, dashboard) — Phase 2 build mein hoga:
//   1. dash.cloudflare.com → Workers & Pages → Worker "procut-cf-images"
//      (ToolNest account, saiftiwana56) → Edit code → ye POORI file paste
//      karein → Deploy.
//   2. DOOSRA image Worker (roznamaads account) par BHI yehi file, USI
//      secret value ke sath paste karein → Deploy. Dono Workers par aik hi
//      secret hona lazmi hai, warna aik account ka Worker 401 de ga.
//   3. Deploy ke baad app se aik test image banayein — dono Workers se.
//      401 aaye to secret match nahi — app constant aur Worker value
//      dobara compare karein, dobara paste karein.
//
// FLOW (baqi sab current Worker jaisa): ProCut POST {prompt, refUrl, seed, steps, guidance, auth}
//   ya GET ?prompt=...&refUrl=...&seed=...&steps=...&guidance=...&auth=...
//   App steps/guidance sirf tab bhejti hai jab set hon (khaali = key hi nahi aati);
//   Worker yahan phir bhi range check karta hai (defense in depth).
//   - refUrl ho to model = flux-2-klein-4b (reference image = image 0, 1280x720)
//   - refUrl na ho to model = flux-1-schnell (scenery, sasta — default size)
// Reply JSON: {ok:true, image:"<base64>", mime:"image/jpeg", model:"..."}
//   ya {ok:false, error:"..."} — ProCut error dikhata hai / agle Worker par jata hai.
//
// NOTE — GET ?auth= ke baare mein: secret URL mein aata hai, jo logs mein
//   aa sakta hai. Ye sirf is liye rakha hai ke app ka current GET rasta
//   (no-preflight) chal sake. Phase 2 mein app ko POST-only karna behtar
//   hai — phir is file se GET branch hata di jaye gi. Agar Phase 1 item F
//   app ko pehle hi POST-only kar de to deploy ke waqt GET branch hata dein.
export default {
  async fetch(request, env, ctx) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };
    const json = (obj) =>
      new Response(JSON.stringify(obj), {
        headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    // --- Shared-secret check (NEW — audit #5) ---
    // MUST equal the app's CF_WORKER_AUTH constant (Phase 1, Build 145).
    // ⚠️ Deploy se pehle is placeholder ko asal secret se badlein.
    const EXPECTED_AUTH = "REPLACE_WITH_APP_CF_WORKER_AUTH";
    let providedAuth = "";
    let body = null;
    try {
      if (request.method === "GET") {
        providedAuth = new URL(request.url).searchParams.get("auth") || "";
      } else if (request.method === "POST") {
        body = await request.json();
        providedAuth = String((body && body.auth) || "");
      }
    } catch (e) {
      return json({ ok: false, error: "bad request" });
    }
    if (providedAuth !== EXPECTED_AUTH) {
      return json({ ok: false, error: "unauthorized" });
    }
    // --- auth check khatam — neeche sab current Worker jaisa hai ---

    try {
      let prompt = "", refUrl = "", seed = null, steps = null, guidance = null;
      if (request.method === "GET") {
        const u = new URL(request.url);
        prompt = u.searchParams.get("prompt") || "";
        refUrl = u.searchParams.get("refUrl") || "";
        const s = u.searchParams.get("seed");
        if (s != null) seed = parseInt(s);
        const st = u.searchParams.get("steps");
        if (st != null) steps = parseInt(st, 10);
        const gd = u.searchParams.get("guidance");
        if (gd != null) guidance = parseFloat(gd);
        if (!prompt) return json({ ok: false, error: "POST only — ya GET ?prompt=... use karein" });
      } else if (request.method === "POST") {
        prompt = String(body.prompt || "");
        refUrl = body.refUrl || "";
        seed = body.seed != null ? parseInt(body.seed) : null;
        steps = body.steps != null ? parseInt(body.steps, 10) : null;
        guidance = body.guidance != null ? parseFloat(body.guidance) : null;
      } else {
        return json({ ok: false, error: "POST only — ya GET ?prompt=... use karein" });
      }
      prompt = prompt.slice(0, 2000);
      if (!prompt) throw new Error("prompt missing");
      if (seed == null || isNaN(seed)) seed = Math.floor(Math.random() * 1000000);
      // Build 172 allowlist: steps sirf schnell ke liye, 1-8 integer; guidance
      // sirf klein-4b ke liye, 1-20 number. Range se bahar ho to ignore (default).
      if (steps == null || isNaN(steps) || steps < 1 || steps > 8 || Math.floor(steps) !== steps) steps = null;
      if (guidance == null || isNaN(guidance) || guidance < 1 || guidance > 20) guidance = null;
      const hasRef = !!refUrl;
      const model = hasRef
        ? "@cf/black-forest-labs/flux-2-klein-4b"
        : "@cf/black-forest-labs/flux-1-schnell";
      const url =
        "https://api.cloudflare.com/client/v4/accounts/" +
        env.CF_ACCOUNT_ID +
        "/ai/run/" +
        model;
      let res;
      if (hasRef) {
        // klein-4b: multipart form, input images must be < 512x512 (portraits are 500px).
        const form = new FormData();
        let p = prompt;
        if (!/image 0|reference image/i.test(p))
          p +=
            " Use image 0 as the reference — the same person with the same face, same hairstyle and same features.";
        form.append("prompt", p);
        form.append("width", "1280");
        form.append("height", "720");
        form.append("seed", String(seed));
        // Build 172: klein-4b guidance leta hai (optional float); steps FIXED 4 hai —
        // is liye steps yahan kabhi append nahi hota.
        if (guidance != null) form.append("guidance", String(guidance));
        const r = await fetch(refUrl, { cf: { cacheTtl: 3600 } });
        if (!r.ok) throw new Error("ref fetch failed: HTTP " + r.status);
        form.append("input_image_0", await r.blob(), "ref.jpg");
        res = await fetch(url, {
          method: "POST",
          headers: { Authorization: "Bearer " + env.CF_API_TOKEN },
          body: form,
        });
      } else {
        // schnell: JSON body — prompt + steps (sirf jab 1-8 ho).
        // CONFLICT NOTE: purana comment tha "live test: API rejects seed/steps
        // fields" — ye official model page (steps: integer, default 4, max 8) se
        // takrata hai. Agar deploy ke baad schnell 400 de to neeche `steps`
        // wali line hata dein — aik line ka kaam hai. guidance schnell ko
        // kabhi nahi bheja jata (koi evidence nahi ke schnell guidance leta ho).
        const schnellBody = { prompt };
        if (steps != null) schnellBody.steps = steps;
        res = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.CF_API_TOKEN,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(schnellBody),
        });
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        const msg =
          (data.errors && data.errors[0] && data.errors[0].message) ||
          data.message ||
          "HTTP " + res.status;
        return json({ ok: false, error: String(msg).slice(0, 300) });
      }
      const b64 = data.result && data.result.image;
      if (!b64) throw new Error("no image in reply");
      return json({ ok: true, image: b64, mime: "image/jpeg", model });
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e).slice(0, 300) });
    }
  },
};
