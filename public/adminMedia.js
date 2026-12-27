// Admin Media Studio controller: real camera recording, gallery video upload,
// microphone song recording, private draft pipeline, permission enforcement,
// and live broadcast camera preview. Never fakes cloud uploads or live broadcasts.
import {
  MAX_VIDEO_BYTES,
  MAX_AUDIO_BYTES,
  putMediaBlob,
  deleteMediaBlob,
  formatBytes,
  pickSupportedMime
} from "/mediaStore.js";

function byId(id) {
  return document.getElementById(id);
}

function setErrorBox(id, msg) {
  const el = byId(id);
  if (!el) return;
  if (!msg) {
    el.style.display = "none";
    el.textContent = "";
  } else {
    el.style.display = "block";
    el.textContent = msg;
  }
}

function setBadge(id, text, cls = "", pulsing = false) {
  const el = byId(id);
  if (!el) return;
  el.className = `badge ${cls}`.trim();
  if (pulsing) {
    el.innerHTML = `<span class="rec-dot"></span> ${escapeText(text)}`;
  } else {
    el.textContent = text;
  }
}

function escapeText(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function describeMediaError(err, kindLabel) {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return `${kindLabel} permission was denied. Allow access in your browser site settings and try again.`;
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return `No ${kindLabel.toLowerCase()} device was found on this computer or phone.`;
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return `${kindLabel} is busy or used by another app. Close other camera/call apps and retry.`;
  }
  if (name === "OverconstrainedError") {
    return `Requested camera mode is unavailable on this device. Try opening the default camera.`;
  }
  if (name === "SecurityError") {
    return `${kindLabel} requires a secure HTTPS connection (or localhost).`;
  }
  return err?.message || `Unable to access ${kindLabel.toLowerCase()}.`;
}

function triggerDownload(blob, filename) {
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function extFromMime(mime, fallback) {
  const m = String(mime || "").toLowerCase();
  if (m.includes("mp4")) return "mp4";
  if (m.includes("quicktime")) return "mov";
  if (m.includes("webm")) return "webm";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("wav")) return "wav";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("m4a")) return "m4a";
  return fallback;
}

export function getMediaPermissions(serverAuth, state) {
  const verified = Boolean(serverAuth?.active);
  const role = verified
    ? String(serverAuth.role || "STUDENT").toUpperCase()
    : String(state?.previewRole || (state?.adminPreviewUnlocked ? "SUPER_ADMIN" : "STUDENT")).toUpperCase();
  const perms = verified && Array.isArray(serverAuth.permissions) ? serverAuth.permissions : [];

  if (!["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(role)) {
    return {
      role,
      verified,
      canUploadVideo: false,
      canPublishVideo: false,
      canDeleteVideo: false,
      canRecordSong: false,
      canPublishSong: false,
      canDeleteSong: false,
      canStartLive: false,
      requiresApproval: true
    };
  }

  if (role === "SUPER_ADMIN") {
    return {
      role,
      verified,
      canUploadVideo: true,
      canPublishVideo: true,
      canDeleteVideo: true,
      canRecordSong: true,
      canPublishSong: true,
      canDeleteSong: true,
      canStartLive: true,
      requiresApproval: false
    };
  }

  if (role === "ADMIN") {
    // Verified ADMIN enforces exact DB permissions; local preview mirrors default admin view
    const has = (p) => (!verified ? true : perms.includes(p));
    const canPublishVideo = has("publish_videos");
    return {
      role,
      verified,
      canUploadVideo: has("upload_videos") || canPublishVideo,
      canPublishVideo,
      canDeleteVideo: has("delete_videos") || canPublishVideo,
      canRecordSong: has("record_songs") || has("publish_songs"),
      canPublishSong: has("publish_songs"),
      canDeleteSong: has("publish_songs") || has("delete_videos"),
      canStartLive: has("start_live_classes") || has("schedule_live_classes"),
      requiresApproval: !canPublishVideo
    };
  }

  // TEACHER: can record/upload lessons & songs; CANNOT publish without explicit publish permissions
  const canPublishVideo = verified ? perms.includes("publish_videos") : false;
  const canPublishSong = verified ? perms.includes("publish_songs") : false;
  return {
    role,
    verified,
    canUploadVideo: verified ? (perms.includes("upload_videos") || canPublishVideo) : true,
    canPublishVideo,
    canDeleteVideo: verified ? perms.includes("delete_videos") : false,
    canRecordSong: verified ? (perms.includes("record_songs") || canPublishSong) : true,
    canPublishSong,
    canDeleteSong: verified ? perms.includes("publish_songs") : false,
    canStartLive: verified ? perms.includes("start_live_classes") : false,
    requiresApproval: !canPublishVideo
  };
}

function uploadBlobWithProgress(uploadUrl, fileOrBlob, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadUrl);
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && typeof onProgress === "function") {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ status: xhr.status, response: xhr.responseText });
      } else {
        reject(new Error(`Cloud upload failed (HTTP ${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during cloud video upload."));
    const form = new FormData();
    form.append("file", fileOrBlob, fileOrBlob.name || "lesson.webm");
    xhr.send(form);
  });
}

export function createAdminMediaController(deps) {
  const {
    getState,
    getServerAuth,
    getServerConfig,
    getAllCourses,
    getAccessToken,
    saveState,
    renderAdmin,
    renderAdminVideos,
    renderAdminSongs,
    renderAdminLive,
    renderStudentPublishedVideos,
    renderPublishedSongs,
    renderLiveClasses,
    renderVideoApprovalQueue,
    getProfileCommunityCtx,
    openAdminTab,
    openConfirmModal,
    showToast,
    safeId,
    trackObjectUrl,
    revokeObjectUrl
  } = deps;

  // Video Studio camera & recording state
  let vidStream = null;
  let vidRecorder = null;
  let vidChunks = [];
  let vidRecordedBlob = null;
  let vidPreviewUrl = null;
  let vidRecState = "IDLE";
  let vidFacingMode = "user";
  let vidMicEnabled = true;
  let vidSavedId = null;

  // Gallery upload state
  let galleryFile = null;
  let galleryPreviewUrl = null;
  let gallerySavedId = null;

  // Audio / Music Studio state
  let audStream = null;
  let audRecorder = null;
  let audChunks = [];
  let audRecordedBlob = null;
  let audPreviewUrl = null;
  let audRecState = "IDLE";
  let audSavedId = null;

  // Live broadcast camera state
  let liveStream = null;
  let liveFacingMode = "user";
  let liveMicEnabled = true;

  function stopTracks(stream) {
    if (!stream) return;
    try {
      stream.getTracks().forEach((t) => t.stop());
    } catch { /* ignore */ }
  }

  function releaseVideoCamera() {
    if (vidRecorder && vidRecorder.state !== "inactive") {
      try { vidRecorder.stop(); } catch { /* ignore */ }
    }
    stopTracks(vidStream);
    vidStream = null;
    vidRecState = "IDLE";
    const preview = byId("vidLivePreview");
    if (preview && preview.srcObject) preview.srcObject = null;
    if (byId("vidSwitchCamBtn")) byId("vidSwitchCamBtn").disabled = true;
    if (byId("vidMuteMicBtn")) byId("vidMuteMicBtn").disabled = true;
    if (byId("vidStartRecBtn")) byId("vidStartRecBtn").disabled = true;
    if (byId("vidPauseRecBtn")) byId("vidPauseRecBtn").disabled = true;
    if (byId("vidStopRecBtn")) byId("vidStopRecBtn").disabled = true;
  }

  function releaseAudioMic() {
    if (audRecorder && audRecorder.state !== "inactive") {
      try { audRecorder.stop(); } catch { /* ignore */ }
    }
    stopTracks(audStream);
    audStream = null;
    audRecState = "IDLE";
    if (byId("audStartRecBtn")) byId("audStartRecBtn").disabled = false;
    if (byId("audPauseRecBtn")) byId("audPauseRecBtn").disabled = true;
    if (byId("audStopRecBtn")) byId("audStopRecBtn").disabled = true;
  }

  function releaseLiveCamera() {
    stopTracks(liveStream);
    liveStream = null;
    const preview = byId("liveCamPreview");
    if (preview) preview.srcObject = null;
    setBadge("liveCamBadge", "CAMERA OFF", "badge-SCHEDULED", false);
    if (byId("liveCamOverlayPill")) byId("liveCamOverlayPill").textContent = "PREVIEW ONLY";
    if (byId("liveSwitchCamBtn")) byId("liveSwitchCamBtn").disabled = true;
    if (byId("liveMuteMicBtn")) byId("liveMuteMicBtn").disabled = true;
    if (byId("liveCloseCamBtn")) byId("liveCloseCamBtn").disabled = true;
  }

  function releaseAllStreams() {
    releaseVideoCamera();
    releaseAudioMic();
    releaseLiveCamera();
  }

  function setProgress(pct, label) {
    const bar = byId("vidUploadProgress");
    const lbl = byId("vidUploadProgressLabel");
    const pctEl = byId("vidUploadProgressPct");
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (bar) bar.style.width = `${clamped}%`;
    if (pctEl) pctEl.textContent = `${clamped}%`;
    if (lbl && label) lbl.textContent = label;
  }

  function updateCloudAndPermissionUi() {
    const state = getState();
    const serverAuth = getServerAuth();
    const cfg = getServerConfig();
    const perms = getMediaPermissions(serverAuth, state);
    const cfConfigured = Boolean(cfg?.cloudflareStream?.configured && serverAuth?.active);
    const liveConfigured = Boolean(cfg?.liveStreaming?.configured);
    const verifiedCap = Number(cfg?.liveStreaming?.verifiedCapacity || 0) || null;

    // Hub storage badge & role summary
    const hubBadge = byId("hubStorageBadge");
    if (hubBadge) {
      hubBadge.className = `badge ${cfConfigured ? "badge-ok" : "badge-warn"}`;
      hubBadge.textContent = cfConfigured
        ? "✓ Cloudflare Stream Connected"
        : cfg?.cloudflareStream?.configured
          ? "Cloud Storage Detected (Sign In Required)"
          : "Local Draft Mode (Cloud Storage Not Configured)";
    }
    const roleNotice = byId("hubRoleNotice");
    if (roleNotice) {
      roleNotice.textContent = perms.role === "TEACHER"
        ? "TEACHER role: record and upload lessons for assigned courses. Publishing requires admin approval unless publish permission is granted."
        : perms.role === "ADMIN"
          ? `ADMIN role: actions follow your assigned permissions${perms.verified ? " (verified server-side)" : " (local UI preview)"}.`
          : "SUPER_ADMIN role: full access to record, upload, review, publish, delete, and manage live broadcasts.";
    }

    // Video storage banners
    const vidMsg = cfConfigured
      ? "Cloudflare Stream is connected. Uploads request a signed private upload URL (requireSignedURLs: true) and remain private until you click PUBLISH."
      : "Local Draft Mode: Cloud storage credentials (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_STREAM_API_TOKEN) are not configured. Recordings are stored ONLY in this browser (NOT saved to the academy cloud). Use Download Locally to back up.";
    for (const id of ["vidUploadStorageBanner", "vidStudioStorageBanner"]) {
      const el = byId(id);
      if (!el) continue;
      el.className = `media-status-banner ${cfConfigured ? "ok" : ""}`.trim();
      el.textContent = vidMsg;
    }

    // Audio banner
    const audBanner = byId("audStudioStorageBanner");
    if (audBanner) {
      audBanner.className = "media-status-banner";
      audBanner.textContent = "Local Audio Draft Mode: Supabase Storage bucket for songs is not wired for direct upload yet. Songs remain saved locally in this browser with Download Locally backup until cloud audio storage is connected.";
    }

    // Live provider banner & 2,000 capacity disclaimer
    const liveBanner = byId("liveProviderStatusBanner");
    if (liveBanner) {
      if (liveConfigured) {
        liveBanner.className = "media-status-banner ok";
        liveBanner.textContent = `Streaming provider "${cfg.liveStreaming.provider || "configured"}" credentials detected. Camera preview works locally. Live broadcast status updates only after provider confirmation.`;
      } else {
        liveBanner.className = "media-status-banner";
        liveBanner.textContent = "Live broadcasting requires streaming service configuration. You can preview your camera and microphone below, but START LIVE CLASS stays blocked until LIVE_STREAM_PROVIDER, LIVE_STREAM_API_KEY, and LIVE_STREAM_API_SECRET are configured on the server.";
      }
    }
    const capEl = byId("liveCapacityNotice");
    if (capEl) {
      capEl.textContent = verifiedCap && verifiedCap >= 2000
        ? `Target capacity: 2,000 students (provider verified capacity: ${verifiedCap}).`
        : "Target capacity: 2,000 students (NOT yet verified — do not promise 2,000 concurrent viewers until the streaming provider passes load testing).";
    }

    // Sync course dropdowns
    const courses = getAllCourses();
    const recCourse = byId("vidRecCourse");
    if (recCourse) {
      const prev = recCourse.value;
      recCourse.innerHTML = courses.map((c) => `<option value="${escapeText(c.id)}">${escapeText(c.title)}</option>`).join("");
      if (prev && courses.some((c) => c.id === prev)) recCourse.value = prev;
    }

    // Sync live broadcast class dropdown
    const liveSel = byId("liveBroadcastClassSelect");
    if (liveSel) {
      const prev = liveSel.value;
      const list = state.liveClasses || [];
      if (!list.length) {
        liveSel.innerHTML = `<option value="">No scheduled live classes — create one below</option>`;
      } else {
        liveSel.innerHTML = list.map((lc) => `<option value="${escapeText(lc.id)}">${escapeText(lc.title)} (${escapeText(lc.tier)} · ${escapeText(lc.status)})</option>`).join("");
        if (prev && list.some((lc) => lc.id === prev)) liveSel.value = prev;
      }
    }

    // Sync permission-based button states
    const recPubBtn = byId("vidRecPublishBtn");
    if (recPubBtn) {
      recPubBtn.disabled = !vidSavedId || !perms.canPublishVideo;
      recPubBtn.title = perms.canPublishVideo ? "Publish lesson to eligible students" : "Requires publish_videos permission";
    }
    const upPubBtn = byId("vidUploadPublishNowBtn");
    if (upPubBtn) {
      upPubBtn.disabled = !gallerySavedId || !perms.canPublishVideo;
      upPubBtn.title = perms.canPublishVideo ? "Publish lesson to eligible students" : "Requires publish_videos permission";
    }
    const songPubBtn = byId("songPublishBtn");
    const songUnpubBtn = byId("songUnpublishBtn");
    const songDelBtn = byId("songDeleteBtn");
    const savedSong = audSavedId ? state.songs.find((s) => s.id === audSavedId) : null;
    if (songPubBtn) songPubBtn.disabled = !savedSong || savedSong.status === "PUBLISHED" || !perms.canPublishSong;
    if (songUnpubBtn) songUnpubBtn.disabled = !savedSong || savedSong.status !== "PUBLISHED" || !perms.canPublishSong;
    if (songDelBtn) songDelBtn.disabled = !audSavedId && !audRecordedBlob;

    if (byId("vidSaveRecDraftBtn")) byId("vidSaveRecDraftBtn").disabled = !vidRecordedBlob || !perms.canUploadVideo;
    if (byId("vidRecSubmitApprovalBtn")) byId("vidRecSubmitApprovalBtn").disabled = (!vidSavedId && !vidRecordedBlob) || !perms.canUploadVideo;
    if (byId("vidRecDeleteBtn")) byId("vidRecDeleteBtn").disabled = !vidSavedId && !vidRecordedBlob;
    if (byId("vidUploadSaveBtn")) byId("vidUploadSaveBtn").disabled = !perms.canUploadVideo;
    if (byId("vidUploadSubmitApprovalBtn")) byId("vidUploadSubmitApprovalBtn").disabled = (!gallerySavedId && !galleryFile) || !perms.canUploadVideo;
  }

  async function persistVideoRecord({ blob, title, desc, courseId, tier, sourceLabel, isGallery }) {
    const state = getState();
    const serverAuth = getServerAuth();
    const cfg = getServerConfig();
    const perms = getMediaPermissions(serverAuth, state);
    if (!perms.canUploadVideo) {
      throw new Error("Access denied: your account does not have upload_videos permission.");
    }

    const id = safeId("vid");
    const blobKey = `media_${id}`;
    const cfEnabled = Boolean(cfg?.cloudflareStream?.configured && serverAuth?.active);

    if (cfEnabled) {
      if (isGallery) setProgress(5, "Requesting private Cloudflare Stream upload URL…");
      const token = await getAccessToken();
      if (!token) throw new Error("Missing active Supabase Auth session token. Please sign in again.");

      const initRes = await fetch("/api/media/stream-upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ title, maxDurationSeconds: 3600 })
      });
      const initData = await initRes.json().catch(() => ({}));
      if (!initRes.ok || !initData?.uploadUrl) {
        throw new Error(initData?.error || `Upload initialization failed (HTTP ${initRes.status}).`);
      }

      const rec = {
        id,
        blobKey,
        streamAssetId: initData.assetId,
        storageMode: "CLOUDFLARE_STREAM",
        requireSignedUrls: true,
        title,
        desc,
        courseId,
        tier,
        status: "UPLOADING",
        size: blob.size,
        mime: blob.type || "video/mp4",
        createdAt: new Date().toLocaleDateString(),
        createdBy: serverAuth.email || "staff"
      };
      state.videos.unshift(rec);
      saveState();
      renderAdminVideos();

      try {
        await uploadBlobWithProgress(initData.uploadUrl, blob, (pct) => {
          if (isGallery) setProgress(pct, `Uploading to Cloudflare Stream (${pct}%)…`);
        });
        rec.status = "READY";
        // Cache locally too for instant preview in this browser
        try { await putMediaBlob(blobKey, blob); } catch { /* ignore quota */ }
        saveState();
        if (isGallery) setProgress(100, "Uploaded privately to Cloudflare Stream (READY — not published).");
        return rec;
      } catch (uploadErr) {
        rec.status = "FAILED";
        rec.errorMessage = uploadErr?.message || "Upload failed.";
        saveState();
        if (isGallery) setProgress(0, "Upload failed.");
        throw uploadErr;
      }
    }

    // Fallback when cloud storage is NOT configured: local IndexedDB draft ONLY (honestly labeled!)
    if (blob.size > MAX_VIDEO_BYTES) {
      throw new Error(`Video exceeds local draft limit (${formatBytes(MAX_VIDEO_BYTES)}). Configure Cloudflare Stream for large files.`);
    }
    if (isGallery) setProgress(45, "Saving local draft in browser (NOT uploaded to academy cloud)…");
    await putMediaBlob(blobKey, blob);
    const rec = {
      id,
      blobKey,
      storageMode: "LOCAL_ONLY",
      title,
      desc: desc || `${sourceLabel} (local browser draft — NOT saved to academy cloud).`,
      courseId,
      tier,
      status: "DRAFT",
      size: blob.size,
      mime: blob.type || "video/webm",
      createdAt: new Date().toLocaleDateString(),
      createdBy: serverAuth.active ? serverAuth.email : "local-preview"
    };
    state.videos.unshift(rec);
    saveState();
    if (isGallery) setProgress(100, "Saved locally as private DRAFT (NOT uploaded to cloud).");
    return rec;
  }

  function submitVideoForApproval(videoId, notePrefix = "Studio submission") {
    const state = getState();
    const serverAuth = getServerAuth();
    const v = state.videos.find((x) => x.id === videoId);
    if (!v) return false;
    v.status = "PENDING_APPROVAL";
    state.videoApprovals = Array.isArray(state.videoApprovals) ? state.videoApprovals : [];
    const existing = state.videoApprovals.find((a) => a.videoId === videoId && a.status === "PENDING");
    if (!existing) {
      state.videoApprovals.unshift({
        id: safeId("vap"),
        videoId: v.id,
        title: v.title,
        courseId: v.courseId,
        tier: v.tier,
        submittedBy: serverAuth.active ? (serverAuth.fullName || serverAuth.email) : (state.profileName || "Teacher"),
        submittedAt: new Date().toLocaleString(),
        notes: `${notePrefix} awaiting admin approval before publishing.`,
        status: "PENDING"
      });
    }
    saveState();
    renderAdmin();
    renderVideoApprovalQueue(getProfileCommunityCtx());
    return true;
  }

  function bindHubShortcuts() {
    byId("jumpMediaStudioBtn")?.addEventListener("click", () => {
      const hub = byId("adminMediaStudioHub");
      hub?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    byId("hubBtnRecordVideo")?.addEventListener("click", () => {
      openAdminTab("video-studio");
      byId("admin-video-studio")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    byId("hubBtnUploadVideo")?.addEventListener("click", () => {
      openAdminTab("videos");
      byId("admin-videos")?.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => byId("vidFileInput")?.click(), 180);
    });
    byId("hubBtnRecordSong")?.addEventListener("click", () => {
      openAdminTab("music-studio");
      byId("admin-music-studio")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    byId("hubBtnManageRecordings")?.addEventListener("click", () => {
      openAdminTab("videos");
      byId("adminVideosList")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    byId("hubBtnStartLive")?.addEventListener("click", () => {
      openAdminTab("live");
      byId("admin-live")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    byId("songsJumpRecordBtn")?.addEventListener("click", () => {
      openAdminTab("music-studio");
    });
  }

  function bindGalleryUploader() {
    const fileInput = byId("vidFileInput");
    const previewWrap = byId("vidUploadPreviewWrap");
    const previewEl = byId("vidUploadPreview");
    const metaEl = byId("vidUploadFileMeta");
    const clearBtn = byId("vidUploadClearBtn");
    const saveBtn = byId("vidUploadSaveBtn");
    const approvalBtn = byId("vidUploadSubmitApprovalBtn");
    const pubBtn = byId("vidUploadPublishNowBtn");

    byId("vidQuickPickBtn")?.addEventListener("click", () => fileInput?.click());

    fileInput?.addEventListener("change", () => {
      setErrorBox("vidUploadErrorBox", "");
      const file = fileInput.files?.[0] || null;
      if (galleryPreviewUrl) {
        revokeObjectUrl(galleryPreviewUrl);
        galleryPreviewUrl = null;
      }
      galleryFile = null;
      gallerySavedId = null;

      if (!file) {
        if (previewWrap) previewWrap.style.display = "none";
        if (clearBtn) clearBtn.disabled = true;
        setProgress(0, "Ready to select video");
        updateCloudAndPermissionUi();
        return;
      }

      const validExt = /\.(mp4|webm|mov|m4v|3gp|mkv)$/i.test(file.name || "");
      if (!file.type.startsWith("video/") && !validExt) {
        fileInput.value = "";
        setErrorBox("vidUploadErrorBox", "Invalid file type. Select a video file (MP4, WebM, MOV, or M4V).");
        showToast("Invalid video file type.", true);
        return;
      }

      const cfConfigured = Boolean(getServerConfig()?.cloudflareStream?.configured && getServerAuth()?.active);
      if (!cfConfigured && file.size > MAX_VIDEO_BYTES) {
        fileInput.value = "";
        setErrorBox("vidUploadErrorBox", `File is ${formatBytes(file.size)}, exceeding the ${formatBytes(MAX_VIDEO_BYTES)} local draft limit. Configure Cloudflare Stream for larger uploads.`);
        showToast("Video exceeds local draft size limit.", true);
        return;
      }

      galleryFile = file;
      galleryPreviewUrl = trackObjectUrl(file);
      if (previewEl) {
        previewEl.src = galleryPreviewUrl;
        previewEl.load();
      }
      if (previewWrap) previewWrap.style.display = "block";
      if (metaEl) {
        metaEl.textContent = `${file.name} · ${formatBytes(file.size)} · ${file.type || "video"} · Private until published`;
      }
      const titleEl = byId("vidUploadTitle");
      if (titleEl && !titleEl.value.trim()) {
        titleEl.value = file.name.replace(/\.[^.]+$/, "").slice(0, 100);
      }
      if (clearBtn) clearBtn.disabled = false;
      setProgress(0, `Selected: ${file.name} (${formatBytes(file.size)})`);
      updateCloudAndPermissionUi();
    });

    clearBtn?.addEventListener("click", () => {
      if (gallerySavedId) {
        const state = getState();
        const rec = state.videos.find((v) => v.id === gallerySavedId);
        if (rec) {
          openConfirmModal({
            title: `Delete "${rec.title}"?`,
            message: "This removes the saved video draft from the library and local storage.",
            onConfirm: async () => {
              try { await deleteMediaBlob(rec.blobKey); } catch { /* ignore */ }
              state.videos = state.videos.filter((x) => x.id !== rec.id);
              saveState();
              gallerySavedId = null;
              galleryFile = null;
              if (fileInput) fileInput.value = "";
              if (previewWrap) previewWrap.style.display = "none";
              if (previewEl) previewEl.src = "";
              clearBtn.disabled = true;
              setProgress(0, "Deleted");
              renderAdmin();
              renderStudentPublishedVideos();
              showToast("Video deleted.");
            }
          });
          return;
        }
      }
      galleryFile = null;
      if (fileInput) fileInput.value = "";
      if (galleryPreviewUrl) { revokeObjectUrl(galleryPreviewUrl); galleryPreviewUrl = null; }
      if (previewEl) previewEl.src = "";
      if (previewWrap) previewWrap.style.display = "none";
      clearBtn.disabled = true;
      setProgress(0, "Selection cleared");
      updateCloudAndPermissionUi();
    });

    saveBtn?.addEventListener("click", async () => {
      setErrorBox("vidUploadErrorBox", "");
      if (!galleryFile) {
        setErrorBox("vidUploadErrorBox", "Select a video from your gallery or computer first.");
        return;
      }
      const title = (byId("vidUploadTitle")?.value || "").trim() || galleryFile.name.replace(/\.[^.]+$/, "");
      const desc = (byId("vidUploadDesc")?.value || "").trim();
      const courseId = byId("vidUploadCourse")?.value || getAllCourses()[0]?.id || "c_ba";
      const tier = byId("vidUploadTier")?.value || "BASIC";
      saveBtn.disabled = true;
      try {
        const rec = await persistVideoRecord({
          blob: galleryFile,
          title,
          desc,
          courseId,
          tier,
          sourceLabel: "Uploaded from Gallery",
          isGallery: true
        });
        gallerySavedId = rec.id;
        renderAdmin();
        showToast(rec.storageMode === "CLOUDFLARE_STREAM"
          ? "Uploaded privately to Cloudflare Stream (not published yet)."
          : "Saved as LOCAL browser draft only (NOT saved to academy cloud).");
      } catch (err) {
        setErrorBox("vidUploadErrorBox", err?.message || "Video save/upload failed.");
        showToast(err?.message || "Video upload failed.", true);
      } finally {
        updateCloudAndPermissionUi();
      }
    });

    approvalBtn?.addEventListener("click", async () => {
      setErrorBox("vidUploadErrorBox", "");
      try {
        if (!gallerySavedId && galleryFile) {
          const title = (byId("vidUploadTitle")?.value || "").trim() || galleryFile.name.replace(/\.[^.]+$/, "");
          const rec = await persistVideoRecord({
            blob: galleryFile,
            title,
            desc: (byId("vidUploadDesc")?.value || "").trim(),
            courseId: byId("vidUploadCourse")?.value || getAllCourses()[0]?.id || "c_ba",
            tier: byId("vidUploadTier")?.value || "BASIC",
            sourceLabel: "Uploaded from Gallery",
            isGallery: true
          });
          gallerySavedId = rec.id;
        }
        if (gallerySavedId && submitVideoForApproval(gallerySavedId, "Gallery upload")) {
          showToast("Submitted as PENDING_APPROVAL. Hidden from students until approved.");
          updateCloudAndPermissionUi();
        }
      } catch (err) {
        setErrorBox("vidUploadErrorBox", err?.message || "Could not submit for approval.");
      }
    });

    pubBtn?.addEventListener("click", () => {
      setErrorBox("vidUploadErrorBox", "");
      const state = getState();
      const perms = getMediaPermissions(getServerAuth(), state);
      if (!perms.canPublishVideo) {
        setErrorBox("vidUploadErrorBox", "Permission denied: submit this video for admin approval instead.");
        return;
      }
      const v = state.videos.find((x) => x.id === gallerySavedId);
      if (!v) return;
      v.status = "PUBLISHED";
      v.publishedAt = new Date().toLocaleDateString();
      saveState();
      renderAdmin();
      renderStudentPublishedVideos();
      showToast(`"${v.title}" published to Courses.`);
    });
  }

  function bindVideoStudio() {
    const preview = byId("vidLivePreview");
    const openBtn = byId("vidEnableCamBtn");
    const switchBtn = byId("vidSwitchCamBtn");
    const muteBtn = byId("vidMuteMicBtn");
    const startBtn = byId("vidStartRecBtn");
    const pauseBtn = byId("vidPauseRecBtn");
    const stopBtn = byId("vidStopRecBtn");
    const previewBtn = byId("vidPreviewRecBtn");
    const retakeBtn = byId("vidRetakeRecBtn");
    const downloadBtn = byId("vidDownloadRecBtn");
    const saveBtn = byId("vidSaveRecDraftBtn");
    const approvalBtn = byId("vidRecSubmitApprovalBtn");
    const pubBtn = byId("vidRecPublishBtn");
    const delBtn = byId("vidRecDeleteBtn");

    async function openCameraStream(facingMode) {
      setErrorBox("vidStudioErrorBox", "");
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const msg = "Camera recording is not supported in this browser. Try Chrome, Edge, or Safari over HTTPS.";
        setErrorBox("vidStudioErrorBox", msg);
        showToast(msg, true);
        return false;
      }
      try {
        stopTracks(vidStream);
        vidStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: true
        });
        vidFacingMode = facingMode;
        vidMicEnabled = true;
        if (preview) {
          preview.src = "";
          preview.srcObject = vidStream;
          preview.muted = true;
          await preview.play().catch(() => {});
        }
        if (switchBtn) switchBtn.disabled = false;
        if (muteBtn) { muteBtn.disabled = false; muteBtn.textContent = "Microphone: On"; }
        if (startBtn) startBtn.disabled = false;
        setBadge("vidRecBadge", "CAMERA READY", "badge-READY", false);
        return true;
      } catch (err) {
        const msg = describeMediaError(err, "Camera/Microphone");
        setErrorBox("vidStudioErrorBox", msg);
        setBadge("vidRecBadge", "PERMISSION ERROR", "badge-FAILED", false);
        showToast(msg, true);
        return false;
      }
    }

    openBtn?.addEventListener("click", async () => {
      const ok = await openCameraStream(vidFacingMode);
      if (ok) showToast("Camera & microphone ready.");
    });

    switchBtn?.addEventListener("click", async () => {
      if (vidRecState === "RECORDING") {
        showToast("Stop recording before switching cameras.", true);
        return;
      }
      const next = vidFacingMode === "user" ? "environment" : "user";
      const ok = await openCameraStream(next);
      if (ok) showToast(`Switched to ${next === "user" ? "front" : "rear"} camera.`);
    });

    muteBtn?.addEventListener("click", () => {
      if (!vidStream) return;
      vidMicEnabled = !vidMicEnabled;
      vidStream.getAudioTracks().forEach((t) => { t.enabled = vidMicEnabled; });
      muteBtn.textContent = vidMicEnabled ? "Microphone: On" : "Microphone: Off";
      showToast(vidMicEnabled ? "Microphone turned on." : "Microphone muted.");
    });

    startBtn?.addEventListener("click", () => {
      setErrorBox("vidStudioErrorBox", "");
      if (!vidStream || !window.MediaRecorder) {
        setErrorBox("vidStudioErrorBox", "Open the camera first (or use a browser supporting MediaRecorder).");
        return;
      }
      try {
        const mime = pickSupportedMime(["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]);
        vidChunks = [];
        vidRecordedBlob = null;
        vidSavedId = null;
        vidRecorder = new MediaRecorder(vidStream, mime ? { mimeType: mime } : undefined);
        vidRecorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) vidChunks.push(e.data);
        };
        vidRecorder.onstop = () => {
          const blobType = vidRecorder?.mimeType || mime || "video/webm";
          vidRecordedBlob = new Blob(vidChunks, { type: blobType });
          if (vidPreviewUrl) revokeObjectUrl(vidPreviewUrl);
          vidPreviewUrl = trackObjectUrl(vidRecordedBlob);
          if (preview) {
            preview.srcObject = null;
            preview.muted = false;
            preview.src = vidPreviewUrl;
          }
          if (previewBtn) previewBtn.disabled = false;
          if (retakeBtn) retakeBtn.disabled = false;
          if (downloadBtn) downloadBtn.disabled = false;
          setBadge("vidRecBadge", `UNSAVED RECORDING (${formatBytes(vidRecordedBlob.size)})`, "badge-READY", false);
          updateCloudAndPermissionUi();
        };
        vidRecorder.start(500);
        vidRecState = "RECORDING";
        if (startBtn) startBtn.disabled = true;
        if (switchBtn) switchBtn.disabled = true;
        if (pauseBtn) { pauseBtn.disabled = false; pauseBtn.textContent = "Pause"; }
        if (stopBtn) stopBtn.disabled = false;
        if (saveBtn) saveBtn.disabled = true;
        setBadge("vidRecBadge", "RECORDING", "badge-LIVE", true);
      } catch (err) {
        setErrorBox("vidStudioErrorBox", err?.message || "Could not start video recording.");
      }
    });

    pauseBtn?.addEventListener("click", () => {
      if (!vidRecorder) return;
      if (vidRecState === "RECORDING") {
        vidRecorder.pause();
        vidRecState = "PAUSED";
        pauseBtn.textContent = "Resume";
        setBadge("vidRecBadge", "PAUSED", "badge-PENDING_APPROVAL", false);
      } else if (vidRecState === "PAUSED") {
        vidRecorder.resume();
        vidRecState = "RECORDING";
        pauseBtn.textContent = "Pause";
        setBadge("vidRecBadge", "RECORDING", "badge-LIVE", true);
      }
    });

    stopBtn?.addEventListener("click", () => {
      if (vidRecorder && vidRecorder.state !== "inactive") vidRecorder.stop();
      stopTracks(vidStream);
      vidStream = null;
      vidRecState = "IDLE";
      if (startBtn) startBtn.disabled = true;
      if (switchBtn) switchBtn.disabled = true;
      if (muteBtn) muteBtn.disabled = true;
      if (pauseBtn) pauseBtn.disabled = true;
      if (stopBtn) stopBtn.disabled = true;
      showToast("Recording stopped. Camera & mic released.");
    });

    previewBtn?.addEventListener("click", () => {
      if (!preview || !vidPreviewUrl) return;
      preview.srcObject = null;
      preview.muted = false;
      preview.src = vidPreviewUrl;
      preview.currentTime = 0;
      preview.play().catch(() => {});
    });

    retakeBtn?.addEventListener("click", async () => {
      vidRecordedBlob = null;
      vidSavedId = null;
      if (vidPreviewUrl) { revokeObjectUrl(vidPreviewUrl); vidPreviewUrl = null; }
      if (previewBtn) previewBtn.disabled = true;
      if (retakeBtn) retakeBtn.disabled = true;
      if (downloadBtn) downloadBtn.disabled = true;
      updateCloudAndPermissionUi();
      await openCameraStream(vidFacingMode);
    });

    downloadBtn?.addEventListener("click", () => {
      if (!vidRecordedBlob) return;
      const ext = extFromMime(vidRecordedBlob.type, "webm");
      const safeName = ((byId("vidRecTitle")?.value || "guitar-lesson").trim().replace(/[^a-z0-9-_]+/gi, "-")) || "guitar-lesson";
      triggerDownload(vidRecordedBlob, `${safeName}.${ext}`);
      showToast("Downloading local backup copy.");
    });

    saveBtn?.addEventListener("click", async () => {
      setErrorBox("vidStudioErrorBox", "");
      if (!vidRecordedBlob) return;
      const title = (byId("vidRecTitle")?.value || "").trim() || `Studio Recording ${new Date().toLocaleDateString()}`;
      const desc = (byId("vidRecDesc")?.value || "").trim();
      const courseId = byId("vidRecCourse")?.value || getAllCourses()[0]?.id || "c_ba";
      const tier = byId("vidRecTier")?.value || "BASIC";
      saveBtn.disabled = true;
      try {
        const rec = await persistVideoRecord({
          blob: vidRecordedBlob,
          title,
          desc,
          courseId,
          tier,
          sourceLabel: "Recorded in Video Studio",
          isGallery: false
        });
        vidSavedId = rec.id;
        setBadge("vidRecBadge", rec.storageMode === "CLOUDFLARE_STREAM" ? "SAVED TO CLOUD (READY)" : "LOCAL DRAFT ONLY", rec.storageMode === "CLOUDFLARE_STREAM" ? "badge-READY" : "badge-DRAFT", false);
        renderAdmin();
        showToast(rec.storageMode === "CLOUDFLARE_STREAM"
          ? "Saved privately to Cloudflare Stream. Click Publish when ready."
          : "Saved strictly as a LOCAL browser draft (not uploaded to cloud).");
      } catch (err) {
        setErrorBox("vidStudioErrorBox", err?.message || "Failed to save recording.");
      } finally {
        updateCloudAndPermissionUi();
      }
    });

    approvalBtn?.addEventListener("click", async () => {
      setErrorBox("vidStudioErrorBox", "");
      try {
        if (!vidSavedId && vidRecordedBlob) {
          const title = (byId("vidRecTitle")?.value || "").trim() || `Studio Recording ${new Date().toLocaleDateString()}`;
          const rec = await persistVideoRecord({
            blob: vidRecordedBlob,
            title,
            desc: (byId("vidRecDesc")?.value || "").trim(),
            courseId: byId("vidRecCourse")?.value || getAllCourses()[0]?.id || "c_ba",
            tier: byId("vidRecTier")?.value || "BASIC",
            sourceLabel: "Recorded in Video Studio",
            isGallery: false
          });
          vidSavedId = rec.id;
        }
        if (vidSavedId && submitVideoForApproval(vidSavedId, "Video Studio recording")) {
          setBadge("vidRecBadge", "PENDING_APPROVAL", "badge-PENDING_APPROVAL", false);
          showToast("Submitted for approval. Hidden from students until approved.");
          updateCloudAndPermissionUi();
        }
      } catch (err) {
        setErrorBox("vidStudioErrorBox", err?.message || "Could not submit recording for approval.");
      }
    });

    pubBtn?.addEventListener("click", () => {
      setErrorBox("vidStudioErrorBox", "");
      const state = getState();
      const perms = getMediaPermissions(getServerAuth(), state);
      if (!perms.canPublishVideo) {
        setErrorBox("vidStudioErrorBox", "Permission denied: submit for approval instead.");
        return;
      }
      const v = state.videos.find((x) => x.id === vidSavedId);
      if (!v) return;
      v.status = "PUBLISHED";
      v.publishedAt = new Date().toLocaleDateString();
      saveState();
      setBadge("vidRecBadge", "PUBLISHED", "badge-PUBLISHED", false);
      renderAdmin();
      renderStudentPublishedVideos();
      showToast(`"${v.title}" is now PUBLISHED.`);
    });

    delBtn?.addEventListener("click", () => {
      openConfirmModal({
        title: "Delete Recording?",
        message: "This removes the current studio recording and any saved local draft copy.",
        onConfirm: async () => {
          const state = getState();
          if (vidSavedId) {
            const v = state.videos.find((x) => x.id === vidSavedId);
            if (v) {
              try { await deleteMediaBlob(v.blobKey); } catch { /* ignore */ }
              state.videos = state.videos.filter((x) => x.id !== vidSavedId);
              saveState();
            }
          }
          vidRecordedBlob = null;
          vidSavedId = null;
          if (vidPreviewUrl) { revokeObjectUrl(vidPreviewUrl); vidPreviewUrl = null; }
          if (preview) { preview.srcObject = null; preview.src = ""; }
          if (previewBtn) previewBtn.disabled = true;
          if (retakeBtn) retakeBtn.disabled = true;
          if (downloadBtn) downloadBtn.disabled = true;
          setBadge("vidRecBadge", "IDLE", "", false);
          renderAdmin();
          renderStudentPublishedVideos();
          showToast("Recording deleted.");
        }
      });
    });
  }

  function bindMusicStudio() {
    const player = byId("audPreviewPlayer");
    const startBtn = byId("audStartRecBtn");
    const pauseRecBtn = byId("audPauseRecBtn");
    const stopBtn = byId("audStopRecBtn");
    const previewBtn = byId("audPreviewBtn");
    const playBtn = byId("audPlayBtn");
    const pausePlayBtn = byId("audPausePlayBtn");
    const retakeBtn = byId("audRetakeBtn");
    const downloadBtn = byId("audDownloadBtn");
    const fileInput = byId("songFileInput");
    const metaEl = byId("audFileMeta");
    const saveBtn = byId("songSaveDraftBtn");
    const pubBtn = byId("songPublishBtn");
    const unpubBtn = byId("songUnpublishBtn");
    const delBtn = byId("songDeleteBtn");

    function enableAudioPreviewControls(enabled) {
      if (previewBtn) previewBtn.disabled = !enabled;
      if (playBtn) playBtn.disabled = !enabled;
      if (pausePlayBtn) pausePlayBtn.disabled = !enabled;
      if (retakeBtn) retakeBtn.disabled = !enabled;
      if (downloadBtn) downloadBtn.disabled = !enabled;
    }

    async function startMicCapture() {
      setErrorBox("audStudioErrorBox", "");
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorBox("audStudioErrorBox", "Microphone recording is not supported in this browser.");
        return;
      }
      try {
        stopTracks(audStream);
        audStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mime = pickSupportedMime(["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]);
        audChunks = [];
        audRecordedBlob = null;
        audSavedId = null;
        audRecorder = new MediaRecorder(audStream, mime ? { mimeType: mime } : undefined);
        audRecorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) audChunks.push(e.data);
        };
        audRecorder.onstop = () => {
          const blobType = audRecorder?.mimeType || mime || "audio/webm";
          audRecordedBlob = new Blob(audChunks, { type: blobType });
          if (audRecordedBlob.size > MAX_AUDIO_BYTES) {
            audRecordedBlob = null;
            setErrorBox("audStudioErrorBox", `Audio exceeds ${formatBytes(MAX_AUDIO_BYTES)} local draft limit.`);
            return;
          }
          if (audPreviewUrl) revokeObjectUrl(audPreviewUrl);
          audPreviewUrl = trackObjectUrl(audRecordedBlob);
          if (player) player.src = audPreviewUrl;
          enableAudioPreviewControls(true);
          setBadge("audRecBadge", `UNSAVED RECORDING (${formatBytes(audRecordedBlob.size)})`, "badge-READY", false);
          updateCloudAndPermissionUi();
        };
        audRecorder.start(400);
        audRecState = "RECORDING";
        if (startBtn) startBtn.disabled = true;
        if (pauseRecBtn) { pauseRecBtn.disabled = false; pauseRecBtn.textContent = "Pause Rec"; }
        if (stopBtn) stopBtn.disabled = false;
        setBadge("audRecBadge", "RECORDING", "badge-LIVE", true);
      } catch (err) {
        const msg = describeMediaError(err, "Microphone");
        setErrorBox("audStudioErrorBox", msg);
        setBadge("audRecBadge", "PERMISSION ERROR", "badge-FAILED", false);
        showToast(msg, true);
      }
    }

    startBtn?.addEventListener("click", startMicCapture);

    pauseRecBtn?.addEventListener("click", () => {
      if (!audRecorder) return;
      if (audRecState === "RECORDING") {
        audRecorder.pause();
        audRecState = "PAUSED";
        pauseRecBtn.textContent = "Resume Rec";
        setBadge("audRecBadge", "PAUSED", "badge-PENDING_APPROVAL", false);
      } else if (audRecState === "PAUSED") {
        audRecorder.resume();
        audRecState = "RECORDING";
        pauseRecBtn.textContent = "Pause Rec";
        setBadge("audRecBadge", "RECORDING", "badge-LIVE", true);
      }
    });

    stopBtn?.addEventListener("click", () => {
      if (audRecorder && audRecorder.state !== "inactive") audRecorder.stop();
      stopTracks(audStream);
      audStream = null;
      audRecState = "IDLE";
      if (startBtn) startBtn.disabled = false;
      if (pauseRecBtn) pauseRecBtn.disabled = true;
      if (stopBtn) stopBtn.disabled = true;
      showToast("Audio recording stopped. Microphone released.");
    });

    previewBtn?.addEventListener("click", () => {
      if (!player || !audPreviewUrl) return;
      player.currentTime = 0;
      player.play().catch(() => {});
    });
    playBtn?.addEventListener("click", () => player?.play().catch(() => {}));
    pausePlayBtn?.addEventListener("click", () => player?.pause());

    retakeBtn?.addEventListener("click", async () => {
      audRecordedBlob = null;
      audSavedId = null;
      if (audPreviewUrl) { revokeObjectUrl(audPreviewUrl); audPreviewUrl = null; }
      if (player) player.src = "";
      enableAudioPreviewControls(false);
      await startMicCapture();
    });

    downloadBtn?.addEventListener("click", () => {
      const target = audRecordedBlob || fileInput?.files?.[0];
      if (!target) return;
      const ext = extFromMime(target.type, "webm");
      const safeName = ((byId("songTitleInput")?.value || "guitar-song").trim().replace(/[^a-z0-9-_]+/gi, "-")) || "guitar-song";
      triggerDownload(target, `${safeName}.${ext}`);
      showToast("Downloading audio copy.");
    });

    fileInput?.addEventListener("change", () => {
      setErrorBox("audStudioErrorBox", "");
      const file = fileInput.files?.[0] || null;
      if (!file) {
        if (metaEl) metaEl.textContent = "";
        return;
      }
      if (!file.type.startsWith("audio/")) {
        fileInput.value = "";
        setErrorBox("audStudioErrorBox", "Please select a valid audio file (MP3, WAV, M4A, WebM, OGG).");
        return;
      }
      if (file.size > MAX_AUDIO_BYTES) {
        fileInput.value = "";
        setErrorBox("audStudioErrorBox", `Audio file exceeds ${formatBytes(MAX_AUDIO_BYTES)} local draft limit.`);
        return;
      }
      if (audPreviewUrl) revokeObjectUrl(audPreviewUrl);
      audPreviewUrl = trackObjectUrl(file);
      audRecordedBlob = file;
      audSavedId = null;
      if (player) player.src = audPreviewUrl;
      if (metaEl) metaEl.textContent = `${file.name} · ${formatBytes(file.size)} · Ready to preview & save draft`;
      const titleEl = byId("songTitleInput");
      if (titleEl && !titleEl.value.trim()) titleEl.value = file.name.replace(/\.[^.]+$/, "");
      enableAudioPreviewControls(true);
      setBadge("audRecBadge", "AUDIO SELECTED", "badge-READY", false);
      updateCloudAndPermissionUi();
    });

    saveBtn?.addEventListener("click", async () => {
      setErrorBox("audStudioErrorBox", "");
      const state = getState();
      const perms = getMediaPermissions(getServerAuth(), state);
      if (!perms.canRecordSong) {
        setErrorBox("audStudioErrorBox", "Permission denied: record_songs permission is required.");
        return;
      }
      const file = fileInput?.files?.[0] || null;
      const blob = file || audRecordedBlob;
      if (!blob) {
        setErrorBox("audStudioErrorBox", "Record microphone audio or select an audio file first.");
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
          storageMode: "LOCAL_ONLY",
          title,
          artist,
          status: "DRAFT",
          size: blob.size,
          mime: blob.type || "audio/webm",
          createdAt: new Date().toLocaleDateString()
        });
        audSavedId = id;
        saveState();
        if (fileInput) fileInput.value = "";
        setBadge("audRecBadge", "LOCAL DRAFT SAVED", "badge-DRAFT", false);
        renderAdmin();
        showToast("Song saved privately as a local DRAFT (not published yet).");
      } catch (err) {
        setErrorBox("audStudioErrorBox", err?.message || "Failed to store audio draft.");
      } finally {
        updateCloudAndPermissionUi();
      }
    });

    pubBtn?.addEventListener("click", () => {
      const state = getState();
      const perms = getMediaPermissions(getServerAuth(), state);
      if (!perms.canPublishSong) {
        setErrorBox("audStudioErrorBox", "Permission denied: publish_songs permission is required.");
        return;
      }
      const s = state.songs.find((x) => x.id === audSavedId);
      if (!s) return;
      s.status = "PUBLISHED";
      s.publishedAt = new Date().toLocaleDateString();
      saveState();
      setBadge("audRecBadge", "PUBLISHED", "badge-PUBLISHED", false);
      renderAdmin();
      renderPublishedSongs();
      showToast(`"${s.title}" published to THE MUSIC STUDIO.`);
    });

    unpubBtn?.addEventListener("click", () => {
      const state = getState();
      const s = state.songs.find((x) => x.id === audSavedId);
      if (!s) return;
      s.status = "UNPUBLISHED";
      saveState();
      setBadge("audRecBadge", "UNPUBLISHED (PRIVATE)", "badge-UNPUBLISHED", false);
      renderAdmin();
      renderPublishedSongs();
      showToast(`"${s.title}" unpublished and hidden from public view.`);
    });

    delBtn?.addEventListener("click", () => {
      openConfirmModal({
        title: "Delete Song Recording?",
        message: "This removes the current audio recording and its saved local draft.",
        onConfirm: async () => {
          const state = getState();
          if (audSavedId) {
            const s = state.songs.find((x) => x.id === audSavedId);
            if (s) {
              try { await deleteMediaBlob(s.blobKey); } catch { /* ignore */ }
              state.songs = state.songs.filter((x) => x.id !== audSavedId);
              saveState();
            }
          }
          audSavedId = null;
          audRecordedBlob = null;
          if (fileInput) fileInput.value = "";
          if (audPreviewUrl) { revokeObjectUrl(audPreviewUrl); audPreviewUrl = null; }
          if (player) player.src = "";
          if (metaEl) metaEl.textContent = "";
          enableAudioPreviewControls(false);
          setBadge("audRecBadge", "IDLE", "", false);
          renderAdmin();
          renderPublishedSongs();
          showToast("Song deleted.");
        }
      });
    });
  }

  function bindLiveCamera() {
    const preview = byId("liveCamPreview");
    const openBtn = byId("liveOpenCamBtn");
    const switchBtn = byId("liveSwitchCamBtn");
    const muteBtn = byId("liveMuteMicBtn");
    const closeBtn = byId("liveCloseCamBtn");
    const startLiveBtn = byId("liveStartClassBtn");
    const endLiveBtn = byId("liveEndClassBtn");

    async function openLiveCamStream(facingMode) {
      setErrorBox("liveCamErrorBox", "");
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const msg = "Camera preview is not supported in this browser.";
        setErrorBox("liveCamErrorBox", msg);
        return false;
      }
      try {
        stopTracks(liveStream);
        liveStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: true
        });
        liveFacingMode = facingMode;
        liveMicEnabled = true;
        if (preview) {
          preview.srcObject = liveStream;
          preview.muted = true;
          await preview.play().catch(() => {});
        }
        if (switchBtn) switchBtn.disabled = false;
        if (muteBtn) { muteBtn.disabled = false; muteBtn.textContent = "Mic: On"; }
        if (closeBtn) closeBtn.disabled = false;
        setBadge("liveCamBadge", "CAMERA PREVIEW LIVE", "badge-READY", false);
        if (byId("liveCamOverlayPill")) byId("liveCamOverlayPill").textContent = "LOCAL PREVIEW ONLY · NOT BROADCASTING";
        return true;
      } catch (err) {
        const msg = describeMediaError(err, "Live Camera/Microphone");
        setErrorBox("liveCamErrorBox", msg);
        setBadge("liveCamBadge", "PERMISSION ERROR", "badge-FAILED", false);
        showToast(msg, true);
        return false;
      }
    }

    openBtn?.addEventListener("click", async () => {
      const ok = await openLiveCamStream(liveFacingMode);
      if (ok) showToast("Live camera & microphone preview active (local only).");
    });

    switchBtn?.addEventListener("click", async () => {
      const next = liveFacingMode === "user" ? "environment" : "user";
      const ok = await openLiveCamStream(next);
      if (ok) showToast(`Switched live camera to ${next === "user" ? "front" : "rear"}.`);
    });

    muteBtn?.addEventListener("click", () => {
      if (!liveStream) return;
      liveMicEnabled = !liveMicEnabled;
      liveStream.getAudioTracks().forEach((t) => { t.enabled = liveMicEnabled; });
      muteBtn.textContent = liveMicEnabled ? "Mic: On" : "Mic: Off";
    });

    closeBtn?.addEventListener("click", () => {
      releaseLiveCamera();
      showToast("Live camera closed and microphone released.");
    });

    startLiveBtn?.addEventListener("click", async () => {
      setErrorBox("liveCamErrorBox", "");
      const state = getState();
      const serverAuth = getServerAuth();
      const cfg = getServerConfig();
      const perms = getMediaPermissions(serverAuth, state);

      // 1. Verify administrator authorization
      if (!perms.canStartLive) {
        const msg = "Access denied: start_live_classes permission required to start a live broadcast.";
        setErrorBox("liveCamErrorBox", msg);
        showToast(msg, true);
        return;
      }

      // 2. Verify scheduled live class exists
      const classId = byId("liveBroadcastClassSelect")?.value || "";
      const lc = state.liveClasses.find((x) => x.id === classId);
      if (!lc) {
        const msg = "Create and select a scheduled live class before starting a broadcast.";
        setErrorBox("liveCamErrorBox", msg);
        showToast(msg, true);
        return;
      }

      // 3. Verify configured live provider — NEVER fake a broadcast
      if (!cfg?.liveStreaming?.configured) {
        const msg = "Live broadcasting requires streaming service configuration.";
        setErrorBox("liveCamErrorBox", msg);
        showToast(msg, true);
        return;
      }

      if (!serverAuth.active) {
        const msg = "Sign in with verified Supabase staff authentication before starting a live broadcast.";
        setErrorBox("liveCamErrorBox", msg);
        showToast(msg, true);
        return;
      }

      // 4. Ask backend broadcast endpoint to start the real stream
      startLiveBtn.disabled = true;
      try {
        const token = await getAccessToken();
        const res = await fetch("/api/live/broadcast", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token || ""}`
          },
          body: JSON.stringify({ action: "start", classId })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.started !== true) {
          const msg = data?.error || "Live broadcasting requires streaming service configuration.";
          setErrorBox("liveCamErrorBox", msg);
          showToast(msg, true);
          return;
        }
        // 5. Update class status ONLY after confirmed provider success
        lc.status = "LIVE";
        saveState();
        setBadge("liveCamBadge", "BROADCASTING LIVE", "badge-LIVE", true);
        if (byId("liveCamOverlayPill")) byId("liveCamOverlayPill").textContent = "LIVE BROADCAST";
        renderAdminLive();
        renderLiveClasses();
        showToast(`"${lc.title}" is now LIVE.`);
      } catch (err) {
        const msg = err?.message || "Failed to contact live broadcast server.";
        setErrorBox("liveCamErrorBox", msg);
        showToast(msg, true);
      } finally {
        startLiveBtn.disabled = false;
      }
    });

    endLiveBtn?.addEventListener("click", async () => {
      setErrorBox("liveCamErrorBox", "");
      const state = getState();
      const classId = byId("liveBroadcastClassSelect")?.value || "";
      const lc = state.liveClasses.find((x) => x.id === classId);
      releaseLiveCamera();
      if (lc && lc.status === "LIVE") {
        const token = await getAccessToken();
        if (token && getServerConfig()?.liveStreaming?.configured) {
          try {
            await fetch("/api/live/broadcast", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ action: "end", classId })
            });
          } catch { /* ignore */ }
        }
        lc.status = "COMPLETED";
        saveState();
        renderAdminLive();
        renderLiveClasses();
        showToast(`"${lc.title}" ended.`);
      } else {
        showToast("Live camera closed. No active broadcast was running.");
      }
    });
  }

  function bindAll() {
    bindHubShortcuts();
    bindGalleryUploader();
    bindVideoStudio();
    bindMusicStudio();
    bindLiveCamera();
    window.addEventListener("pagehide", releaseAllStreams);
    window.addEventListener("beforeunload", releaseAllStreams);
  }

  return {
    bindAll,
    updateCloudAndPermissionUi,
    releaseAllStreams,
    releaseVideoCamera,
    releaseAudioMic,
    releaseLiveCamera
  };
}
