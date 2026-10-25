import { PUBLIC_API_OPENAPI } from "@/lib/public-api-openapi";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(PUBLIC_API_OPENAPI, {
    headers: {
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
