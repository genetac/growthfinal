import { NextRequest, NextResponse } from "next/server";
import { unsubscribe } from "@/lib/marketing-email";

export const dynamic = "force-dynamic";

/**
 * Unsubscribe from marketing e-mail, no login needed. GET shows a page with one button, so a link scanner that opens
 * the URL changes nothing; POST does it (mail apps that support RFC 8058 one-click send POST directly).
 */
const page = (title: string, body: string, status = 200) =>
  new NextResponse(`<!doctype html><html lang="lt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family:Arial,sans-serif;max-width:520px;margin:48px auto;padding:0 16px;color:#241a13"><h1 style="font-size:22px">${title}</h1>${body}</body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
const tokenOk = (t: string) => /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t) && t.length <= 600;

export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") || "";
  if (!tokenOk(t)) return page("Nuoroda netinkama", "<p>Ši atsisakymo nuoroda neveikia. Atsakykite į laišką ir mes jus išbrauksime rankiniu būdu.</p>", 400);
  return page("Atsisakyti naujienlaiškių", `<p>Paspauskite mygtuką ir daugiau nebegausite mūsų naujienų el. paštu. Užsakymų laiškai ir toliau ateis.</p><form method="post" action="/api/unsubscribe?t=${encodeURIComponent(t)}"><button type="submit" style="padding:10px 18px">Atsisakyti</button></form>`);
}

export async function POST(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") || "";
  if (!tokenOk(t)) return page("Nuoroda netinkama", "<p>Ši atsisakymo nuoroda neveikia.</p>", 400);
  const r = await unsubscribe(t).catch(() => ({ ok: false }));
  if (!r.ok) return page("Nuoroda netinkama", "<p>Ši atsisakymo nuoroda neveikia. Atsakykite į laišką ir mes jus išbrauksime rankiniu būdu.</p>", 400);
  return page("Atsisakyta", "<p>Daugiau nebegausite mūsų naujienų el. paštu. Jei apsigalvosite, sutikimą galite vėl duoti savo paskyroje.</p>");
}
