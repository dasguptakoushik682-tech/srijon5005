import {
  PRESET_AVATARS,
  MAX_AVATAR_BYTES,
  ALLOWED_AVATAR_MIMES,
  isSafeAvatarDataUrl,
  renderAvatarHtml
} from "/avatars.js";

const EMOJI_CHOICES = ["🎸", "🎵", "🔥", "👏", "🙌", "🎶", "⚡", "✨", "🎼", "🎧", "🤘", "💯"];
const EDIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes configurable window

let studentTierFilter = "ALL";
let studentCourseFilter = "ALL";
let studentSearchQuery = "";
let replyTargetId = null;
let editingMessageId = null;
let lastSendTs = 0;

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

function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function getUserAvatarHtml(state, size = 48, borderColor = "rgba(191,64,255,0.65)") {
  return renderAvatarHtml({
    avatarType: state.avatarType || "DEFAULT",
    avatarPresetId: state.avatarPresetId || "default_pick",
    photoUrl: isSafeAvatarDataUrl(state.avatarDataUrl) ? state.avatarDataUrl : "",
    size,
    alt: `${state.profileName || "User"} avatar`,
    borderColor
  });
}

function appendAuditLog(ctx, action, targetType, targetId, summary) {
  const { state, saveState } = ctx;
  state.auditLogs = Array.isArray(state.auditLogs) ? state.auditLogs : [];
  state.auditLogs.unshift({
    id: safeId("audit"),
    actor: state.adminPreviewUnlocked ? `${state.profileName} (Local Admin Preview)` : state.profileName,
    action,
    targetType,
    targetId,
    summary,
    createdAt: new Date().toLocaleString()
  });
  if (state.auditLogs.length > 100) state.auditLogs.length = 100;
  saveState();
}

// =====================================================================
// Interactive Canvas Crop / Reposition / Zoom Editor Modal
// =====================================================================
function openPhotoCropperModal(file, ctx) {
  const { openModal, closeModal, showToast, state, saveState, onProfileChanged } = ctx;
  if (!ALLOWED_AVATAR_MIMES.includes(file.type)) {
    showToast("Unsupported image format. Please choose JPEG, PNG, or WebP.", true);
    return;
  }
  if (file.size > MAX_AVATAR_BYTES) {
    showToast("Image must be 5 MB or smaller.", true);
    return;
  }

  const reader = new FileReader();
  reader.onerror = () => showToast("Could not read selected image file.", true);
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => showToast("Selected file is not a valid image.", true);
    img.onload = () => {
      openModal(`
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <div>
            <div class="eyebrow">Profile Photo Editor</div>
            <h3>Crop, Reposition &amp; Zoom</h3>
          </div>
          <button type="button" class="btn-outline btn-sm" data-close-modal>✕</button>
        </div>
        <p style="color:var(--text-secondary);font-size:13px;text-align:center;margin:0 0 12px;">Drag inside the circle to reposition. Use the slider to zoom.</p>
        <div class="crop-stage" id="cropStage">
          <canvas id="cropCanvas" width="260" height="260"></canvas>
        </div>
        <div style="max-width:300px;margin:0 auto 16px;">
          <label class="field-label" for="cropZoomSlider" style="text-align:center;">Zoom</label>
          <input id="cropZoomSlider" type="range" min="1" max="3" step="0.02" value="1.15" style="width:100%;accent-color:var(--neon);" />
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
          <button type="button" class="btn-outline btn-sm" data-close-modal>Cancel</button>
          <button type="button" class="btn-primary btn-sm" id="saveCroppedPhotoBtn">Save Profile Picture</button>
        </div>
      `, (modal) => {
        const canvas = modal.querySelector("#cropCanvas");
        const zoomInput = modal.querySelector("#cropZoomSlider");
        const stage = modal.querySelector("#cropStage");
        if (!canvas || !zoomInput || !stage) return;
        const c2d = canvas.getContext("2d");

        const baseScale = Math.max(260 / img.width, 260 / img.height);
        let zoom = 1.15;
        let offsetX = 0;
        let offsetY = 0;
        let dragging = false;
        let lastX = 0;
        let lastY = 0;

        function clampOffsets() {
          const drawW = img.width * baseScale * zoom;
          const drawH = img.height * baseScale * zoom;
          const maxX = Math.max(0, (drawW - 260) / 2);
          const maxY = Math.max(0, (drawH - 260) / 2);
          offsetX = Math.max(-maxX, Math.min(maxX, offsetX));
          offsetY = Math.max(-maxY, Math.min(maxY, offsetY));
        }

        function draw() {
          clampOffsets();
          const drawW = img.width * baseScale * zoom;
          const drawH = img.height * baseScale * zoom;
          c2d.clearRect(0, 0, 260, 260);
          c2d.fillStyle = "#080812";
          c2d.fillRect(0, 0, 260, 260);
          c2d.drawImage(img, (260 - drawW) / 2 + offsetX, (260 - drawH) / 2 + offsetY, drawW, drawH);
        }

        zoomInput.addEventListener("input", () => {
          zoom = Math.max(1, Math.min(3, Number(zoomInput.value) || 1));
          draw();
        });

        stage.addEventListener("pointerdown", (e) => {
          dragging = true;
          lastX = e.clientX;
          lastY = e.clientY;
          stage.setPointerCapture?.(e.pointerId);
        });
        stage.addEventListener("pointermove", (e) => {
          if (!dragging) return;
          offsetX += e.clientX - lastX;
          offsetY += e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          draw();
        });
        const stopDrag = () => { dragging = false; };
        stage.addEventListener("pointerup", stopDrag);
        stage.addEventListener("pointercancel", stopDrag);

        modal.querySelector("#saveCroppedPhotoBtn")?.addEventListener("click", () => {
          const out = document.createElement("canvas");
          out.width = 256;
          out.height = 256;
          const o2d = out.getContext("2d");
          o2d.drawImage(canvas, 0, 0, 256, 256);
          let dataUrl = out.toDataURL("image/webp", 0.85);
          if (!dataUrl.startsWith("data:image/webp;base64,")) {
            dataUrl = out.toDataURL("image/jpeg", 0.85);
          }
          if (!isSafeAvatarDataUrl(dataUrl) || dataUrl.length > 220000) {
            showToast("Processed image was too large. Try zooming out or using a smaller photo.", true);
            return;
          }
          state.avatarType = "UPLOAD";
          state.avatarDataUrl = dataUrl;
          saveState();
          closeModal();
          onProfileChanged();
          showToast("Profile picture updated and saved locally!");
        });

        draw();
      });
    };
    img.src = String(reader.result || "");
  };
  reader.readAsDataURL(file);
}

// =====================================================================
// PART 1: COMPLETE USER PROFILE PAGE
// =====================================================================
export function renderProfileView(ctx) {
  const { state, saveState, showToast, openConfirmModal, getAllCourses, onProfileChanged } = ctx;
  const host = byId("profilePageHost");
  if (!host) return;

  const courses = getAllCourses();
  const enrolled = courses.filter((c) => (state.enrolledCourseIds || []).includes(c.id));
  const totalLessons = courses.reduce((sum, c) => sum + c.lessons.length, 0);
  const completedCount = state.completedLessons.length;
  const overallPct = totalLessons ? Math.round((completedCount / totalLessons) * 100) : 0;

  host.innerHTML = `
    <div class="card card-gold-border" style="margin-bottom:20px;">
      <div class="profile-hero">
        <div id="profileBigAvatar">${getUserAvatarHtml(state, 96, state.previewTier === "SUPREME" ? "#f5c542" : "#bf40ff")}</div>
        <div style="flex:1;min-width:220px;">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px;">
            <span class="badge badge-${escapeHtml(state.previewTier)}">${escapeHtml(state.previewTier)}</span>
            ${state.adminPreviewUnlocked ? `<span class="badge badge-ADMIN">★ ADMIN PREVIEW</span>` : ""}
            <span class="badge ${state.accountStatus === "SUSPENDED" ? "badge-err" : "badge-ok"}">${escapeHtml(state.accountStatus || "ACTIVE")}</span>
          </div>
          <h2 style="margin-bottom:2px;">${escapeHtml(state.profileName)}</h2>
          <div style="font-family:var(--font-mono);font-size:12px;color:var(--neon);">@${escapeHtml(state.username || "guitarist")}</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px;">
            ${escapeHtml(state.email || "No email linked yet (local preview)")} · Joined ${escapeHtml(state.joinedAt || "Today")}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-primary btn-sm" id="profTriggerUploadBtn">Upload Photo</button>
          <button type="button" class="btn-outline btn-sm" id="profRemovePhotoBtn" ${state.avatarType === "UPLOAD" ? "" : "disabled"}>Remove Photo</button>
          <button type="button" class="btn-outline btn-sm" id="profRestoreDefaultBtn">Restore Default</button>
          <input id="profPhotoFileInput" type="file" accept="image/jpeg,image/png,image/webp" hidden />
        </div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:20px;">
      <div class="card">
        <div class="eyebrow">Option 1 · Choose Preset Avatar</div>
        <h3 style="margin-bottom:10px;">Guitar &amp; Music Avatars (12)</h3>
        <div class="avatar-grid" id="presetAvatarGrid">
          ${PRESET_AVATARS.map((av) => {
            const selected = (state.avatarType === "PRESET" && state.avatarPresetId === av.id) ||
              (state.avatarType === "DEFAULT" && av.id === "default_pick");
            return `
              <button type="button" class="avatar-option ${selected ? "selected" : ""}" data-pick-avatar="${escapeHtml(av.id)}">
                <span style="width:52px;height:52px;display:inline-flex;">${av.svg}</span>
                <small>${escapeHtml(av.label)}</small>
              </button>
            `;
          }).join("")}
        </div>
      </div>

      <div class="card">
        <div class="eyebrow">Account Details</div>
        <h3 style="margin-bottom:8px;">Edit Profile</h3>
        <form id="fullProfileForm">
          <label class="field-label" for="fpName">Full Name</label>
          <input id="fpName" class="input" type="text" maxlength="80" value="${escapeHtml(state.profileName)}" required />
          <div class="grid-2" style="gap:10px;">
            <div>
              <label class="field-label" for="fpUsername">Username</label>
              <input id="fpUsername" class="input" type="text" maxlength="32" pattern="[A-Za-z0-9_]{3,32}" value="${escapeHtml(state.username || "demo_guitarist")}" required />
            </div>
            <div>
              <label class="field-label" for="fpEmail">Email Address</label>
              <input id="fpEmail" class="input" type="email" maxlength="160" placeholder="you@example.com" value="${escapeHtml(state.email || "")}" />
            </div>
          </div>
          <label class="field-label" for="fpBio">Musical Bio</label>
          <textarea id="fpBio" class="textarea" rows="2" maxlength="400">${escapeHtml(state.bio || "")}</textarea>
          <div class="grid-2" style="gap:10px;">
            <div>
              <label class="field-label" for="fpSkill">Skill Level</label>
              <select id="fpSkill" class="select">
                ${["BEGINNER", "INTERMEDIATE", "ADVANCED", "PRO"].map((sk) => `<option value="${sk}" ${state.skillLevel === sk ? "selected" : ""}>${sk}</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="field-label" for="fpGoal">Weekly Goal (min)</label>
              <input id="fpGoal" class="input" type="number" min="10" max="4200" value="${escapeHtml(state.weeklyGoal)}" />
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:8px;margin-top:12px;font-size:13px;cursor:pointer;">
            <input type="checkbox" id="fpMuteCommunity" ${state.communityNotificationsMuted ? "checked" : ""} style="accent-color:var(--neon);width:18px;height:18px;" />
            Mute community chat notifications
          </label>
          <button type="submit" class="btn-primary btn-full" style="margin-top:14px;">Save Profile Changes</button>
        </form>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3>Enrolled Courses (${enrolled.length})</h3>
        <div class="list-stack" style="margin-top:10px;">
          ${enrolled.length
            ? enrolled.map((c) => {
                const done = c.lessons.filter((l) => state.completedLessons.includes(l.id)).length;
                const pct = c.lessons.length ? Math.round((done / c.lessons.length) * 100) : 0;
                return `
                  <div class="card" style="padding:12px;">
                    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                      <strong style="font-size:14px;">${escapeHtml(c.title)}</strong>
                      <span class="badge badge-${escapeHtml(c.tier)}">${escapeHtml(c.tier)}</span>
                    </div>
                    <div class="progress-track"><div class="progress-fill ${pct === 100 ? "green" : ""}" style="width:${pct}%;"></div></div>
                    <div class="meta-line" style="margin-top:6px;">${done}/${c.lessons.length} lessons completed (${pct}%)</div>
                  </div>
                `;
              }).join("")
            : `<div style="color:var(--text-secondary);font-size:13px;">No explicit course enrollments recorded yet.</div>`}
        </div>
      </div>
      <div class="card">
        <h3>Overall Learning Progress</h3>
        <div class="kpi-val" style="color:var(--success);margin:8px 0;">${overallPct}%</div>
        <div class="progress-track" style="margin-bottom:12px;">
          <div class="progress-fill green" style="width:${overallPct}%;"></div>
        </div>
        <p style="color:var(--text-secondary);font-size:13.5px;margin:0;">
          Completed lessons: <strong>${completedCount} / ${totalLessons}</strong> · Live reservations: <strong>${state.reservedClasses.length}</strong><br/>
          <small style="color:var(--text-muted);">Local browser persistence is active across refreshes and preview logout/login. Connect Supabase Auth &amp; Storage (<code>/supabase/schema.sql</code>) for cross-device cloud persistence.</small>
        </p>
      </div>
    </div>
  `;

  host.querySelector("#profTriggerUploadBtn")?.addEventListener("click", () => {
    host.querySelector("#profPhotoFileInput")?.click();
  });

  host.querySelector("#profPhotoFileInput")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) openPhotoCropperModal(file, ctx);
  });

  host.querySelector("#profRemovePhotoBtn")?.addEventListener("click", () => {
    openConfirmModal({
      title: "Remove Uploaded Photo?",
      message: "Your uploaded photo will be removed and replaced with your default avatar.",
      confirmLabel: "Remove Photo",
      onConfirm: () => {
        state.avatarType = "DEFAULT";
        state.avatarDataUrl = "";
        state.avatarPresetId = "default_pick";
        saveState();
        onProfileChanged();
        showToast("Uploaded photo removed.");
      }
    });
  });

  host.querySelector("#profRestoreDefaultBtn")?.addEventListener("click", () => {
    state.avatarType = "DEFAULT";
    state.avatarPresetId = "default_pick";
    state.avatarDataUrl = "";
    saveState();
    onProfileChanged();
    showToast("Default Guitarverse avatar restored.");
  });

  host.querySelectorAll("[data-pick-avatar]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-pick-avatar");
      state.avatarType = id === "default_pick" ? "DEFAULT" : "PRESET";
      state.avatarPresetId = id;
      saveState();
      onProfileChanged();
      showToast("Preset avatar saved!");
    });
  });

  host.querySelector("#fullProfileForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const cleanName = (host.querySelector("#fpName")?.value || "").trim();
    const cleanUser = (host.querySelector("#fpUsername")?.value || "").trim().replace(/[^a-zA-Z0-9_]/g, "");
    if (!cleanName || cleanUser.length < 3) {
      showToast("Enter a valid name and username (3+ letters/numbers/underscores).", true);
      return;
    }
    state.profileName = cleanName;
    state.username = cleanUser;
    state.email = (host.querySelector("#fpEmail")?.value || "").trim();
    state.bio = (host.querySelector("#fpBio")?.value || "").trim();
    state.skillLevel = host.querySelector("#fpSkill")?.value || "BEGINNER";
    state.weeklyGoal = Math.max(10, Math.min(4200, Number(host.querySelector("#fpGoal")?.value) || 180));
    state.communityNotificationsMuted = Boolean(host.querySelector("#fpMuteCommunity")?.checked);
    saveState();
    onProfileChanged();
    showToast("Profile changes saved locally (persists across refresh).");
  });
}

// =====================================================================
// PART 2: ADMIN STUDENT MANAGEMENT (Zero Fake Student Records!)
// =====================================================================
function tierRank(tier) {
  return { BASIC: 1, STANDARD: 2, NOBEL: 3, SUPREME: 4 }[tier] || 1;
}

export function renderAdminStudentManagement(ctx) {
  const { state, saveState, showToast, openModal, openConfirmModal, getAllCourses, serverConfig } = ctx;
  const host = byId("adminStudentMgmtHost");
  if (!host) return;

  const courses = getAllCourses();
  // Real records only: zero fabricated students. In local preview mode without Supabase,
  // only the user's own actual browser profile is shown so all filters/details can be tested honestly.
  const allStudents = [
    {
      id: "local_self",
      name: state.profileName,
      username: state.username || "demo_guitarist",
      email: state.email || "(no email set)",
      tier: state.previewTier,
      membershipStatus: state.accountStatus === "SUSPENDED" ? "SUSPENDED" : "ACTIVE (LOCAL PREVIEW)",
      accountStatus: state.accountStatus || "ACTIVE",
      joinedAt: state.joinedAt || "Today",
      lastActivity: "Active in current browser session",
      enrolledCourseIds: state.enrolledCourseIds || [],
      completedLessons: state.completedLessons || [],
      reservations: state.reservedClasses || [],
      attendance: state.attendanceRecords || [],
      coupons: state.couponRedemptions || [],
      paymentStatus: "No verified Razorpay payment recorded",
      avatarType: state.avatarType,
      avatarPresetId: state.avatarPresetId,
      photoUrl: state.avatarDataUrl,
      isLocalPreview: true
    }
  ];

  const q = studentSearchQuery.trim().toLowerCase();
  const filtered = allStudents.filter((stu) => {
    const tierOk = studentTierFilter === "ALL" || stu.tier === studentTierFilter;
    let courseOk = true;
    if (studentCourseFilter !== "ALL") {
      const targetCourse = courses.find((c) => c.id === studentCourseFilter);
      const isEnrolled = stu.enrolledCourseIds.includes(studentCourseFilter);
      const isEligible = targetCourse ? tierRank(stu.tier) >= tierRank(targetCourse.tier) : false;
      courseOk = isEnrolled || isEligible;
    }
    const courseNames = courses
      .filter((c) => stu.enrolledCourseIds.includes(c.id))
      .map((c) => c.title)
      .join(" ");
    const haystack = `${stu.name} ${stu.email} ${stu.username} ${stu.tier} ${courseNames}`.toLowerCase();
    return tierOk && courseOk && (!q || haystack.includes(q));
  });

  const totalLessons = courses.reduce((sum, c) => sum + c.lessons.length, 0) || 1;
  const auditLogs = Array.isArray(state.auditLogs) ? state.auditLogs : [];

  host.innerHTML = `
    <div class="card card-gold-border" style="margin-bottom:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <div>
          <h3 style="margin-bottom:4px;">STUDENT MANAGEMENT</h3>
          <p style="color:var(--text-secondary);font-size:13px;margin:0;">
            ${serverConfig?.supabase?.configured
              ? "Supabase credentials detected. Connect server query endpoint for multi-student pagination."
              : "Zero fake student records are generated. In local preview mode, only your real local profile appears below. Connect Supabase PostgreSQL (<code>profiles</code>, <code>subscriptions</code>, <code>course_enrollments</code>) to manage all registered students."}
          </p>
        </div>
        <span class="badge badge-warn">${allStudents.length} local record</span>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="chip-row" id="smTierFilterRow">
        ${["ALL", "BASIC", "STANDARD", "NOBEL", "SUPREME"].map((t) => `
          <button type="button" class="chip ${studentTierFilter === t ? "active" : ""}" data-sm-tier="${t}">
            ${t === "ALL" ? "ALL STUDENTS" : `${t} STUDENTS`}
          </button>
        `).join("")}
      </div>
      <div class="grid-2" style="gap:10px;">
        <input id="smSearchInput" class="input" type="search" placeholder="Search by name, email, username, membership, or course…" value="${escapeHtml(studentSearchQuery)}" />
        <select id="smCourseFilter" class="select">
          <option value="ALL">All Courses (Enrolled &amp; Eligible)</option>
          ${courses.map((c) => `<option value="${escapeHtml(c.id)}" ${studentCourseFilter === c.id ? "selected" : ""}>${escapeHtml(c.title)} (${escapeHtml(c.tier)}+)</option>`).join("")}
        </select>
      </div>
    </div>

    <div class="list-stack" style="margin-bottom:20px;">
      ${filtered.length
        ? filtered.map((stu) => {
            const pct = Math.min(100, Math.round((stu.completedLessons.length / totalLessons) * 100));
            const selectedCourseObj = studentCourseFilter !== "ALL" ? courses.find((c) => c.id === studentCourseFilter) : null;
            const enrollLabel = selectedCourseObj
              ? (stu.enrolledCourseIds.includes(selectedCourseObj.id) ? "Enrolled" : "Tier Eligible Only")
              : `${stu.enrolledCourseIds.length} enrolled`;
            return `
              <div class="card student-row">
                <div class="student-row-main">
                  ${renderAvatarHtml({ avatarType: stu.avatarType, avatarPresetId: stu.avatarPresetId, photoUrl: stu.photoUrl, size: 50, alt: stu.name })}
                  <div style="min-width:0;flex:1;">
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                      <strong>${escapeHtml(stu.name)}</strong>
                      <span class="badge badge-${escapeHtml(stu.tier)}">${escapeHtml(stu.tier)}</span>
                      <span class="badge ${stu.accountStatus === "SUSPENDED" ? "badge-err" : "badge-ok"}">${escapeHtml(stu.accountStatus)}</span>
                    </div>
                    <div style="font-size:12.5px;color:var(--text-secondary);">@${escapeHtml(stu.username)} · ${escapeHtml(stu.email)}</div>
                    <div class="meta-line">${escapeHtml(enrollLabel)} · Progress ${pct}% · Joined ${escapeHtml(stu.joinedAt)} · ${escapeHtml(stu.lastActivity)}</div>
                  </div>
                </div>
                <button type="button" class="btn-primary btn-sm" data-view-student="${escapeHtml(stu.id)}">View Details</button>
              </div>
            `;
          }).join("")
        : `<div class="card" style="text-align:center;color:var(--text-secondary);">No students match the selected membership, course, or search filter.</div>`}
    </div>

    <div class="card">
      <h4 style="margin-bottom:8px;">Administrator Audit Log (${auditLogs.length})</h4>
      <div class="list-stack">
        ${auditLogs.length
          ? auditLogs.slice(0, 12).map((log) => `
              <div class="card list-row" style="padding:10px 12px;">
                <div>
                  <strong style="font-size:13px;">${escapeHtml(log.action)}</strong>
                  <div class="meta-line">${escapeHtml(log.summary)} · ${escapeHtml(log.createdAt)}</div>
                </div>
                <span class="badge">${escapeHtml(log.targetType)}</span>
              </div>
            `).join("")
          : `<div style="color:var(--text-secondary);font-size:13px;">No sensitive admin actions recorded yet.</div>`}
      </div>
    </div>
  `;

  host.querySelectorAll("[data-sm-tier]").forEach((btn) => {
    btn.addEventListener("click", () => {
      studentTierFilter = btn.getAttribute("data-sm-tier");
      renderAdminStudentManagement(ctx);
    });
  });
  host.querySelector("#smCourseFilter")?.addEventListener("change", (e) => {
    studentCourseFilter = e.target.value;
    renderAdminStudentManagement(ctx);
  });
  host.querySelector("#smSearchInput")?.addEventListener("input", (e) => {
    studentSearchQuery = e.target.value;
    renderAdminStudentManagement(ctx);
  });
  host.querySelectorAll("[data-view-student]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const stu = allStudents.find((x) => x.id === btn.getAttribute("data-view-student"));
      if (!stu) return;
      const pct = Math.min(100, Math.round((stu.completedLessons.length / totalLessons) * 100));
      openModal(`
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:14px;">
          <div style="display:flex;gap:14px;align-items:center;">
            ${renderAvatarHtml({ avatarType: stu.avatarType, avatarPresetId: stu.avatarPresetId, photoUrl: stu.photoUrl, size: 64, alt: stu.name })}
            <div>
              <h3>${escapeHtml(stu.name)}</h3>
              <div style="font-size:12.5px;color:var(--text-secondary);">@${escapeHtml(stu.username)} · ${escapeHtml(stu.email)}</div>
              <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
                <span class="badge badge-${escapeHtml(stu.tier)}">${escapeHtml(stu.tier)}</span>
                <span class="badge ${stu.accountStatus === "SUSPENDED" ? "badge-err" : "badge-ok"}">${escapeHtml(stu.accountStatus)}</span>
              </div>
            </div>
          </div>
          <button type="button" class="btn-outline btn-sm" data-close-modal>✕</button>
        </div>
        <div class="grid-2" style="gap:10px;margin-bottom:14px;">
          <div class="card" style="padding:12px;">
            <div class="eyebrow">Learning Progress</div>
            <div><strong>${pct}%</strong> (${stu.completedLessons.length}/${totalLessons} lessons)</div>
          </div>
          <div class="card" style="padding:12px;">
            <div class="eyebrow">Payment Status</div>
            <div style="font-size:13px;color:var(--text-secondary);">${escapeHtml(stu.paymentStatus)} (credentials never exposed)</div>
          </div>
        </div>
        <div class="card" style="padding:12px;margin-bottom:14px;">
          <div class="eyebrow">Course Enrollment vs Tier Eligibility</div>
          <div class="list-stack" style="margin-top:8px;">
            ${courses.map((c) => {
              const enrolled = stu.enrolledCourseIds.includes(c.id);
              const eligible = tierRank(stu.tier) >= tierRank(c.tier);
              return `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px;">
                  <span>${escapeHtml(c.title)} <small style="color:var(--text-muted);">(${escapeHtml(c.tier)}+)</small></span>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <span class="badge ${enrolled ? "badge-ok" : eligible ? "badge-STANDARD" : ""}">${enrolled ? "Enrolled" : eligible ? "Eligible via Plan" : "Not Eligible"}</span>
                    <button type="button" class="chat-mini-btn" data-toggle-enroll="${escapeHtml(c.id)}">${enrolled ? "Remove" : "Enroll"}</button>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
        <div class="card" style="padding:12px;margin-bottom:16px;font-size:13px;color:var(--text-secondary);">
          <strong>Live Reservations:</strong> ${stu.reservations.length} · <strong>Attendance Entries:</strong> ${stu.attendance.length} · <strong>Coupon Redemptions:</strong> ${stu.coupons.length}
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
          <button type="button" class="btn-outline ${stu.accountStatus === "SUSPENDED" ? "btn-success" : "btn-danger"} btn-sm" id="toggleSuspendStudentBtn">
            ${stu.accountStatus === "SUSPENDED" ? "Restore Account" : "Suspend Account"}
          </button>
          <button type="button" class="btn-outline btn-sm" data-close-modal>Close</button>
        </div>
      `, (modal) => {
        modal.querySelectorAll("[data-toggle-enroll]").forEach((eb) => {
          eb.addEventListener("click", () => {
            const cid = eb.getAttribute("data-toggle-enroll");
            const course = courses.find((c) => c.id === cid);
            openConfirmModal({
              title: "Update Course Enrollment?",
              message: `Change explicit enrollment for ${stu.name} in "${course?.title || cid}"? This action is logged in the Audit Log.`,
              confirmLabel: "Confirm Change",
              onConfirm: () => {
                const list = Array.isArray(state.enrolledCourseIds) ? state.enrolledCourseIds : [];
                if (list.includes(cid)) {
                  state.enrolledCourseIds = list.filter((x) => x !== cid);
                  appendAuditLog(ctx, "ENROLLMENT_REMOVED", "STUDENT", stu.id, `Removed enrollment in ${course?.title || cid}`);
                } else {
                  state.enrolledCourseIds = [...list, cid];
                  appendAuditLog(ctx, "ENROLLMENT_GRANTED", "STUDENT", stu.id, `Granted enrollment in ${course?.title || cid}`);
                }
                saveState();
                renderAdminStudentManagement(ctx);
                showToast("Enrollment updated and logged.");
              }
            });
          });
        });

        modal.querySelector("#toggleSuspendStudentBtn")?.addEventListener("click", () => {
          const suspending = state.accountStatus !== "SUSPENDED";
          openConfirmModal({
            title: suspending ? "Suspend Student Account?" : "Restore Student Account?",
            message: suspending
              ? "Suspended accounts lose active community access until restored by an administrator."
              : "Restore active account status for this profile?",
            confirmLabel: suspending ? "Suspend" : "Restore",
            onConfirm: () => {
              state.accountStatus = suspending ? "SUSPENDED" : "ACTIVE";
              appendAuditLog(ctx, suspending ? "ACCOUNT_SUSPENDED" : "ACCOUNT_RESTORED", "STUDENT", stu.id, `${state.profileName} status -> ${state.accountStatus}`);
              saveState();
              renderAdminStudentManagement(ctx);
              showToast(`Account status updated to ${state.accountStatus}.`);
            }
          });
        });
      });
    });
  });
}

// =====================================================================
// PART 3–7: EXCLUSIVE GUITARVERSE COMMUNITY CHAT (NOBEL, SUPREME, ADMIN)
// =====================================================================
export function hasLocalCommunityEligibility(state) {
  if (state.adminPreviewUnlocked) return true;
  if (state.accountStatus === "SUSPENDED") return false;
  return state.previewTier === "NOBEL" || state.previewTier === "SUPREME";
}

function getCurrentSenderBadge(state) {
  if (state.adminPreviewUnlocked) return "ADMIN";
  return state.previewTier === "SUPREME" ? "SUPREME" : "NOBEL";
}

export function renderCommunityView(ctx) {
  const { state, saveState, showToast, openModal, openConfirmModal, serverConfig, onNavigate } = ctx;
  const host = byId("communityPageHost");
  if (!host) return;

  const eligible = hasLocalCommunityEligibility(state);
  const mutedByAdmin = (state.communityMutes || []).some((m) => m.username === state.username && m.active);

  if (!eligible) {
    host.innerHTML = `
      <div class="card card-gold-border" style="max-width:640px;margin:20px auto;text-align:center;">
        <span class="badge badge-warn" style="margin-bottom:10px;">EXCLUSIVE COMMUNITY · ACCESS DENIED</span>
        <h2 style="margin-bottom:8px;">NOBEL, SUPREME &amp; ADMIN Only</h2>
        <p style="color:var(--text-secondary);font-size:14px;margin:0 0 18px;">
          Your current preview tier is <strong>${escapeHtml(state.previewTier)}</strong>${state.accountStatus === "SUSPENDED" ? " (Account Suspended)" : ""}.
          BASIC (₹599/mo) and STANDARD (₹999/mo) members do not have access to <strong>GUITARVERSE COMMUNITY</strong>.
          In production, eligibility is strictly enforced on the backend via Supabase RLS &amp; <code>has_community_access()</code>.
        </p>
        <button type="button" class="btn-primary" id="commUpgradeBtn">Upgrade to NOBEL or SUPREME</button>
      </div>
    `;
    host.querySelector("#commUpgradeBtn")?.addEventListener("click", () => onNavigate("memberships"));
    return;
  }

  const allMsgs = Array.isArray(state.communityMessages) ? state.communityMessages : [];
  const visibleMsgs = allMsgs.filter((m) => !m.deleted);
  const pinnedMsgs = visibleMsgs.filter((m) => m.isPinned || m.isAnnouncement);
  const badge = getCurrentSenderBadge(state);
  const replyObj = replyTargetId ? visibleMsgs.find((m) => m.id === replyTargetId) : null;

  host.innerHTML = `
    <div class="card card-gold-border" style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="badge badge-${escapeHtml(badge)}">${badge === "ADMIN" ? "★ ADMIN" : escapeHtml(badge)}</span>
            <span class="badge badge-warn">${serverConfig?.supabase?.configured ? "Realtime Env Detected" : "Local Preview (Connect Supabase Realtime)"}</span>
          </div>
          <h3 style="margin-top:6px;">NOBEL &amp; SUPREME Members Lounge</h3>
          <p style="margin:2px 0 0;color:var(--text-secondary);font-size:12.5px;">Zero fake messages seeded. Send messages, reply, edit (15 min), delete, use emojis, or moderate as Admin. Server-side RLS protects live production access.</p>
        </div>
        <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;">
          <input type="checkbox" id="commMuteToggle" ${state.communityNotificationsMuted ? "checked" : ""} style="accent-color:var(--neon);width:18px;height:18px;" />
          Mute notifications
        </label>
      </div>
    </div>

    ${pinnedMsgs.length ? `
      <div class="chat-pinned-bar" style="margin-bottom:12px;">
        <div class="eyebrow" style="color:var(--gold);margin-bottom:4px;">📌 Pinned &amp; Announcements (${pinnedMsgs.length})</div>
        ${pinnedMsgs.map((p) => `
          <div style="font-size:13.5px;padding:4px 0;display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">
            <span><strong>${escapeHtml(p.senderName)}:</strong> ${escapeHtml(p.body)}</span>
            <button type="button" class="chat-mini-btn" data-jump-msg="${escapeHtml(p.id)}">View</button>
          </div>
        `).join("")}
      </div>
    ` : ""}

    <div class="chat-shell">
      <div class="chat-feed" id="communityFeed">
        ${visibleMsgs.length
          ? visibleMsgs.map((m) => {
              const isOwn = m.senderUsername === state.username && m.senderBadge === badge;
              const canEdit = isOwn && (Date.now() - Number(m.createdAtMs || 0)) <= EDIT_WINDOW_MS;
              const parent = m.replyToId ? visibleMsgs.find((x) => x.id === m.replyToId) : null;
              return `
                <div class="chat-msg ${isOwn ? "own" : ""} ${m.isAnnouncement ? "announcement" : ""}" id="msg_${escapeHtml(m.id)}">
                  ${renderAvatarHtml({ avatarType: m.avatarType || "DEFAULT", avatarPresetId: m.avatarPresetId || "default_pick", photoUrl: m.photoUrl || "", size: 42, alt: m.senderName, borderColor: m.senderBadge === "ADMIN" || m.senderBadge === "SUPREME" ? "#f5c542" : "#bf40ff" })}
                  <div style="min-width:0;flex:1;">
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
                      <strong style="font-size:13.5px;">${escapeHtml(m.senderName)}</strong>
                      <span class="badge badge-${escapeHtml(m.senderBadge)}" style="padding:2px 8px;font-size:9.5px;">${m.senderBadge === "ADMIN" ? "★ ADMIN" : escapeHtml(m.senderBadge)}</span>
                      ${m.isPinned ? `<span class="badge badge-warn" style="padding:2px 7px;font-size:9.5px;">Pinned</span>` : ""}
                      ${m.isAnnouncement ? `<span class="badge badge-SUPREME" style="padding:2px 7px;font-size:9.5px;">Announcement</span>` : ""}
                      <span style="font-family:var(--font-mono);font-size:10.5px;color:var(--text-muted);">${escapeHtml(formatTime(m.createdAtMs))}${m.edited ? " · edited" : ""}</span>
                    </div>
                    ${parent ? `
                      <div class="chat-reply-quote" data-jump-msg="${escapeHtml(parent.id)}">
                        <strong>↩ ${escapeHtml(parent.senderName)}:</strong> ${escapeHtml(parent.body.slice(0, 90))}
                      </div>
                    ` : ""}
                    <div class="chat-msg-body">${escapeHtml(m.body)}</div>
                    <div class="chat-msg-actions">
                      <button type="button" class="chat-mini-btn" data-reply-msg="${escapeHtml(m.id)}">Reply</button>
                      ${canEdit ? `<button type="button" class="chat-mini-btn" data-edit-msg="${escapeHtml(m.id)}">Edit</button>` : ""}
                      ${(isOwn || state.adminPreviewUnlocked) ? `<button type="button" class="chat-mini-btn danger" data-del-msg="${escapeHtml(m.id)}">Delete</button>` : ""}
                      ${state.adminPreviewUnlocked ? `<button type="button" class="chat-mini-btn" data-pin-msg="${escapeHtml(m.id)}">${m.isPinned ? "Unpin" : "Pin"}</button>` : ""}
                      ${!isOwn ? `<button type="button" class="chat-mini-btn" data-report-msg="${escapeHtml(m.id)}">Report</button>` : ""}
                    </div>
                  </div>
                </div>
              `;
            }).join("")
          : `<div style="margin:auto;text-align:center;color:var(--text-secondary);font-size:14px;">No messages yet. Start the conversation below with your first guitar tip or question!</div>`}
      </div>

      <div class="chat-composer">
        ${mutedByAdmin ? `<div class="badge badge-err">You are currently muted from posting by an administrator.</div>` : ""}
        ${replyObj ? `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:rgba(157,78,221,0.16);padding:6px 10px;border-radius:10px;font-size:12px;">
            <span>Replying to <strong>${escapeHtml(replyObj.senderName)}</strong>: ${escapeHtml(replyObj.body.slice(0, 70))}</span>
            <button type="button" class="chat-mini-btn" id="cancelReplyBtn">✕</button>
          </div>
        ` : ""}
        ${editingMessageId ? `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:rgba(245,197,66,0.14);padding:6px 10px;border-radius:10px;font-size:12px;">
            <span>Editing your message (within 15-minute window)</span>
            <button type="button" class="chat-mini-btn" id="cancelEditBtn">Cancel</button>
          </div>
        ` : ""}
        <div class="emoji-bar">
          ${EMOJI_CHOICES.map((em) => `<button type="button" class="emoji-btn" data-insert-emoji="${em}" aria-label="Insert ${em}">${em}</button>`).join("")}
        </div>
        <div class="chat-composer-row">
          <textarea id="commMsgInput" class="textarea" rows="2" maxlength="2000" placeholder="Write a message to NOBEL & SUPREME guitarists…" ${mutedByAdmin ? "disabled" : ""} style="flex:1;min-width:180px;"></textarea>
          <button type="button" class="btn-primary" id="commSendBtn" ${mutedByAdmin ? "disabled" : ""}>${editingMessageId ? "SAVE EDIT" : "SEND"}</button>
        </div>
        ${state.adminPreviewUnlocked ? `
          <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;">
            <input type="checkbox" id="commAsAnnouncement" style="accent-color:var(--gold);width:16px;height:16px;" />
            Post as pinned Admin Announcement
          </label>
        ` : ""}
      </div>
    </div>
  `;

  if (editingMessageId) {
    const target = visibleMsgs.find((m) => m.id === editingMessageId);
    const input = host.querySelector("#commMsgInput");
    if (target && input) input.value = target.body;
  }

  host.querySelector("#commMuteToggle")?.addEventListener("change", (e) => {
    state.communityNotificationsMuted = Boolean(e.target.checked);
    saveState();
    showToast(state.communityNotificationsMuted ? "Community notifications muted." : "Community notifications enabled.");
  });

  host.querySelectorAll("[data-jump-msg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-jump-msg");
      const el = host.querySelector(`#msg_${CSS.escape(id)}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("highlight");
        setTimeout(() => el.classList.remove("highlight"), 1800);
      }
    });
  });

  host.querySelectorAll("[data-insert-emoji]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = host.querySelector("#commMsgInput");
      if (!input || input.disabled) return;
      input.value += btn.getAttribute("data-insert-emoji");
      input.focus();
    });
  });

  host.querySelector("#cancelReplyBtn")?.addEventListener("click", () => {
    replyTargetId = null;
    renderCommunityView(ctx);
  });

  host.querySelector("#cancelEditBtn")?.addEventListener("click", () => {
    editingMessageId = null;
    renderCommunityView(ctx);
  });

  host.querySelectorAll("[data-reply-msg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      replyTargetId = btn.getAttribute("data-reply-msg");
      editingMessageId = null;
      renderCommunityView(ctx);
      host.querySelector("#commMsgInput")?.focus();
    });
  });

  host.querySelectorAll("[data-edit-msg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      editingMessageId = btn.getAttribute("data-edit-msg");
      replyTargetId = null;
      renderCommunityView(ctx);
      host.querySelector("#commMsgInput")?.focus();
    });
  });

  host.querySelectorAll("[data-del-msg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-del-msg");
      openConfirmModal({
        title: "Delete Message?",
        message: "This removes the message from the community chat.",
        confirmLabel: "Delete Message",
        onConfirm: () => {
          state.communityMessages = state.communityMessages.map((m) => (m.id === id ? { ...m, deleted: true } : m));
          if (state.adminPreviewUnlocked) {
            appendAuditLog(ctx, "CHAT_DELETE", "MESSAGE", id, "Deleted a community message");
          }
          saveState();
          renderCommunityView(ctx);
          renderAdminCommunityMgmt(ctx);
          showToast("Message deleted.");
        }
      });
    });
  });

  host.querySelectorAll("[data-pin-msg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-pin-msg");
      const msg = state.communityMessages.find((m) => m.id === id);
      if (!msg) return;
      msg.isPinned = !msg.isPinned;
      appendAuditLog(ctx, msg.isPinned ? "CHAT_PIN" : "CHAT_UNPIN", "MESSAGE", id, `${msg.isPinned ? "Pinned" : "Unpinned"} message`);
      saveState();
      renderCommunityView(ctx);
      renderAdminCommunityMgmt(ctx);
    });
  });

  host.querySelectorAll("[data-report-msg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-report-msg");
      openModal(`
        <div class="eyebrow" style="color:var(--error);">Report Abuse</div>
        <h3 style="margin-bottom:8px;">Report Community Message</h3>
        <textarea id="abuseReasonInput" class="textarea" rows="3" maxlength="500" placeholder="Describe the issue for academy moderators…"></textarea>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px;">
          <button type="button" class="btn-outline btn-sm" data-close-modal>Cancel</button>
          <button type="button" class="btn-outline btn-danger btn-sm" id="submitAbuseBtn">Submit Report</button>
        </div>
      `, (modal) => {
        modal.querySelector("#submitAbuseBtn")?.addEventListener("click", () => {
          const reason = (modal.querySelector("#abuseReasonInput")?.value || "").trim();
          if (reason.length < 3) {
            showToast("Please provide a short reason (3+ chars).", true);
            return;
          }
          state.communityReports = Array.isArray(state.communityReports) ? state.communityReports : [];
          state.communityReports.unshift({
            id: safeId("rep"),
            messageId: id,
            reporter: state.profileName,
            reason,
            status: "OPEN",
            createdAt: new Date().toLocaleString()
          });
          saveState();
          ctx.closeModal();
          renderAdminCommunityMgmt(ctx);
          showToast("Message reported to moderators.");
        });
      });
    });
  });

  host.querySelector("#commSendBtn")?.addEventListener("click", () => {
    const input = host.querySelector("#commMsgInput");
    const body = (input?.value || "").trim();
    if (!body) {
      showToast("Write a message first.", true);
      return;
    }
    if (body.length > 2000) {
      showToast("Message must be 2,000 characters or fewer.", true);
      return;
    }
    const now = Date.now();
    if (!editingMessageId && now - lastSendTs < 1200) {
      showToast("Please wait a moment before sending another message.", true);
      return;
    }
    lastSendTs = now;

    if (editingMessageId) {
      const msg = state.communityMessages.find((m) => m.id === editingMessageId);
      if (msg) {
        msg.body = body;
        msg.edited = true;
      }
      editingMessageId = null;
      saveState();
      renderCommunityView(ctx);
      showToast("Message updated.");
      return;
    }

    const asAnnouncement = Boolean(state.adminPreviewUnlocked && host.querySelector("#commAsAnnouncement")?.checked);
    state.communityMessages.push({
      id: safeId("msg"),
      senderName: state.profileName,
      senderUsername: state.username || "demo_guitarist",
      senderBadge: badge,
      avatarType: state.avatarType || "DEFAULT",
      avatarPresetId: state.avatarPresetId || "default_pick",
      photoUrl: isSafeAvatarDataUrl(state.avatarDataUrl) ? state.avatarDataUrl : "",
      body,
      replyToId: replyTargetId,
      isAnnouncement: asAnnouncement,
      isPinned: asAnnouncement,
      edited: false,
      deleted: false,
      createdAtMs: now
    });
    if (asAnnouncement) {
      appendAuditLog(ctx, "ANNOUNCEMENT_POSTED", "COMMUNITY", "chat", `Posted announcement: ${body.slice(0, 60)}`);
    }
    replyTargetId = null;
    saveState();
    renderCommunityView(ctx);
    renderAdminCommunityMgmt(ctx);
    const feed = byId("communityFeed");
    if (feed) feed.scrollTop = feed.scrollHeight;
  });
}

// =====================================================================
// Admin Tab #17: Community Moderation & Announcements Panel
// =====================================================================
export function renderAdminCommunityMgmt(ctx) {
  const { state, saveState, showToast, openConfirmModal, onNavigate } = ctx;
  const host = byId("adminCommunityMgmtHost");
  if (!host) return;

  const reports = Array.isArray(state.communityReports) ? state.communityReports : [];
  const mutes = Array.isArray(state.communityMutes) ? state.communityMutes : [];
  const msgs = (Array.isArray(state.communityMessages) ? state.communityMessages : []).filter((m) => !m.deleted);

  host.innerHTML = `
    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card card-gold-border">
        <h3 style="margin-bottom:6px;">Post Community Announcement</h3>
        <p style="color:var(--text-secondary);font-size:13px;margin:0 0 10px;">Pinned announcements appear at the top of <strong>GUITARVERSE COMMUNITY</strong> for NOBEL &amp; SUPREME members.</p>
        <textarea id="admAnnounceInput" class="textarea" rows="3" maxlength="2000" placeholder="Upcoming masterclass, schedule change, practice challenge, or new song…"></textarea>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
          <button type="button" class="btn-primary btn-sm" id="admPostAnnounceBtn">Publish &amp; Pin Announcement</button>
          <button type="button" class="btn-outline btn-sm" id="admOpenCommBtn">Open Community Chat</button>
        </div>
      </div>

      <div class="card">
        <h3 style="margin-bottom:6px;">Moderation Summary</h3>
        <div class="grid-2" style="gap:10px;margin:10px 0;">
          <div class="card" style="padding:12px;"><div class="eyebrow">Active Messages</div><div class="kpi-val">${msgs.length}</div></div>
          <div class="card" style="padding:12px;"><div class="eyebrow">Open Reports</div><div class="kpi-val" style="color:var(--error);">${reports.filter((r) => r.status === "OPEN").length}</div></div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="admMuteUserInput" class="input" type="text" placeholder="Username to mute/restore" style="flex:1;min-width:160px;" />
          <button type="button" class="btn-outline btn-danger btn-sm" id="admMuteUserBtn">Toggle Mute</button>
        </div>
        ${mutes.length ? `<div class="meta-line" style="margin-top:8px;">Muted: ${mutes.filter((m) => m.active).map((m) => escapeHtml(m.username)).join(", ") || "None"}</div>` : ""}
      </div>
    </div>

    <div class="card">
      <h4 style="margin-bottom:8px;">Abuse Reports (${reports.length})</h4>
      <div class="list-stack">
        ${reports.length
          ? reports.map((r) => `
              <div class="card list-row" style="padding:10px 12px;">
                <div>
                  <strong style="font-size:13px;">${escapeHtml(r.reason)}</strong>
                  <div class="meta-line">Reported by ${escapeHtml(r.reporter)} · Message ${escapeHtml(r.messageId)} · ${escapeHtml(r.createdAt)}</div>
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  <span class="badge ${r.status === "OPEN" ? "badge-err" : "badge-ok"}">${escapeHtml(r.status)}</span>
                  ${r.status === "OPEN" ? `<button type="button" class="chat-mini-btn" data-resolve-rep="${escapeHtml(r.id)}">Mark Reviewed</button>` : ""}
                </div>
              </div>
            `).join("")
          : `<div style="color:var(--text-secondary);font-size:13px;">No community abuse reports.</div>`}
      </div>
    </div>
  `;

  host.querySelector("#admOpenCommBtn")?.addEventListener("click", () => onNavigate("community"));

  host.querySelector("#admPostAnnounceBtn")?.addEventListener("click", () => {
    const body = (host.querySelector("#admAnnounceInput")?.value || "").trim();
    if (!body) {
      showToast("Write an announcement first.", true);
      return;
    }
    state.communityMessages.push({
      id: safeId("ann"),
      senderName: state.profileName,
      senderUsername: state.username || "admin",
      senderBadge: "ADMIN",
      avatarType: state.avatarType || "DEFAULT",
      avatarPresetId: state.avatarPresetId || "default_pick",
      photoUrl: isSafeAvatarDataUrl(state.avatarDataUrl) ? state.avatarDataUrl : "",
      body,
      replyToId: null,
      isAnnouncement: true,
      isPinned: true,
      edited: false,
      deleted: false,
      createdAtMs: Date.now()
    });
    appendAuditLog(ctx, "ANNOUNCEMENT_POSTED", "COMMUNITY", "chat", `Announcement: ${body.slice(0, 60)}`);
    saveState();
    host.querySelector("#admAnnounceInput").value = "";
    renderAdminCommunityMgmt(ctx);
    renderCommunityView(ctx);
    showToast("Announcement published and pinned!");
  });

  host.querySelector("#admMuteUserBtn")?.addEventListener("click", () => {
    const uname = (host.querySelector("#admMuteUserInput")?.value || "").trim();
    if (!uname) {
      showToast("Enter a username to mute or unmute.", true);
      return;
    }
    openConfirmModal({
      title: `Toggle Mute for @${uname}?`,
      message: "Muted users cannot post messages in GUITARVERSE COMMUNITY until restored.",
      confirmLabel: "Confirm",
      onConfirm: () => {
        state.communityMutes = Array.isArray(state.communityMutes) ? state.communityMutes : [];
        const existing = state.communityMutes.find((m) => m.username === uname);
        if (existing) existing.active = !existing.active;
        else state.communityMutes.push({ username: uname, active: true });
        appendAuditLog(ctx, "MODERATION_MUTE", "USER", uname, `Toggled community mute for @${uname}`);
        saveState();
        renderAdminCommunityMgmt(ctx);
        renderCommunityView(ctx);
        showToast(`Updated mute state for @${uname}.`);
      }
    });
  });

  host.querySelectorAll("[data-resolve-rep]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-resolve-rep");
      const rep = reports.find((r) => r.id === id);
      if (!rep) return;
      rep.status = "REVIEWED";
      appendAuditLog(ctx, "REPORT_REVIEWED", "REPORT", id, "Marked abuse report as reviewed");
      saveState();
      renderAdminCommunityMgmt(ctx);
    });
  });
}
