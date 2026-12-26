// Original preset avatar collection for GUITARVERSE ACADEMY.
// Rendered as crisp, theme-matched inline SVGs (zero external image failures, zero XSS risk).
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB source upload cap
export const ALLOWED_AVATAR_MIMES = ["image/jpeg", "image/png", "image/webp"];

export const PRESET_AVATARS = [
  {
    id: "default_pick",
    label: "Default Pick",
    category: "Minimal",
    bg: "linear-gradient(135deg,#2b154d,#0f0f20)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><defs><linearGradient id="av1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#bf40ff"/><stop offset="100%" stop-color="#6c2bd9"/></linearGradient></defs><rect width="80" height="80" rx="40" fill="#18122b"/><path d="M40 16c16 0 24 10 22 24-2 13-15 24-22 28C33 64 20 53 18 40c-2-14 6-24 22-24z" fill="url(#av1)" stroke="#fff" stroke-opacity=".35" stroke-width="2"/><circle cx="40" cy="36" r="6" fill="#0e0a1d" stroke="#f5c542" stroke-width="2"/></svg>`
  },
  {
    id: "acoustic_glow",
    label: "Acoustic Body",
    category: "Guitar",
    bg: "linear-gradient(135deg,#3b2316,#19192b)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#1b1422"/><ellipse cx="40" cy="51" rx="18" ry="16" fill="#b45309" stroke="#f5c542" stroke-width="2"/><ellipse cx="40" cy="30" rx="11" ry="10" fill="#d97706"/><circle cx="40" cy="44" r="6.5" fill="#140c18" stroke="#fde68a" stroke-width="1.5"/><rect x="37" y="10" width="6" height="22" rx="2" fill="#271c30"/><line x1="38.5" y1="12" x2="38.5" y2="62" stroke="#f8fafc" stroke-opacity=".55" stroke-width=".9"/><line x1="41.5" y1="12" x2="41.5" y2="62" stroke="#f8fafc" stroke-opacity=".55" stroke-width=".9"/></svg>`
  },
  {
    id: "electric_v",
    label: "Neon V-Ax",
    category: "Guitar",
    bg: "linear-gradient(135deg,#3e0f69,#0b0b18)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#140d29"/><path d="M40 20L60 62l-11-4-9-16-9 16-11 4z" fill="#bf40ff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><rect x="37" y="12" width="6" height="26" rx="2" fill="#f5c542"/><circle cx="40" cy="48" r="2.2" fill="#fff"/></svg>`
  },
  {
    id: "studio_phones",
    label: "Studio Phones",
    category: "Music",
    bg: "linear-gradient(135deg,#1d2248,#0e0f1f)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#121632"/><path d="M22 44c0-11 8-20 18-20s18 9 18 20" fill="none" stroke="#bf40ff" stroke-width="5" stroke-linecap="round"/><rect x="16" y="40" width="11" height="20" rx="5.5" fill="#9d4edd" stroke="#fff" stroke-opacity=".4"/><rect x="53" y="40" width="11" height="20" rx="5.5" fill="#9d4edd" stroke="#fff" stroke-opacity=".4"/><circle cx="40" cy="48" r="6" fill="#22c55e" fill-opacity=".8"/></svg>`
  },
  {
    id: "vinyl_pulse",
    label: "Vinyl Disc",
    category: "Music",
    bg: "linear-gradient(135deg,#1f1035,#0c0c18)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#100d20"/><circle cx="40" cy="40" r="26" fill="#151526" stroke="#9d4edd" stroke-width="2"/><circle cx="40" cy="40" r="20" fill="none" stroke="#3b2f63" stroke-width="1.2"/><circle cx="40" cy="40" r="14" fill="none" stroke="#3b2f63" stroke-width="1.2"/><circle cx="40" cy="40" r="9.5" fill="#f5c542"/><circle cx="40" cy="40" r="3" fill="#0d0d1a"/></svg>`
  },
  {
    id: "soundwave_orb",
    label: "Soundwave",
    category: "Abstract",
    bg: "linear-gradient(135deg,#13293d,#1e1136)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#0f172a"/><rect x="16" y="34" width="5" height="12" rx="2.5" fill="#38bdf8"/><rect x="25" y="25" width="5" height="30" rx="2.5" fill="#818cf8"/><rect x="34" y="18" width="5" height="44" rx="2.5" fill="#bf40ff"/><rect x="43" y="26" width="5" height="28" rx="2.5" fill="#9d4edd"/><rect x="52" y="22" width="5" height="36" rx="2.5" fill="#f5c542"/><rect x="61" y="33" width="5" height="14" rx="2.5" fill="#22c55e"/></svg>`
  },
  {
    id: "neon_musician",
    label: "Neon Guitarist",
    category: "Illustrated",
    bg: "linear-gradient(135deg,#3b1566,#14132a)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#1d1236"/><circle cx="40" cy="30" r="12" fill="#e9d5ff"/><path d="M26 27c2-11 26-11 28 0-4-4-24-4-28 0z" fill="#6c2bd9"/><path d="M18 68c2-16 14-22 22-22s20 6 22 22" fill="#9d4edd"/><rect x="31" y="28" width="7" height="4.5" rx="2" fill="#090914"/><rect x="42" y="28" width="7" height="4.5" rx="2" fill="#090914"/><line x1="38" y1="30" x2="42" y2="30" stroke="#090914" stroke-width="1.6"/></svg>`
  },
  {
    id: "gold_crown_note",
    label: "Virtuoso Note",
    category: "Illustrated",
    bg: "linear-gradient(135deg,#3b2b10,#1a1230)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#1f1724"/><path d="M24 27l7-8 9 7 9-7 7 8-3 8H27z" fill="#f5c542"/><path d="M44 37v19a6 6 0 11-4-5.6V40l14-4v15a6 6 0 11-4-5.6V39z" fill="#bf40ff"/></svg>`
  },
  {
    id: "amp_stack",
    label: "Tube Amp",
    category: "Guitar",
    bg: "linear-gradient(135deg,#211f2f,#101018)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#161622"/><rect x="16" y="20" width="48" height="40" rx="7" fill="#25253a" stroke="#9d4edd" stroke-width="2"/><rect x="20" y="25" width="40" height="8" rx="2" fill="#f5c542" fill-opacity=".85"/><circle cx="27" cy="29" r="2" fill="#111"/><circle cx="35" cy="29" r="2" fill="#111"/><circle cx="43" cy="29" r="2" fill="#111"/><circle cx="53" cy="29" r="2" fill="#22c55e"/><rect x="22" y="38" width="36" height="16" rx="3" fill="#0d0d17" stroke="#475569"/></svg>`
  },
  {
    id: "stage_mic",
    label: "Vocal Mic",
    category: "Music",
    bg: "linear-gradient(135deg,#3a1040,#101020)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#1b0f26"/><rect x="31" y="16" width="18" height="27" rx="9" fill="#e2e8f0" stroke="#bf40ff" stroke-width="2"/><path d="M24 34c0 9 7 16 16 16s16-7 16-16" fill="none" stroke="#f5c542" stroke-width="3" stroke-linecap="round"/><line x1="40" y1="50" x2="40" y2="62" stroke="#f5c542" stroke-width="3"/><line x1="30" y1="62" x2="50" y2="62" stroke="#bf40ff" stroke-width="3" stroke-linecap="round"/></svg>`
  },
  {
    id: "fret_prism",
    label: "Fret Prism",
    category: "Abstract",
    bg: "linear-gradient(135deg,#0f292e,#251347)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#121428"/><polygon points="40,14 64,58 16,58" fill="none" stroke="#bf40ff" stroke-width="3" stroke-linejoin="round"/><line x1="25" y1="42" x2="55" y2="42" stroke="#22c55e" stroke-width="2"/><line x1="31" y1="31" x2="49" y2="31" stroke="#f5c542" stroke-width="2"/><circle cx="40" cy="49" r="5" fill="#fff"/></svg>`
  },
  {
    id: "minimal_user",
    label: "Minimalist",
    category: "Minimal",
    bg: "linear-gradient(135deg,#1f2937,#111827)",
    svg: `<svg viewBox="0 0 80 80" width="100%" height="100%"><rect width="80" height="80" rx="40" fill="#171928"/><circle cx="40" cy="30" r="11" fill="#c084fc"/><path d="M21 63c3-13 11-18 19-18s16 5 19 18" fill="#7e22ce"/></svg>`
  }
];

export function isSafeAvatarDataUrl(url) {
  const s = String(url || "");
  return (
    s.startsWith("data:image/jpeg;base64,") ||
    s.startsWith("data:image/png;base64,") ||
    s.startsWith("data:image/webp;base64,")
  );
}

export function getPresetAvatarSvg(presetId) {
  const found = PRESET_AVATARS.find((a) => a.id === presetId) || PRESET_AVATARS[0];
  return found.svg;
}

export function renderAvatarHtml({ avatarType, avatarPresetId, photoUrl, size = 48, alt = "User avatar", borderColor = "rgba(191,64,255,0.65)" }) {
  const s = Math.max(24, Math.min(180, Number(size) || 48));
  const common = `width:${s}px;height:${s}px;border-radius:50%;overflow:hidden;flex-shrink:0;border:2px solid ${borderColor};display:inline-flex;align-items:center;justify-content:center;background:#141226;`;
  if (avatarType === "UPLOAD" && photoUrl && isSafeAvatarDataUrl(photoUrl)) {
    return `<span style="${common}"><img src="${photoUrl}" alt="${String(alt).replace(/"/g, "&quot;")}" style="width:100%;height:100%;object-fit:cover;display:block;" /></span>`;
  }
  const svg = avatarType === "PRESET" ? getPresetAvatarSvg(avatarPresetId) : getPresetAvatarSvg("default_pick");
  return `<span style="${common}" role="img" aria-label="${String(alt).replace(/"/g, "&quot;")}">${svg}</span>`;
}
