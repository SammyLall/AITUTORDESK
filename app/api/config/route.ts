export const dynamic = "force-dynamic";
/** Public settings the static pages need to start Supabase in the browser. */
export function GET() {
  return Response.json({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim() });
}
