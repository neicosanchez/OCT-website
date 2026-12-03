import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

if (Boolean(supabaseUrl) !== Boolean(supabasePublishableKey)) {
    throw new Error("Set both VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.");
}

if (supabaseUrl) {
    const parsedUrl = new URL(supabaseUrl);
    if (parsedUrl.pathname !== "" && parsedUrl.pathname !== "/") {
        throw new Error("VITE_SUPABASE_URL must be the project URL without /rest/v1/.");
    }
}

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
export const supabase = isSupabaseConfigured
    ? createClient(supabaseUrl, supabasePublishableKey, {
        auth: {
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true
        }
    })
    : null;

export async function checkSupabaseSetup() {
    if (!supabase) {
        return {
            ready: false,
            message: "Supabase is not configured. Copy .env.example to .env.local and set both values."
        };
    }

    const { data, error } = await supabase.rpc("etala_health_check");
    if (error || data !== "ready") {
        return {
            ready: false,
            message: "Supabase is reachable, but its schema is not ready. Run supabase-schema.sql in the SQL Editor."
        };
    }

    return {
        ready: true,
        message: "Supabase schema is ready. Sign-in and live class data are available."
    };
}
