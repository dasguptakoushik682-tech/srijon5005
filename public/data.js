import { CHORDS } from "/chords.js";

export { CHORDS };

export const STORAGE_KEY = "guitarverse_academy_v3";

export const VALID_VIEWS = [
  "home",
  "courses",
  "memberships",
  "live",
  "music",
  "studio",
  "portfolio",
  "contact",
  "auth",
  "admin-login",
  "student-login",
  "student-register",
  "teacher-dashboard",
  "dashboard",
  "profile",
  "community",
  "admin"
];

export const ROUTE_ALIASES = {
  "": "home",
  home: "home",
  courses: "courses",
  memberships: "memberships",
  plans: "memberships",
  live: "live",
  "live-classes": "live",
  music: "music",
  "music-studio": "music",
  "recorded-songs": "music",
  songs: "music",
  studio: "studio",
  "practice-studio": "studio",
  portfolio: "portfolio",
  about: "portfolio",
  performances: "portfolio",
  contact: "contact",
  faq: "contact",
  login: "student-login",
  "student/login": "student-login",
  register: "student-register",
  signup: "student-register",
  "student/register": "student-register",
  "student/dashboard": "dashboard",
  dashboard: "dashboard",
  "student-dashboard": "dashboard",
  profile: "profile",
  "my-profile": "profile",
  account: "profile",
  community: "community",
  "guitarverse-community": "community",
  chat: "community",
  "admin-login": "admin-login",
  "admin/login": "admin-login",
  "admin/dashboard": "admin",
  "admin/teacher-dashboard": "teacher-dashboard",
  "teacher-dashboard": "teacher-dashboard",
  "student-management": "admin",
  "staff-management": "admin",
  admin: "admin",
  "admin-dashboard": "admin"
};

export const STAFF_ROLES = ["SUPER_ADMIN", "ADMIN", "TEACHER", "STUDENT"];

export const ALL_PERMISSIONS = [
  { key: "view_students", label: "View Students", cat: "Students" },
  { key: "manage_students", label: "Manage Students", cat: "Students" },
  { key: "view_courses", label: "View Courses", cat: "Courses" },
  { key: "create_courses", label: "Create Courses", cat: "Courses" },
  { key: "edit_courses", label: "Edit Courses", cat: "Courses" },
  { key: "delete_courses", label: "Delete Courses", cat: "Courses" },
  { key: "upload_videos", label: "Upload Videos", cat: "Media" },
  { key: "publish_videos", label: "Publish Videos", cat: "Media" },
  { key: "delete_videos", label: "Delete Videos", cat: "Media" },
  { key: "record_songs", label: "Record Songs", cat: "Music Studio" },
  { key: "publish_songs", label: "Publish Songs", cat: "Music Studio" },
  { key: "schedule_live_classes", label: "Schedule Live Classes", cat: "Live" },
  { key: "start_live_classes", label: "Start Live Classes", cat: "Live" },
  { key: "manage_zoom_meetings", label: "Manage Zoom Meetings", cat: "Live" },
  { key: "send_whatsapp_notifications", label: "Send WhatsApp Notifications", cat: "Comms" },
  { key: "moderate_community_chat", label: "Moderate Community Chat", cat: "Community" },
  { key: "view_reports", label: "View Reports", cat: "Operations" },
  { key: "manage_coupons", label: "Manage Coupons", cat: "Commerce" },
  { key: "view_payments", label: "View Payments", cat: "Commerce" }
];

export const DEFAULT_TEACHER_PERMS = [
  "view_courses",
  "view_students",
  "upload_videos",
  "schedule_live_classes",
  "start_live_classes"
];

export const VIDEO_STATUSES = [
  "DRAFT",
  "PENDING_APPROVAL",
  "UPLOADING",
  "PROCESSING",
  "READY",
  "PUBLISHED",
  "REJECTED",
  "UNPUBLISHED",
  "FAILED"
];

export const LIVE_STATUSES = [
  "SCHEDULED",
  "BOOKING_OPEN",
  "LIVE",
  "COMPLETED",
  "CANCELLED"
];

export const TIME_SIGNATURES = [
  { id: "4/4", label: "4/4", top: 4, bottom: 4, compound: false, pulseLabel: "Quarter-note BPM", groups: [0] },
  { id: "3/4", label: "3/4", top: 3, bottom: 4, compound: false, pulseLabel: "Quarter-note BPM", groups: [0] },
  { id: "2/4", label: "2/4", top: 2, bottom: 4, compound: false, pulseLabel: "Quarter-note BPM", groups: [0] },
  { id: "6/8", label: "6/8", top: 6, bottom: 8, compound: true, pulseLabel: "Dotted-quarter pulse (2 beats/bar)", groups: [0, 3] },
  { id: "12/8", label: "12/8", top: 12, bottom: 8, compound: true, pulseLabel: "Dotted-quarter pulse (4 beats/bar)", groups: [0, 3, 6, 9] }
];

export const TIERS = {
  BASIC: {
    name: "BASIC",
    rank: 1,
    price: "₹599",
    priceInr: 599,
    billing: "per month",
    level: "Beginner",
    coverImage: "/assets/basic-guitar.png",
    coverAlt: "Classic acoustic guitar resting on a dark couch in monochrome studio lighting for BASIC membership",
    coverPosition: "50% 52%",
    cta: "SUBSCRIBE TO BASIC",
    livePerWeek: 0,
    tagline: "Build rock-solid acoustic & electric fundamentals from your very first chord.",
    includesHeader: null,
    liveNote: "LIVE CLASSES: NOT INCLUDED",
    benefits: [
      "Beginner recorded courses",
      "Practice materials & chord sheets",
      "Learning progress tracking",
      "Beginner finger exercises"
    ],
    curriculum: [
      "Introduction to acoustic guitar",
      "Introduction to electric guitar",
      "Guitar parts and strings",
      "Correct guitar holding techniques",
      "Guitar tuning",
      "Basic musical notes",
      "Finger placement",
      "Basic major chords",
      "Basic minor chords",
      "Basic strumming patterns",
      "Simple rhythm exercises",
      "Chord switching",
      "Guitar tablature introduction",
      "Beginner songs",
      "Basic finger exercises"
    ]
  },
  STANDARD: {
    name: "STANDARD",
    rank: 2,
    price: "₹999",
    priceInr: 999,
    billing: "per month",
    level: "Beginner to Intermediate",
    coverImage: "/assets/standard-guitar.png",
    coverAlt: "Dark green archtop hollow-body guitar photographed against a sunlit warm wall for STANDARD membership",
    coverPosition: "50% 62%",
    cta: "SUBSCRIBE TO STANDARD",
    livePerWeek: 0,
    tagline: "Unlock barre chords, scales, fingerpicking, and confident rhythm & lead foundations.",
    includesHeader: "Includes everything in BASIC plus:",
    liveNote: "LIVE CLASSES: NOT INCLUDED",
    benefits: [
      "All BASIC recorded courses",
      "Intermediate recorded courses",
      "Downloadable learning resources",
      "Practice tracking tools",
      "Learning progress dashboard"
    ],
    curriculum: [
      "Advanced open chords",
      "Barre chords",
      "Power chords",
      "Intermediate strumming",
      "Fingerpicking",
      "Major scales",
      "Minor scales",
      "Pentatonic scales",
      "Chord progressions",
      "Hammer-ons",
      "Pull-offs",
      "Guitar slides",
      "Rhythm guitar",
      "Introduction to lead guitar",
      "Ear training",
      "Intermediate songs",
      "Intermediate music theory"
    ]
  },
  NOBEL: {
    name: "NOBEL",
    rank: 3,
    price: "₹1,999",
    priceInr: 1999,
    billing: "per month",
    level: "Intermediate to Advanced",
    coverImage: "/assets/nobel-guitar.png",
    coverAlt: "Guitarist holding a matte natural wood and black double-cutaway electric guitar for NOBEL membership",
    coverPosition: "50% 45%",
    cta: "SUBSCRIBE TO NOBEL",
    livePerWeek: 2,
    tagline: "Master expressive lead guitar, blues, rock, tone shaping, and weekly live coaching.",
    includesHeader: "Includes everything in BASIC and STANDARD plus:",
    liveNote: "EXCLUSIVE: 2 Live Guitar Classes / Week (while subscription stays active)",
    benefits: [
      "All BASIC & STANDARD recorded courses",
      "2 LIVE GUITAR CLASSES EVERY WEEK",
      "Scheduled online acoustic & electric lessons",
      "Interactive instructor Q&A & guided practice"
    ],
    curriculum: [
      "Advanced fingerstyle guitar",
      "Advanced chord progressions",
      "Major and minor scale mastery",
      "Guitar modes introduction",
      "Alternate picking",
      "String bending",
      "Vibrato",
      "Lead guitar solos",
      "Guitar improvisation",
      "Blues guitar",
      "Rock guitar",
      "Advanced rhythm guitar",
      "Advanced music theory",
      "Advanced ear training",
      "Guitar tone and effects",
      "Original melody creation",
      "Songwriting fundamentals",
      "Advanced song performances"
    ]
  },
  SUPREME: {
    name: "SUPREME",
    rank: 4,
    price: "₹9,999",
    priceInr: 9999,
    billing: "ONE-TIME",
    level: "Advanced to Professional",
    coverImage: "/assets/supreme-guitar.png",
    coverAlt: "Brown and black semi-hollow electric guitar against a dark wooden studio background for SUPREME membership",
    coverPosition: "65% 50%",
    cta: "GET SUPREME LIFETIME",
    livePerWeek: 3,
    isSupreme: true,
    tagline: "Lifetime recorded-course mastery with pro studio production, performance, and live mentorship.",
    includesHeader: "Includes all recorded courses from BASIC, STANDARD, and NOBEL plus:",
    liveNotePrefix: "EXCLUSIVE: 3 Live Guitar Classes / Week · ",
    benefits: [
      "Lifetime access to included recorded courses",
      "Professional-level recorded lessons & materials",
      "Exclusive pro workshops",
      "3 LIVE GUITAR CLASSES EVERY WEEK (configured benefit period)"
    ],
    curriculum: [
      "Professional guitar techniques",
      "Advanced lead guitar mastery",
      "High-speed alternate picking",
      "Sweep picking",
      "Advanced legato",
      "Advanced fingerstyle arrangements",
      "Jazz chords",
      "Advanced harmony",
      "Advanced improvisation",
      "Complex rhythms",
      "Professional guitar solo composition",
      "Songwriting",
      "Music composition",
      "Original guitar arrangements",
      "Advanced music theory",
      "Professional ear training",
      "Guitar recording",
      "Music production fundamentals",
      "Stage performance",
      "Playing with a live band",
      "Developing a personal musical style",
      "Professional music portfolio creation",
      "Original guitar performance project"
    ]
  }
};

export const DEFAULT_COURSES = [
  {
    id: "c_ba",
    title: "Acoustic Ignition: First Chords & Rhythm",
    desc: "Posture, tuning, open major & minor chords, clean switches, and musical strumming grooves.",
    cat: "ACOUSTIC",
    diff: "Beginner",
    tier: "BASIC",
    dur: "4h 15m",
    img: "/assets/img_course_acoustic.jpg",
    lessons: [
      { id: "l_ba1", title: "Anatomy, Strings & Holding Posture", dur: "12:10", preview: true },
      { id: "l_ba2", title: "Standard Tuning & Musical Notes", dur: "10:45", preview: true },
      { id: "l_ba3", title: "Major Trio: G, C & D Chords", dur: "18:30" },
      { id: "l_ba4", title: "Minor Moods & Strumming Grooves", dur: "19:40" }
    ]
  },
  {
    id: "c_be",
    title: "Electric Foundations: Tone & Power Basics",
    desc: "Pickups, amp dials, noise muting, tabs, and crisp alternate picking on electric guitar.",
    cat: "ELECTRIC",
    diff: "Beginner",
    tier: "BASIC",
    dur: "3h 50m",
    img: "/assets/img_course_electric.jpg",
    lessons: [
      { id: "l_be1", title: "Pickups & First Clean Tone", dur: "11:25", preview: true },
      { id: "l_be2", title: "Right-Hand Picking & Palm Muting", dur: "16:15" },
      { id: "l_be3", title: "Two-Chord Rock & Pop Grooves", dur: "17:40" }
    ]
  },
  {
    id: "c_st",
    title: "Barre Chords, Fingerpicking & Scales",
    desc: "Zero-strain F/Bm barre shapes, Travis fingerpicking patterns, and pentatonic fluency.",
    cat: "ACOUSTIC",
    diff: "Intermediate",
    tier: "STANDARD",
    dur: "6h 40m",
    img: "/assets/img_course_acoustic.jpg",
    lessons: [
      { id: "l_st1", title: "Zero-Strain F Major & Bm Barres", dur: "21:10" },
      { id: "l_st2", title: "Travis & Arpeggio Fingerpicking", dur: "23:00" },
      { id: "l_st3", title: "Major, Minor & Pentatonic Maps", dur: "24:45" }
    ]
  },
  {
    id: "c_th",
    title: "Practical Guitar Theory & Ear Training",
    desc: "Decode intervals, chord progressions, diatonic harmony, and train your musical ear.",
    cat: "THEORY",
    diff: "Intermediate",
    tier: "STANDARD",
    dur: "5h 10m",
    img: "/assets/img_course_electric.jpg",
    lessons: [
      { id: "l_th1", title: "I–V–vi–IV & Blues Progressions", dur: "18:20" },
      { id: "l_th2", title: "Interval Ear Training Lab", dur: "20:05" }
    ]
  },
  {
    id: "c_nb",
    title: "Lead Guitar Lab: Bending, Vibrato & Blues",
    desc: "Expressive bends, wide vibrato, modes, tone chains, and blues-rock solo improvisation.",
    cat: "LEAD",
    diff: "Advanced",
    tier: "NOBEL",
    dur: "8h 25m",
    img: "/assets/img_course_electric.jpg",
    lessons: [
      { id: "l_nb1", title: "Pitch-Perfect Whole-Step Bends", dur: "25:40" },
      { id: "l_nb2", title: "Dorian & Mixolydian Modal Colors", dur: "27:15" },
      { id: "l_nb3", title: "Complete Blues-Rock Solo Build", dur: "29:10" }
    ]
  },
  {
    id: "c_sp",
    title: "Supreme Virtuoso: Speed, Jazz & Production",
    desc: "Alternate & sweep picking, legato, jazz harmony, home recording, and stage portfolio mastery.",
    cat: "ELECTRIC",
    diff: "Pro",
    tier: "SUPREME",
    dur: "14h 50m",
    img: "/assets/img_hero_concert.jpg",
    lessons: [
      { id: "l_sp1", title: "High-Speed Alternate & Sweep Picking", dur: "31:20" },
      { id: "l_sp2", title: "DI Capture, Mic Placement & Mixing", dur: "26:50" },
      { id: "l_sp3", title: "Original Arrangement & Portfolio Project", dur: "34:00" }
    ]
  }
];

export const DEFAULT_LIVE_CLASSES = [
  {
    id: "lc1",
    title: "Blues Bending & Call-and-Response Jam",
    desc: "Interactive lead guitar workshop focusing on accurate whole-step bends and phrasing.",
    instructor: "Resident Guitarist",
    cat: "Electric Lead",
    date: "2026-12-31",
    time: "19:00",
    timezone: "Asia/Kolkata",
    dur: 60,
    tier: "NOBEL",
    provider: "ZOOM",
    status: "BOOKING_OPEN",
    max: 500,
    booked: 0,
    zoomLink: ""
  },
  {
    id: "lc2",
    title: "Acoustic Fingerstyle Arrangement Lab",
    desc: "Thumb independence, percussive accents, and arranging modern pop ballads on acoustic.",
    instructor: "Resident Guitarist",
    cat: "Acoustic",
    date: "2027-01-02",
    time: "18:30",
    timezone: "Asia/Kolkata",
    dur: 75,
    tier: "NOBEL",
    provider: "IN_APP",
    status: "BOOKING_OPEN",
    max: 2000,
    booked: 0,
    zoomLink: ""
  },
  {
    id: "lc3",
    title: "Sweep Picking & Solo Composition Masterclass",
    desc: "High-velocity arpeggios, economy motion, and building melodic guitar solos.",
    instructor: "Resident Guitarist",
    cat: "Pro Workshop",
    date: "2027-01-03",
    time: "20:00",
    timezone: "Asia/Kolkata",
    dur: 90,
    tier: "SUPREME",
    provider: "ZOOM",
    status: "SCHEDULED",
    max: 1000,
    booked: 0,
    zoomLink: ""
  },
  {
    id: "lc4",
    title: "Home Studio Guitar Recording & Tone Clinic",
    desc: "Signal chains, mic placement, DI re-amping, and mixing electric & acoustic guitars.",
    instructor: "Resident Guitarist",
    cat: "Production",
    date: "2027-01-05",
    time: "19:30",
    timezone: "Asia/Kolkata",
    dur: 60,
    tier: "SUPREME",
    provider: "IN_APP",
    status: "SCHEDULED",
    max: 2000,
    booked: 0,
    zoomLink: ""
  }
];

export const TUNING_NOTES = [
  { string: "6th", label: "E2", name: "Low E", freq: 82.41 },
  { string: "5th", label: "A2", name: "A", freq: 110.0 },
  { string: "4th", label: "D3", name: "D", freq: 146.83 },
  { string: "3rd", label: "G3", name: "G", freq: 196.0 },
  { string: "2nd", label: "B3", name: "B", freq: 246.94 },
  { string: "1st", label: "E4", name: "High E", freq: 329.63 }
];

export const PORTFOLIO = [
  { title: "Midnight Neon Solo (Sample)", type: "Electric Performance", dur: "03:42", img: "/assets/img_hero_concert.jpg", desc: "Atmospheric minor lead showcase featuring slow bends and high-gain climax. Placeholder demo entry." },
  { title: "Twilight Fingerstyle Study (Sample)", type: "Acoustic Performance", dur: "02:55", img: "/assets/img_course_acoustic.jpg", desc: "Percussive acoustic groove blending open tunings and harmonic accents." },
  { title: "Purple Horizon Riff Suite (Sample)", type: "Original Composition", dur: "04:18", img: "/assets/img_course_electric.jpg", desc: "Layered rhythm guitars and modal lead phrasing. Connect video embed before launch." },
  { title: "Live Lounge Unplugged Set (Sample)", type: "Concert Highlight", dur: "05:10", img: "/assets/img_course_acoustic.jpg", desc: "Intimate acoustic live highlight placeholder." }
];

export const FAQS = [
  ["Do I need prior experience to join BASIC (₹599/month)?", "No prior experience is needed. BASIC covers guitar parts, holding posture, tuning, open chords, tabs, and beginner songs."],
  ["Which memberships include live guitar classes?", "Live classes are exclusive to NOBEL (2 live classes/week while active) and SUPREME (3 live classes/week during the admin-configured benefit period)."],
  ["What happens to existing BASIC subscribers after the price update?", "Existing BASIC subscribers are NOT automatically charged ₹599/month. Billing changes must follow the payment provider's approved migration and advance customer-notification process."],
  ["Is SUPREME live-class access lifetime?", "SUPREME includes lifetime access to included recorded courses. Live-class access duration reads 'Live-class access duration to be confirmed' until configured by the admin."],
  ["Can live classes really host 2,000 students?", "Class capacity is configurable up to 2,000 seats with atomic server-side reservation SQL, but real 2,000-viewer broadcasting requires a verified scalable provider plan (Zoom Large Meeting or managed HLS/WebRTC CDN) plus load testing."],
  ["Are videos and recorded songs published automatically?", "No. Every newly uploaded or recorded video and song starts as a private DRAFT and stays hidden from students until the admin explicitly clicks PUBLISH."]
];

export const DEFAULT_COUPONS = [
  { id: "cp1", code: "FIRSTCHORD", desc: "15% Off First Month", discountType: "PERCENTAGE", discountValue: 15, tier: "BASIC / STANDARD", applicableTiers: ["BASIC", "STANDARD"], cycleDuration: "FIRST_CYCLE", maxUses: 500, usesPerStudent: 1, usedCount: 0, startDate: "", expiresAt: "", active: true },
  { id: "cp2", code: "NOBELPRO", desc: "₹300 Off Launch", discountType: "FIXED", discountValue: 300, tier: "NOBEL", applicableTiers: ["NOBEL"], cycleDuration: "FIRST_CYCLE", maxUses: 250, usesPerStudent: 1, usedCount: 0, startDate: "", expiresAt: "", active: true },
  { id: "cp3", code: "SUPREME1K", desc: "₹1,000 Off Lifetime", discountType: "FIXED", discountValue: 1000, tier: "SUPREME", applicableTiers: ["SUPREME"], cycleDuration: "FIRST_CYCLE", maxUses: 100, usesPerStudent: 1, usedCount: 0, startDate: "", expiresAt: "", active: true }
];

export const DEFAULT_STATE = {
  previewTier: "BASIC",
  demoSignedIn: false,
  adminPreviewUnlocked: false,
  completedLessons: [],
  reservedClasses: [],
  waitlistedClasses: [],
  customCourses: [],
  liveClasses: DEFAULT_LIVE_CLASSES,
  customCoupons: DEFAULT_COUPONS,
  videos: [],
  songs: [],
  reviews: [],
  inquiries: [],
  notificationLogs: [],
  whatsappOptIn: { phone: "", optedIn: false },
  whatsappSettings: {
    autoReminders: true,
    leadMinutes: 240,
    reminderTemplate: "Hello! Your Guitarverse Academy live guitar class begins in 4 hours. Get ready for your session. Open the academy to view your class details and reserve your seat.",
    liveStartTemplate: "Your Guitarverse Academy LIVE GUITAR MASTERCLASS is now open! Join your scheduled session now through the academy."
  },
  practiceSessions: [
    { id: "s1", focus: "Chord Switching", secs: 900, bpm: 80, notes: "G–C–D–Em clean transitions", label: "Sample log" },
    { id: "s2", focus: "Pentatonic Speed", secs: 1200, bpm: 100, notes: "Alternate picking accuracy", label: "Sample log" }
  ],
  profileName: "Demo Guitarist",
  username: "demo_guitarist",
  email: "",
  bio: "Learning acoustic & electric guitar at Guitarverse Academy.",
  skillLevel: "BEGINNER",
  joinedAt: new Date().toLocaleDateString(),
  avatarType: "DEFAULT",
  avatarPresetId: "default_pick",
  avatarDataUrl: "",
  accountStatus: "ACTIVE",
  enrolledCourseIds: ["c_ba", "c_be"],
  couponRedemptions: [],
  attendanceRecords: [],
  communityNotificationsMuted: false,
  communityMessages: [],
  communityReports: [],
  communityMutes: [],
  auditLogs: [],
  previewRole: "SUPER_ADMIN",
  staffAccounts: [],
  staffInvitations: [],
  teacherAssignments: [],
  videoApprovals: [],
  weeklyGoal: 180,
  heroHeading: "MASTER THE GUITAR. UNLEASH YOUR SOUND.",
  heroSubtitle: "From your first acoustic chord to electrifying guitar solos, discover the musician within you.",
  instructorName: "Resident Guitarist (Editable Profile)",
  instructorBio: "Dedicated studio guitarist and educator helping acoustic and electric players build musical confidence, clean technique, and expressive phrasing. Replace this bio with your verified artist story inside the Admin Console.",
  whatsappLabel: "Official WhatsApp Business API credentials not yet configured on server.",
  supremeDuration: "Live-class access duration to be confirmed"
};
