import { GET as snapshot } from '../route';
export async function GET(request: Request) {
  const response = await snapshot(request);
  if (!response.ok) return response;
  const report = await response.text();
  return new Response(report, { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="growth-os-research-report.json"', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}
