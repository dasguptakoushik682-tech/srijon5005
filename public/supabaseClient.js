// Safe Supabase browser bootstrapper (loads ONLY public URL + anon key from /api/public-config).
// Never contains hardcoded keys, passwords, or SUPABASE_SERVICE_ROLE_KEY.
let cachedClient = null;
let cachedConfig = null;
let lastInitError = null;
let initPromise = null;

async function loadSupabaseSdk() {
  const urls = [
    "https://esm.sh/@supabase/supabase-js@2",
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm"
  ];
  let lastErr = null;
  for (const url of urls) {
    try {
      const mod = await import(url);
      if (mod && typeof mod.createClient === "function") return mod;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Unable to load @supabase/supabase-js SDK in browser.");
}

export async function getPublicSupabaseConfig(force = false) {
  if (cachedConfig && !force) return cachedConfig;
  try {
    const res = await fetch("/api/public-config", {
      cache: "no-store",
      headers: { Accept: "application/json" }
    });
    if (!res.ok) {
      lastInitError = `/api/public-config returned HTTP ${res.status}`;
      return { supabaseConfigured: false, supabaseUrl: null, supabaseAnonKey: null, error: lastInitError };
    }
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("application/json")) {
      lastInitError = "/api/public-config did not return JSON.";
      return { supabaseConfigured: false, supabaseUrl: null, supabaseAnonKey: null, error: lastInitError };
    }
    const cfg = await res.json();
    const url = cfg?.supabaseUrl ? String(cfg.supabaseUrl).trim().replace(/\/+$/, "") : null;
    const key = cfg?.supabaseAnonKey ? String(cfg.supabaseAnonKey).trim() : null;
    if (!cfg?.supabaseConfigured || !url || !key) {
      const missing = Array.isArray(cfg?.missingEnv) && cfg.missingEnv.length
        ? ` Missing: ${cfg.missingEnv.join(", ")}.`
        : "";
      lastInitError = `Supabase public configuration is incomplete.${missing}`;
      return { supabaseConfigured: false, supabaseUrl: null, supabaseAnonKey: null, error: lastInitError };
    }
    cachedConfig = {
      supabaseConfigured: true,
      supabaseUrl: url,
      supabaseAnonKey: key,
      error: null
    };
    return cachedConfig;
  } catch (err) {
    lastInitError = err?.message || "Failed to reach /api/public-config.";
    return { supabaseConfigured: false, supabaseUrl: null, supabaseAnonKey: null, error: lastInitError };
  }
}

export async function getSupabaseClient() {
  if (cachedClient) return cachedClient;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const cfg = await getPublicSupabaseConfig();
      if (!cfg.supabaseConfigured || !cfg.supabaseUrl || !cfg.supabaseAnonKey) {
        return null;
      }
      const mod = await loadSupabaseSdk();
      cachedClient = mod.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: "guitarverse.supabase.auth"
        }
      });
      lastInitError = null;
      return cachedClient;
    } catch (err) {
      lastInitError = err?.message || "Failed to initialize Supabase Auth client.";
      cachedClient = null;
      return null;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

export function getLastSupabaseError() {
  return lastInitError;
}

export async function signInWithEmail(email, password) {
  const sb = await getSupabaseClient();
  if (!sb) {
    return { error: lastInitError || "Supabase Auth is not connected on this deployment." };
  }
  const { data, error } = await sb.auth.signInWithPassword({
    email: String(email || "").trim().toLowerCase(),
    password: String(password || "")
  });
  if (error) return { error: error.message };
  if (!data?.user || !data?.session) {
    return { error: "Sign-in did not return an active session." };
  }
  return { user: data.user, session: data.session };
}

export async function signUpStudent(email, password, fullName) {
  const sb = await getSupabaseClient();
  if (!sb) {
    return { error: lastInitError || "Supabase Auth is not connected on this deployment." };
  }
  const { data, error } = await sb.auth.signUp({
    email: String(email || "").trim().toLowerCase(),
    password: String(password || ""),
    options: { data: { display_name: String(fullName || "").trim() } }
  });
  if (error) return { error: error.message };
  return { user: data.user, session: data.session };
}

export async function sendPasswordReset(email, redirectPath = "/student/login") {
  const sb = await getSupabaseClient();
  if (!sb) {
    return { error: lastInitError || "Supabase Auth is not connected on this deployment." };
  }
  const safePath = String(redirectPath || "/student/login").startsWith("/")
    ? redirectPath
    : "/student/login";
  const { error } = await sb.auth.resetPasswordForEmail(
    String(email || "").trim().toLowerCase(),
    { redirectTo: `${window.location.origin}${safePath}` }
  );
  if (error) return { error: error.message };
  return { ok: true };
}

export async function changePasswordSupabase(newPassword) {
  const sb = await getSupabaseClient();
  if (!sb) {
    return { error: lastInitError || "Supabase Auth is not connected on this deployment." };
  }
  const { data, error } = await sb.auth.updateUser({ password: String(newPassword || "") });
  if (error) return { error: error.message };
  return { user: data.user, ok: true };
}

// Server-authoritative staff role & status verification.
// Checks `get_user_role` RPC (server-enforced via staff_accounts) AND reads the
// caller's own `staff_accounts` row for exact `status`, `full_name`, and `permissions`.
export async function fetchVerifiedStaffAccess(userId) {
  const sb = await getSupabaseClient();
  if (!sb || !userId) {
    return { allowed: false, role: "STUDENT", status: null, error: "Not authenticated." };
  }

  let rpcRole = null;
  let rpcError = null;
  try {
    const { data, error } = await sb.rpc("get_user_role", { p_user_id: userId });
    if (error) rpcError = error;
    else if (data) rpcRole = String(data).toUpperCase();
  } catch (err) {
    rpcError = err;
  }

  let staffRow = null;
  let staffError = null;
  try {
    const { data, error } = await sb
      .from("staff_accounts")
      .select("user_id, full_name, email, role, status, permissions")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) staffError = error;
    else staffRow = data;
  } catch (err) {
    staffError = err;
  }

  // If staff_accounts row exists and is NOT ACTIVE, strictly deny even if anything else mismatched
  if (staffRow && String(staffRow.status || "").toUpperCase() !== "ACTIVE") {
    return {
      allowed: false,
      role: "STUDENT",
      status: String(staffRow.status || "INACTIVE").toUpperCase(),
      error: `Staff account status is ${staffRow.status}. Access requires ACTIVE status.`
    };
  }

  const authoritativeRole = rpcRole || (staffRow?.status === "ACTIVE" ? String(staffRow.role || "").toUpperCase() : null);

  if (["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(authoritativeRole)) {
    // If staffRow was returned, confirm its role agrees or prefer the stricter RPC role
    const finalRole = staffRow?.status === "ACTIVE" && rpcRole
      ? rpcRole
      : authoritativeRole;
    return {
      allowed: true,
      role: finalRole,
      status: staffRow?.status ? String(staffRow.status).toUpperCase() : "ACTIVE",
      fullName: staffRow?.full_name || null,
      email: staffRow?.email || null,
      permissions: Array.isArray(staffRow?.permissions) ? staffRow.permissions : [],
      source: rpcRole ? "rpc+staff_accounts" : "staff_accounts"
    };
  }

  if (rpcError && staffError) {
    return {
      allowed: false,
      role: "STUDENT",
      status: null,
      error: `Role verification failed (${rpcError.message || staffError.message}). Ensure supabase/schema.sql has been applied.`
    };
  }

  return {
    allowed: false,
    role: authoritativeRole || "STUDENT",
    status: staffRow?.status || null,
    error: "Access denied: this account does not hold an active SUPER_ADMIN, ADMIN, or TEACHER role."
  };
}

// Preserved simple helper for backwards compatibility
export async function fetchVerifiedUserRole(userId) {
  const access = await fetchVerifiedStaffAccess(userId);
  return access.role || "STUDENT";
}

export async function restoreVerifiedSession() {
  const sb = await getSupabaseClient();
  if (!sb) {
    return { connected: false, authenticated: false, error: lastInitError };
  }
  try {
    const { data: sessData, error: sessErr } = await sb.auth.getSession();
    if (sessErr || !sessData?.session) {
      return { connected: true, authenticated: false, error: sessErr?.message || null };
    }
    // Validate JWT against the live Supabase Auth server (never trust cached localStorage alone)
    const { data: userData, error: userErr } = await sb.auth.getUser();
    if (userErr || !userData?.user) {
      return { connected: true, authenticated: false, error: userErr?.message || null };
    }
    const staffAccess = await fetchVerifiedStaffAccess(userData.user.id);
    return {
      connected: true,
      authenticated: true,
      user: userData.user,
      session: sessData.session,
      staffAccess
    };
  } catch (err) {
    return { connected: true, authenticated: false, error: err?.message || "Session check failed." };
  }
}

export async function onAuthStateChange(callback) {
  const sb = await getSupabaseClient();
  if (!sb || typeof callback !== "function") return null;
  const { data } = sb.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return data?.subscription || null;
}

export async function getAccessToken() {
  const sb = await getSupabaseClient();
  if (!sb) return null;
  try {
    const { data, error } = await sb.auth.getSession();
    if (error || !data?.session?.access_token) return null;
    return data.session.access_token;
  } catch {
    return null;
  }
}

export async function signOutSupabase() {
  const sb = await getSupabaseClient();
  if (sb) await sb.auth.signOut();
}
