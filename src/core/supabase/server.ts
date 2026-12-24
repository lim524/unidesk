import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";

export function getSupabaseServerConfig() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/rest\/v1\/?$/, "");
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ""
  ).trim();
  return { url, anonKey, configured: Boolean(url && anonKey) };
}

/** Creates a service-role admin Supabase client (server-only, for /admin approval & payment webhooks). */
export function createSupabaseAdminServerClient(): SupabaseClient | null {
  const { url } = getSupabaseServerConfig();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Creates an anonymous server-side Supabase client (for device-token SECURITY DEFINER RPCs). */
export function createSupabaseAnonServerClient(): SupabaseClient | null {
  const { url, anonKey, configured } = getSupabaseServerConfig();
  if (!configured) return null;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Creates a user-authenticated server-side Supabase client from the request's Bearer JWT. */
export function createSupabaseUserServerClient(req: NextRequest): SupabaseClient | null {
  const { url, anonKey, configured } = getSupabaseServerConfig();
  if (!configured) return null;
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
