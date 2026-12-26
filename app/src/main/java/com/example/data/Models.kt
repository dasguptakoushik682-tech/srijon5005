package com.example.data

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp

enum class MembershipTier(
    val displayName: String,
    val rank: Int,
    val priceLabel: String,
    val billingLabel: String,
    val levelLabel: String,
    val ctaLabel: String,
    val liveClassesPerWeek: Int,
    val isLifetimeRecorded: Boolean
) {
    BASIC(
        displayName = "BASIC",
        rank = 1,
        priceLabel = "₹599",
        billingLabel = "per month",
        levelLabel = "Beginner",
        ctaLabel = "SUBSCRIBE TO BASIC",
        liveClassesPerWeek = 0,
        isLifetimeRecorded = false
    ),
    STANDARD(
        displayName = "STANDARD",
        rank = 2,
        priceLabel = "₹999",
        billingLabel = "per month",
        levelLabel = "Beginner to Intermediate",
        ctaLabel = "SUBSCRIBE TO STANDARD",
        liveClassesPerWeek = 0,
        isLifetimeRecorded = false
    ),
    NOBEL(
        displayName = "NOBEL",
        rank = 3,
        priceLabel = "₹1,999",
        billingLabel = "per month",
        levelLabel = "Intermediate to Advanced",
        ctaLabel = "SUBSCRIBE TO NOBEL",
        liveClassesPerWeek = 2,
        isLifetimeRecorded = false
    ),
    SUPREME(
        displayName = "SUPREME",
        rank = 4,
        priceLabel = "₹9,999",
        billingLabel = "ONE-TIME",
        levelLabel = "Advanced to Professional",
        ctaLabel = "GET SUPREME LIFETIME",
        liveClassesPerWeek = 3,
        isLifetimeRecorded = true
    );

    fun canAccess(required: MembershipTier): Boolean = this.rank >= required.rank

    companion object {
        fun fromRaw(raw: String?): MembershipTier =
            entries.firstOrNull { it.name == raw } ?: BASIC
    }
}

enum class CourseCategory(val label: String) {
    ALL("All"),
    ACOUSTIC("Acoustic"),
    ELECTRIC("Electric"),
    LEAD("Lead"),
    THEORY("Theory")
}

enum class SkillLevel(val label: String) {
    BEGINNER("Beginner"),
    INTERMEDIATE("Intermediate"),
    ADVANCED("Advanced"),
    PRO("Pro");

    companion object {
        fun fromRaw(raw: String?): SkillLevel =
            entries.firstOrNull { it.name == raw } ?: BEGINNER
    }
}

data class MembershipPlan(
    val tier: MembershipTier,
    val tagline: String,
    val includesHeader: String?,
    val curriculum: List<String>,
    val benefits: List<String>,
    val liveAccessNote: String
)

data class LessonItem(
    val id: String,
    val title: String,
    val duration: String,
    val summary: String,
    val resourceLabel: String,
    val isPreview: Boolean = false
)

data class CourseModule(
    val id: String,
    val title: String,
    val lessons: List<LessonItem>
)

data class Course(
    val id: String,
    val title: String,
    val description: String,
    val category: CourseCategory,
    val difficulty: SkillLevel,
    val instructor: String,
    val requiredTier: MembershipTier,
    val durationLabel: String,
    val isAcousticArt: Boolean,
    val modules: List<CourseModule>,
    val published: Boolean = true,
    val isCustomAdmin: Boolean = false
) {
    val totalLessons: Int get() = modules.sumOf { it.lessons.size }
    val allLessons: List<LessonItem> get() = modules.flatMap { it.lessons }
}

data class LiveClassItem(
    val id: String,
    val title: String,
    val instructor: String,
    val category: String,
    val scheduledLabel: String,
    val durationMinutes: Int,
    val eligibleTier: MembershipTier,
    val maxSeats: Int,
    val bookedSeats: Int,
    val status: String = "SCHEDULED",
    val published: Boolean = true,
    val isCustomAdmin: Boolean = false
)

data class ChordDefinition(
    val name: String,
    val category: String,
    val frets: List<Int>,      // -1 mute, 0 open, >0 fret number (6 strings low E to high e)
    val fingers: List<Int>,    // 0 none, 1..4 finger
    val startFret: Int = 1,
    val barreFret: Int? = null,
    val instructions: String
)

data class PracticeSessionItem(
    val id: String,
    val focusArea: String,
    val durationSeconds: Int,
    val bpm: Int,
    val notes: String,
    val timestampLabel: String,
    val syncedToCloud: Boolean = false
)

data class PortfolioItem(
    val id: String,
    val title: String,
    val type: String,
    val duration: String,
    val description: String,
    val isElectric: Boolean
)

data class FaqItem(
    val question: String,
    val answer: String
)

data class CouponItem(
    val code: String,
    val discountLabel: String,
    val applicableTier: String,
    val status: String
)

data class DemoNotification(
    val id: String,
    val title: String,
    val message: String,
    val channel: String,
    val timeLabel: String
)

// Firestore DTOs (all defaults, @Keep, @IgnoreExtraProperties, @DocumentId, nullable Timestamp?)
@Keep
@IgnoreExtraProperties
data class UserProfileDoc(
    @DocumentId val id: String = "",
    val userId: String = "",
    val displayName: String = "",
    val username: String = "",
    val email: String = "",
    val bio: String = "",
    val avatarType: String = "DEFAULT", // DEFAULT, PRESET, UPLOAD
    val avatarPresetId: String = "default_pick",
    val photoDataBase64: String = "",
    val communityMuted: Boolean = false,
    val skillLevel: String = "BEGINNER",
    val practiceGoalMinutes: Long = 180L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class MembershipEntitlementDoc(
    @DocumentId val id: String = "",
    val tier: String = "BASIC",
    val status: String = "ACTIVE",
    val communityAccess: Boolean = false,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class CommunityMessageDoc(
    @DocumentId val id: String = "",
    val senderId: String = "",
    val senderName: String = "",
    val senderBadge: String = "NOBEL",
    val senderAvatarPresetId: String = "default_pick",
    val body: String = "",
    val replyToId: String = "",
    val replyToSender: String = "",
    val replyToSnippet: String = "",
    val isAnnouncement: Boolean = false,
    val isPinned: Boolean = false,
    val edited: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class AdminAuditLogDoc(
    @DocumentId val id: String = "",
    val actorId: String = "",
    val action: String = "",
    val targetType: String = "",
    val targetId: String = "",
    val summary: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

data class PresetAvatarOption(
    val id: String,
    val label: String,
    val category: String,
    val primaryHex: Long,
    val secondaryHex: Long,
    val glyph: String
)

object PresetAvatars {
    val all: List<PresetAvatarOption> = listOf(
        PresetAvatarOption("default_pick", "Default Pick", "Minimal", 0xFFBF40FF, 0xFF6C2BD9, "♪"),
        PresetAvatarOption("acoustic_glow", "Acoustic", "Guitar", 0xFFD97706, 0xFF451A03, "🎸"),
        PresetAvatarOption("electric_v", "Neon V-Ax", "Guitar", 0xFF9D4EDD, 0xFF1E1B4B, "⚡"),
        PresetAvatarOption("studio_phones", "Headphones", "Music", 0xFF38BDF8, 0xFF1E293B, "🎧"),
        PresetAvatarOption("vinyl_pulse", "Vinyl Disc", "Music", 0xFFF5C542, 0xFF18181B, "◎"),
        PresetAvatarOption("soundwave_orb", "Soundwave", "Abstract", 0xFF22C55E, 0xFF0F172A, "≋"),
        PresetAvatarOption("neon_musician", "Guitarist", "Illustrated", 0xFFC084FC, 0xFF312E81, "★"),
        PresetAvatarOption("gold_crown_note", "Virtuoso", "Illustrated", 0xFFF5C542, 0xFF4C1D95, "♛"),
        PresetAvatarOption("amp_stack", "Tube Amp", "Guitar", 0xFFA855F7, 0xFF1F2937, "▣"),
        PresetAvatarOption("stage_mic", "Stage Mic", "Music", 0xFFEC4899, 0xFF1E1B4B, "◉"),
        PresetAvatarOption("fret_prism", "Fret Prism", "Abstract", 0xFF06B6D4, 0xFF3B0764, "△"),
        PresetAvatarOption("minimal_user", "Minimalist", "Minimal", 0xFF8B5CF6, 0xFF111827, "●")
    )

    fun byId(id: String): PresetAvatarOption =
        all.firstOrNull { it.id == id } ?: all.first()
}

@Keep
@IgnoreExtraProperties
data class LessonProgressDoc(
    @DocumentId val id: String = "",
    val userId: String = "",
    val lessonId: String = "",
    val courseId: String = "",
    val completed: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class PracticeSessionDoc(
    @DocumentId val id: String = "",
    val userId: String = "",
    val focusArea: String = "",
    val durationSeconds: Long = 0L,
    val bpm: Long = 90L,
    val notes: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class ReservationDoc(
    @DocumentId val id: String = "",
    val userId: String = "",
    val classId: String = "",
    val classTitle: String = "",
    val scheduledLabel: String = "",
    val status: String = "RESERVED",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class CourseDoc(
    @DocumentId val id: String = "",
    val ownerId: String = "",
    val title: String = "",
    val description: String = "",
    val category: String = "ELECTRIC",
    val difficulty: String = "BEGINNER",
    val requiredTier: String = "BASIC",
    val durationLabel: String = "",
    val published: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class LiveClassDoc(
    @DocumentId val id: String = "",
    val ownerId: String = "",
    val title: String = "",
    val instructor: String = "",
    val scheduledLabel: String = "",
    val durationMinutes: Long = 60L,
    val eligibleTier: String = "NOBEL",
    val maxSeats: Long = 25L,
    val status: String = "SCHEDULED",
    val published: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

enum class UserRole(val label: String) {
    SUPER_ADMIN("Super Admin"),
    ADMIN("Admin"),
    TEACHER("Teacher"),
    STUDENT("Student");

    companion object {
        fun fromRaw(raw: String?): UserRole =
            entries.firstOrNull { it.name == raw } ?: STUDENT
    }
}

data class PermissionDef(
    val key: String,
    val label: String,
    val category: String
)

object AcademyPermissions {
    val all: List<PermissionDef> = listOf(
        PermissionDef("view_students", "View Students", "Students"),
        PermissionDef("manage_students", "Manage Students", "Students"),
        PermissionDef("view_courses", "View Courses", "Courses"),
        PermissionDef("create_courses", "Create Courses", "Courses"),
        PermissionDef("edit_courses", "Edit Courses", "Courses"),
        PermissionDef("delete_courses", "Delete Courses", "Courses"),
        PermissionDef("upload_videos", "Upload Videos", "Media"),
        PermissionDef("publish_videos", "Publish Videos", "Media"),
        PermissionDef("delete_videos", "Delete Videos", "Media"),
        PermissionDef("record_songs", "Record Songs", "Music Studio"),
        PermissionDef("publish_songs", "Publish Songs", "Music Studio"),
        PermissionDef("schedule_live_classes", "Schedule Live Classes", "Live"),
        PermissionDef("start_live_classes", "Start Live Classes", "Live"),
        PermissionDef("manage_zoom_meetings", "Manage Zoom Meetings", "Live"),
        PermissionDef("send_whatsapp_notifications", "Send WhatsApp Notifications", "Comms"),
        PermissionDef("moderate_community_chat", "Moderate Community Chat", "Community"),
        PermissionDef("view_reports", "View Reports", "Operations"),
        PermissionDef("manage_coupons", "Manage Coupons", "Commerce"),
        PermissionDef("view_payments", "View Payments", "Commerce")
    )

    val defaultTeacherPerms: List<String> = listOf(
        "view_courses", "view_students", "upload_videos", "schedule_live_classes", "start_live_classes"
    )
}

@Keep
@IgnoreExtraProperties
data class StaffAccountDoc(
    @DocumentId val id: String = "",
    val userId: String = "",
    val fullName: String = "",
    val email: String = "",
    val role: String = "TEACHER",
    val status: String = "ACTIVE",
    val permissions: List<String> = emptyList(),
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class StaffInvitationDoc(
    @DocumentId val id: String = "",
    val fullName: String = "",
    val email: String = "",
    val role: String = "TEACHER",
    val permissions: List<String> = emptyList(),
    val assignedCourseIds: List<String> = emptyList(),
    val tokenHash: String = "",
    val status: String = "PENDING",
    val invitedBy: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class TeacherCourseAssignmentDoc(
    @DocumentId val id: String = "",
    val teacherId: String = "",
    val teacherName: String = "",
    val courseId: String = "",
    val assignedBy: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class VideoApprovalRequestDoc(
    @DocumentId val id: String = "",
    val videoTitle: String = "",
    val courseId: String = "",
    val submittedBy: String = "",
    val submittedByName: String = "",
    val status: String = "PENDING",
    val reviewNote: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

