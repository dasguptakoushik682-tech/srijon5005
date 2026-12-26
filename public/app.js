import {
  CHORDS,
  STORAGE_KEY,
  VALID_VIEWS,
  ROUTE_ALIASES,
  VIDEO_STATUSES,
  LIVE_STATUSES,
  TIME_SIGNATURES,
  TIERS,
  DEFAULT_COURSES,
  DEFAULT_LIVE_CLASSES,
  TUNING_NOTES,
  PORTFOLIO,
  FAQS,
  DEFAULT_STATE
} from "/data.js";

import {
  PrecisionMetronome,
  playChordStrum,
  playTuningNote
} from "/audio.js";

import {
  MAX_VIDEO_BYTES,
  MAX_AUDIO_BYTES,
  putMediaBlob,
  getMediaBlob,
  deleteMediaBlob,
  formatBytes,
  pickSupportedMime
} from "/mediaStore.js";

import {
  getUserAvatarHtml,
  renderProfileView,
  renderAdminStudentManagement,
  renderCommunityView,
  renderAdminCommunityMgmt
} from "/profileCommunity.js";

import {
  getActiveStaffRole,
  renderAdminLoginView,
  renderStudentLoginView,
  renderStudentRegisterView,
  renderTeacherDashboard,
  renderStaffManagement,
  renderVideoApprovalQueue,
  renderAdminCouponsPanel
} from "/portals.js";

import {
  getPublicSupabaseConfig,
  getSupabaseClient,
  getLastSupabaseError,
  signInWithEmail,
  fetchVerifiedStaffAccess,
  restoreVerifiedSession,
  onAuthStateChange,
  changePasswordSupabase,
  signOutSupabase
} from "/supabaseClient.js";

// ---------- Safe Helpers ----------
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function validateSafeUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function safeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

const activeObjectUrls = new Set();
function trackObjectUrl(blob) {
  const url = URL.createObjectURL(blob);
  activeObjectUrls.add(url);
  return url;
}
function revokeObjectUrl(url) {
  if (url && activeObjectUrls.has(url)) {
    URL.revokeObjectURL(url);
    activeObjectUrls.delete(url);
  }
}
function revokeAllSongsPreviewUrls(container) {
  if (!container) return;
  container.querySelectorAll("[data-object-url]").forEach((el) => {
    revokeObjectUrl(el.getAttribute("data-object-url"));
  });
}

// ---------- State ----------
let state = loadState();
let serverConfig = {
  supabase: { configured: false, clientReady: false, clientError: null, serviceRole: false, url: null },
  razorpay: { configured: false },
  zoom: { configured: false },
  whatsapp: { configured: false, templatesConfigured: false },
  liveStreaming: { configured: false, provider: null, verifiedCapacity: null },
  cloudflareStream: { configured: false },
  email: { configured: false }
};

// In-memory ONLY (never stored in localStorage so client storage cannot spoof server auth)
let serverAuth = {
  active: false,
  userId: null,
  email: null,
  role: null,
  status: null,
  fullName: null,
  permissions: []
};

function setServerAuth(next) {
  if (next && next.active === true && ["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(next.role) && next.status === "ACTIVE") {
    serverAuth = {
      active: true,
      userId: next.userId || null,
      email: next.email || null,
      role: next.role,
      status: next.status,
      fullName: next.fullName || null,
      permissions: Array.isArray(next.permissions) ? next.permissions : []
    };
  } else {
    serverAuth = { active: false, userId: null, email: null, role: null, status: null, fullName: null, permissions: [] };
  }
  updateAdminModeLabels();
}

function updateAdminModeLabels() {
  const modeLabel = byId("adminConsoleModeLabel");
  if (!modeLabel) return;
  if (serverAuth.active) {
    modeLabel.textContent = `Academy Control Panel · Verified Supabase Auth (${serverAuth.role})`;
  } else {
    modeLabel.textContent = "Academy Control Panel · Local UI Preview Mode";
  }
}

let currentView = "home";
let selectedCourseCat = "ALL";
let selectedChordCat = "All";
let selectedChordName = "A";
let toastTimer = null;

// Stopwatch state
let timerRunning = false;
let timerStartMs = 0;
let timerElapsedMs = 0;
let timerInterval = null;

// Metronome state & tap tempo
let tapTimes = [];
let metronome = null;

// Video & Audio Recording state
let vidStream = null;
let vidRecorder = null;
let vidChunks = [];
let vidRecordedBlob = null;
let vidPreviewUrl = null;
let vidRecState = "IDLE";

let audStream = null;
let audRecorder = null;
let audChunks = [];
let audRecordedBlob = null;
let audPreviewUrl = null;
let audRecState = "IDLE";

// ---------- Persistence ----------
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return deepClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const base = deepClone(DEFAULT_STATE);
    return {
      ...base,
      ...parsed,
      whatsappOptIn: { ...base.whatsappOptIn, ...(parsed.whatsappOptIn || {}) },
      whatsappSettings: { ...base.whatsappSettings, ...(parsed.whatsappSettings || {}) },
      liveClasses: Array.isArray(parsed.liveClasses) ? parsed.liveClasses : base.liveClasses,
      courses: undefined,
      customCourses: Array.isArray(parsed.customCourses) ? parsed.customCourses : [],
      videos: Array.isArray(parsed.videos) ? parsed.videos : [],
      songs: Array.isArray(parsed.songs) ? parsed.songs : [],
      completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : [],
      reservedClasses: Array.isArray(parsed.reservedClasses) ? parsed.reservedClasses : [],
      waitlistedClasses: Array.isArray(parsed.waitlistedClasses) ? parsed.waitlistedClasses : [],
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
      inquiries: Array.isArray(parsed.inquiries) ? parsed.inquiries : [],
      notificationLogs: Array.isArray(parsed.notificationLogs) ? parsed.notificationLogs : [],
      practiceSessions: Array.isArray(parsed.practiceSessions) ? parsed.practiceSessions : base.practiceSessions,
      enrolledCourseIds: Array.isArray(parsed.enrolledCourseIds) ? parsed.enrolledCourseIds : base.enrolledCourseIds,
      communityMessages: Array.isArray(parsed.communityMessages) ? parsed.communityMessages : [],
      communityReports: Array.isArray(parsed.communityReports) ? parsed.communityReports : [],
      communityMutes: Array.isArray(parsed.communityMutes) ? parsed.communityMutes : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      staffAccounts: Array.isArray(parsed.staffAccounts) ? parsed.staffAccounts : [],
      staffInvitations: Array.isArray(parsed.staffInvitations) ? parsed.staffInvitations : [],
      teacherAssignments: Array.isArray(parsed.teacherAssignments) ? parsed.teacherAssignments : [],
      videoApprovals: Array.isArray(parsed.videoApprovals) ? parsed.videoApprovals : [],
      customCoupons: Array.isArray(parsed.customCoupons) ? parsed.customCoupons : base.customCoupons,
      couponRedemptions: Array.isArray(parsed.couponRedemptions) ? parsed.couponRedemptions : []
    };
  } catch {
    return deepClone(DEFAULT_STATE);
  }
}

function getProfileCommunityCtx() {
  return {
    state,
    saveState,
    showToast,
    openModal,
    closeModal,
    openConfirmModal,
    getAllCourses,
    serverConfig,
    serverAuth,
    onServerAuthChanged: setServerAuth,
    onNavigate: navigateTo,
    onProfileChanged: () => {
      updateTopBadges();
      renderDashboard();
      renderProfileView(getProfileCommunityCtx());
      renderAdminStudentManagement(getProfileCommunityCtx());
      renderCommunityView(getProfileCommunityCtx());
    }
  };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    showToast("Could not save to browser storage (quota or privacy mode).", true);
  }
}

function getAllCourses() {
  return [...DEFAULT_COURSES, ...(state.customCourses || [])];
}

function tierRank(tier) {
  return TIERS[tier]?.rank || 1;
}

function canAccessTier(requiredTier) {
  return tierRank(state.previewTier) >= tierRank(requiredTier);
}

// ---------- UI Utilities ----------
function byId(id) {
  return document.getElementById(id);
}

function showToast(msg, isError = false) {
  const el = byId("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("error", Boolean(isError));
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove("show");
  }, 3800);
}

function openModal(html, onReady) {
  const backdrop = byId("modalBackdrop");
  const content = byId("modalContent");
  if (!backdrop || !content) return;
  content.innerHTML = html;
  backdrop.classList.add("open");
  backdrop.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", closeModal);
  });
  if (typeof onReady === "function") onReady(content);
}

function closeModal() {
  const backdrop = byId("modalBackdrop");
  const content = byId("modalContent");
  if (!backdrop || !content) return;
  revokeAllSongsPreviewUrls(content);
  content.querySelectorAll("video, audio").forEach((m) => {
    try {
      m.pause();
      m.removeAttribute("src");
      m.load();
    } catch { /* ignore */ }
  });
  backdrop.classList.remove("open");
  content.innerHTML = "";
}

function openConfirmModal({ title, message, confirmLabel = "Confirm Delete", onConfirm }) {
  openModal(`
    <div class="eyebrow" style="color:var(--error);">Confirmation Required</div>
    <h3 style="margin-bottom:8px;">${escapeHtml(title)}</h3>
    <p style="color:var(--text-secondary);font-size:14px;margin:0 0 20px;">${escapeHtml(message)}</p>
    <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
      <button type="button" class="btn-outline btn-sm" data-close-modal>Cancel</button>
      <button type="button" class="btn-outline btn-danger btn-sm" id="modalConfirmBtn">${escapeHtml(confirmLabel)}</button>
    </div>
  `, (modal) => {
    modal.querySelector("#modalConfirmBtn")?.addEventListener("click", async () => {
      closeModal();
      if (typeof onConfirm === "function") await onConfirm();
    });
  });
}

// ---------- Server Config Status ----------
async function fetchServerConfig() {
  try {
    const res = await fetch("/api/config-status", { cache: "no-store" });
    if (res.ok && (res.headers.get("content-type") || "").includes("application/json")) {
      const data = await res.json();
      serverConfig = {
        supabase: {
          ...(data.supabase || { configured: false }),
          clientReady: false,
          clientError: null
        },
        razorpay: data.razorpay || { configured: false },
        zoom: data.zoom || { configured: false },
        whatsapp: data.whatsapp || { configured: false },
        liveStreaming: data.liveStreaming || { configured: false },
        cloudflareStream: data.cloudflareStream || { configured: false },
        email: data.email || { configured: false }
      };
    }
  } catch {
    // Expected on local static servers without Vercel serverless runtime
  }

  // Always verify /api/public-config AND actual Supabase JS client initialization
  try {
    const pubCfg = await getPublicSupabaseConfig();
    if (pubCfg.supabaseConfigured) {
      serverConfig.supabase.configured = true;
      serverConfig.supabase.url = pubCfg.supabaseUrl;
      const sb = await getSupabaseClient();
      serverConfig.supabase.clientReady = Boolean(sb);
      serverConfig.supabase.clientError = sb ? null : (getLastSupabaseError() || "Supabase JS client failed to initialize.");
    } else {
      serverConfig.supabase.configured = false;
      serverConfig.supabase.clientReady = false;
      serverConfig.supabase.clientError = pubCfg.error || null;
    }
  } catch (err) {
    serverConfig.supabase.clientReady = false;
    serverConfig.supabase.clientError = err?.message || "Failed to initialize Supabase Auth.";
  }

  renderServerStatus();
}

function renderServerStatus() {
  const readyCount = [
    serverConfig.supabase.configured,
    serverConfig.razorpay.configured,
    serverConfig.zoom.configured,
    serverConfig.whatsapp.configured,
    serverConfig.liveStreaming.configured,
    serverConfig.email.configured
  ].filter(Boolean).length;

  const ribbonLabel = byId("serverStatusLabel");
  if (ribbonLabel) {
    ribbonLabel.textContent =
      readyCount === 0
        ? "Local UI Preview (0/6 server integrations configured)"
        : `${readyCount}/6 server integrations configured`;
  }

  const grid = byId("integrationReadinessGrid");
  if (grid) {
    const items = [
      ["Supabase Auth & DB", serverConfig.supabase.configured, "SUPABASE_URL, SUPABASE_ANON_KEY"],
      ["Razorpay Payments", serverConfig.razorpay.configured, "RAZORPAY_KEY_ID, KEY_SECRET, WEBHOOK_SECRET"],
      ["Zoom API (Option A)", serverConfig.zoom.configured, "ZOOM_ACCOUNT_ID, CLIENT_ID, CLIENT_SECRET"],
      ["WhatsApp Business API", serverConfig.whatsapp.configured, "WHATSAPP_ACCESS_TOKEN, PHONE_NUMBER_ID"],
      ["Live CDN (Option B)", serverConfig.liveStreaming.configured, "LIVE_STREAM_PROVIDER, API_KEY, API_SECRET"],
      ["Transactional Email", serverConfig.email.configured, "EMAIL_API_KEY"]
    ];
    grid.innerHTML = items.map(([name, ok, hint]) => `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
          <strong style="font-size:13.5px;">${escapeHtml(name)}</strong>
          <span class="badge ${ok ? "badge-ok" : "badge-warn"}">${ok ? "Configured" : "Not Configured"}</span>
        </div>
        <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">${escapeHtml(hint)}</div>
      </div>
    `).join("");
  }

  const zoomText = byId("zoomStatusText");
  if (zoomText) {
    zoomText.innerHTML = serverConfig.zoom.configured
      ? `<span class="badge badge-ok">Server Credentials Detected</span> Server-side Zoom OAuth is configured. Confirm your Zoom license supports up to your target seat capacity before scheduling 2,000-student classes.`
      : `<span class="badge badge-warn">Not Configured</span> Zoom Server-to-Server OAuth environment variables are missing. Meeting creation and attendee tokens remain disabled.`;
  }

  const waText = byId("waStatusText");
  if (waText) {
    waText.innerHTML = serverConfig.whatsapp.configured
      ? `<span class="badge badge-ok">API Credentials Detected</span> Official WhatsApp Business API credentials are present. Verify approved message templates before live sends.`
      : `<span class="badge badge-warn">Not Configured</span> Official WhatsApp Business API credentials are missing. Messages are NOT sent from this preview.`;
  }

  const rzText = byId("razorpayStatusText");
  if (rzText) {
    rzText.innerHTML = serverConfig.razorpay.configured
      ? `<span class="badge badge-ok">Keys Present</span> Razorpay keys are configured on the server. Confirm webhook signature verification is active before taking live payments.`
      : `<span class="badge badge-warn">Not Configured</span> Razorpay keys and webhook secret are missing. Checkout remains in local preview mode with zero real billing.`;
  }

  const supaConnected = Boolean(serverConfig.supabase.configured && serverConfig.supabase.clientReady);
  const authBadge = byId("adminAuthGateBadge");
  if (authBadge) {
    authBadge.className = `badge ${supaConnected ? "badge-ok" : "badge-warn"}`;
    authBadge.textContent = supaConnected
      ? "✓ SUPABASE AUTH CONNECTED"
      : serverConfig.supabase.configured
        ? "SUPABASE ENV FOUND · CONNECTING…"
        : "SECURE ADMIN GATE · NO HARDCODED PASSWORD";
  }

  const authBtn = byId("adminLoginSubmitBtn");
  if (authBtn) {
    authBtn.textContent = supaConnected ? "SIGN IN WITH SUPABASE" : "SIGN IN (REQUIRES SUPABASE)";
  }

  const authMsg = byId("adminAuthStatusMsg");
  if (authMsg) {
    authMsg.innerHTML = supaConnected
      ? `Supabase Auth is connected and active. Sign in with your verified <code>SUPER_ADMIN</code>, <code>ADMIN</code>, or <code>TEACHER</code> email and password.`
      : serverConfig.supabase.configured
        ? `Server Supabase variables are detected. ${escapeHtml(serverConfig.supabase.clientError || "Verifying browser client connection…")}`
        : `No default administrator password exists in frontend code. Configure <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code>, and a verified <code>staff_accounts</code> row on the server for production password auth.`;
  }
  updateAdminModeLabels();
}

// ---------- Routing ----------
function resolveRoute(pathname) {
  const clean = String(pathname || "/")
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();
  if (ROUTE_ALIASES[clean]) return ROUTE_ALIASES[clean];
  if (VALID_VIEWS.includes(clean)) return clean;
  return "home";
}

function navigateTo(view, pushHistory = true) {
  const target = ROUTE_ALIASES[view] || (VALID_VIEWS.includes(view) ? view : "home");
  currentView = target;

  document.querySelectorAll(".view").forEach((s) => {
    s.classList.toggle("active", s.id === `view-${target}`);
  });
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    if (btn.classList.contains("nav-btn")) {
      btn.classList.toggle("active", btn.getAttribute("data-nav") === target);
    }
  });

  const mobileMenu = byId("mobileMenu");
  const menuToggle = byId("menuToggle");
  if (mobileMenu && mobileMenu.classList.contains("open")) {
    mobileMenu.classList.remove("open");
    if (menuToggle) menuToggle.setAttribute("aria-expanded", "false");
  }

  if (pushHistory) {
    const viewToPath = {
      home: "/",
      "admin-login": "/admin/login",
      admin: "/admin/dashboard",
      "teacher-dashboard": "/admin/teacher-dashboard",
      "student-login": "/student/login",
      "student-register": "/student/register",
      dashboard: "/student/dashboard"
    };
    const newPath = viewToPath[target] || `/${target}`;
    if (window.location.pathname !== newPath) {
      try {
        window.history.pushState({ view: target }, "", newPath);
      } catch { /* ignore file:// */ }
    }
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
  renderCurrentViewData(target);
}

function renderCurrentViewData(view) {
  if (view === "home") renderHome();
  if (view === "courses") {
    renderCourses();
    renderStudentPublishedVideos();
  }
  if (view === "memberships") renderMemberships();
  if (view === "live") renderLiveClasses();
  if (view === "music") renderPublishedSongs();
  if (view === "studio") {
    renderChordLibrary();
    renderTuner();
    renderPracticeHistory();
  }
  if (view === "portfolio") renderPortfolio();
  if (view === "contact") renderFaqs("contactFaqList");
  if (view === "admin-login") renderAdminLoginView(getProfileCommunityCtx());
  if (view === "student-login") renderStudentLoginView(getProfileCommunityCtx());
  if (view === "student-register") renderStudentRegisterView(getProfileCommunityCtx());
  if (view === "teacher-dashboard") renderTeacherDashboard(getProfileCommunityCtx());
  if (view === "dashboard") renderDashboard();
  if (view === "profile") renderProfileView(getProfileCommunityCtx());
  if (view === "community") {
    renderCommunityView(getProfileCommunityCtx());
    const unread = byId("commUnreadBadge");
    if (unread) unread.style.display = "none";
  }
  if (view === "admin") renderAdmin();
}

// ---------- Common Card Builders ----------
function updateTopBadges() {
  const tierBadge = byId("demoTierBadge");
  if (tierBadge) {
    tierBadge.className = `badge badge-${state.previewTier}`;
    tierBadge.textContent = `Preview: ${state.previewTier}`;
  }
  const authBtn = byId("navAuthBtn");
  if (authBtn) {
    authBtn.textContent = state.demoSignedIn ? state.profileName.slice(0, 14) : "Login / Sign Up";
  }
}

function buildCourseCard(course) {
  const unlocked = canAccessTier(course.tier);
  const doneCount = course.lessons.filter((l) => state.completedLessons.includes(l.id)).length;
  const pct = course.lessons.length ? Math.round((doneCount / course.lessons.length) * 100) : 0;
  return `
    <article class="card media-card card-interactive" data-open-course="${escapeHtml(course.id)}">
      <div class="media-thumb">
        <img src="${escapeHtml(course.img || "/assets/img_course_acoustic.jpg")}" alt="${escapeHtml(course.title)}" loading="lazy" />
        <div class="thumb-badges">
          <span class="badge badge-${escapeHtml(course.tier)}">${escapeHtml(course.tier)}</span>
          <span class="badge ${unlocked ? "badge-ok" : "badge-warn"}">${unlocked ? "Unlocked" : `Needs ${escapeHtml(course.tier)}`}</span>
        </div>
      </div>
      <div class="media-body">
        <div class="eyebrow">${escapeHtml(course.cat)} · ${escapeHtml(course.diff)}</div>
        <h3 style="font-size:17px;">${escapeHtml(course.title)}</h3>
        <p style="margin:0;color:var(--text-secondary);font-size:13.5px;">${escapeHtml(course.desc)}</p>
        <div class="progress-track" style="margin-top:6px;">
          <div class="progress-fill ${pct === 100 ? "green" : ""}" style="width:${pct}%;"></div>
        </div>
        <div class="meta-line">${escapeHtml(course.dur)} · ${doneCount}/${course.lessons.length} lessons (${pct}%)</div>
      </div>
    </article>
  `;
}

function buildPlanCard(tierKey, expanded = false) {
  const t = TIERS[tierKey];
  const isCurrent = state.previewTier === tierKey;
  const liveNote = t.isSupreme
    ? `${t.liveNotePrefix}${state.supremeDuration}`
    : t.liveNote;

  return `
    <article class="card ${t.isSupreme ? "card-supreme" : ""}" style="display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="badge badge-${escapeHtml(t.name)}">${escapeHtml(t.name)}</span>
        <span class="badge">${escapeHtml(t.level)}</span>
      </div>
      <div>
        <div style="font-family:var(--font-display);font-size:34px;font-weight:700;${t.isSupreme ? "color:var(--gold);" : ""}">${escapeHtml(t.price)}</div>
        <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-secondary);text-transform:uppercase;">${escapeHtml(t.billing)}</div>
      </div>
      <p style="margin:0;color:var(--text-secondary);font-size:13.5px;">${escapeHtml(t.tagline)}</p>
      <div style="font-family:var(--font-mono);font-size:11px;padding:8px 10px;border-radius:10px;background:rgba(8,8,16,0.55);border:1px solid ${t.livePerWeek > 0 ? "rgba(34,197,94,0.45)" : "var(--outline)"};color:${t.livePerWeek > 0 ? "#86efac" : "var(--text-muted)"};">
        ${escapeHtml(liveNote)}
      </div>
      ${t.includesHeader ? `<div style="font-size:12px;font-weight:700;color:var(--neon);margin-top:2px;">${escapeHtml(t.includesHeader)}</div>` : ""}
      <ul class="curriculum-list" style="margin-top:0;">
        ${t.benefits.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
      </ul>
      ${expanded ? `
        <details style="margin-top:6px;">
          <summary style="cursor:pointer;font-size:12.5px;font-weight:700;color:var(--gold);padding:6px 0;">View Included Curriculum (${t.curriculum.length} topics)</summary>
          <ul class="curriculum-list">${t.curriculum.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
        </details>
      ` : ""}
      <div style="margin-top:auto;padding-top:10px;display:grid;gap:8px;">
        <button type="button" class="${t.isSupreme ? "btn-primary btn-gold" : "btn-primary"} btn-full" data-checkout-tier="${escapeHtml(t.name)}">
          ${isCurrent ? `CURRENT PREVIEW: ${escapeHtml(t.name)}` : escapeHtml(t.cta)}
        </button>
      </div>
    </article>
  `;
}

// ---------- Home ----------
function renderHome() {
  const heroHeading = byId("heroHeading");
  const heroSubtitle = byId("heroSubtitle");
  const nameEl = byId("homeInstructorName");
  const bioEl = byId("homeInstructorBio");
  if (heroHeading) heroHeading.textContent = state.heroHeading;
  if (heroSubtitle) heroSubtitle.textContent = state.heroSubtitle;
  if (nameEl) nameEl.textContent = state.instructorName;
  if (bioEl) bioEl.textContent = state.instructorBio;

  const featured = byId("homeFeaturedCourses");
  if (featured) {
    featured.innerHTML = getAllCourses().slice(0, 3).map(buildCourseCard).join("");
    bindCourseCardClicks(featured);
  }

  const plans = byId("homePlansGrid");
  if (plans) {
    plans.innerHTML = ["BASIC", "STANDARD", "NOBEL", "SUPREME"].map((k) => buildPlanCard(k, false)).join("");
    bindCheckoutButtons(plans);
  }

  const reviewsGrid = byId("homeReviewsGrid");
  if (reviewsGrid) {
    if (!state.reviews.length) {
      reviewsGrid.innerHTML = `
        <div class="card" style="grid-column:1 / -1;text-align:center;color:var(--text-secondary);">
          No verified student reviews published yet. Real reviews appear only after verified student submission and admin approval.
        </div>`;
    } else {
      reviewsGrid.innerHTML = state.reviews.map((r) => `
        <article class="card">
          <div style="color:var(--gold);margin-bottom:6px;">${"★".repeat(Math.max(1, Math.min(5, Number(r.rating) || 5)))}</div>
          <p style="margin:0 0 10px;color:var(--text-secondary);font-size:14px;">"${escapeHtml(r.text)}"</p>
          <div style="font-size:12.5px;font-weight:700;">${escapeHtml(r.author)}</div>
        </article>
      `).join("");
    }
  }

  renderFaqs("homeFaqList");
}

function renderFaqs(targetId) {
  const host = byId(targetId);
  if (!host) return;
  host.innerHTML = FAQS.map(([q, a]) => `
    <div class="card faq-item" role="button" tabindex="0">
      <div class="faq-head">
        <span>${escapeHtml(q)}</span>
        <span class="faq-toggle">+</span>
      </div>
      <div class="faq-answer">${escapeHtml(a)}</div>
    </div>
  `).join("");
  host.querySelectorAll(".faq-item").forEach((item) => {
    const toggle = () => item.classList.toggle("open");
    item.addEventListener("click", toggle);
    item.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });
  });
}

// ---------- Courses & Published Videos ----------
function renderCourses() {
  const chips = byId("courseCategoryChips");
  const cats = ["ALL", "ACOUSTIC", "ELECTRIC", "LEAD", "THEORY"];
  if (chips) {
    chips.innerHTML = cats.map((c) => `
      <button type="button" class="chip ${selectedCourseCat === c ? "active" : ""}" data-cat="${c}">
        ${c === "ALL" ? "All Tracks" : c}
      </button>
    `).join("");
    chips.querySelectorAll("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedCourseCat = btn.getAttribute("data-cat");
        renderCourses();
      });
    });
  }

  const q = (byId("courseSearch")?.value || "").trim().toLowerCase();
  const filtered = getAllCourses().filter((c) => {
    const catOk = selectedCourseCat === "ALL" || c.cat === selectedCourseCat;
    const text = `${c.title} ${c.desc} ${c.cat} ${c.tier}`.toLowerCase();
    return catOk && (!q || text.includes(q));
  });

  const grid = byId("coursesGrid");
  if (grid) {
    if (!filtered.length) {
      grid.innerHTML = `<div class="card" style="grid-column:1 / -1;text-align:center;color:var(--text-secondary);">No courses match your search filter.</div>`;
    } else {
      grid.innerHTML = filtered.map(buildCourseCard).join("");
      bindCourseCardClicks(grid);
    }
  }
}

function renderStudentPublishedVideos() {
  const host = byId("studentPublishedVideosGrid");
  if (!host) return;
  revokeAllSongsPreviewUrls(host);
  // Strictly show ONLY PUBLISHED videos to students
  const pubVideos = state.videos.filter((v) => v.status === "PUBLISHED");
  if (!pubVideos.length) {
    host.innerHTML = `<div class="card" style="grid-column:1 / -1;text-align:center;color:var(--text-secondary);">No published video uploads yet. Private/Draft videos stay hidden until published from Admin → Video Management.</div>`;
    return;
  }
  host.innerHTML = pubVideos.map((v) => `
    <article class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
        <span class="badge badge-${escapeHtml(v.tier)}">${escapeHtml(v.tier)}</span>
        <span class="badge badge-PUBLISHED">PUBLISHED</span>
      </div>
      <h3 style="font-size:17px;margin-bottom:6px;">${escapeHtml(v.title)}</h3>
      <p style="margin:0 0 10px;color:var(--text-secondary);font-size:13px;">${escapeHtml(v.desc || "Published lesson video.")}</p>
      <div class="meta-line" style="margin-bottom:10px;">${escapeHtml(formatBytes(v.size))} · Published ${escapeHtml(v.publishedAt || v.createdAt)}</div>
      <button type="button" class="btn-primary btn-sm btn-full" data-play-pub-vid="${escapeHtml(v.id)}">
        ${canAccessTier(v.tier) ? "▶ Watch Video" : `Requires ${escapeHtml(v.tier)} Tier`}
      </button>
    </article>
  `).join("");

  host.querySelectorAll("[data-play-pub-vid]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const vid = pubVideos.find((x) => x.id === btn.getAttribute("data-play-pub-vid"));
      if (!vid) return;
      if (!canAccessTier(vid.tier)) {
        showToast(`Switch preview tier to ${vid.tier} or higher to watch this video.`, true);
        return;
      }
      await openMediaPreviewModal("video", vid);
    });
  });
}

function bindCourseCardClicks(container) {
  container.querySelectorAll("[data-open-course]").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.getAttribute("data-open-course");
      const course = getAllCourses().find((c) => c.id === id);
      if (course) openCourseModal(course);
    });
  });
}

function openCourseModal(course) {
  const unlocked = canAccessTier(course.tier);
  const pubVideos = state.videos.filter((v) => v.status === "PUBLISHED" && v.courseId === course.id);

  openModal(`
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px;">
      <div>
        <span class="badge badge-${escapeHtml(course.tier)}">${escapeHtml(course.tier)} · ${escapeHtml(course.diff)}</span>
        <h2 style="margin-top:8px;">${escapeHtml(course.title)}</h2>
      </div>
      <button type="button" class="btn-outline btn-sm" data-close-modal aria-label="Close">✕</button>
    </div>
    <img src="${escapeHtml(course.img || "/assets/img_course_acoustic.jpg")}" alt="${escapeHtml(course.title)}" style="width:100%;height:200px;object-fit:cover;border-radius:16px;margin-bottom:14px;" />
    <p style="color:var(--text-secondary);font-size:14px;margin:0 0 14px;">${escapeHtml(course.desc)}</p>
    ${!unlocked ? `
      <div class="card card-gold-border" style="margin-bottom:16px;">
        <strong>Tier Required: ${escapeHtml(course.tier)}</strong>
        <p style="margin:6px 0 10px;color:var(--text-secondary);font-size:13px;">Upgrade your preview tier to test lesson completion tracking.</p>
        <button type="button" class="btn-primary btn-sm" id="modalUpgradeBtn">View ${escapeHtml(course.tier)} Plan</button>
      </div>
    ` : ""}
    <h4 style="margin-bottom:10px;">Lessons (${course.lessons.length})</h4>
    <div class="list-stack">
      ${course.lessons.map((l) => {
        const done = state.completedLessons.includes(l.id);
        const allow = unlocked || l.preview;
        return `
          <div class="card list-row" style="padding:12px 14px;">
            <div>
              <div style="font-weight:600;font-size:14px;">${escapeHtml(l.title)} ${l.preview ? `<span class="badge badge-ok" style="margin-left:6px;">Free Preview</span>` : ""}</div>
              <div class="meta-line">${escapeHtml(l.dur)}</div>
            </div>
            <button type="button" class="btn-outline btn-sm ${done ? "btn-success" : ""}" data-toggle-lesson="${escapeHtml(l.id)}" ${allow ? "" : "disabled"}>
              ${done ? "✓ Completed" : allow ? "Mark Done" : "Locked"}
            </button>
          </div>
        `;
      }).join("")}
    </div>
    ${pubVideos.length ? `
      <h4 style="margin:18px 0 10px;">Published Video Uploads (${pubVideos.length})</h4>
      <div class="list-stack">
        ${pubVideos.map((v) => `
          <div class="card list-row">
            <div>
              <strong>${escapeHtml(v.title)}</strong>
              <div class="meta-line">${escapeHtml(formatBytes(v.size))}</div>
            </div>
            <button type="button" class="btn-primary btn-sm" data-watch-vid="${escapeHtml(v.id)}" ${unlocked ? "" : "disabled"}>▶ Play</button>
          </div>
        `).join("")}
      </div>
    ` : ""}
  `, (modal) => {
    modal.querySelector("#modalUpgradeBtn")?.addEventListener("click", () => {
      closeModal();
      navigateTo("memberships");
    });
    modal.querySelectorAll("[data-toggle-lesson]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const lid = btn.getAttribute("data-toggle-lesson");
        const idx = state.completedLessons.indexOf(lid);
        if (idx >= 0) {
          state.completedLessons.splice(idx, 1);
          btn.classList.remove("btn-success");
          btn.textContent = "Mark Done";
        } else {
          state.completedLessons.push(lid);
          btn.classList.add("btn-success");
          btn.textContent = "✓ Completed";
        }
        saveState();
        renderCourses();
        renderDashboard();
      });
    });
    modal.querySelectorAll("[data-watch-vid]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const v = pubVideos.find((x) => x.id === btn.getAttribute("data-watch-vid"));
        if (v) await openMediaPreviewModal("video", v);
      });
    });
  });
}

// ---------- Memberships & Checkout Preview ----------
function renderMemberships() {
  const switcher = byId("tierSwitcherRow");
  if (switcher) {
    switcher.innerHTML = ["BASIC", "STANDARD", "NOBEL", "SUPREME"].map((t) => `
      <button type="button" class="chip ${state.previewTier === t ? "active" : ""}" data-switch-tier="${t}">
        ${t} (${escapeHtml(TIERS[t].price)})
      </button>
    `).join("");
    switcher.querySelectorAll("[data-switch-tier]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.previewTier = btn.getAttribute("data-switch-tier");
        saveState();
        updateTopBadges();
        renderMemberships();
        showToast(`Preview tier switched to ${state.previewTier} (no billing performed).`);
      });
    });
  }

  const grid = byId("membershipsFullGrid");
  if (grid) {
    grid.innerHTML = ["BASIC", "STANDARD", "NOBEL", "SUPREME"].map((k) => buildPlanCard(k, true)).join("");
    bindCheckoutButtons(grid);
  }
}

function bindCheckoutButtons(container) {
  container.querySelectorAll("[data-checkout-tier]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-checkout-tier");
      openCheckoutModal(key);
    });
  });
}

const CHECKOUT_BASE_PRICES = { BASIC: 599, STANDARD: 999, NOBEL: 1999, SUPREME: 9999 };
const CYCLE_LABELS = {
  FIRST_CYCLE: "Applies to the first billing cycle only.",
  FIXED_CYCLES: "Applies to a fixed number of billing cycles.",
  ALL_CYCLES: "Applies to every eligible billing cycle."
};

function openCheckoutModal(tierKey) {
  const t = TIERS[tierKey];
  if (!t) return;
  const originalPrice = CHECKOUT_BASE_PRICES[tierKey] || 599;
  let appliedCoupon = null;

  openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
      <span class="badge badge-${escapeHtml(t.name)}">CHECKOUT PREVIEW · ${escapeHtml(t.name)}</span>
      <button type="button" class="btn-outline btn-sm" data-close-modal>✕</button>
    </div>
    <h2>${escapeHtml(t.name)} — ${escapeHtml(t.price)} <small style="color:var(--text-secondary);font-size:15px;">${escapeHtml(t.billing)}</small></h2>
    <p style="color:var(--text-secondary);font-size:13.5px;margin:8px 0 14px;">
      ${serverConfig.razorpay.configured
        ? "Razorpay server keys detected. Order amounts are verified strictly on the server via /api/create-checkout and signed webhooks."
        : "Razorpay server verification & webhook signing are NOT connected in this static preview. No payment will be charged."}
    </p>
    ${tierKey === "BASIC" ? `
      <div class="card card-gold-border" style="margin-bottom:14px;font-size:13px;color:var(--text-secondary);">
        <strong>Pricing Update Notice:</strong> New BASIC enrollments are <strong>₹599/month</strong> (updated from ₹499/month). Existing BASIC subscribers are never auto-repriced without Razorpay's approved migration and customer-notification flow.
      </div>
    ` : ""}

    <div class="card" style="background:rgba(12,12,24,0.8);margin-bottom:14px;padding:14px;">
      <label class="field-label" for="checkoutCouponInput" style="margin-top:0;">HAVE A COUPON?</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <input id="checkoutCouponInput" class="input" type="text" placeholder="ENTER COUPON CODE" maxlength="32" style="flex:1;min-width:160px;text-transform:uppercase;" />
        <button type="button" class="btn-outline btn-sm" id="applyCheckoutCouponBtn">APPLY</button>
      </div>
      <div id="checkoutCouponFeedback" style="font-size:12px;margin-top:8px;color:var(--text-secondary);"></div>
    </div>

    <div class="card" id="checkoutPriceBreakdown" style="background:rgba(8,8,16,0.7);margin-bottom:14px;padding:14px;font-size:13.5px;"></div>

    <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;">
      <button type="button" class="btn-outline btn-sm" data-close-modal>Close</button>
      <button type="button" class="btn-primary btn-sm" id="applyPreviewTierBtn">Preview ${escapeHtml(t.name)} Access Locally</button>
    </div>
  `, (modal) => {
    const breakdown = modal.querySelector("#checkoutPriceBreakdown");
    const feedback = modal.querySelector("#checkoutCouponFeedback");
    const input = modal.querySelector("#checkoutCouponInput");

    const renderBreakdown = () => {
      const discount = appliedCoupon ? appliedCoupon.discountAmount : 0;
      const finalPrice = Math.max(0, originalPrice - discount);
      const isZero = finalPrice === 0;
      breakdown.innerHTML = `
        <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
          <span style="color:var(--text-secondary);">Original Price</span>
          <strong>₹${originalPrice.toLocaleString("en-IN")} ${escapeHtml(t.billing)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
          <span style="color:var(--text-secondary);">Discount ${appliedCoupon ? `(${escapeHtml(appliedCoupon.code)})` : ""}</span>
          <strong style="color:${discount > 0 ? "#86efac" : "var(--text-muted)"};">${discount > 0 ? `-₹${discount.toLocaleString("en-IN")}` : "₹0"}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;border-top:1px solid var(--outline);padding-top:8px;font-size:15px;">
          <span>Final Payable</span>
          <strong style="color:${isZero ? "var(--gold)" : "var(--neon)"};">₹${finalPrice.toLocaleString("en-IN")}</strong>
        </div>
        <div style="font-size:12px;color:var(--text-muted);margin-top:8px;">
          ${tierKey === "SUPREME"
            ? "One-time payment for lifetime recorded-course access."
            : (appliedCoupon ? (CYCLE_LABELS[appliedCoupon.cycleDuration] || CYCLE_LABELS.FIRST_CYCLE) : "Recurring monthly billing until cancelled.")}
          ${isZero ? " <strong style='color:#86efac;'>100% coupon qualifies for legitimate zero-cost enrollment (no fake payment created).</strong>" : ""}
        </div>
      `;
    };
    renderBreakdown();

    modal.querySelector("#applyCheckoutCouponBtn")?.addEventListener("click", async () => {
      const code = String(input?.value || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      if (!code) {
        feedback.style.color = "var(--warning)";
        feedback.textContent = "Enter a coupon code first.";
        return;
      }

      // Prefer server-side validation endpoint when Supabase is configured
      if (serverConfig.supabase?.configured) {
        feedback.style.color = "var(--text-secondary)";
        feedback.textContent = "Validating coupon on server…";
        try {
          const r = await fetch("/api/validate-coupon", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tier: tierKey, code })
          });
          const data = await r.json();
          if (!r.ok) throw new Error(data.error || "Coupon rejected.");
          appliedCoupon = {
            code: data.code,
            discountAmount: data.discountAmount,
            cycleDuration: data.cycleDuration,
            source: "server"
          };
          feedback.style.color = "#86efac";
          feedback.textContent = `Server-verified coupon ${data.code} applied!`;
          renderBreakdown();
          return;
        } catch (err) {
          appliedCoupon = null;
          feedback.style.color = "var(--error)";
          feedback.textContent = err.message || "Coupon validation failed.";
          renderBreakdown();
          return;
        }
      }

      // Transparent local preview validation (does NOT grant paid server access)
      const localMatch = (state.customCoupons || []).find((c) => c.code === code);
      if (!localMatch || localMatch.active === false) {
        appliedCoupon = null;
        feedback.style.color = "var(--error)";
        feedback.textContent = "Coupon not found or inactive in local preview.";
        renderBreakdown();
        return;
      }
      const allowed = Array.isArray(localMatch.applicableTiers)
        ? localMatch.applicableTiers
        : (String(localMatch.tier || "ALL").includes(tierKey) || localMatch.tier === "ALL" ? ["ALL"] : []);
      if (!allowed.includes("ALL") && !allowed.includes(tierKey)) {
        appliedCoupon = null;
        feedback.style.color = "var(--error)";
        feedback.textContent = `Coupon ${code} does not apply to ${tierKey}.`;
        renderBreakdown();
        return;
      }
      const now = Date.now();
      if (localMatch.startDate && new Date(localMatch.startDate).getTime() > now) {
        appliedCoupon = null;
        feedback.style.color = "var(--error)";
        feedback.textContent = "This coupon is not active yet.";
        renderBreakdown();
        return;
      }
      if (localMatch.expiresAt && new Date(localMatch.expiresAt).getTime() < now) {
        appliedCoupon = null;
        feedback.style.color = "var(--error)";
        feedback.textContent = "This coupon has expired.";
        renderBreakdown();
        return;
      }
      const dtype = localMatch.discountType || "PERCENTAGE";
      const dval = Number(localMatch.discountValue ?? localMatch.pct ?? 0);
      const discountAmount = dtype === "FIXED"
        ? Math.min(originalPrice, Math.round(dval))
        : Math.min(originalPrice, Math.round((originalPrice * Math.min(100, dval)) / 100));
      appliedCoupon = {
        code: localMatch.code,
        discountAmount,
        cycleDuration: localMatch.cycleDuration || "FIRST_CYCLE",
        source: "local"
      };
      feedback.style.color = "#86efac";
      feedback.textContent = `Local preview coupon ${localMatch.code} applied (final enforcement requires server /api/validate-coupon).`;
      renderBreakdown();
    });

    modal.querySelector("#applyPreviewTierBtn")?.addEventListener("click", () => {
      state.previewTier = tierKey;
      saveState();
      updateTopBadges();
      renderMemberships();
      renderDashboard();
      renderLiveClasses();
      closeModal();
      showToast(appliedCoupon && appliedCoupon.discountAmount >= originalPrice
        ? `Local preview switched to ${tierKey} with 100% coupon ${appliedCoupon.code} (zero-cost preview; no payment record created).`
        : `Local preview switched to ${tierKey} (${t.price}). No real payment processed.`);
    });
  });
}

// ---------- Live Classes ----------
function renderLiveClasses() {
  const tzEl = byId("timezoneLabel");
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tzEl) tzEl.textContent = `Displayed in your timezone (${tz}). Capacity target configurable up to 2,000 seats.`;
  } catch { /* ignore */ }

  const waPhone = byId("stuWaPhone");
  const waOpt = byId("stuWaOptIn");
  if (waPhone) waPhone.value = state.whatsappOptIn.phone || "";
  if (waOpt) waOpt.checked = Boolean(state.whatsappOptIn.optedIn);

  const banner = byId("liveEligibilityBanner");
  const hasLiveAccess = state.previewTier === "NOBEL" || state.previewTier === "SUPREME";
  if (banner) {
    banner.innerHTML = hasLiveAccess
      ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div>
            <span class="badge badge-ok">Live Access Active (${escapeHtml(state.previewTier)})</span>
            <p style="margin:6px 0 0;color:var(--text-secondary);font-size:13.5px;">
              ${state.previewTier === "NOBEL" ? "Includes 2 live guitar classes per week while subscription stays active." : `Includes 3 live guitar classes per week (${escapeHtml(state.supremeDuration)}).`}
            </p>
          </div>
          <span class="badge badge-warn">Real broadcasts require Zoom / CDN server setup</span>
        </div>`
      : `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div>
            <span class="badge badge-warn">Live Classes Locked on ${escapeHtml(state.previewTier)}</span>
            <p style="margin:6px 0 0;color:var(--text-secondary);font-size:13.5px;">Upgrade to <strong>NOBEL (₹1,999/mo · 2/wk)</strong> or <strong>SUPREME (₹9,999 one-time · 3/wk)</strong> to reserve seats.</p>
          </div>
          <button type="button" class="btn-primary btn-sm" id="liveUpgradeBtn">View Plans</button>
        </div>`;
    banner.querySelector("#liveUpgradeBtn")?.addEventListener("click", () => navigateTo("memberships"));
  }

  const grid = byId("liveClassesGrid");
  if (!grid) return;
  if (!state.liveClasses.length) {
    grid.innerHTML = `<div class="card" style="grid-column:1 / -1;text-align:center;color:var(--text-secondary);">No live classes scheduled yet.</div>`;
    return;
  }

  grid.innerHTML = state.liveClasses.map((lc) => {
    const eligible = tierRank(state.previewTier) >= tierRank(lc.tier);
    const reserved = state.reservedClasses.includes(lc.id);
    const waitlisted = state.waitlistedClasses.includes(lc.id);
    const capacity = Math.min(2000, Math.max(1, Number(lc.max) || 200));
    const booked = Math.min(capacity, Number(lc.booked) || 0);
    const full = booked >= capacity;
    const providerLabel = lc.provider === "IN_APP" ? "In-App Broadcast" : "Zoom Meeting";

    let actionBtn = "";
    if (lc.status === "LIVE" && eligible) {
      actionBtn = `<button type="button" class="btn-primary btn-sm" data-join-live="${escapeHtml(lc.id)}">Join Live Class</button>`;
    } else if (lc.status === "CANCELLED" || lc.status === "COMPLETED") {
      actionBtn = `<span class="badge badge-${escapeHtml(lc.status)}">${escapeHtml(lc.status)}</span>`;
    } else if (!eligible) {
      actionBtn = `<button type="button" class="btn-outline btn-sm" disabled>Requires ${escapeHtml(lc.tier)}</button>`;
    } else if (reserved) {
      actionBtn = `<button type="button" class="btn-outline btn-danger btn-sm" data-cancel-live="${escapeHtml(lc.id)}">Cancel Seat</button>`;
    } else if (waitlisted) {
      actionBtn = `<button type="button" class="btn-outline btn-sm" data-cancel-wait="${escapeHtml(lc.id)}">Leave Waitlist</button>`;
    } else if (full) {
      actionBtn = `<button type="button" class="btn-outline btn-sm" data-wait-live="${escapeHtml(lc.id)}">Join Waitlist</button>`;
    } else {
      actionBtn = `<button type="button" class="btn-primary btn-sm" data-book-live="${escapeHtml(lc.id)}">Reserve Seat</button>`;
    }

    return `
      <article class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="badge badge-${escapeHtml(lc.tier)}">${escapeHtml(lc.tier)}+</span>
          <span class="badge badge-${escapeHtml(lc.status)}">${escapeHtml(lc.status)}</span>
        </div>
        <h3 style="font-size:18px;">${escapeHtml(lc.title)}</h3>
        <p style="margin:0;color:var(--text-secondary);font-size:13.5px;">${escapeHtml(lc.desc)}</p>
        <div class="meta-line" style="margin-top:0;">
          ${escapeHtml(lc.date)} · ${escapeHtml(lc.time)} (${escapeHtml(lc.timezone || "Asia/Kolkata")}) · ${escapeHtml(lc.dur)} min · ${escapeHtml(providerLabel)}
        </div>
        <div class="progress-track">
          <div class="progress-fill ${full ? "" : "green"}" style="width:${Math.round((booked / capacity) * 100)}%;"></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:auto;">
          <span style="font-family:var(--font-mono);font-size:11.5px;color:var(--text-secondary);">${booked} / ${capacity} seats${waitlisted ? " · Waitlisted" : ""}</span>
          ${actionBtn}
        </div>
      </article>
    `;
  }).join("");

  grid.querySelectorAll("[data-book-live]").forEach((b) => {
    b.addEventListener("click", () => {
      const lc = state.liveClasses.find((x) => x.id === b.getAttribute("data-book-live"));
      if (!lc) return;
      if (!state.reservedClasses.includes(lc.id)) {
        state.reservedClasses.push(lc.id);
        lc.booked = Math.min(Number(lc.max) || 2000, (Number(lc.booked) || 0) + 1);
        saveState();
        renderLiveClasses();
        renderDashboard();
        showToast(`Seat reserved locally for "${lc.title}". Atomic capacity enforcement uses /supabase/schema.sql in production.`);
      }
    });
  });

  grid.querySelectorAll("[data-cancel-live]").forEach((b) => {
    b.addEventListener("click", () => {
      const id = b.getAttribute("data-cancel-live");
      const lc = state.liveClasses.find((x) => x.id === id);
      state.reservedClasses = state.reservedClasses.filter((x) => x !== id);
      if (lc) lc.booked = Math.max(0, (Number(lc.booked) || 0) - 1);
      saveState();
      renderLiveClasses();
      renderDashboard();
      showToast("Reservation cancelled locally.");
    });
  });

  grid.querySelectorAll("[data-wait-live]").forEach((b) => {
    b.addEventListener("click", () => {
      const id = b.getAttribute("data-wait-live");
      if (!state.waitlistedClasses.includes(id)) {
        state.waitlistedClasses.push(id);
        saveState();
        renderLiveClasses();
        showToast("Added to waitlist locally.");
      }
    });
  });

  grid.querySelectorAll("[data-cancel-wait]").forEach((b) => {
    b.addEventListener("click", () => {
      const id = b.getAttribute("data-cancel-wait");
      state.waitlistedClasses = state.waitlistedClasses.filter((x) => x !== id);
      saveState();
      renderLiveClasses();
      showToast("Removed from waitlist.");
    });
  });

  grid.querySelectorAll("[data-join-live]").forEach((b) => {
    b.addEventListener("click", () => {
      const lc = state.liveClasses.find((x) => x.id === b.getAttribute("data-join-live"));
      if (!lc) return;
      const safeZoom = validateSafeUrl(lc.zoomLink);
      if (lc.provider === "ZOOM" && safeZoom) {
        openModal(`
          <div class="eyebrow">Authorized Zoom Link</div>
          <h3 style="margin-bottom:8px;">${escapeHtml(lc.title)}</h3>
          <p style="color:var(--text-secondary);font-size:13.5px;margin:0 0 16px;">Verify you are signed in with your enrolled account before joining. In production, Zoom URLs are issued server-side per attendee.</p>
          <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
            <button type="button" class="btn-outline btn-sm" data-close-modal>Cancel</button>
            <a class="btn-primary btn-sm" href="${escapeHtml(safeZoom)}" target="_blank" rel="noopener noreferrer">Open Zoom Session</a>
          </div>
        `);
      } else {
        openModal(`
          <div class="eyebrow">Live Session Not Connected</div>
          <h3 style="margin-bottom:8px;">${escapeHtml(lc.title)}</h3>
          <p style="color:var(--text-secondary);font-size:14px;margin:0 0 16px;">
            ${lc.provider === "ZOOM"
              ? "No authorized Zoom join URL is configured for this session yet, and Zoom Server-to-Server OAuth credentials are not connected."
              : "In-App Broadcast requires configuring a scalable live streaming provider (LIVE_STREAM_PROVIDER, API key, and secret) on the server."}
          </p>
          <button type="button" class="btn-outline btn-sm" data-close-modal>Close</button>
        `);
      }
    });
  });
}

// ---------- THE MUSIC STUDIO (Public Published Songs) ----------
async function renderPublishedSongs() {
  const host = byId("publishedSongsGrid");
  if (!host) return;
  revokeAllSongsPreviewUrls(host);

  const pubSongs = state.songs.filter((s) => s.status === "PUBLISHED");
  if (!pubSongs.length) {
    host.innerHTML = `<div class="card" style="grid-column:1 / -1;text-align:center;color:var(--text-secondary);">No published songs yet. Record or upload songs in Admin → Music Recording Studio and click <strong>Publish</strong> in Recorded Songs.</div>`;
    return;
  }

  host.innerHTML = pubSongs.map((s) => `
    <article class="card song-card">
      <div style="display:flex;gap:14px;align-items:center;margin-bottom:8px;">
        <img src="/assets/img_course_acoustic.jpg" alt="${escapeHtml(s.title)}" style="width:64px;height:64px;border-radius:12px;object-fit:cover;border:1px solid var(--outline);" />
        <div style="min-width:0;flex:1;">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:2px;">
            <strong style="font-size:16px;">${escapeHtml(s.title)}</strong>
            <span class="badge badge-PUBLISHED">PUBLISHED</span>
          </div>
          <div style="font-size:13px;color:var(--text-secondary);">${escapeHtml(s.artist || "Resident Guitarist")}</div>
          <div class="meta-line">${escapeHtml(formatBytes(s.size))} · ${escapeHtml(s.publishedAt || s.createdAt)}</div>
        </div>
      </div>
      <div id="songAudioSlot_${escapeHtml(s.id)}">
        <div class="meta-line">Loading local audio…</div>
      </div>
    </article>
  `).join("");

  for (const s of pubSongs) {
    const slot = host.querySelector(`#songAudioSlot_${CSS.escape(s.id)}`);
    if (!slot) continue;
    try {
      const blob = await getMediaBlob(s.blobKey);
      if (!blob) {
        slot.innerHTML = `<div class="meta-line" style="color:var(--warning);">Audio file missing from local IndexedDB storage.</div>`;
        continue;
      }
      const url = trackObjectUrl(blob);
      slot.innerHTML = `<audio controls preload="metadata" src="${escapeHtml(url)}" data-object-url="${escapeHtml(url)}"></audio>`;
    } catch {
      slot.innerHTML = `<div class="meta-line" style="color:var(--error);">Unable to load audio blob.</div>`;
    }
  }
}

// ---------- Practice Studio: 54-Chord Library ----------
function renderChordSvg(chord) {
  const w = 260;
  const h = 230;
  const left = 44;
  const top = 46;
  const colGap = 36;
  const rowGap = 36;
  const startFret = chord.start || 1;
  const stringNames = ["E", "A", "D", "G", "B", "e"];

  let svg = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${escapeHtml(chord.label)} chord fretboard diagram">`;
  svg += `<rect x="0" y="0" width="${w}" height="${h}" rx="14" fill="#101020" stroke="#322c4f" />`;

  // Nut or fret indicator
  if (startFret === 1) {
    svg += `<line x1="${left}" y1="${top}" x2="${left + colGap * 5}" y2="${top}" stroke="#f5c542" stroke-width="5" stroke-linecap="round" />`;
  } else {
    svg += `<text x="16" y="${top + 22}" fill="#f5c542" font-size="12" font-family="JetBrains Mono, monospace" font-weight="700">${startFret}fr</text>`;
    svg += `<line x1="${left}" y1="${top}" x2="${left + colGap * 5}" y2="${top}" stroke="#6c5e99" stroke-width="2" />`;
  }

  // Horizontal frets
  for (let r = 1; r <= 4; r++) {
    const y = top + r * rowGap;
    svg += `<line x1="${left}" y1="${y}" x2="${left + colGap * 5}" y2="${y}" stroke="#443c6b" stroke-width="1.5" />`;
  }

  // Vertical strings
  for (let c = 0; c < 6; c++) {
    const x = left + c * colGap;
    const sw = c < 3 ? 2.1 : 1.3;
    svg += `<line x1="${x}" y1="${top}" x2="${x}" y2="${top + rowGap * 4}" stroke="#9a95bf" stroke-width="${sw}" />`;
    svg += `<text x="${x}" y="${h - 14}" fill="#8686a6" font-size="11" text-anchor="middle" font-family="JetBrains Mono, monospace">${stringNames[c]}</text>`;
  }

  // Optional barre bar
  if (chord.barre && chord.barre >= startFret && chord.barre < startFret + 4) {
    const firstStr = chord.frets.findIndex((f) => f === chord.barre);
    let lastStr = -1;
    chord.frets.forEach((f, idx) => {
      if (f === chord.barre) lastStr = idx;
    });
    if (firstStr >= 0 && lastStr > firstStr) {
      const y = top + (chord.barre - startFret + 0.5) * rowGap;
      svg += `<rect x="${left + firstStr * colGap - 11}" y="${y - 9}" width="${(lastStr - firstStr) * colGap + 22}" height="18" rx="9" fill="#9d4edd" opacity="0.88" />`;
    }
  }

  // X, O, and dots
  chord.frets.forEach((fret, c) => {
    const x = left + c * colGap;
    if (fret === -1) {
      svg += `<text x="${x}" y="${top - 16}" fill="#ef4444" font-size="15" font-weight="700" text-anchor="middle">×</text>`;
    } else if (fret === 0) {
      svg += `<circle cx="${x}" cy="${top - 20}" r="6.5" fill="none" stroke="#22c55e" stroke-width="2" />`;
    } else {
      const rel = fret - startFret;
      if (rel >= 0 && rel < 4) {
        const y = top + (rel + 0.5) * rowGap;
        const finger = chord.fingers?.[c] || "";
        svg += `<circle cx="${x}" cy="${y}" r="11" fill="#bf40ff" stroke="#ffffff" stroke-width="1.5" />`;
        if (finger) {
          svg += `<text x="${x}" y="${y + 4}" fill="#ffffff" font-size="11" font-weight="700" text-anchor="middle">${finger}</text>`;
        }
      }
    }
  });

  svg += `</svg>`;
  return svg;
}

function renderSelectedChord() {
  const chord = CHORDS.find((c) => c.name === selectedChordName) || CHORDS[0];
  if (!chord) return;
  const titleEl = byId("selectedChordTitle");
  const catEl = byId("selectedChordCat");
  const svgHost = byId("chordSvgHost");
  const fretsEl = byId("selectedChordFrets");
  const tipEl = byId("selectedChordTip");
  if (titleEl) titleEl.textContent = chord.label;
  if (catEl) catEl.textContent = chord.cat;
  if (svgHost) svgHost.innerHTML = renderChordSvg(chord);
  if (fretsEl) fretsEl.textContent = `Frets: [ ${chord.frets.map((f) => (f < 0 ? "X" : f)).join("  ")} ]`;
  if (tipEl) tipEl.textContent = chord.tip;
}

function renderChordLibrary() {
  const cats = ["All", "Major", "Minor", "7th", "Maj7", "Min7", "Sus", "Power", "Barre", "Dim/Aug", "Extended"];
  const chips = byId("chordFilterChips");
  if (chips) {
    chips.innerHTML = cats.map((cat) => `
      <button type="button" class="chip ${selectedChordCat === cat ? "active" : ""}" data-chord-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>
    `).join("");
    chips.querySelectorAll("[data-chord-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedChordCat = btn.getAttribute("data-chord-cat");
        renderChordLibrary();
      });
    });
  }

  const q = (byId("chordSearch")?.value || "").trim().toLowerCase();
  const list = CHORDS.filter((c) => {
    const catOk = selectedChordCat === "All" || c.cat === selectedChordCat;
    const textOk = !q || `${c.name} ${c.label} ${c.cat}`.toLowerCase().includes(q);
    return catOk && textOk;
  });

  const grid = byId("chordButtonsGrid");
  if (grid) {
    if (!list.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;color:var(--text-secondary);font-size:13px;">No chords match "${escapeHtml(q)}".</div>`;
    } else {
      grid.innerHTML = list.map((c) => `
        <button type="button" class="chip ${c.name === selectedChordName ? "active" : ""}" data-select-chord="${escapeHtml(c.name)}" style="justify-content:center;width:100%;">
          ${escapeHtml(c.name)}
        </button>
      `).join("");
      grid.querySelectorAll("[data-select-chord]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedChordName = btn.getAttribute("data-select-chord");
          renderSelectedChord();
          renderChordLibrary();
          const c = CHORDS.find((x) => x.name === selectedChordName);
          if (c) playChordStrum(c.frets);
        });
      });
    }
  }
  renderSelectedChord();
}

// ---------- Practice Studio: Tuner ----------
function renderTuner() {
  const host = byId("tunerButtonsGrid");
  if (!host) return;
  host.innerHTML = TUNING_NOTES.map((n) => `
    <button type="button" class="tuner-key" data-tune-freq="${n.freq}" data-tune-label="${escapeHtml(n.label)}" data-tune-name="${escapeHtml(n.name)}">
      <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">${escapeHtml(n.string)}</div>
      <div class="tuner-note">${escapeHtml(n.label)}</div>
      <div class="tuner-freq">${n.freq.toFixed(2)} Hz</div>
    </button>
  `).join("");
  host.querySelectorAll(".tuner-key").forEach((btn) => {
    btn.addEventListener("click", () => {
      host.querySelectorAll(".tuner-key").forEach((b) => b.classList.remove("playing"));
      btn.classList.add("playing");
      const freq = Number(btn.getAttribute("data-tune-freq"));
      const label = btn.getAttribute("data-tune-label");
      const name = btn.getAttribute("data-tune-name");
      playTuningNote(freq);
      const status = byId("tunerStatus");
      if (status) status.textContent = `Playing ${name} (${label}) — ${freq.toFixed(2)} Hz`;
      setTimeout(() => btn.classList.remove("playing"), 1200);
    });
  });
}

// ---------- Practice Studio: Precision Metronome ----------
function initMetronome() {
  metronome = new PrecisionMetronome((step, level) => {
    const dots = document.querySelectorAll("#metroBeatDots .beat-dot");
    dots.forEach((d, idx) => {
      d.classList.toggle("lit", idx === step);
    });
  });
  updateMetronomeUI();
}

function isCompoundSig(top, bottom) {
  return bottom === 8 && top >= 6 && top % 3 === 0;
}

function updateMetronomeUI() {
  if (!metronome) return;
  const bpmDisp = byId("metroBpmDisplay");
  const slider = byId("bpmSlider");
  const desc = byId("metroPulseDesc");
  const wrap = byId("pulseModeWrap");
  const dots = byId("metroBeatDots");
  const toggleBtn = byId("metroToggleBtn");

  if (bpmDisp) bpmDisp.textContent = String(metronome.bpm);
  if (slider) slider.value = String(metronome.bpm);
  const compound = isCompoundSig(metronome.top, metronome.bottom);
  if (wrap) wrap.style.display = compound ? "flex" : "none";

  if (desc) {
    if (compound && metronome.pulseMode === "pulse") {
      desc.textContent = `BPM · Dotted-quarter pulse (${metronome.top / 3} beats/bar in ${metronome.top}/${metronome.bottom})`;
    } else if (compound) {
      desc.textContent = `BPM · Eighth-note subdivision (${metronome.top} clicks/bar in ${metronome.top}/${metronome.bottom})`;
    } else {
      desc.textContent = `BPM · Beat unit 1/${metronome.bottom} (${metronome.top}/${metronome.bottom})`;
    }
  }

  if (dots) {
    const count = Math.min(32, metronome.top);
    dots.innerHTML = Array.from({ length: count }, (_, idx) => {
      const isPrimary = idx === 0;
      const isSecondary = compound && idx > 0 && idx % 3 === 0;
      const cls = isPrimary ? "beat-dot accent-dot" : isSecondary ? "beat-dot secondary-dot" : "beat-dot";
      return `<div class="${cls}" aria-label="Beat ${idx + 1}"></div>`;
    }).join("");
  }

  if (toggleBtn) {
    toggleBtn.textContent = metronome.running ? "STOP METRONOME" : "START METRONOME";
  }
}

function setTimeSignature(top, bottom) {
  const safeTop = Math.max(1, Math.min(32, Math.round(Number(top) || 4)));
  const safeBottom = [2, 4, 8, 16].includes(Number(bottom)) ? Number(bottom) : 4;
  metronome.top = safeTop;
  metronome.bottom = safeBottom;
  metronome.stepIndex = 0;

  const sigStr = `${safeTop}/${safeBottom}`;
  document.querySelectorAll("#timeSigRow [data-sig]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-sig") === sigStr);
  });
  const topInput = byId("customSigTop");
  const bottomSelect = byId("customSigBottom");
  if (topInput) topInput.value = String(safeTop);
  if (bottomSelect) bottomSelect.value = String(safeBottom);
  updateMetronomeUI();
}

// ---------- Practice Timer & History ----------
function formatDuration(totalSecs) {
  const s = Math.max(0, Math.floor(totalSecs));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function updateTimerDisplay() {
  const nowSecs = (timerElapsedMs + (timerRunning ? Date.now() - timerStartMs : 0)) / 1000;
  const el = byId("timerDisplay");
  if (el) el.textContent = formatDuration(nowSecs);
}

function renderPracticeHistory() {
  const totalMins = Math.round(state.practiceSessions.reduce((acc, s) => acc + (Number(s.secs) || 0), 0) / 60);
  const goal = Math.max(10, Number(state.weeklyGoal) || 180);
  const pct = Math.min(100, Math.round((totalMins / goal) * 100));

  const label = byId("practiceGoalLabel");
  const fill = byId("practiceGoalFill");
  if (label) label.textContent = `${totalMins} / ${goal} min`;
  if (fill) fill.style.width = `${pct}%`;

  const host = byId("practiceHistoryList");
  if (!host) return;
  if (!state.practiceSessions.length) {
    host.innerHTML = `<div style="color:var(--text-secondary);font-size:13px;">No sessions logged yet.</div>`;
    return;
  }
  host.innerHTML = state.practiceSessions.map((s) => `
    <div class="card list-row" style="padding:12px 14px;">
      <div>
        <strong style="font-size:14px;">${escapeHtml(s.focus)}</strong>
        <div class="meta-line">${formatDuration(s.secs)} · ${escapeHtml(s.bpm || 0)} BPM${s.label ? ` · ${escapeHtml(s.label)}` : ""}</div>
        ${s.notes ? `<div style="font-size:12.5px;color:var(--text-secondary);margin-top:2px;">${escapeHtml(s.notes)}</div>` : ""}
      </div>
      <button type="button" class="btn-outline btn-danger btn-sm" data-del-session="${escapeHtml(s.id)}">Delete</button>
    </div>
  `).join("");
  host.querySelectorAll("[data-del-session]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-del-session");
      state.practiceSessions = state.practiceSessions.filter((x) => x.id !== id);
      saveState();
      renderPracticeHistory();
      renderDashboard();
    });
  });
}

// ---------- Portfolio ----------
function renderPortfolio() {
  const nameEl = byId("portfolioArtistName");
  const bioEl = byId("portfolioArtistBio");
  if (nameEl) nameEl.textContent = state.instructorName;
  if (bioEl) bioEl.textContent = state.instructorBio;

  const grid = byId("portfolioGalleryGrid");
  if (!grid) return;
  grid.innerHTML = PORTFOLIO.map((p) => `
    <article class="card media-card">
      <div class="media-thumb">
        <img src="${escapeHtml(p.img)}" alt="${escapeHtml(p.title)}" loading="lazy" />
        <div class="thumb-badges">
          <span class="badge badge-STANDARD">${escapeHtml(p.type)}</span>
          <span class="badge">${escapeHtml(p.dur)}</span>
        </div>
      </div>
      <div class="media-body">
        <h3 style="font-size:18px;">${escapeHtml(p.title)}</h3>
        <p style="margin:0;color:var(--text-secondary);font-size:13.5px;">${escapeHtml(p.desc)}</p>
      </div>
    </article>
  `).join("");
}

// ---------- Student Dashboard ----------
function renderDashboard() {
  const totalMins = Math.round(state.practiceSessions.reduce((acc, s) => acc + (Number(s.secs) || 0), 0) / 60);
  const dashAvatar = byId("dashUserAvatar");
  if (dashAvatar) dashAvatar.innerHTML = getUserAvatarHtml(state, 58, state.previewTier === "SUPREME" ? "#f5c542" : "#bf40ff");
  if (byId("dashTierText")) byId("dashTierText").textContent = state.previewTier;
  if (byId("dashLessonsText")) byId("dashLessonsText").textContent = String(state.completedLessons.length);
  if (byId("dashPracticeText")) byId("dashPracticeText").textContent = `${totalMins} min`;
  if (byId("dashSeatsText")) byId("dashSeatsText").textContent = String(state.reservedClasses.length);

  if (byId("profName")) byId("profName").value = state.profileName;
  if (byId("profGoal")) byId("profGoal").value = String(state.weeklyGoal);

  const resHost = byId("dashReservationsList");
  if (resHost) {
    const items = state.liveClasses.filter((lc) =>
      state.reservedClasses.includes(lc.id) || state.waitlistedClasses.includes(lc.id)
    );
    if (!items.length) {
      resHost.innerHTML = `<div style="color:var(--text-secondary);font-size:13.5px;">No reservations yet.</div>`;
    } else {
      resHost.innerHTML = items.map((lc) => {
        const isRes = state.reservedClasses.includes(lc.id);
        return `
          <div class="card list-row" style="padding:12px 14px;">
            <div>
              <strong>${escapeHtml(lc.title)}</strong>
              <div class="meta-line">${escapeHtml(lc.date)} · ${escapeHtml(lc.time)} · ${escapeHtml(lc.provider)}</div>
            </div>
            <span class="badge ${isRes ? "badge-ok" : "badge-warn"}">${isRes ? "Reserved" : "Waitlisted"}</span>
          </div>
        `;
      }).join("");
    }
  }

  const progHost = byId("dashCoursesProgress");
  if (progHost) {
    progHost.innerHTML = getAllCourses().map((c) => {
      const done = c.lessons.filter((l) => state.completedLessons.includes(l.id)).length;
      const pct = c.lessons.length ? Math.round((done / c.lessons.length) * 100) : 0;
      return `
        <div class="card" style="padding:12px 14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
            <strong>${escapeHtml(c.title)}</strong>
            <span class="meta-line" style="margin:0;">${done}/${c.lessons.length} (${pct}%)</span>
          </div>
          <div class="progress-track"><div class="progress-fill ${pct === 100 ? "green" : ""}" style="width:${pct}%;"></div></div>
        </div>
      `;
    }).join("");
  }
}

// ---------- Admin Gate & 15-Section Console ----------
function renderAdmin() {
  const gate = byId("adminAuthGate");
  const consoleWrap = byId("adminConsoleWrap");
  const unlocked = Boolean(serverAuth.active || state.adminPreviewUnlocked);
  if (gate && consoleWrap) {
    gate.style.display = unlocked ? "none" : "block";
    consoleWrap.style.display = unlocked ? "block" : "none";
  }
  updateAdminModeLabels();
  if (!unlocked) return;

  const courses = getAllCourses();
  const pubVidCount = state.videos.filter((v) => v.status === "PUBLISHED").length;
  const pubSongCount = state.songs.filter((s) => s.status === "PUBLISHED").length;

  if (byId("kpiCourses")) byId("kpiCourses").textContent = String(courses.length);
  if (byId("kpiVideos")) byId("kpiVideos").textContent = `${pubVidCount} / ${state.videos.length}`;
  if (byId("kpiSongs")) byId("kpiSongs").textContent = `${pubSongCount} / ${state.songs.length}`;

  const role = getActiveStaffRole(state);
  const staffTabBtn = document.querySelector('#adminTabs [data-admin-tab="staff-mgmt"]');
  if (staffTabBtn) staffTabBtn.style.display = role === "SUPER_ADMIN" ? "" : "none";

  renderServerStatus();
  renderAdminCourses();
  renderAdminVideos();
  renderVideoApprovalQueue(getProfileCommunityCtx());
  renderAdminSongs();
  renderAdminLive();
  renderAdminWhatsApp();
  renderAdminSettings();
  renderAdminStudentManagement(getProfileCommunityCtx());
  renderAdminCommunityMgmt(getProfileCommunityCtx());
  renderStaffManagement(getProfileCommunityCtx());
  renderAdminCouponsPanel(getProfileCommunityCtx());
}

function renderAdminCourses() {
  const select = byId("vidUploadCourse");
  if (select) {
    select.innerHTML = getAllCourses().map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)}</option>`).join("");
  }

  const list = byId("adminCustomCoursesList");
  if (!list) return;
  if (!state.customCourses.length) {
    list.innerHTML = `<div style="color:var(--text-secondary);font-size:13px;">No custom courses added yet.</div>`;
    return;
  }
  list.innerHTML = state.customCourses.map((c) => `
    <div class="card list-row" style="padding:12px 14px;">
      <div>
        <strong>${escapeHtml(c.title)}</strong>
        <div class="meta-line">${escapeHtml(c.cat)} · ${escapeHtml(c.tier)}</div>
      </div>
      <button type="button" class="btn-outline btn-danger btn-sm" data-del-course="${escapeHtml(c.id)}">Delete</button>
    </div>
  `).join("");
  list.querySelectorAll("[data-del-course]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-del-course");
      openConfirmModal({
        title: "Delete Custom Course?",
        message: "This removes the custom course from your local browser preview.",
        onConfirm: () => {
          state.customCourses = state.customCourses.filter((x) => x.id !== id);
          saveState();
          renderAdminCourses();
          renderCourses();
          showToast("Custom course deleted.");
        }
      });
    });
  });
}

async function openMediaPreviewModal(kind, item) {
  let blob = null;
  try {
    blob = await getMediaBlob(item.blobKey);
  } catch {
    showToast("Failed to read media file from IndexedDB.", true);
    return;
  }
  if (!blob) {
    showToast("Media file not found in local IndexedDB storage.", true);
    return;
  }
  const url = trackObjectUrl(blob);
  const tag = kind === "video"
    ? `<video class="media-preview-box" controls playsinline src="${escapeHtml(url)}" data-object-url="${escapeHtml(url)}"></video>`
    : `<audio controls style="width:100%;" src="${escapeHtml(url)}" data-object-url="${escapeHtml(url)}"></audio>`;
  openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
      <div>
        <span class="badge badge-${escapeHtml(item.status)}">${escapeHtml(item.status)}</span>
        <h3 style="margin-top:6px;">${escapeHtml(item.title)}</h3>
      </div>
      <button type="button" class="btn-outline btn-sm" data-close-modal>✕</button>
    </div>
    ${tag}
    <p style="color:var(--text-secondary);font-size:12.5px;margin:10px 0 0;">${escapeHtml(item.desc || item.artist || "")} · ${escapeHtml(formatBytes(item.size))}</p>
  `);
}

function renderAdminVideos() {
  const host = byId("adminVideosList");
  if (!host) return;
  if (!state.videos.length) {
    host.innerHTML = `<div style="color:var(--text-secondary);font-size:13px;">No uploaded or recorded videos yet. Every new video starts as a private DRAFT.</div>`;
    return;
  }

  host.innerHTML = state.videos.map((v) => {
    const canPublish = v.status === "DRAFT" || v.status === "READY" || v.status === "UNPUBLISHED";
    const isPub = v.status === "PUBLISHED";
    return `
      <div class="card list-row" style="align-items:flex-start;">
        <div style="min-width:200px;flex:1;">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
            <strong>${escapeHtml(v.title)}</strong>
            <span class="badge badge-${escapeHtml(v.status)}">${escapeHtml(v.status)}</span>
            <span class="badge badge-${escapeHtml(v.tier)}">${escapeHtml(v.tier)}</span>
          </div>
          <div style="font-size:12.5px;color:var(--text-secondary);">${escapeHtml(v.desc || "Private video draft")}</div>
          <div class="meta-line">${escapeHtml(formatBytes(v.size))} · ${escapeHtml(v.mime || "video")} · Created ${escapeHtml(v.createdAt)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn-outline btn-sm" data-vid-preview="${escapeHtml(v.id)}">Preview</button>
          ${v.status === "DRAFT" ? `<button type="button" class="btn-outline btn-sm" data-vid-ready="${escapeHtml(v.id)}">Mark READY</button>` : ""}
          ${canPublish ? `<button type="button" class="btn-primary btn-sm" data-vid-publish="${escapeHtml(v.id)}">Publish</button>` : ""}
          ${isPub ? `<button type="button" class="btn-outline btn-sm" data-vid-unpub="${escapeHtml(v.id)}">Unpublish</button>` : ""}
          <button type="button" class="btn-outline btn-danger btn-sm" data-vid-del="${escapeHtml(v.id)}">Delete</button>
        </div>
      </div>
    `;
  }).join("");

  host.querySelectorAll("[data-vid-preview]").forEach((b) => {
    b.addEventListener("click", () => {
      const v = state.videos.find((x) => x.id === b.getAttribute("data-vid-preview"));
      if (v) openMediaPreviewModal("video", v);
    });
  });
  host.querySelectorAll("[data-vid-ready]").forEach((b) => {
    b.addEventListener("click", () => {
      const v = state.videos.find((x) => x.id === b.getAttribute("data-vid-ready"));
      if (!v) return;
      v.status = "READY";
      saveState();
      renderAdminVideos();
      showToast("Video marked READY (still hidden from students).");
    });
  });
  host.querySelectorAll("[data-vid-publish]").forEach((b) => {
    b.addEventListener("click", () => {
      const v = state.videos.find((x) => x.id === b.getAttribute("data-vid-publish"));
      if (!v) return;
      v.status = "PUBLISHED";
      v.publishedAt = new Date().toLocaleDateString();
      saveState();
      renderAdmin();
      renderStudentPublishedVideos();
      showToast(`"${v.title}" is now PUBLISHED in Courses.`);
    });
  });
  host.querySelectorAll("[data-vid-unpub]").forEach((b) => {
    b.addEventListener("click", () => {
      const v = state.videos.find((x) => x.id === b.getAttribute("data-vid-unpub"));
      if (!v) return;
      v.status = "UNPUBLISHED";
      saveState();
      renderAdmin();
      renderStudentPublishedVideos();
      showToast(`"${v.title}" unpublished and hidden from students.`);
    });
  });
  host.querySelectorAll("[data-vid-del]").forEach((b) => {
    b.addEventListener("click", () => {
      const v = state.videos.find((x) => x.id === b.getAttribute("data-vid-del"));
      if (!v) return;
      openConfirmModal({
        title: `Delete "${v.title}"?`,
        message: "This permanently deletes the video draft and its local IndexedDB media blob.",
        onConfirm: async () => {
          try { await deleteMediaBlob(v.blobKey); } catch { /* ignore */ }
          state.videos = state.videos.filter((x) => x.id !== v.id);
          saveState();
          renderAdmin();
          renderStudentPublishedVideos();
          showToast("Video deleted.");
        }
      });
    });
  });
}

function renderAdminSongs() {
  const host = byId("adminSongsList");
  if (!host) return;
  if (!state.songs.length) {
    host.innerHTML = `<div style="color:var(--text-secondary);font-size:13px;">No recorded or uploaded songs yet. Every new song starts as a private DRAFT.</div>`;
    return;
  }

  host.innerHTML = state.songs.map((s) => `
    <div class="card list-row" style="align-items:flex-start;">
      <div style="min-width:200px;flex:1;">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
          <strong>${escapeHtml(s.title)}</strong>
          <span class="badge badge-${escapeHtml(s.status)}">${escapeHtml(s.status)}</span>
        </div>
        <div style="font-size:12.5px;color:var(--text-secondary);">${escapeHtml(s.artist || "Resident Guitarist")}</div>
        <div class="meta-line">${escapeHtml(formatBytes(s.size))} · Created ${escapeHtml(s.createdAt)}</div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn-outline btn-sm" data-song-preview="${escapeHtml(s.id)}">Preview</button>
        ${s.status !== "PUBLISHED"
          ? `<button type="button" class="btn-primary btn-sm" data-song-pub="${escapeHtml(s.id)}">Publish</button>`
          : `<button type="button" class="btn-outline btn-sm" data-song-unpub="${escapeHtml(s.id)}">Unpublish</button>`}
        <button type="button" class="btn-outline btn-danger btn-sm" data-song-del="${escapeHtml(s.id)}">Delete</button>
      </div>
    </div>
  `).join("");

  host.querySelectorAll("[data-song-preview]").forEach((b) => {
    b.addEventListener("click", () => {
      const s = state.songs.find((x) => x.id === b.getAttribute("data-song-preview"));
      if (s) openMediaPreviewModal("audio", s);
    });
  });
  host.querySelectorAll("[data-song-pub]").forEach((b) => {
    b.addEventListener("click", () => {
      const s = state.songs.find((x) => x.id === b.getAttribute("data-song-pub"));
      if (!s) return;
      s.status = "PUBLISHED";
      s.publishedAt = new Date().toLocaleDateString();
      saveState();
      renderAdmin();
      renderPublishedSongs();
      showToast(`"${s.title}" published to THE MUSIC STUDIO.`);
    });
  });
  host.querySelectorAll("[data-song-unpub]").forEach((b) => {
    b.addEventListener("click", () => {
      const s = state.songs.find((x) => x.id === b.getAttribute("data-song-unpub"));
      if (!s) return;
      s.status = "UNPUBLISHED";
      saveState();
      renderAdmin();
      renderPublishedSongs();
      showToast(`"${s.title}" removed from public view.`);
    });
  });
  host.querySelectorAll("[data-song-del]").forEach((b) => {
    b.addEventListener("click", () => {
      const s = state.songs.find((x) => x.id === b.getAttribute("data-song-del"));
      if (!s) return;
      openConfirmModal({
        title: `Delete "${s.title}"?`,
        message: "This permanently removes the song draft and its local audio recording.",
        onConfirm: async () => {
          try { await deleteMediaBlob(s.blobKey); } catch { /* ignore */ }
          state.songs = state.songs.filter((x) => x.id !== s.id);
          saveState();
          renderAdmin();
          renderPublishedSongs();
          showToast("Song deleted.");
        }
      });
    });
  });
}

function renderAdminLive() {
  const host = byId("adminLiveList");
  if (!host) return;
  if (!state.liveClasses.length) {
    host.innerHTML = `<div style="color:var(--text-secondary);font-size:13px;">No live classes scheduled.</div>`;
    return;
  }

  host.innerHTML = state.liveClasses.map((lc) => `
    <div class="card" style="padding:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <strong>${escapeHtml(lc.title)}</strong>
        <span class="badge badge-${escapeHtml(lc.status)}">${escapeHtml(lc.status)}</span>
      </div>
      <div class="meta-line" style="margin-bottom:10px;">${escapeHtml(lc.date)} · ${escapeHtml(lc.time)} · ${escapeHtml(lc.tier)} · ${escapeHtml(lc.provider)} · Cap ${escapeHtml(lc.max)}</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <select class="select" style="width:auto;min-width:160px;padding:7px 10px;font-size:12.5px;" data-live-status="${escapeHtml(lc.id)}" aria-label="Status for ${escapeHtml(lc.title)}">
          ${LIVE_STATUSES.map((st) => `<option value="${st}" ${lc.status === st ? "selected" : ""}>${st}</option>`).join("")}
        </select>
        <button type="button" class="btn-outline btn-danger btn-sm" data-del-live="${escapeHtml(lc.id)}">Delete</button>
      </div>
    </div>
  `).join("");

  host.querySelectorAll("[data-live-status]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const lc = state.liveClasses.find((x) => x.id === sel.getAttribute("data-live-status"));
      if (!lc) return;
      lc.status = sel.value;
      saveState();
      renderAdminLive();
      renderLiveClasses();
      showToast(`Status updated to ${lc.status}.`);
    });
  });

  host.querySelectorAll("[data-del-live]").forEach((b) => {
    b.addEventListener("click", () => {
      const id = b.getAttribute("data-del-live");
      openConfirmModal({
        title: "Delete Live Class?",
        message: "This removes the scheduled live session from your local preview.",
        onConfirm: () => {
          state.liveClasses = state.liveClasses.filter((x) => x.id !== id);
          state.reservedClasses = state.reservedClasses.filter((x) => x !== id);
          state.waitlistedClasses = state.waitlistedClasses.filter((x) => x !== id);
          saveState();
          renderAdminLive();
          renderLiveClasses();
          showToast("Live class removed.");
        }
      });
    });
  });
}

function renderAdminWhatsApp() {
  const ws = state.whatsappSettings;
  if (byId("waAutoToggle")) byId("waAutoToggle").checked = Boolean(ws.autoReminders);
  if (byId("waLeadMinutes")) byId("waLeadMinutes").value = String(ws.leadMinutes || 240);
  if (byId("waReminderTpl")) byId("waReminderTpl").value = ws.reminderTemplate || "";
  if (byId("waLiveStartTpl")) byId("waLiveStartTpl").value = ws.liveStartTemplate || "";

  const logs = byId("waLogsList");
  if (!logs) return;
  if (!state.notificationLogs.length) {
    logs.innerHTML = `<div style="color:var(--text-secondary);font-size:13px;">No delivery logs yet. Real WhatsApp messages require official API credentials on the server.</div>`;
    return;
  }
  logs.innerHTML = state.notificationLogs.map((l) => `
    <div class="card list-row" style="padding:10px 12px;">
      <div>
        <strong style="font-size:13px;">${escapeHtml(l.event)}</strong>
        <div class="meta-line">${escapeHtml(l.time)} · ${escapeHtml(l.detail)}</div>
      </div>
      <span class="badge badge-warn">${escapeHtml(l.status)}</span>
    </div>
  `).join("");
}

function renderAdminSettings() {
  if (byId("setHeroHeading")) byId("setHeroHeading").value = state.heroHeading;
  if (byId("setHeroSubtitle")) byId("setHeroSubtitle").value = state.heroSubtitle;
  if (byId("setInstructorName")) byId("setInstructorName").value = state.instructorName;
  if (byId("setInstructorBio")) byId("setInstructorBio").value = state.instructorBio;
  if (byId("setSupremeDuration")) byId("setSupremeDuration").value = state.supremeDuration;
}

// ---------- Recording Studio Controls ----------
function setRecBadge(id, text, pulsing = false) {
  const el = byId(id);
  if (!el) return;
  el.innerHTML = pulsing ? `<span class="rec-dot"></span> ${escapeHtml(text)}` : escapeHtml(text);
}

function bindVideoStudio() {
  const preview = byId("vidLivePreview");
  const enableBtn = byId("vidEnableCamBtn");
  const startBtn = byId("vidStartRecBtn");
  const pauseBtn = byId("vidPauseRecBtn");
  const stopBtn = byId("vidStopRecBtn");
  const saveBtn = byId("vidSaveRecDraftBtn");

  enableBtn?.addEventListener("click", async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast("Camera recording is not supported in this browser.", true);
      return;
    }
    try {
      vidStream?.getTracks().forEach((t) => t.stop());
      vidStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      if (preview) {
        preview.src = "";
        preview.srcObject = vidStream;
        preview.muted = true;
        await preview.play().catch(() => {});
      }
      if (startBtn) startBtn.disabled = false;
      setRecBadge("vidRecBadge", "CAMERA READY", false);
      showToast("Camera & microphone ready.");
    } catch {
      showToast("Camera/microphone permission was denied or unavailable.", true);
    }
  });

  startBtn?.addEventListener("click", () => {
    if (!vidStream || !window.MediaRecorder) {
      showToast("Enable camera first or use a browser supporting MediaRecorder.", true);
      return;
    }
    try {
      const mime = pickSupportedMime(["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]);
      vidChunks = [];
      vidRecordedBlob = null;
      vidRecorder = new MediaRecorder(vidStream, mime ? { mimeType: mime } : undefined);
      vidRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) vidChunks.push(e.data);
      };
      vidRecorder.onstop = () => {
        const blobType = vidRecorder.mimeType || mime || "video/webm";
        vidRecordedBlob = new Blob(vidChunks, { type: blobType });
        if (vidRecordedBlob.size > MAX_VIDEO_BYTES) {
          vidRecordedBlob = null;
          showToast(`Recording exceeds ${formatBytes(MAX_VIDEO_BYTES)} local draft limit.`, true);
          return;
        }
        if (vidPreviewUrl) revokeObjectUrl(vidPreviewUrl);
        vidPreviewUrl = trackObjectUrl(vidRecordedBlob);
        if (preview) {
          preview.srcObject = null;
          preview.muted = false;
          preview.src = vidPreviewUrl;
        }
        if (saveBtn) saveBtn.disabled = false;
        setRecBadge("vidRecBadge", `DRAFT READY (${formatBytes(vidRecordedBlob.size)})`, false);
      };
      vidRecorder.start(500);
      vidRecState = "RECORDING";
      if (startBtn) startBtn.disabled = true;
      if (pauseBtn) { pauseBtn.disabled = false; pauseBtn.textContent = "Pause"; }
      if (stopBtn) stopBtn.disabled = false;
      if (saveBtn) saveBtn.disabled = true;
      setRecBadge("vidRecBadge", "RECORDING", true);
    } catch {
      showToast("Could not start video recording.", true);
    }
  });

  pauseBtn?.addEventListener("click", () => {
    if (!vidRecorder) return;
    if (vidRecState === "RECORDING") {
      vidRecorder.pause();
      vidRecState = "PAUSED";
      pauseBtn.textContent = "Resume";
      setRecBadge("vidRecBadge", "PAUSED", false);
    } else if (vidRecState === "PAUSED") {
      vidRecorder.resume();
      vidRecState = "RECORDING";
      pauseBtn.textContent = "Pause";
      setRecBadge("vidRecBadge", "RECORDING", true);
    }
  });

  stopBtn?.addEventListener("click", () => {
    if (vidRecorder && vidRecorder.state !== "inactive") vidRecorder.stop();
    vidStream?.getTracks().forEach((t) => t.stop());
    vidStream = null;
    vidRecState = "IDLE";
    if (startBtn) startBtn.disabled = true;
    if (pauseBtn) pauseBtn.disabled = true;
    if (stopBtn) stopBtn.disabled = true;
  });

  saveBtn?.addEventListener("click", async () => {
    if (!vidRecordedBlob) {
      showToast("Record a video before saving.", true);
      return;
    }
    const title = (byId("vidRecTitle")?.value || "").trim() || `Studio Recording ${new Date().toLocaleDateString()}`;
    const tier = byId("vidRecTier")?.value || "BASIC";
    const id = safeId("vid");
    const blobKey = `media_${id}`;
    try {
      await putMediaBlob(blobKey, vidRecordedBlob);
      state.videos.unshift({
        id,
        blobKey,
        title,
        desc: "Recorded in Video Recording Studio (local private draft).",
        courseId: getAllCourses()[0]?.id || "c_ba",
        tier,
        status: "DRAFT",
        size: vidRecordedBlob.size,
        mime: vidRecordedBlob.type,
        createdAt: new Date().toLocaleDateString()
      });
      saveState();
      vidRecordedBlob = null;
      if (byId("vidRecTitle")) byId("vidRecTitle").value = "";
      saveBtn.disabled = true;
      setRecBadge("vidRecBadge", "SAVED AS PRIVATE DRAFT", false);
      renderAdmin();
      showToast("Video saved strictly as a private DRAFT in Video Management.");
    } catch (e) {
      showToast(e.message || "Failed to store video draft.", true);
    }
  });
}

function bindMusicStudio() {
  const player = byId("audPreviewPlayer");
  const startBtn = byId("audStartRecBtn");
  const pauseBtn = byId("audPauseRecBtn");
  const stopBtn = byId("audStopRecBtn");
  const saveBtn = byId("songSaveDraftBtn");
  const fileInput = byId("songFileInput");

  startBtn?.addEventListener("click", async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast("Microphone recording is not supported in this browser.", true);
      return;
    }
    try {
      audStream?.getTracks().forEach((t) => t.stop());
      audStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickSupportedMime(["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]);
      audChunks = [];
      audRecordedBlob = null;
      audRecorder = new MediaRecorder(audStream, mime ? { mimeType: mime } : undefined);
      audRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audChunks.push(e.data);
      };
      audRecorder.onstop = () => {
        const blobType = audRecorder.mimeType || mime || "audio/webm";
        audRecordedBlob = new Blob(audChunks, { type: blobType });
        if (audRecordedBlob.size > MAX_AUDIO_BYTES) {
          audRecordedBlob = null;
          showToast(`Audio exceeds ${formatBytes(MAX_AUDIO_BYTES)} local draft limit.`, true);
          return;
        }
        if (audPreviewUrl) revokeObjectUrl(audPreviewUrl);
        audPreviewUrl = trackObjectUrl(audRecordedBlob);
        if (player) player.src = audPreviewUrl;
        setRecBadge("audRecBadge", `DRAFT READY (${formatBytes(audRecordedBlob.size)})`, false);
      };
      audRecorder.start(400);
      audRecState = "RECORDING";
      startBtn.disabled = true;
      if (pauseBtn) { pauseBtn.disabled = false; pauseBtn.textContent = "Pause"; }
      if (stopBtn) stopBtn.disabled = false;
      setRecBadge("audRecBadge", "RECORDING", true);
    } catch {
      showToast("Microphone permission was denied or unavailable.", true);
    }
  });

  pauseBtn?.addEventListener("click", () => {
    if (!audRecorder) return;
    if (audRecState === "RECORDING") {
      audRecorder.pause();
      audRecState = "PAUSED";
      pauseBtn.textContent = "Resume";
      setRecBadge("audRecBadge", "PAUSED", false);
    } else if (audRecState === "PAUSED") {
      audRecorder.resume();
      audRecState = "RECORDING";
      pauseBtn.textContent = "Pause";
      setRecBadge("audRecBadge", "RECORDING", true);
    }
  });

  stopBtn?.addEventListener("click", () => {
    if (audRecorder && audRecorder.state !== "inactive") audRecorder.stop();
    audStream?.getTracks().forEach((t) => t.stop());
    audStream = null;
    audRecState = "IDLE";
    if (startBtn) startBtn.disabled = false;
    if (pauseBtn) pauseBtn.disabled = true;
    if (stopBtn) stopBtn.disabled = true;
  });

  saveBtn?.addEventListener("click", async () => {
    const file = fileInput?.files?.[0] || null;
    let blob = audRecordedBlob;
    if (file) {
      if (!file.type.startsWith("audio/")) {
        showToast("Please select a valid audio file (MP3, WAV, M4A, WebM, OGG).", true);
        return;
      }
      if (file.size > MAX_AUDIO_BYTES) {
        showToast(`Audio file exceeds ${formatBytes(MAX_AUDIO_BYTES)} local draft limit.`, true);
        return;
      }
      blob = file;
    }
    if (!blob) {
      showToast("Record microphone audio or select an audio file first.", true);
      return;
    }

    const title = (byId("songTitleInput")?.value || "").trim() || (file ? file.name.replace(/\.[^.]+$/, "") : `Guitar Recording ${new Date().toLocaleDateString()}`);
    const artist = (byId("songArtistInput")?.value || "").trim() || state.instructorName;
    const id = safeId("song");
    const blobKey = `media_${id}`;
    try {
      await putMediaBlob(blobKey, blob);
      state.songs.unshift({
        id,
        blobKey,
        title,
        artist,
        status: "DRAFT",
        size: blob.size,
        mime: blob.type || "audio/webm",
        createdAt: new Date().toLocaleDateString()
      });
      saveState();
      audRecordedBlob = null;
      if (fileInput) fileInput.value = "";
      if (byId("songTitleInput")) byId("songTitleInput").value = "";
      setRecBadge("audRecBadge", "SAVED AS PRIVATE DRAFT", false);
      renderAdmin();
      showToast("Song saved as a private DRAFT. Publish it from Recorded Songs.");
    } catch (e) {
      showToast(e.message || "Failed to store audio draft.", true);
    }
  });
}

// ---------- Wire All Static Event Listeners ----------
function bindEvents() {
  // Navigation
  document.addEventListener("click", (e) => {
    const navEl = e.target.closest("[data-nav]");
    if (navEl) {
      e.preventDefault();
      navigateTo(navEl.getAttribute("data-nav"));
      return;
    }
    const trackEl = e.target.closest("[data-filter-cat]");
    if (trackEl) {
      selectedCourseCat = trackEl.getAttribute("data-filter-cat");
      navigateTo("courses");
    }
  });

  byId("menuToggle")?.addEventListener("click", () => {
    const menu = byId("mobileMenu");
    const toggle = byId("menuToggle");
    if (!menu) return;
    const open = menu.classList.toggle("open");
    toggle?.setAttribute("aria-expanded", String(open));
  });

  byId("modalBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "modalBackdrop") closeModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  window.addEventListener("popstate", () => {
    navigateTo(resolveRoute(window.location.pathname), false);
  });

  // Search inputs
  byId("courseSearch")?.addEventListener("input", renderCourses);
  byId("chordSearch")?.addEventListener("input", renderChordLibrary);

  // Studio Tabs
  document.querySelectorAll("#studioTabs [data-studio-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-studio-tab");
      document.querySelectorAll("#studioTabs .chip").forEach((c) => c.classList.toggle("active", c === btn));
      document.querySelectorAll(".studio-panel").forEach((p) => p.classList.toggle("active", p.id === `studio-${tab}`));
    });
  });

  // Chord strum button
  byId("strumChordBtn")?.addEventListener("click", () => {
    const c = CHORDS.find((x) => x.name === selectedChordName) || CHORDS[0];
    if (c) playChordStrum(c.frets);
  });

  // Metronome controls
  byId("bpmSlider")?.addEventListener("input", (e) => {
    metronome.bpm = Math.max(40, Math.min(220, Number(e.target.value) || 92));
    updateMetronomeUI();
  });
  byId("bpmMinus")?.addEventListener("click", () => {
    metronome.bpm = Math.max(40, metronome.bpm - 5);
    updateMetronomeUI();
  });
  byId("bpmPlus")?.addEventListener("click", () => {
    metronome.bpm = Math.min(220, metronome.bpm + 5);
    updateMetronomeUI();
  });
  document.querySelectorAll("#timeSigRow [data-sig]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [t, b] = btn.getAttribute("data-sig").split("/");
      setTimeSignature(Number(t), Number(b));
    });
  });
  byId("applyCustomSigBtn")?.addEventListener("click", () => {
    setTimeSignature(byId("customSigTop")?.value, byId("customSigBottom")?.value);
  });
  byId("metroPulseMode")?.addEventListener("change", (e) => {
    metronome.pulseMode = e.target.value;
    updateMetronomeUI();
  });
  byId("metroVolSlider")?.addEventListener("input", (e) => {
    metronome.volume = Math.max(0, Math.min(1, Number(e.target.value) / 100));
  });
  byId("metroAccentToggle")?.addEventListener("change", (e) => {
    metronome.accentEnabled = Boolean(e.target.checked);
  });
  byId("metroToggleBtn")?.addEventListener("click", () => {
    if (metronome.running) metronome.stop();
    else metronome.start();
    updateMetronomeUI();
  });
  byId("metroTapBtn")?.addEventListener("click", () => {
    const now = performance.now();
    if (tapTimes.length && now - tapTimes[tapTimes.length - 1] > 2400) tapTimes = [];
    tapTimes.push(now);
    if (tapTimes.length > 6) tapTimes.shift();
    if (tapTimes.length >= 2) {
      let total = 0;
      for (let i = 1; i < tapTimes.length; i++) total += tapTimes[i] - tapTimes[i - 1];
      const avgMs = total / (tapTimes.length - 1);
      metronome.bpm = Math.max(40, Math.min(220, Math.round(60000 / avgMs)));
      updateMetronomeUI();
    }
  });

  // Stopwatch controls
  byId("timerStartBtn")?.addEventListener("click", () => {
    const btn = byId("timerStartBtn");
    if (!timerRunning) {
      timerRunning = true;
      timerStartMs = Date.now();
      timerInterval = setInterval(updateTimerDisplay, 250);
      if (btn) btn.textContent = "PAUSE";
    } else {
      timerElapsedMs += Date.now() - timerStartMs;
      timerRunning = false;
      clearInterval(timerInterval);
      if (btn) btn.textContent = "RESUME";
      updateTimerDisplay();
    }
  });
  byId("timerResetBtn")?.addEventListener("click", () => {
    timerRunning = false;
    timerElapsedMs = 0;
    clearInterval(timerInterval);
    const btn = byId("timerStartBtn");
    if (btn) btn.textContent = "START";
    updateTimerDisplay();
  });
  byId("timerSaveBtn")?.addEventListener("click", () => {
    const totalSecs = Math.floor((timerElapsedMs + (timerRunning ? Date.now() - timerStartMs : 0)) / 1000);
    if (totalSecs < 5) {
      showToast("Practice at least 5 seconds before saving a session.", true);
      return;
    }
    state.practiceSessions.unshift({
      id: safeId("sess"),
      focus: byId("timerFocus")?.value || "Practice",
      secs: totalSecs,
      bpm: metronome?.bpm || 92,
      notes: (byId("timerNotes")?.value || "").trim(),
      label: new Date().toLocaleDateString()
    });
    timerRunning = false;
    timerElapsedMs = 0;
    clearInterval(timerInterval);
    if (byId("timerStartBtn")) byId("timerStartBtn").textContent = "START";
    if (byId("timerNotes")) byId("timerNotes").value = "";
    updateTimerDisplay();
    saveState();
    renderPracticeHistory();
    renderDashboard();
    showToast("Practice session saved locally.");
  });

  // WhatsApp Student Opt-In
  byId("saveStuWaBtn")?.addEventListener("click", () => {
    const phone = (byId("stuWaPhone")?.value || "").trim();
    const optedIn = Boolean(byId("stuWaOptIn")?.checked);
    if (optedIn && !/^\+[1-9]\d{6,14}$/.test(phone)) {
      showToast("Enter a valid E.164 phone number (e.g. +919876543210).", true);
      return;
    }
    state.whatsappOptIn = { phone, optedIn };
    saveState();
    showToast("WhatsApp opt-in preference saved locally (no messages sent without server API).");
  });

  // Contact Form
  byId("contactForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const inquiry = {
      id: safeId("inq"),
      name: (byId("cName")?.value || "").trim(),
      email: (byId("cEmail")?.value || "").trim(),
      subject: (byId("cSubject")?.value || "").trim(),
      message: (byId("cMessage")?.value || "").trim(),
      createdAt: new Date().toLocaleString()
    };
    state.inquiries.unshift(inquiry);
    saveState();
    e.target.reset();
    showToast("Inquiry saved locally. Connect Supabase & Email API for real delivery.");
  });

  // Auth Portal Tabs
  document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-auth-tab");
      document.querySelectorAll("[data-auth-tab]").forEach((c) => c.classList.toggle("active", c === btn));
      document.querySelectorAll(".auth-panel").forEach((p) => p.classList.toggle("active", p.id === `auth-${tab}`));
    });
  });

  byId("enterStudentDemoBtn")?.addEventListener("click", () => {
    const name = (byId("authDisplayName")?.value || "").trim();
    if (name) state.profileName = name;
    state.demoSignedIn = true;
    saveState();
    updateTopBadges();
    navigateTo("dashboard");
  });

  byId("createLocalProfileBtn")?.addEventListener("click", () => {
    const name = (byId("regDisplayName")?.value || "").trim() || "Demo Guitarist";
    const goal = Math.max(10, Math.min(4200, Number(byId("regGoal")?.value) || 180));
    state.profileName = name;
    state.weeklyGoal = goal;
    state.demoSignedIn = true;
    saveState();
    updateTopBadges();
    navigateTo("dashboard");
    showToast("Local preview profile saved.");
  });

  byId("dashSignOutBtn")?.addEventListener("click", async () => {
    await signOutSupabase();
    setServerAuth(null);
    state.demoSignedIn = false;
    state.adminPreviewUnlocked = false;
    saveState();
    updateTopBadges();
    navigateTo("student-login");
    showToast("Signed out.");
  });

  byId("saveProfileBtn")?.addEventListener("click", () => {
    state.profileName = (byId("profName")?.value || "").trim() || "Demo Guitarist";
    state.weeklyGoal = Math.max(10, Math.min(4200, Number(byId("profGoal")?.value) || 180));
    saveState();
    updateTopBadges();
    renderDashboard();
    renderPracticeHistory();
    showToast("Profile updated locally.");
  });

  // Admin Login Gate (#adminLoginForm on /admin) — real Supabase Auth + server-authoritative role check
  byId("adminLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errBox = byId("adminAuthErrorBox");
    const setErr = (msg) => {
      if (!errBox) return;
      errBox.style.display = msg ? "block" : "none";
      errBox.textContent = msg || "";
    };
    setErr("");

    const email = (byId("admEmail")?.value || "").trim().toLowerCase();
    const pwdInput = byId("admPassword");
    const pwd = pwdInput?.value || "";
    const submitBtn = byId("adminLoginSubmitBtn");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "VERIFYING…";
    }

    try {
      const sb = await getSupabaseClient();
      if (!sb) {
        const msg = getLastSupabaseError() || "Cannot sign in: Supabase Auth is not connected on this deployment.";
        setErr(msg);
        showToast(msg, true);
        return;
      }

      const r = await signInWithEmail(email, pwd);
      if (r.error) {
        setErr(r.error);
        showToast(r.error, true);
        return;
      }

      const access = await fetchVerifiedStaffAccess(r.user?.id);
      if (!access.allowed || !["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(access.role) || access.status !== "ACTIVE") {
        await signOutSupabase();
        const denyMsg = access.error || "Access denied: this account does not hold an active staff role.";
        setErr(denyMsg);
        showToast(denyMsg, true);
        return;
      }

      if (pwdInput) pwdInput.value = "";
      setServerAuth({
        active: true,
        userId: r.user.id,
        email: r.user.email || email,
        role: access.role,
        status: access.status,
        fullName: access.fullName || r.user.user_metadata?.display_name || email.split("@")[0],
        permissions: access.permissions || []
      });
      state.previewRole = access.role;
      state.adminPreviewUnlocked = true;
      state.email = r.user.email || email;
      if (access.fullName) state.profileName = access.fullName;
      saveState();
      showToast(`Signed in as verified ${access.role} (${access.status}).`);
      if (access.role === "TEACHER") navigateTo("teacher-dashboard");
      else {
        navigateTo("admin");
        renderAdmin();
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = (serverConfig.supabase.configured && serverConfig.supabase.clientReady)
          ? "SIGN IN WITH SUPABASE"
          : "SIGN IN (REQUIRES SUPABASE)";
      }
    }
  });

  byId("enterAdminPreviewBtn")?.addEventListener("click", () => {
    setServerAuth(null); // Demo preview NEVER grants verified serverAuth
    state.adminPreviewUnlocked = true;
    saveState();
    renderAdmin();
    showToast("Entered Local Admin UI Preview (edits browser storage only; no server auth).");
  });

  byId("adminLogoutBtn")?.addEventListener("click", async () => {
    await signOutSupabase();
    setServerAuth(null);
    state.adminPreviewUnlocked = false;
    saveState();
    renderAdmin();
    navigateTo("admin-login");
    showToast("Signed out of Admin Portal.");
  });

  // Admin 15 Tabs
  document.querySelectorAll("#adminTabs [data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-admin-tab");
      document.querySelectorAll("#adminTabs .chip").forEach((c) => c.classList.toggle("active", c === btn));
      document.querySelectorAll(".admin-panel").forEach((p) => p.classList.toggle("active", p.id === `admin-${tab}`));
    });
  });

  // Admin Add Course
  byId("admAddCourseBtn")?.addEventListener("click", () => {
    const title = (byId("admCourseTitle")?.value || "").trim();
    const desc = (byId("admCourseDesc")?.value || "").trim();
    const cat = byId("admCourseCat")?.value || "ACOUSTIC";
    const tier = byId("admCourseTier")?.value || "BASIC";
    if (!title) {
      showToast("Enter a course title.", true);
      return;
    }
    state.customCourses.push({
      id: safeId("course"),
      title,
      desc: desc || "Custom course added in Admin preview.",
      cat,
      diff: tier === "SUPREME" ? "Pro" : tier === "NOBEL" ? "Advanced" : tier === "STANDARD" ? "Intermediate" : "Beginner",
      tier,
      dur: "Self-paced",
      img: cat === "ACOUSTIC" ? "/assets/img_course_acoustic.jpg" : "/assets/img_course_electric.jpg",
      lessons: [{ id: safeId("les"), title: "Introduction & Setup", dur: "10:00", preview: true }]
    });
    saveState();
    if (byId("admCourseTitle")) byId("admCourseTitle").value = "";
    if (byId("admCourseDesc")) byId("admCourseDesc").value = "";
    renderAdmin();
    renderCourses();
    showToast("Course added locally.");
  });

  // Admin Video File Upload (private DRAFT)
  byId("vidUploadSaveBtn")?.addEventListener("click", async () => {
    const fileInput = byId("vidFileInput");
    const file = fileInput?.files?.[0];
    if (!file) {
      showToast("Select a video file first.", true);
      return;
    }
    if (!file.type.startsWith("video/")) {
      showToast("Invalid file type. Please choose MP4, WebM, or MOV video.", true);
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      showToast(`Video exceeds local draft limit (${formatBytes(MAX_VIDEO_BYTES)}).`, true);
      return;
    }

    const title = (byId("vidUploadTitle")?.value || "").trim() || file.name.replace(/\.[^.]+$/, "");
    const desc = (byId("vidUploadDesc")?.value || "").trim();
    const courseId = byId("vidUploadCourse")?.value || getAllCourses()[0]?.id || "c_ba";
    const tier = byId("vidUploadTier")?.value || "BASIC";
    const bar = byId("vidUploadProgress");

    if (bar) bar.style.width = "35%";
    const id = safeId("vid");
    const blobKey = `media_${id}`;
    try {
      await putMediaBlob(blobKey, file);
      if (bar) bar.style.width = "100%";
      state.videos.unshift({
        id,
        blobKey,
        title,
        desc,
        courseId,
        tier,
        status: "DRAFT",
        size: file.size,
        mime: file.type,
        createdAt: new Date().toLocaleDateString()
      });
      saveState();
      if (fileInput) fileInput.value = "";
      if (byId("vidUploadTitle")) byId("vidUploadTitle").value = "";
      if (byId("vidUploadDesc")) byId("vidUploadDesc").value = "";
      setTimeout(() => { if (bar) bar.style.width = "0%"; }, 800);
      renderAdmin();
      showToast("Video saved privately as DRAFT (hidden from students until published).");
    } catch (e) {
      if (bar) bar.style.width = "0%";
      showToast(e.message || "Could not store video draft.", true);
    }
  });

  // Admin Create Live Class
  byId("admAddLiveBtn")?.addEventListener("click", () => {
    const title = (byId("admLiveTitle")?.value || "").trim();
    const desc = (byId("admLiveDesc")?.value || "").trim();
    const date = byId("admLiveDate")?.value || "2027-01-10";
    const time = byId("admLiveTime")?.value || "19:00";
    const tier = byId("admLiveTier")?.value || "NOBEL";
    const provider = byId("admLiveProvider")?.value || "ZOOM";
    const dur = Math.max(15, Math.min(240, Number(byId("admLiveDur")?.value) || 60));
    const max = Math.max(1, Math.min(2000, Number(byId("admLiveSeats")?.value) || 200));
    const rawZoom = (byId("admLiveZoomUrl")?.value || "").trim();

    if (!title) {
      showToast("Enter a live class title.", true);
      return;
    }
    const safeZoom = validateSafeUrl(rawZoom);
    if (safeZoom === null) {
      showToast("Zoom Join URL must start with https:// (or leave blank).", true);
      return;
    }

    state.liveClasses.unshift({
      id: safeId("lc"),
      title,
      desc: desc || "Scheduled live guitar session.",
      instructor: state.instructorName,
      cat: "Live Session",
      date,
      time,
      timezone: "Asia/Kolkata",
      dur,
      tier,
      provider,
      status: "SCHEDULED",
      max,
      booked: 0,
      zoomLink: safeZoom
    });
    saveState();
    if (byId("admLiveTitle")) byId("admLiveTitle").value = "";
    if (byId("admLiveDesc")) byId("admLiveDesc").value = "";
    if (byId("admLiveZoomUrl")) byId("admLiveZoomUrl").value = "";
    renderAdminLive();
    renderLiveClasses();
    showToast("Live class scheduled locally.");
  });

  // Admin WhatsApp Settings
  byId("saveWaSettingsBtn")?.addEventListener("click", () => {
    state.whatsappSettings = {
      autoReminders: Boolean(byId("waAutoToggle")?.checked),
      leadMinutes: Math.max(15, Math.min(1440, Number(byId("waLeadMinutes")?.value) || 240)),
      reminderTemplate: (byId("waReminderTpl")?.value || "").trim(),
      liveStartTemplate: (byId("waLiveStartTpl")?.value || "").trim()
    };
    saveState();
    showToast("WhatsApp template settings saved locally.");
  });

  byId("waTestNoticeBtn")?.addEventListener("click", () => {
    const entry = {
      id: safeId("log"),
      event: "Test Notification Attempt",
      time: new Date().toLocaleString(),
      detail: serverConfig.whatsapp.configured
        ? "Credentials detected; trigger via server endpoint."
        : "Blocked — WhatsApp Business API credentials not configured.",
      status: "NOT SENT"
    };
    state.notificationLogs.unshift(entry);
    saveState();
    renderAdminWhatsApp();
    showToast("Refused to fake send: official WhatsApp Business API credentials required on server.", true);
  });

  // Admin Editable Site Settings
  byId("saveSettingsBtn")?.addEventListener("click", () => {
    state.heroHeading = (byId("setHeroHeading")?.value || "").trim() || DEFAULT_STATE.heroHeading;
    state.heroSubtitle = (byId("setHeroSubtitle")?.value || "").trim() || DEFAULT_STATE.heroSubtitle;
    state.instructorName = (byId("setInstructorName")?.value || "").trim() || DEFAULT_STATE.instructorName;
    state.instructorBio = (byId("setInstructorBio")?.value || "").trim() || DEFAULT_STATE.instructorBio;
    state.supremeDuration = (byId("setSupremeDuration")?.value || "").trim() || DEFAULT_STATE.supremeDuration;
    saveState();
    renderHome();
    renderPortfolio();
    showToast("Site settings saved locally.");
  });

  byId("resetDemoBtn")?.addEventListener("click", () => {
    openConfirmModal({
      title: "Reset Local Preview Data?",
      message: "This resets local settings, progress, and metadata back to defaults. Media drafts inside IndexedDB are not wiped automatically unless deleted individually.",
      confirmLabel: "Reset Preview",
      onConfirm: () => {
        localStorage.removeItem(STORAGE_KEY);
        state = deepClone(DEFAULT_STATE);
        updateTopBadges();
        renderCurrentViewData(currentView);
        showToast("Local preview state reset.");
      }
    });
  });

  // Admin Change Password (uses live Supabase Auth session; never stores password locally)
  byId("adminChangePasswordForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const curr = byId("secCurrPwd");
    const next = byId("secNewPwd");
    const conf = byId("secConfPwd");
    const newVal = next?.value || "";
    const confVal = conf?.value || "";

    // Immediately clear password fields from DOM memory
    if (curr) curr.value = "";
    if (next) next.value = "";
    if (conf) conf.value = "";

    if (newVal.length < 10) {
      showToast("New password must be at least 10 characters.", true);
      return;
    }
    if (newVal !== confVal) {
      showToast("New password and confirmation do not match.", true);
      return;
    }
    if (!serverAuth.active) {
      showToast("Sign in with a verified Supabase Auth session to change your password.", true);
      return;
    }
    const r = await changePasswordSupabase(newVal);
    if (r.error) showToast(r.error, true);
    else showToast("Password updated securely in Supabase Auth.");
  });

  bindVideoStudio();
  bindMusicStudio();
}

// ---------- Boot ----------
async function init() {
  initMetronome();
  bindEvents();
  updateTopBadges();
  renderHome();
  renderChordLibrary();
  renderTuner();
  renderPracticeHistory();

  const initialPath = String(window.location.pathname || "/").replace(/^\/+|\/+$/g, "").toLowerCase();
  const initialView = resolveRoute(window.location.pathname);
  navigateTo(initialView, false);

  const activateInitialAdminTab = () => {
    if (initialPath === "student-management") {
      document.querySelectorAll("#adminTabs .chip").forEach((c) => {
        c.classList.toggle("active", c.getAttribute("data-admin-tab") === "student-management");
      });
      document.querySelectorAll(".admin-panel").forEach((p) => {
        p.classList.toggle("active", p.id === "admin-student-management");
      });
    } else if (initialPath === "staff-management") {
      document.querySelectorAll("#adminTabs .chip").forEach((c) => {
        c.classList.toggle("active", c.getAttribute("data-admin-tab") === "staff-mgmt");
      });
      document.querySelectorAll(".admin-panel").forEach((p) => {
        p.classList.toggle("active", p.id === "admin-staff-mgmt");
      });
    }
  };
  activateInitialAdminTab();

  // Verify live backend config & Supabase JS client, then restore any verified session
  await fetchServerConfig();

  if (serverConfig.supabase.configured && serverConfig.supabase.clientReady) {
    const sess = await restoreVerifiedSession();
    if (sess.authenticated && sess.user) {
      if (sess.staffAccess?.allowed && ["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(sess.staffAccess.role) && sess.staffAccess.status === "ACTIVE") {
        setServerAuth({
          active: true,
          userId: sess.user.id,
          email: sess.user.email,
          role: sess.staffAccess.role,
          status: sess.staffAccess.status,
          fullName: sess.staffAccess.fullName || sess.user.user_metadata?.display_name,
          permissions: sess.staffAccess.permissions || []
        });
        state.previewRole = sess.staffAccess.role;
        state.adminPreviewUnlocked = true;
        state.email = sess.user.email;
        if (sess.staffAccess.fullName) state.profileName = sess.staffAccess.fullName;
        saveState();
        if (currentView === "admin-login") {
          navigateTo(sess.staffAccess.role === "TEACHER" ? "teacher-dashboard" : "admin", true);
          activateInitialAdminTab();
        }
      } else {
        // Signed-in non-staff account (student or inactive staff): strictly block admin routes
        setServerAuth(null);
        state.demoSignedIn = true;
        state.email = sess.user.email || state.email;
        state.profileName = sess.user.user_metadata?.display_name || state.profileName;
        if (["admin", "teacher-dashboard"].includes(currentView)) {
          state.adminPreviewUnlocked = false;
          showToast("Access denied: this account does not hold an active staff role.", true);
          navigateTo("dashboard", true);
        }
        saveState();
        updateTopBadges();
      }
    } else if (serverAuth.active) {
      setServerAuth(null);
    }

    onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setServerAuth(null);
        state.adminPreviewUnlocked = false;
        saveState();
        if (["admin", "teacher-dashboard"].includes(currentView)) {
          navigateTo("admin-login");
        }
      }
    });
  }

  // Re-render current view so auth badges/buttons reflect live Supabase connection immediately
  if (["admin-login", "student-login", "student-register", "admin", "teacher-dashboard", "dashboard"].includes(currentView)) {
    renderCurrentViewData(currentView);
    activateInitialAdminTab();
  }
}

init();
