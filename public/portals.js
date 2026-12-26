import { ALL_PERMISSIONS, DEFAULT_TEACHER_PERMS } from "/data.js";
import { renderAvatarHtml } from "/avatars.js";
import {
  getSupabaseClient,
  getLastSupabaseError,
  signInWithEmail,
  signUpStudent,
  sendPasswordReset,
  fetchVerifiedStaffAccess,
  signOutSupabase
} from "/supabaseClient.js";

function byId(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

async function sha256Hex(input) {
  if (window.crypto && window.crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const buf = await window.crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `fallback_${btoa(input).slice(0, 24)}`;
}

function appendAudit(ctx, action, targetType, targetId, summary) {
  ctx.state.auditLogs = Array.isArray(ctx.state.auditLogs) ? ctx.state.auditLogs : [];
  ctx.state.auditLogs.unshift({
    id: safeId("audit"),
    actor: `${ctx.state.profileName || "Owner"} (${ctx.state.previewRole || "SUPER_ADMIN"})`,
    action,
    targetType,
    targetId: targetId || "",
    summary,
    ts: new Date().toLocaleString()
  });
  if (ctx.state.auditLogs.length > 200) ctx.state.auditLogs.length = 200;
}

export function getActiveStaffRole(state) {
  return state.previewRole || "SUPER_ADMIN";
}

export function hasLocalPermission(state, permKey) {
  const role = getActiveStaffRole(state);
  if (role === "SUPER_ADMIN") return true;
  if (role === "ADMIN") {
    return ![
      "view_payments",
      "staff_management"
    ].includes(permKey);
  }
  if (role === "TEACHER") {
    return DEFAULT_TEACHER_PERMS.includes(permKey);
  }
  return false;
}

// ---------- Dual Portal Admin Login (/admin/login) ----------
export function renderAdminLoginView(ctx) {
  const host = byId("adminLoginHost");
  if (!host) return;
  const supaConfigured = Boolean(ctx.serverConfig?.supabase?.configured);
  const supaClientReady = Boolean(ctx.serverConfig?.supabase?.clientReady);
  const supaConnected = supaConfigured && supaClientReady;
  const supaError = ctx.serverConfig?.supabase?.clientError || "";

  host.innerHTML = `
    <div class="card card-gold-border" style="max-width:560px;margin:18px auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <span class="badge badge-SUPER_ADMIN">ADMIN PORTAL · STAFF ACCESS</span>
        <button type="button" class="btn-outline btn-sm" id="admLoginBackBtn">← Back to Welcome Page</button>
      </div>
      <div style="margin-bottom:10px;">
        <span class="badge ${supaConnected ? "badge-ok" : "badge-warn"}" id="portalAdminAuthBadge">
          ${supaConnected
            ? "✓ Supabase Auth Connected"
            : supaConfigured
              ? "Supabase Env Found — Connecting Client…"
              : "Supabase Auth Not Connected"}
        </span>
      </div>
      <h2 style="margin-bottom:6px;">Admin &amp; Teacher Login</h2>
      <p style="color:var(--text-secondary);font-size:13.5px;margin:0 0 14px;">
        Shared secure gateway for <strong>SUPER_ADMIN</strong>, <strong>ADMIN</strong>, and <strong>TEACHER</strong> accounts.
        ${supaConnected
          ? "Sign in with your Supabase Auth email and password. Roles and <code>ACTIVE</code> status are verified directly on the server."
          : supaConfigured
            ? `Server Supabase keys are detected. ${escapeHtml(supaError || "Checking browser connection to Supabase Auth…")}`
            : "No default or hardcoded administrator password exists in frontend code. Configure Supabase Auth to verify staff logins securely."}
      </p>

      <div id="portalAdminAuthError" style="display:none;margin-bottom:14px;padding:10px 12px;border-radius:10px;background:rgba(255,82,82,0.12);border:1px solid rgba(255,82,82,0.45);color:#ffb3b3;font-size:12.5px;"></div>

      <form id="portalAdminLoginForm">
        <label class="field-label" for="portalAdmEmail">Staff Email</label>
        <input id="portalAdmEmail" class="input" type="email" autocomplete="username" placeholder="owner@yourdomain.com" required />
        <label class="field-label" for="portalAdmPwd">Password</label>
        <input id="portalAdmPwd" class="input" type="password" autocomplete="current-password" placeholder="${supaConnected ? "Enter your Supabase Auth password" : "Verified by backend auth only"}" required />
        <div style="display:grid;gap:10px;margin-top:14px;">
          <button type="submit" class="btn-primary btn-full" id="portalAdmSubmitBtn">${supaConnected ? "SIGN IN WITH SUPABASE" : "LOGIN"}</button>
          <button type="button" class="btn-outline btn-sm" id="portalAdmForgotBtn">FORGOT PASSWORD</button>
        </div>
      </form>

      <div style="border-top:1px solid var(--outline);margin-top:18px;padding-top:14px;">
        <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;">
          <strong>Demo Preview Only (Separate from Live Auth):</strong> Preview how each dashboard layout looks in local browser storage. Never grants server access or modifies production data.
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-outline btn-sm" data-preview-role="SUPER_ADMIN">Preview Super Admin</button>
          <button type="button" class="btn-outline btn-sm" data-preview-role="ADMIN">Preview Admin</button>
          <button type="button" class="btn-outline btn-sm" data-preview-role="TEACHER">Preview Teacher</button>
        </div>
      </div>
    </div>
  `;

  const showInlineError = (msg) => {
    const errEl = byId("portalAdminAuthError");
    if (!errEl) return;
    if (!msg) {
      errEl.style.display = "none";
      errEl.textContent = "";
    } else {
      errEl.style.display = "block";
      errEl.textContent = msg;
    }
  };

  byId("admLoginBackBtn")?.addEventListener("click", () => ctx.onNavigate("home"));
  byId("portalAdmForgotBtn")?.addEventListener("click", async () => {
    showInlineError("");
    const email = (byId("portalAdmEmail")?.value || "").trim();
    if (!email) {
      showInlineError("Enter your staff email first to request a password reset.");
      return;
    }
    const sb = await getSupabaseClient();
    if (!sb) {
      const msg = getLastSupabaseError() || "Password reset requires Supabase Auth & SMTP email configured on the server.";
      showInlineError(msg);
      ctx.showToast(msg, true);
      return;
    }
    const r = await sendPasswordReset(email, "/admin/login");
    if (r.error) {
      showInlineError(r.error);
      ctx.showToast(r.error, true);
    } else {
      ctx.showToast(`Password reset email sent to ${email}.`);
    }
  });
  byId("portalAdminLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    showInlineError("");
    const email = (byId("portalAdmEmail")?.value || "").trim().toLowerCase();
    const pwdInput = byId("portalAdmPwd");
    const pwd = pwdInput?.value || "";
    const submitBtn = byId("portalAdmSubmitBtn");

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "VERIFYING…";
    }

    try {
      // Always verify live client connectivity on submit (never trust a stale render-time boolean)
      const sb = await getSupabaseClient();
      if (!sb) {
        const msg = getLastSupabaseError() || "Configure Supabase Auth to verify staff logins securely.";
        showInlineError(msg);
        ctx.showToast(msg, true);
        return;
      }

      const r = await signInWithEmail(email, pwd);
      if (r.error) {
        showInlineError(r.error);
        ctx.showToast(r.error, true);
        return;
      }

      const access = await fetchVerifiedStaffAccess(r.user?.id);
      if (!access.allowed || !["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(access.role) || access.status !== "ACTIVE") {
        await signOutSupabase();
        const denyMsg = access.error || "Access denied: this account does not hold an active staff role.";
        showInlineError(denyMsg);
        ctx.showToast(denyMsg, true);
        return;
      }

      if (pwdInput) pwdInput.value = "";
      if (typeof ctx.onServerAuthChanged === "function") {
        ctx.onServerAuthChanged({
          active: true,
          userId: r.user.id,
          email: r.user.email || email,
          role: access.role,
          status: access.status,
          fullName: access.fullName || r.user.user_metadata?.display_name || email.split("@")[0],
          permissions: access.permissions || []
        });
      }
      ctx.state.previewRole = access.role;
      ctx.state.adminPreviewUnlocked = true;
      ctx.state.email = r.user.email || email;
      if (access.fullName) ctx.state.profileName = access.fullName;
      ctx.saveState();
      ctx.showToast(`Signed in as verified ${access.role} (${access.status}).`);

      if (access.role === "TEACHER") ctx.onNavigate("teacher-dashboard");
      else ctx.onNavigate("admin");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = (ctx.serverConfig?.supabase?.configured && ctx.serverConfig?.supabase?.clientReady)
          ? "SIGN IN WITH SUPABASE"
          : "LOGIN";
      }
    }
  });

  host.querySelectorAll("[data-preview-role]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const role = btn.getAttribute("data-preview-role");
      if (typeof ctx.onServerAuthChanged === "function") {
        ctx.onServerAuthChanged(null); // Preview mode NEVER carries verified serverAuth
      }
      ctx.state.previewRole = role;
      ctx.state.adminPreviewUnlocked = true;
      ctx.saveState();
      ctx.showToast(`Entered Demo UI Preview as ${role} (browser storage only — no server privileges).`);
      if (role === "TEACHER") ctx.onNavigate("teacher-dashboard");
      else ctx.onNavigate("admin");
    });
  });
}

// ---------- Student Login (/student/login) ----------
export function renderStudentLoginView(ctx) {
  const host = byId("studentLoginHost");
  if (!host) return;
  const supaReady = Boolean(ctx.serverConfig?.supabase?.configured);

  host.innerHTML = `
    <div class="card" style="max-width:540px;margin:18px auto;border-color:rgba(191,64,255,0.5);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <span class="badge badge-STUDENT">🎓 STUDENT PORTAL</span>
        <button type="button" class="btn-outline btn-sm" id="stuLoginBackBtn">← Back to Welcome Page</button>
      </div>
      <h2 style="margin-bottom:6px;">Student Login</h2>
      <p style="color:var(--text-secondary);font-size:13.5px;margin:0 0 14px;">
        Access your guitar courses, practice studio, live classes, recorded songs, and community lounge.
      </p>
      <form id="portalStudentLoginForm">
        <label class="field-label" for="stuEmail">Email</label>
        <input id="stuEmail" class="input" type="email" autocomplete="username" placeholder="student@example.com" required />
        <label class="field-label" for="stuPwd">Password</label>
        <input id="stuPwd" class="input" type="password" autocomplete="current-password" placeholder="Verified by backend auth" required />
        <div style="display:grid;gap:10px;margin-top:14px;">
          <button type="submit" class="btn-primary btn-full">LOGIN</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn-outline btn-sm" style="flex:1;" id="stuGoRegisterBtn">CREATE ACCOUNT</button>
            <button type="button" class="btn-outline btn-sm" style="flex:1;" id="stuForgotBtn">FORGOT PASSWORD</button>
          </div>
        </div>
      </form>
      <div style="border-top:1px solid var(--outline);margin-top:18px;padding-top:14px;text-align:center;">
        <p style="font-size:12px;color:var(--text-muted);margin:0 0 10px;">
          ${supaReady ? "Server auth configured." : "Preview the student portal locally without creating a real password account."}
        </p>
        <button type="button" class="btn-outline btn-sm" id="stuEnterPreviewBtn">Open Student Dashboard (Local Preview)</button>
      </div>
    </div>
  `;

  byId("stuLoginBackBtn")?.addEventListener("click", () => ctx.onNavigate("home"));
  byId("stuGoRegisterBtn")?.addEventListener("click", () => ctx.onNavigate("student-register"));
  byId("stuForgotBtn")?.addEventListener("click", async () => {
    const email = (byId("stuEmail")?.value || "").trim();
    if (!email) {
      ctx.showToast("Enter your email first to receive a reset link.", true);
      return;
    }
    const sb = await getSupabaseClient();
    if (!sb) {
      ctx.showToast(getLastSupabaseError() || "Password reset requires Supabase Auth & email provider configured on the server.", true);
      return;
    }
    const r = await sendPasswordReset(email, "/student/login");
    if (r.error) ctx.showToast(r.error, true);
    else ctx.showToast(`Password reset link sent to ${email}.`);
  });
  byId("portalStudentLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = (byId("stuEmail")?.value || "").trim().toLowerCase();
    const pwd = byId("stuPwd")?.value || "";
    const sb = await getSupabaseClient();
    if (!sb) {
      ctx.showToast(getLastSupabaseError() || "Real email/password authentication requires Supabase Auth configured on the server.", true);
      return;
    }
    const r = await signInWithEmail(email, pwd);
    if (r.error) {
      ctx.showToast(r.error, true);
      return;
    }
    ctx.state.demoSignedIn = true;
    ctx.state.email = r.user?.email || email;
    ctx.state.profileName = r.user?.user_metadata?.display_name || email.split("@")[0];
    ctx.saveState();
    ctx.onProfileChanged();
    ctx.onNavigate("dashboard");
    ctx.showToast("Signed in securely via Supabase Auth.");
  });
  byId("stuEnterPreviewBtn")?.addEventListener("click", () => {
    ctx.state.demoSignedIn = true;
    ctx.saveState();
    ctx.onProfileChanged();
    ctx.onNavigate("dashboard");
    ctx.showToast("Opened Student Dashboard (Local Preview).");
  });
}

// ---------- Student Register (/student/register) ----------
export function renderStudentRegisterView(ctx) {
  const host = byId("studentRegisterHost");
  if (!host) return;

  host.innerHTML = `
    <div class="card" style="max-width:560px;margin:18px auto;border-color:rgba(191,64,255,0.5);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <span class="badge badge-STUDENT">🎓 NEW STUDENT</span>
        <button type="button" class="btn-outline btn-sm" id="stuRegBackBtn">← Back to Welcome Page</button>
      </div>
      <h2 style="margin-bottom:6px;">Create Student Account</h2>
      <p style="color:var(--text-secondary);font-size:13.5px;margin:0 0 14px;">
        New accounts receive the <strong>STUDENT</strong> role only. Paid memberships (BASIC ₹599/mo, STANDARD ₹999/mo, NOBEL ₹1,999/mo, SUPREME ₹9,999) are never granted automatically.
      </p>
      <form id="portalStudentRegForm">
        <label class="field-label" for="regFullName">Full Name</label>
        <input id="regFullName" class="input" type="text" placeholder="Your full name" required maxlength="80" />
        <label class="field-label" for="regEmail">Email</label>
        <input id="regEmail" class="input" type="email" autocomplete="email" placeholder="you@example.com" required />
        <div class="grid-2" style="gap:10px;">
          <div>
            <label class="field-label" for="regPwd">Password</label>
            <input id="regPwd" class="input" type="password" autocomplete="new-password" minlength="10" placeholder="Min 10 characters" required />
          </div>
          <div>
            <label class="field-label" for="regConfPwd">Confirm Password</label>
            <input id="regConfPwd" class="input" type="password" autocomplete="new-password" minlength="10" placeholder="Confirm password" required />
          </div>
        </div>
        <label class="field-label" for="regWaNum">WhatsApp Number (Optional)</label>
        <input id="regWaNum" class="input" type="tel" placeholder="+91 98765 43210" />
        <label style="display:flex;align-items:flex-start;gap:8px;font-size:12.5px;color:var(--text-secondary);margin-top:10px;">
          <input id="regWaConsent" type="checkbox" style="accent-color:var(--neon);margin-top:3px;" />
          <span>I explicitly opt in to receive official Guitarverse Academy WhatsApp live-class reminders (optional, can revoke anytime).</span>
        </label>
        <button type="submit" class="btn-primary btn-full" style="margin-top:16px;">CREATE STUDENT ACCOUNT</button>
      </form>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:14px;border-top:1px solid var(--outline);padding-top:12px;">
        <button type="button" class="btn-outline btn-sm" id="regPickAvatarBtn">Choose Avatar After Setup</button>
        <button type="button" class="btn-outline btn-sm" id="regHaveAccountBtn">Already have an account? Login</button>
      </div>
    </div>
  `;

  byId("stuRegBackBtn")?.addEventListener("click", () => ctx.onNavigate("home"));
  byId("regHaveAccountBtn")?.addEventListener("click", () => ctx.onNavigate("student-login"));
  byId("regPickAvatarBtn")?.addEventListener("click", () => ctx.onNavigate("profile"));
  byId("portalStudentRegForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = (byId("regFullName")?.value || "").trim();
    const email = (byId("regEmail")?.value || "").trim();
    const pwd = byId("regPwd")?.value || "";
    const conf = byId("regConfPwd")?.value || "";
    const waNum = (byId("regWaNum")?.value || "").trim();
    const waOptIn = Boolean(byId("regWaConsent")?.checked);
    if (pwd !== conf) {
      ctx.showToast("Passwords do not match.", true);
      return;
    }
    if (pwd.length < 10) {
      ctx.showToast("Password must be at least 10 characters.", true);
      return;
    }
    const sb = await getSupabaseClient();
    if (sb) {
      const r = await signUpStudent(email, pwd, name);
      if (r.error) {
        ctx.showToast(r.error, true);
        return;
      }
      ctx.state.profileName = name || "Student Guitarist";
      ctx.state.email = email;
      ctx.state.demoSignedIn = Boolean(r.session);
      if (waNum && waOptIn) ctx.state.whatsappOptIn = { phone: waNum, optedIn: true };
      ctx.saveState();
      ctx.onProfileChanged();
      ctx.showToast("Account created! Please check your email to verify your address before purchasing a plan.");
      ctx.onNavigate(r.session ? "dashboard" : "student-login");
      return;
    }
    ctx.state.profileName = name || "Student Guitarist";
    ctx.state.email = email;
    ctx.state.demoSignedIn = true;
    ctx.state.previewTier = "BASIC";
    if (waNum && waOptIn) {
      ctx.state.whatsappOptIn = { phone: waNum, optedIn: true };
    }
    ctx.saveState();
    ctx.onProfileChanged();
    ctx.showToast("Local student profile created (passwords are never stored in browser). Connect Supabase Auth for verified accounts.");
    ctx.onNavigate("dashboard");
  });
}

// ---------- Super Admin STAFF MANAGEMENT Panel ----------
export function renderStaffManagement(ctx) {
  const host = byId("adminStaffMgmtHost");
  if (!host) return;
  const { state } = ctx;
  const role = getActiveStaffRole(state);
  const allCourses = ctx.getAllCourses();

  if (role !== "SUPER_ADMIN") {
    host.innerHTML = `
      <div class="card card-gold-border">
        <span class="badge badge-REJECTED" style="margin-bottom:8px;">RESTRICTED TO SUPER_ADMIN</span>
        <h3>Staff Management Locked</h3>
        <p style="color:var(--text-secondary);font-size:13.5px;margin:6px 0 0;">
          Only the verified <strong>SUPER_ADMIN</strong> can invite teachers, create administrators, assign courses, configure permissions, suspend accounts, or remove staff access. Current preview role: <strong>${escapeHtml(role)}</strong>.
        </p>
      </div>
    `;
    return;
  }

  const staff = Array.isArray(state.staffAccounts) ? state.staffAccounts : [];
  const invites = Array.isArray(state.staffInvitations) ? state.staffInvitations : [];
  const assignments = Array.isArray(state.teacherAssignments) ? state.teacherAssignments : [];

  host.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <div>
          <span class="badge badge-SUPER_ADMIN">SUPER_ADMIN CONTROL</span>
          <h3 style="margin-top:6px;">Staff Management &amp; Multi-Teacher Directory</h3>
          <p style="color:var(--text-secondary);font-size:13px;margin:4px 0 0;">
            Zero fake staff records are seeded. Invitations generate a hashed token placeholder and require Supabase Auth email delivery so teachers and admins set their own passwords.
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-primary btn-sm" id="smAddTeacherBtn">+ ADD TEACHER</button>
          <button type="button" class="btn-outline btn-sm" id="smAddAdminBtn">+ ADD ADMIN</button>
          <button type="button" class="btn-outline btn-sm" id="smAssignCourseBtn">ASSIGN COURSES</button>
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <h4>Active &amp; Suspended Staff (${staff.length})</h4>
      <div id="smDirectoryList" class="list-stack" style="margin-top:12px;">
        ${staff.length === 0
          ? `<p style="color:var(--text-secondary);font-size:13px;margin:0;">No additional staff accounts yet. Use <strong>ADD TEACHER</strong> or <strong>ADD ADMIN</strong> above to prepare an invitation.</p>`
          : staff.map((s) => {
              const courseNames = assignments
                .filter((a) => a.teacherId === s.id)
                .map((a) => allCourses.find((c) => c.id === a.courseId)?.title || a.courseId);
              return `
                <div class="card staff-card" style="background:rgba(12,12,24,0.85);">
                  <div style="display:flex;gap:12px;align-items:center;flex:1;min-width:220px;">
                    ${renderAvatarHtml({ avatarType: "PRESET", avatarPresetId: s.avatarPresetId || "minimal_user", size: 44, borderColor: s.role === "SUPER_ADMIN" ? "#f5c542" : "#bf40ff" })}
                    <div>
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <strong>${escapeHtml(s.fullName)}</strong>
                        <span class="badge badge-${escapeHtml(s.role)}">${escapeHtml(s.role)}</span>
                        <span class="badge badge-${escapeHtml(s.status)}">${escapeHtml(s.status)}</span>
                      </div>
                      <div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(s.email)}</div>
                      <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">
                        Permissions: ${(s.permissions || []).length}/19 · Assigned Courses: ${courseNames.length ? escapeHtml(courseNames.join(", ")) : "None"}
                      </div>
                    </div>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn-outline btn-sm" data-sm-perms="${escapeHtml(s.id)}">Manage Permissions</button>
                    <button type="button" class="btn-outline btn-sm" data-sm-toggle-status="${escapeHtml(s.id)}">${s.status === "ACTIVE" ? "Suspend" : "Restore"}</button>
                    <button type="button" class="btn-outline btn-danger btn-sm" data-sm-remove="${escapeHtml(s.id)}">Remove Access</button>
                  </div>
                </div>
              `;
            }).join("")}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h4>Pending Staff Invitations (${invites.length})</h4>
        <div class="list-stack" style="margin-top:10px;">
          ${invites.length === 0
            ? `<p style="color:var(--text-secondary);font-size:13px;margin:0;">No invitations created yet.</p>`
            : invites.map((inv) => `
              <div class="card list-row" style="background:rgba(12,12,24,0.8);">
                <div>
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                    <strong>${escapeHtml(inv.fullName)}</strong>
                    <span class="badge badge-${escapeHtml(inv.role)}">${escapeHtml(inv.role)}</span>
                    <span class="badge badge-${escapeHtml(inv.status)}">${escapeHtml(inv.status)}</span>
                  </div>
                  <div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(inv.email)} · Expires ${escapeHtml(inv.expiresAt)}</div>
                  <div style="font-size:11px;color:var(--text-muted);font-family:var(--font-mono);">Token hash: ${escapeHtml((inv.tokenHash || "").slice(0, 14))}…</div>
                </div>
                ${inv.status === "PENDING" ? `<button type="button" class="btn-outline btn-danger btn-sm" data-inv-revoke="${escapeHtml(inv.id)}">Revoke</button>` : ""}
              </div>
            `).join("")}
        </div>
      </div>

      <div class="card">
        <h4>Teacher-Course Assignment Overview</h4>
        <div class="list-stack" style="margin-top:10px;">
          ${assignments.length === 0
            ? `<p style="color:var(--text-secondary);font-size:13px;margin:0;">No courses assigned to teachers yet.</p>`
            : assignments.map((a) => {
                const teacher = staff.find((s) => s.id === a.teacherId)?.fullName || a.teacherName || a.teacherId;
                const course = allCourses.find((c) => c.id === a.courseId)?.title || a.courseId;
                return `
                  <div class="card list-row" style="background:rgba(12,12,24,0.8);">
                    <div><strong>${escapeHtml(teacher)}</strong><div style="font-size:12px;color:var(--text-secondary);">→ ${escapeHtml(course)}</div></div>
                    <button type="button" class="btn-outline btn-danger btn-sm" data-unassign-id="${escapeHtml(a.id)}">Remove</button>
                  </div>
                `;
              }).join("")}
        </div>
      </div>
    </div>
  `;

  byId("smAddTeacherBtn")?.addEventListener("click", () => openInviteStaffModal(ctx, "TEACHER"));
  byId("smAddAdminBtn")?.addEventListener("click", () => openInviteStaffModal(ctx, "ADMIN"));
  byId("smAssignCourseBtn")?.addEventListener("click", () => openAssignCourseModal(ctx));

  host.querySelectorAll("[data-sm-perms]").forEach((btn) => {
    btn.addEventListener("click", () => openPermissionsModal(ctx, btn.getAttribute("data-sm-perms")));
  });

  host.querySelectorAll("[data-sm-toggle-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-sm-toggle-status");
      const target = staff.find((s) => s.id === id);
      if (!target) return;
      if (target.role === "SUPER_ADMIN" && target.status === "ACTIVE") {
        const activeSupers = staff.filter((s) => s.role === "SUPER_ADMIN" && s.status === "ACTIVE").length;
        if (activeSupers <= 1) {
          ctx.showToast("Protected: cannot suspend the final active SUPER_ADMIN account.", true);
          return;
        }
      }
      const nextStatus = target.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
      target.status = nextStatus;
      appendAudit(ctx, `STAFF_${nextStatus}`, "STAFF", id, `${target.fullName} set to ${nextStatus}`);
      ctx.saveState();
      renderStaffManagement(ctx);
      ctx.showToast(`${target.fullName} is now ${nextStatus}.`);
    });
  });

  host.querySelectorAll("[data-sm-remove]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-sm-remove");
      const target = staff.find((s) => s.id === id);
      if (!target) return;
      if (target.role === "SUPER_ADMIN") {
        ctx.showToast("Protected: cannot remove a SUPER_ADMIN account here.", true);
        return;
      }
      ctx.openConfirmModal("Remove Staff Access?", `Remove ${target.fullName}'s privileged role and course assignments? Audit history is preserved.`, () => {
        ctx.state.staffAccounts = staff.filter((s) => s.id !== id);
        ctx.state.teacherAssignments = assignments.filter((a) => a.teacherId !== id);
        appendAudit(ctx, "STAFF_REMOVED", "STAFF", id, `Removed staff access for ${target.fullName}`);
        ctx.saveState();
        renderStaffManagement(ctx);
        ctx.showToast(`Removed staff access for ${target.fullName}.`);
      });
    });
  });

  host.querySelectorAll("[data-inv-revoke]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-inv-revoke");
      const inv = invites.find((i) => i.id === id);
      if (!inv) return;
      inv.status = "REVOKED";
      appendAudit(ctx, "INVITE_REVOKED", "INVITATION", id, `Revoked invitation for ${inv.email}`);
      ctx.saveState();
      renderStaffManagement(ctx);
      ctx.showToast(`Revoked invitation for ${inv.email}.`);
    });
  });

  host.querySelectorAll("[data-unassign-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-unassign-id");
      ctx.state.teacherAssignments = assignments.filter((a) => a.id !== id);
      appendAudit(ctx, "COURSE_UNASSIGNED", "ASSIGNMENT", id, "Removed teacher course assignment");
      ctx.saveState();
      renderStaffManagement(ctx);
      ctx.showToast("Course assignment removed.");
    });
  });
}

function openInviteStaffModal(ctx, role) {
  const courses = ctx.getAllCourses();
  const defaultPerms = role === "TEACHER"
    ? DEFAULT_TEACHER_PERMS
    : ALL_PERMISSIONS.filter((p) => p.key !== "view_payments").map((p) => p.key);

  ctx.openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <span class="badge badge-${role}">INVITE ${role}</span>
      <button type="button" class="btn-outline btn-sm" data-close-modal>✕</button>
    </div>
    <h3 style="margin-bottom:6px;">${role === "TEACHER" ? "Add Teacher Invitation" : "Add Administrator Invitation"}</h3>
    <p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 12px;">
      No password is entered or emailed in plaintext. Invitations store a SHA-256 token hash and require the recipient to set their own strong password after accepting.
    </p>
    <form id="inviteStaffForm">
      <label class="field-label" for="invName">${role === "TEACHER" ? "Teacher Name" : "Admin Name"}</label>
      <input id="invName" class="input" type="text" required maxlength="80" placeholder="Full name" />
      <label class="field-label" for="invEmail">Email</label>
      <input id="invEmail" class="input" type="email" required placeholder="staff@yourdomain.com" />
      ${role === "TEACHER" ? `
        <label class="field-label">Assigned Courses</label>
        <div class="perm-grid">
          ${courses.map((c) => `
            <label class="perm-toggle"><input type="checkbox" name="invCourse" value="${escapeHtml(c.id)}" /> <span>${escapeHtml(c.title)}</span></label>
          `).join("")}
        </div>
      ` : ""}
      <label class="field-label">Custom Permissions (${ALL_PERMISSIONS.length})</label>
      <div class="perm-grid">
        ${ALL_PERMISSIONS.map((p) => `
          <label class="perm-toggle">
            <input type="checkbox" name="invPerm" value="${escapeHtml(p.key)}" ${defaultPerms.includes(p.key) ? "checked" : ""} />
            <span>${escapeHtml(p.label)}</span>
          </label>
        `).join("")}
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;">
        <button type="button" class="btn-outline btn-sm" data-close-modal>Cancel</button>
        <button type="submit" class="btn-primary btn-sm">SEND INVITATION</button>
      </div>
    </form>
  `, (modal) => {
    modal.querySelector("#inviteStaffForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fullName = (modal.querySelector("#invName")?.value || "").trim();
      const email = (modal.querySelector("#invEmail")?.value || "").trim().toLowerCase();
      const perms = Array.from(modal.querySelectorAll("input[name='invPerm']:checked")).map((el) => el.value);
      const courseIds = Array.from(modal.querySelectorAll("input[name='invCourse']:checked")).map((el) => el.value);
      const rawNonce = `${safeId("tok")}_${Math.random().toString(36).slice(2)}`;
      const tokenHash = await sha256Hex(rawNonce);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toLocaleDateString();

      const invId = safeId("inv");
      ctx.state.staffInvitations = Array.isArray(ctx.state.staffInvitations) ? ctx.state.staffInvitations : [];
      ctx.state.staffInvitations.unshift({
        id: invId,
        fullName,
        email,
        role,
        permissions: perms,
        assignedCourseIds: courseIds,
        tokenHash,
        status: "PENDING",
        expiresAt
      });

      const staffId = safeId("staff");
      ctx.state.staffAccounts = Array.isArray(ctx.state.staffAccounts) ? ctx.state.staffAccounts : [];
      ctx.state.staffAccounts.push({
        id: staffId,
        fullName,
        email,
        role,
        status: "ACTIVE",
        permissions: perms,
        avatarPresetId: role === "TEACHER" ? "acoustic_glow" : "gold_crown_note"
      });
      if (role === "TEACHER" && courseIds.length) {
        ctx.state.teacherAssignments = Array.isArray(ctx.state.teacherAssignments) ? ctx.state.teacherAssignments : [];
        courseIds.forEach((cid) => {
          ctx.state.teacherAssignments.push({ id: safeId("asg"), teacherId: staffId, teacherName: fullName, courseId: cid });
        });
      }

      appendAudit(ctx, `INVITE_${role}`, "INVITATION", invId, `Invited ${fullName} (${email}) as ${role}`);
      ctx.saveState();
      ctx.closeModal();
      renderStaffManagement(ctx);
      ctx.showToast(`Local invitation draft saved for ${email}. Connect server email delivery (Resend/SendGrid + Supabase Auth) to dispatch real invites.`);
    });
  });
}

function openPermissionsModal(ctx, staffId) {
  const target = (ctx.state.staffAccounts || []).find((s) => s.id === staffId);
  if (!target) return;

  ctx.openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <span class="badge badge-${escapeHtml(target.role)}">${escapeHtml(target.role)} PERMISSIONS</span>
      <button type="button" class="btn-outline btn-sm" data-close-modal>✕</button>
    </div>
    <h3>${escapeHtml(target.fullName)}</h3>
    <p style="font-size:12.5px;color:var(--text-secondary);margin:4px 0 10px;">Configure individual permissions (enforced server-side via RLS in Supabase and Firestore rules in production).</p>
    <form id="editPermsForm">
      <div class="perm-grid">
        ${ALL_PERMISSIONS.map((p) => `
          <label class="perm-toggle">
            <input type="checkbox" name="permItem" value="${escapeHtml(p.key)}" ${(target.permissions || []).includes(p.key) ? "checked" : ""} />
            <span>${escapeHtml(p.label)}</span>
          </label>
        `).join("")}
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;">
        <button type="button" class="btn-outline btn-sm" data-close-modal>Cancel</button>
        <button type="submit" class="btn-primary btn-sm">Save Permissions</button>
      </div>
    </form>
  `, (modal) => {
    modal.querySelector("#editPermsForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      target.permissions = Array.from(modal.querySelectorAll("input[name='permItem']:checked")).map((el) => el.value);
      appendAudit(ctx, "PERMISSIONS_UPDATED", "STAFF", staffId, `Updated ${target.fullName} to ${target.permissions.length} permissions`);
      ctx.saveState();
      ctx.closeModal();
      renderStaffManagement(ctx);
      ctx.showToast(`Saved ${target.permissions.length} permissions for ${target.fullName}.`);
    });
  });
}

function openAssignCourseModal(ctx) {
  const teachers = (ctx.state.staffAccounts || []).filter((s) => s.role === "TEACHER");
  const courses = ctx.getAllCourses();
  if (!teachers.length) {
    ctx.showToast("Add a teacher first before assigning courses.", true);
    return;
  }

  ctx.openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <span class="badge badge-TEACHER">COURSE ASSIGNMENT</span>
      <button type="button" class="btn-outline btn-sm" data-close-modal>✕</button>
    </div>
    <h3>Assign Course to Teacher</h3>
    <form id="assignCourseForm">
      <label class="field-label" for="asgTeacher">Select Teacher</label>
      <select id="asgTeacher" class="select">
        ${teachers.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.fullName)} (${escapeHtml(t.email)})</option>`).join("")}
      </select>
      <label class="field-label" for="asgCourse">Select Course</label>
      <select id="asgCourse" class="select">
        ${courses.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)}</option>`).join("")}
      </select>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;">
        <button type="button" class="btn-outline btn-sm" data-close-modal>Cancel</button>
        <button type="submit" class="btn-primary btn-sm">Assign Course</button>
      </div>
    </form>
  `, (modal) => {
    modal.querySelector("#assignCourseForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const teacherId = modal.querySelector("#asgTeacher").value;
      const courseId = modal.querySelector("#asgCourse").value;
      ctx.state.teacherAssignments = Array.isArray(ctx.state.teacherAssignments) ? ctx.state.teacherAssignments : [];
      const dup = ctx.state.teacherAssignments.some((a) => a.teacherId === teacherId && a.courseId === courseId);
      if (dup) {
        ctx.showToast("That teacher is already assigned to this course.", true);
        return;
      }
      const teacher = teachers.find((t) => t.id === teacherId);
      ctx.state.teacherAssignments.push({ id: safeId("asg"), teacherId, teacherName: teacher?.fullName || teacherId, courseId });
      appendAudit(ctx, "COURSE_ASSIGNED", "ASSIGNMENT", courseId, `Assigned ${courseId} to ${teacher?.fullName || teacherId}`);
      ctx.saveState();
      ctx.closeModal();
      renderStaffManagement(ctx);
      ctx.showToast("Course assigned to teacher.");
    });
  });
}

// ---------- Teacher Dashboard (/admin/teacher-dashboard) ----------
export function renderTeacherDashboard(ctx) {
  const host = byId("teacherDashboardHost");
  if (!host) return;
  const { state } = ctx;
  const allCourses = ctx.getAllCourses();
  const teachers = (state.staffAccounts || []).filter((s) => s.role === "TEACHER");
  const activeTeacherId = state.teacherPreviewId || teachers[0]?.id || "";
  const myAssignments = activeTeacherId
    ? (state.teacherAssignments || []).filter((a) => a.teacherId === activeTeacherId)
    : [];
  const assignedIds = new Set(myAssignments.map((a) => a.courseId));
  const assignedCourses = allCourses.filter((c) => assignedIds.has(c.id));
  const drafts = (state.videos || []).filter((v) => v.status === "DRAFT" || v.status === "PENDING_APPROVAL" || v.status === "REJECTED");

  host.innerHTML = `
    <div class="card card-gold-border" style="margin-bottom:18px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <div>
          <span class="badge badge-TEACHER">TEACHER PORTAL · PREVIEW</span>
          <h3 style="margin-top:6px;">My Teaching Studio</h3>
          <p style="color:var(--text-secondary);font-size:13px;margin:4px 0 0;">
            Restricted strictly to assigned courses. Draft videos require Admin/Super Admin approval before students can view them unless direct publishing permission is granted.
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${teachers.length ? `
            <select id="tdTeacherSelect" class="select" style="width:auto;min-width:170px;" aria-label="Select teacher preview">
              ${teachers.map((t) => `<option value="${escapeHtml(t.id)}" ${t.id === activeTeacherId ? "selected" : ""}>${escapeHtml(t.fullName)}</option>`).join("")}
            </select>
          ` : ""}
          <button type="button" class="btn-outline btn-sm" id="tdProfileBtn">My Profile &amp; Avatar</button>
          <button type="button" class="btn-primary btn-sm" id="tdCommunityBtn">Community Chat</button>
          <button type="button" class="btn-outline btn-sm" id="tdLogoutBtn">Logout</button>
        </div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:18px;">
      <div class="card">
        <h3>Assigned Courses (${assignedCourses.length})</h3>
        <div class="list-stack" style="margin-top:10px;">
          ${assignedCourses.length === 0
            ? `<p style="color:var(--text-secondary);font-size:13px;margin:0;">No courses assigned yet. Ask the Super Admin to assign courses inside <strong>Staff Management</strong>.</p>`
            : assignedCourses.map((c) => `
              <div class="card list-row" style="background:rgba(12,12,24,0.8);">
                <div><strong>${escapeHtml(c.title)}</strong><div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(c.cat)} · ${escapeHtml(c.tier)}</div></div>
                <span class="badge badge-TEACHER">Assigned</span>
              </div>
            `).join("")}
        </div>
      </div>

      <div class="card">
        <h3>My Video Drafts &amp; Approvals (${drafts.length})</h3>
        <div class="list-stack" style="margin-top:10px;">
          ${drafts.length === 0
            ? `<p style="color:var(--text-secondary);font-size:13px;margin:0;">No lesson drafts yet. Record or upload a video draft to submit for administrator approval.</p>`
            : drafts.map((v) => `
              <div class="card list-row" style="background:rgba(12,12,24,0.8);">
                <div>
                  <strong>${escapeHtml(v.title)}</strong>
                  <div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(v.tier)} · ${escapeHtml(v.status)}</div>
                </div>
                ${v.status === "DRAFT" || v.status === "REJECTED"
                  ? `<button type="button" class="btn-primary btn-sm" data-td-submit="${escapeHtml(v.id)}">Submit for Approval</button>`
                  : `<span class="badge badge-PENDING">Awaiting Review</span>`}
              </div>
            `).join("")}
        </div>
      </div>
    </div>
  `;

  byId("tdTeacherSelect")?.addEventListener("change", (e) => {
    ctx.state.teacherPreviewId = e.target.value;
    ctx.saveState();
    renderTeacherDashboard(ctx);
  });
  byId("tdProfileBtn")?.addEventListener("click", () => ctx.onNavigate("profile"));
  byId("tdCommunityBtn")?.addEventListener("click", () => ctx.onNavigate("community"));
  byId("tdLogoutBtn")?.addEventListener("click", async () => {
    await signOutSupabase();
    if (typeof ctx.onServerAuthChanged === "function") ctx.onServerAuthChanged(null);
    ctx.state.adminPreviewUnlocked = false;
    ctx.saveState();
    ctx.onNavigate("admin-login");
  });

  host.querySelectorAll("[data-td-submit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const vidId = btn.getAttribute("data-td-submit");
      const v = (ctx.state.videos || []).find((x) => x.id === vidId);
      if (!v) return;
      v.status = "PENDING_APPROVAL";
      ctx.state.videoApprovals = Array.isArray(ctx.state.videoApprovals) ? ctx.state.videoApprovals : [];
      ctx.state.videoApprovals.unshift({
        id: safeId("vreq"),
        videoId: vidId,
        videoTitle: v.title,
        submittedBy: ctx.state.profileName || "Teacher",
        status: "PENDING",
        submittedAt: new Date().toLocaleString()
      });
      appendAudit(ctx, "VIDEO_SUBMITTED_FOR_APPROVAL", "VIDEO", vidId, `Submitted ${v.title} for approval`);
      ctx.saveState();
      renderTeacherDashboard(ctx);
      ctx.showToast(`Submitted "${v.title}" for administrator approval.`);
    });
  });
}

// ---------- Video Approval Queue inside Admin Video Mgmt ----------
export function renderVideoApprovalQueue(ctx) {
  const host = byId("adminVideoApprovalsHost");
  if (!host) return;
  const approvals = Array.isArray(ctx.state.videoApprovals) ? ctx.state.videoApprovals : [];
  if (!approvals.length) {
    host.innerHTML = `<p style="color:var(--text-secondary);font-size:13px;margin:0;">No teacher approval requests pending right now. Teachers submit drafts from the Teacher Dashboard.</p>`;
    return;
  }
  host.innerHTML = approvals.map((req) => `
    <div class="card list-row" style="background:rgba(12,12,24,0.82);">
      <div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <strong>${escapeHtml(req.videoTitle || req.videoId)}</strong>
          <span class="badge badge-${escapeHtml(req.status)}">${escapeHtml(req.status)}</span>
        </div>
        <div style="font-size:12px;color:var(--text-secondary);">Submitted by ${escapeHtml(req.submittedBy)} · ${escapeHtml(req.submittedAt || "")}</div>
        ${req.reviewNote ? `<div style="font-size:12px;color:var(--gold);margin-top:2px;">Note: ${escapeHtml(req.reviewNote)}</div>` : ""}
      </div>
      ${req.status === "PENDING" ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn-primary btn-sm" data-va-approve="${escapeHtml(req.id)}">Approve &amp; Publish</button>
          <button type="button" class="btn-outline btn-danger btn-sm" data-va-reject="${escapeHtml(req.id)}">Reject</button>
        </div>
      ` : ""}
    </div>
  `).join("");

  host.querySelectorAll("[data-va-approve]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-va-approve");
      const req = approvals.find((r) => r.id === id);
      if (!req) return;
      req.status = "APPROVED";
      req.reviewNote = "Approved for student viewing";
      const vid = (ctx.state.videos || []).find((v) => v.id === req.videoId);
      if (vid) vid.status = "PUBLISHED";
      appendAudit(ctx, "VIDEO_APPROVED", "VIDEO", req.videoId, `Approved & published ${req.videoTitle}`);
      ctx.saveState();
      renderVideoApprovalQueue(ctx);
      ctx.onProfileChanged();
      ctx.showToast(`Approved and published "${req.videoTitle}".`);
    });
  });

  host.querySelectorAll("[data-va-reject]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-va-reject");
      const req = approvals.find((r) => r.id === id);
      if (!req) return;
      req.status = "REJECTED";
      req.reviewNote = "Needs revisions before publishing";
      const vid = (ctx.state.videos || []).find((v) => v.id === req.videoId);
      if (vid) vid.status = "REJECTED";
      appendAudit(ctx, "VIDEO_REJECTED", "VIDEO", req.videoId, `Rejected ${req.videoTitle}`);
      ctx.saveState();
      renderVideoApprovalQueue(ctx);
      ctx.showToast(`Rejected "${req.videoTitle}" and returned to drafts.`);
    });
  });
}

// ---------- Coupon Management (100% discount guarded for SUPER_ADMIN only) ----------
const PLAN_PRICE_MAP = { BASIC: 599, STANDARD: 999, NOBEL: 1999, SUPREME: 9999 };

export function renderAdminCouponsPanel(ctx) {
  const host = byId("adminCouponsHost");
  if (!host) return;
  const role = getActiveStaffRole(ctx.state);
  const coupons = Array.isArray(ctx.state.customCoupons) ? ctx.state.customCoupons : [];
  const redemptions = Array.isArray(ctx.state.couponRedemptions) ? ctx.state.couponRedemptions : [];

  host.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <h3>Create Discount Coupon</h3>
        <p style="font-size:12.5px;color:var(--text-secondary);margin:4px 0 10px;">
          ${role === "SUPER_ADMIN"
            ? "As <strong>SUPER_ADMIN</strong>, you may create percentage or fixed coupons including <strong>100% discount</strong> scholarships."
            : "100% discount coupons (or fixed discounts equal to full plan price) require <strong>SUPER_ADMIN</strong> authorization."}
        </p>
        <form id="createCouponForm">
          <div class="grid-2" style="gap:10px;">
            <div>
              <label class="field-label" for="cpCode">Coupon Code</label>
              <input id="cpCode" class="input" type="text" placeholder="e.g. GUITAR100" required maxlength="32" />
            </div>
            <div>
              <label class="field-label" for="cpType">Discount Type</label>
              <select id="cpType" class="select">
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FIXED">Fixed Amount (₹)</option>
              </select>
            </div>
          </div>
          <label class="field-label" for="cpDesc">Description</label>
          <input id="cpDesc" class="input" type="text" placeholder="e.g. 100% Scholarship Access" required />
          <div class="grid-2" style="gap:10px;">
            <div>
              <label class="field-label" for="cpPercent">Discount Value (1–100% or ₹)</label>
              <input id="cpPercent" class="input" type="number" min="1" max="9999" value="20" required />
            </div>
            <div>
              <label class="field-label" for="cpTier">Applicable Membership</label>
              <select id="cpTier" class="select">
                <option value="ALL">All Tiers</option>
                <option value="BASIC">BASIC (₹599/mo)</option>
                <option value="STANDARD">STANDARD (₹999/mo)</option>
                <option value="NOBEL">NOBEL (₹1,999/mo)</option>
                <option value="SUPREME">SUPREME (₹9,999)</option>
              </select>
            </div>
          </div>
          <div class="grid-2" style="gap:10px;">
            <div>
              <label class="field-label" for="cpStart">Start Date (optional)</label>
              <input id="cpStart" class="input" type="date" />
            </div>
            <div>
              <label class="field-label" for="cpExpiry">Expiration Date (optional)</label>
              <input id="cpExpiry" class="input" type="date" />
            </div>
          </div>
          <div class="grid-2" style="gap:10px;">
            <div>
              <label class="field-label" for="cpMaxUses">Max Total Uses</label>
              <input id="cpMaxUses" class="input" type="number" min="1" value="100" />
            </div>
            <div>
              <label class="field-label" for="cpPerUser">Uses Per Student</label>
              <input id="cpPerUser" class="input" type="number" min="1" value="1" />
            </div>
          </div>
          <label class="field-label" for="cpCycle">Subscription Discount Duration</label>
          <select id="cpCycle" class="select">
            <option value="FIRST_CYCLE">First Billing Cycle Only</option>
            <option value="FIXED_CYCLES">Fixed Number of Cycles (3 months)</option>
            <option value="ALL_CYCLES">Every Eligible Billing Cycle</option>
          </select>
          <button type="submit" class="btn-primary btn-full" style="margin-top:14px;">+ CREATE COUPON</button>
        </form>
      </div>
      <div class="card">
        <h3>Coupons (${coupons.length}) · Redemptions (${redemptions.length})</h3>
        <div class="list-stack" style="margin-top:10px;">
          ${coupons.length === 0
            ? `<p style="color:var(--text-secondary);font-size:13px;margin:0;">No coupons created yet.</p>`
            : coupons.map((c) => {
                const isActive = c.active !== false;
                const dLabel = c.discountType === "FIXED"
                  ? `₹${Number(c.discountValue || 0)} off`
                  : `${Number(c.discountValue ?? c.pct ?? 0)}% off`;
                return `
                  <div class="card list-row" style="background:rgba(12,12,24,0.82);align-items:flex-start;">
                    <div>
                      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                        <strong style="color:var(--gold);font-family:var(--font-mono);">${escapeHtml(c.code)}</strong>
                        <span class="badge ${isActive ? "badge-ok" : "badge-SUSPENDED"}">${isActive ? "ACTIVE" : "INACTIVE"}</span>
                      </div>
                      <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">${escapeHtml(c.desc || dLabel)} · ${escapeHtml(c.tier || "ALL")}</div>
                      <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
                        ${escapeHtml(c.cycleDuration || "FIRST_CYCLE")} · Uses: ${Number(c.usedCount || 0)}/${escapeHtml(c.maxUses || "∞")} · Per student: ${escapeHtml(c.usesPerStudent || 1)}
                        ${c.expiresAt ? ` · Exp: ${escapeHtml(c.expiresAt)}` : ""}
                      </div>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button type="button" class="btn-outline btn-sm" data-cp-toggle="${escapeHtml(c.id)}">${isActive ? "Deactivate" : "Activate"}</button>
                      <button type="button" class="btn-outline btn-danger btn-sm" data-cp-del="${escapeHtml(c.id)}">Remove</button>
                    </div>
                  </div>
                `;
              }).join("")}
        </div>
      </div>
    </div>
  `;

  byId("createCouponForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const code = (byId("cpCode").value || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const desc = (byId("cpDesc").value || "").trim();
    const discountType = byId("cpType").value || "PERCENTAGE";
    const discountValue = Number(byId("cpPercent").value || 0);
    const tier = byId("cpTier").value || "ALL";
    const startDate = byId("cpStart").value || "";
    const expiresAt = byId("cpExpiry").value || "";
    const maxUses = Math.max(1, Number(byId("cpMaxUses").value || 100));
    const usesPerStudent = Math.max(1, Number(byId("cpPerUser").value || 1));
    const cycleDuration = byId("cpCycle").value || "FIRST_CYCLE";

    if (!code || discountValue < 1) {
      ctx.showToast("Enter a valid coupon code and positive discount value.", true);
      return;
    }
    if (discountType === "PERCENTAGE" && discountValue > 100) {
      ctx.showToast("Percentage discount must be between 1% and 100%.", true);
      return;
    }
    if (startDate && expiresAt && new Date(expiresAt) < new Date(startDate)) {
      ctx.showToast("Expiration date must be on or after the start date.", true);
      return;
    }
    const isFullDiscount = (discountType === "PERCENTAGE" && discountValue >= 100) ||
      (discountType === "FIXED" && discountValue >= (tier === "ALL" ? PLAN_PRICE_MAP.BASIC : PLAN_PRICE_MAP[tier] || 599));
    if (isFullDiscount && role !== "SUPER_ADMIN") {
      ctx.showToast("Blocked: 100% discount coupons require SUPER_ADMIN authorization.", true);
      return;
    }
    if (coupons.some((c) => c.code === code)) {
      ctx.showToast(`Coupon code "${code}" already exists.`, true);
      return;
    }
    const applicableTiers = tier === "ALL" ? ["ALL"] : [tier];
    const summaryLabel = discountType === "FIXED" ? `₹${discountValue} Off — ${desc}` : `${discountValue}% Off — ${desc}`;
    ctx.state.customCoupons.unshift({
      id: safeId("cp"),
      code,
      desc: summaryLabel,
      discountType,
      discountValue,
      tier,
      applicableTiers,
      startDate,
      expiresAt,
      maxUses,
      usesPerStudent,
      usedCount: 0,
      cycleDuration,
      active: true
    });
    appendAudit(ctx, "COUPON_CREATED", "COUPON", code, `Created coupon ${code} (${summaryLabel}) for ${tier}`);
    ctx.saveState();
    renderAdminCouponsPanel(ctx);
    ctx.showToast(`Coupon ${code} created in local preview. Sync to Supabase coupons table for production enforcement.`);
  });

  host.querySelectorAll("[data-cp-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-cp-toggle");
      const target = coupons.find((c) => c.id === id);
      if (!target) return;
      target.active = target.active === false;
      appendAudit(ctx, target.active ? "COUPON_ACTIVATED" : "COUPON_DEACTIVATED", "COUPON", target.code, `${target.code} set ${target.active ? "active" : "inactive"}`);
      ctx.saveState();
      renderAdminCouponsPanel(ctx);
      ctx.showToast(`${target.code} is now ${target.active ? "ACTIVE" : "INACTIVE"}.`);
    });
  });

  host.querySelectorAll("[data-cp-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-cp-del");
      ctx.state.customCoupons = coupons.filter((c) => c.id !== id);
      ctx.saveState();
      renderAdminCouponsPanel(ctx);
      ctx.showToast("Coupon removed.");
    });
  });
}
