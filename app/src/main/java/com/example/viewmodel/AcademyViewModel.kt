package com.example.viewmodel

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.audio.MetronomeEngine
import com.example.data.AcademyPermissions
import com.example.data.AcademyRepository
import com.example.data.CommunityMessageDoc
import com.example.data.Course
import com.example.data.CourseCategory
import com.example.data.DemoCatalog
import com.example.data.DemoNotification
import com.example.data.LiveClassItem
import com.example.data.MembershipEntitlementDoc
import com.example.data.MembershipTier
import com.example.data.PracticeSessionItem
import com.example.data.SkillLevel
import com.example.data.StaffAccountDoc
import com.example.data.TeacherCourseAssignmentDoc
import com.example.data.UserProfileDoc
import com.example.data.UserRole
import com.example.data.VideoApprovalRequestDoc
import com.google.firebase.firestore.FirebaseFirestoreException
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AcademyUiState(
    val userId: String? = null,
    val userEmail: String? = null,
    val userDisplayName: String = "Guest Guitarist",
    val isVerifiedAdmin: Boolean = false,
    val isDemoAdminPreview: Boolean = false,
    val previewTier: MembershipTier = MembershipTier.BASIC,
    val profile: UserProfileDoc? = null,
    val entitlement: MembershipEntitlementDoc? = null,
    val staffAccount: StaffAccountDoc? = null,
    val staffAccounts: List<StaffAccountDoc> = emptyList(),
    val teacherAssignments: List<TeacherCourseAssignmentDoc> = emptyList(),
    val videoApprovals: List<VideoApprovalRequestDoc> = emptyList(),
    val communityMessages: List<CommunityMessageDoc> = emptyList(),
    val adminStudents: List<UserProfileDoc> = emptyList(),
    val localUsername: String = "",
    val localAvatarType: String = "DEFAULT",
    val localAvatarPresetId: String = "default_pick",
    val localPhotoDataBase64: String = "",
    val localCommunityMuted: Boolean = false,
    val completedLessonIds: Set<String> = emptySet(),
    val cloudCourses: List<Course> = emptyList(),
    val localAdminCourses: List<Course> = emptyList(),
    val cloudLiveClasses: List<LiveClassItem> = emptyList(),
    val localAdminLiveClasses: List<LiveClassItem> = emptyList(),
    val reservedClassIds: Set<String> = emptySet(),
    val demoSessions: List<PracticeSessionItem> = DemoCatalog.initialDemoSessions,
    val cloudSessions: List<PracticeSessionItem> = emptyList(),
    val notifications: List<DemoNotification> = DemoCatalog.sampleNotifications,
    // Admin editable site settings (local preview unless backend settings endpoint configured)
    val heroHeading: String = "MASTER THE GUITAR. UNLEASH YOUR SOUND.",
    val heroSubtitle: String = "From your first acoustic chord to electrifying guitar solos, discover the musician within you.",
    val instructorName: String = DemoCatalog.DEFAULT_INSTRUCTOR,
    val instructorBio: String = "Dedicated studio guitarist and educator helping acoustic and electric players build musical confidence, clean technique, and expressive phrasing. Replace this bio with your verified artist story inside the Admin Console.",
    val supremeLiveDuration: String = DemoCatalog.DEFAULT_SUPREME_LIVE_DURATION,
    // Metronome
    val metronomePlaying: Boolean = false,
    val bpm: Int = 92,
    val beatsPerMeasure: Int = 4,
    val currentBeat: Int = 0,
    // Timer
    val timerRunning: Boolean = false,
    val timerElapsedSeconds: Int = 0,
    val timerFocusArea: String = "Chords & Rhythm",
    // Feedback banner
    val statusBanner: String? = null,
    val errorBanner: String? = null
) {
    val isSignedIn: Boolean get() = !userId.isNullOrBlank()
    val allCourses: List<Course> get() = DemoCatalog.sampleCourses + cloudCourses + localAdminCourses
    val allLiveClasses: List<LiveClassItem> get() = DemoCatalog.sampleLiveClasses + cloudLiveClasses + localAdminLiveClasses
    val allPracticeSessions: List<PracticeSessionItem> get() = cloudSessions + demoSessions
    val weeklyGoalMinutes: Int get() = (profile?.practiceGoalMinutes ?: 180L).toInt().coerceAtLeast(10)
    val totalPracticeMinutes: Int get() = allPracticeSessions.sumOf { it.durationSeconds } / 60
    val userRole: UserRole
        get() = when {
            staffAccount?.status == "ACTIVE" -> UserRole.fromRaw(staffAccount.role)
            isVerifiedAdmin -> UserRole.ADMIN
            else -> UserRole.STUDENT
        }
    val isSuperAdmin: Boolean get() = isVerifiedAdmin && userRole == UserRole.SUPER_ADMIN
    val isTeacher: Boolean get() = staffAccount?.status == "ACTIVE" && userRole == UserRole.TEACHER
    val isActiveStaff: Boolean get() = isVerifiedAdmin || isTeacher
    val assignedCourseIds: Set<String>
        get() = teacherAssignments
            .filter { it.teacherId == userId }
            .map { it.courseId }
            .toSet()

    fun hasPermission(perm: String): Boolean {
        if (isSuperAdmin) return true
        if (staffAccount?.status == "ACTIVE") return perm in staffAccount.permissions
        return isVerifiedAdmin && perm != "manage_staff"
    }

    val effectiveAdminView: Boolean get() = isVerifiedAdmin || isDemoAdminPreview
    val activeTier: MembershipTier
        get() = entitlement?.takeIf { it.status == "ACTIVE" }?.let { MembershipTier.fromRaw(it.tier) } ?: previewTier
    val hasCommunityAccess: Boolean
        get() = isActiveStaff || (
            entitlement?.status == "ACTIVE" &&
                entitlement.communityAccess &&
                entitlement.tier in listOf("NOBEL", "SUPREME")
            )
    val communitySenderBadge: String
        get() = when {
            isSuperAdmin -> "SUPER_ADMIN"
            isVerifiedAdmin -> "ADMIN"
            isTeacher -> "TEACHER"
            entitlement?.status == "ACTIVE" && entitlement.tier == "SUPREME" -> "SUPREME"
            entitlement?.status == "ACTIVE" && entitlement.tier == "NOBEL" -> "NOBEL"
            else -> previewTier.name
        }
    val avatarType: String get() = profile?.avatarType?.ifBlank { localAvatarType } ?: localAvatarType
    val avatarPresetId: String get() = profile?.avatarPresetId?.ifBlank { localAvatarPresetId } ?: localAvatarPresetId
    val photoDataBase64: String get() = if (profile != null) profile.photoDataBase64 else localPhotoDataBase64
    val username: String get() = profile?.username?.ifBlank { localUsername } ?: localUsername
    val communityMuted: Boolean get() = profile?.communityMuted ?: localCommunityMuted
}

class AcademyViewModel(
    private val repository: AcademyRepository,
    private val currentUserId: String?,
    private val currentUserEmail: String?,
    private val currentUserName: String?
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        AcademyUiState(
            userId = currentUserId,
            userEmail = currentUserEmail,
            userDisplayName = currentUserName?.takeIf { it.isNotBlank() } ?: "Guest Guitarist"
        )
    )
    val uiState: StateFlow<AcademyUiState> = _uiState.asStateFlow()

    private val metronomeEngine = MetronomeEngine()
    private var metronomeJob: Job? = null
    private var timerJob: Job? = null
    private var communityJob: Job? = null
    private var adminStudentsJob: Job? = null
    private var staffAccountsJob: Job? = null
    private var teacherAssignmentsJob: Job? = null
    private var videoApprovalsJob: Job? = null

    init {
        if (!currentUserId.isNullOrBlank()) {
            startAuthenticatedListeners(currentUserId)
        }
    }

    private fun startCommunityListenerIfEligible() {
        val state = _uiState.value
        if (!state.isSignedIn || !state.hasCommunityAccess) {
            communityJob?.cancel()
            communityJob = null
            _uiState.update { it.copy(communityMessages = emptyList()) }
            return
        }
        if (communityJob?.isActive == true) return
        communityJob = viewModelScope.launch {
            repository.observeCommunityMessages(limitCount = 100L)
                .catch { e -> handleStreamError("communityMessages", e) }
                .collect { msgs ->
                    _uiState.update { it.copy(communityMessages = msgs) }
                }
        }
    }

    private fun startAdminStudentsListenerIfAdmin() {
        if (!_uiState.value.isVerifiedAdmin) {
            adminStudentsJob?.cancel()
            adminStudentsJob = null
            return
        }
        if (adminStudentsJob?.isActive == true) return
        adminStudentsJob = viewModelScope.launch {
            repository.observeAllStudentsAsAdmin()
                .catch { e -> handleStreamError("adminStudents", e) }
                .collect { students ->
                    _uiState.update { it.copy(adminStudents = students) }
                }
        }
    }

    private fun startStaffListenersIfEligible() {
        val state = _uiState.value
        if (state.isSuperAdmin) {
            if (staffAccountsJob?.isActive != true) {
                staffAccountsJob = viewModelScope.launch {
                    repository.observeStaffAccountsAsSuperAdmin()
                        .catch { e -> handleStreamError("staffAccounts", e) }
                        .collect { list -> _uiState.update { it.copy(staffAccounts = list) } }
                }
            }
        } else {
            staffAccountsJob?.cancel()
            staffAccountsJob = null
        }

        if (state.isActiveStaff) {
            if (teacherAssignmentsJob?.isActive != true) {
                teacherAssignmentsJob = viewModelScope.launch {
                    repository.observeTeacherAssignments()
                        .catch { e -> handleStreamError("teacherAssignments", e) }
                        .collect { list -> _uiState.update { it.copy(teacherAssignments = list) } }
                }
            }
            if (videoApprovalsJob?.isActive != true) {
                videoApprovalsJob = viewModelScope.launch {
                    repository.observeVideoApprovals()
                        .catch { e -> handleStreamError("videoApprovals", e) }
                        .collect { list -> _uiState.update { it.copy(videoApprovals = list) } }
                }
            }
        } else {
            teacherAssignmentsJob?.cancel()
            teacherAssignmentsJob = null
            videoApprovalsJob?.cancel()
            videoApprovalsJob = null
        }
    }

    private fun startAuthenticatedListeners(uid: String) {
        viewModelScope.launch {
            val admin = repository.checkAdminStatus(uid)
            val staff = repository.getVerifiedStaffAccount(uid)
            _uiState.update { it.copy(isVerifiedAdmin = admin, staffAccount = staff) }
            startCommunityListenerIfEligible()
            startAdminStudentsListenerIfAdmin()
            startStaffListenersIfEligible()
        }

        viewModelScope.launch {
            repository.observeEntitlement(uid)
                .catch { e -> handleStreamError("entitlement", e) }
                .collect { ent ->
                    _uiState.update { it.copy(entitlement = ent) }
                    startCommunityListenerIfEligible()
                }
        }

        viewModelScope.launch {
            repository.observeProfile(uid)
                .catch { e -> handleStreamError("profile", e) }
                .collect { doc ->
                    if (doc != null) {
                        _uiState.update {
                            it.copy(
                                profile = doc,
                                userDisplayName = doc.displayName.ifBlank { it.userDisplayName }
                            )
                        }
                    } else {
                        repository.ensureOrUpdateProfile(
                            displayName = currentUserName?.ifBlank { "Guitarist" } ?: "Guitarist",
                            email = currentUserEmail,
                            bio = "Exploring acoustic & electric guitar in Guitarverse Academy.",
                            skillLevel = SkillLevel.BEGINNER,
                            practiceGoalMinutes = 180
                        )
                    }
                }
        }

        viewModelScope.launch {
            repository.observeLessonProgress(uid)
                .catch { e -> handleStreamError("lessonProgress", e) }
                .collect { progressMap ->
                    val completed = progressMap.filterValues { it }.keys
                    _uiState.update { it.copy(completedLessonIds = completed) }
                }
        }

        viewModelScope.launch {
            repository.observePracticeSessions(uid)
                .catch { e -> handleStreamError("practiceSessions", e) }
                .collect { docs ->
                    val items = docs.map { d ->
                        PracticeSessionItem(
                            id = d.id,
                            focusArea = d.focusArea,
                            durationSeconds = d.durationSeconds.toInt(),
                            bpm = d.bpm.toInt(),
                            notes = d.notes,
                            timestampLabel = "Synced to cloud",
                            syncedToCloud = true
                        )
                    }
                    _uiState.update { it.copy(cloudSessions = items) }
                }
        }

        viewModelScope.launch {
            repository.observeReservations(uid)
                .catch { e -> handleStreamError("reservations", e) }
                .collect { docs ->
                    val reserved = docs.filter { it.status == "RESERVED" }.map { it.classId }.toSet()
                    _uiState.update { it.copy(reservedClassIds = reserved) }
                }
        }

        viewModelScope.launch {
            repository.observePublishedCourses(uid)
                .catch { e -> handleStreamError("courses", e) }
                .collect { docs ->
                    val mapped = docs.map { d ->
                        Course(
                            id = d.id,
                            title = d.title,
                            description = d.description,
                            category = CourseCategory.entries.firstOrNull { it.name == d.category } ?: CourseCategory.ELECTRIC,
                            difficulty = SkillLevel.fromRaw(d.difficulty),
                            instructor = _uiState.value.instructorName,
                            requiredTier = MembershipTier.fromRaw(d.requiredTier),
                            durationLabel = d.durationLabel,
                            isAcousticArt = d.category == "ACOUSTIC",
                            modules = emptyList(),
                            published = d.published,
                            isCustomAdmin = true
                        )
                    }
                    _uiState.update { it.copy(cloudCourses = mapped) }
                }
        }

        viewModelScope.launch {
            repository.observePublishedLiveClasses(uid)
                .catch { e -> handleStreamError("liveClasses", e) }
                .collect { docs ->
                    val mapped = docs.map { d ->
                        LiveClassItem(
                            id = d.id,
                            title = d.title,
                            instructor = d.instructor,
                            category = "Live Workshop",
                            scheduledLabel = d.scheduledLabel,
                            durationMinutes = d.durationMinutes.toInt(),
                            eligibleTier = MembershipTier.fromRaw(d.eligibleTier),
                            maxSeats = d.maxSeats.toInt(),
                            bookedSeats = 0,
                            status = d.status,
                            published = d.published,
                            isCustomAdmin = true
                        )
                    }
                    _uiState.update { it.copy(cloudLiveClasses = mapped) }
                }
        }
    }

    private fun handleStreamError(stream: String, error: Throwable) {
        val fsError = generateSequence(error) { it.cause }
            .filterIsInstance<FirebaseFirestoreException>()
            .firstOrNull()
        if (fsError == null && error is CancellationException) throw error
        Log.w(TAG, "Stream error on $stream", fsError ?: error)
        _uiState.update {
            it.copy(errorBanner = "Sync issue on $stream: ${(fsError ?: error).localizedMessage ?: "Permission or network error"}")
        }
    }

    fun clearBanners() {
        _uiState.update { it.copy(statusBanner = null, errorBanner = null) }
    }

    fun showStatus(msg: String) {
        _uiState.update { it.copy(statusBanner = msg, errorBanner = null) }
    }

    fun showError(msg: String) {
        _uiState.update { it.copy(errorBanner = msg, statusBanner = null) }
    }

    fun selectDemoPreviewTier(tier: MembershipTier) {
        _uiState.update {
            it.copy(
                previewTier = tier,
                statusBanner = "DEMO MODE: Previewing ${tier.displayName} curriculum & access rules (no real billing processed)."
            )
        }
    }

    fun toggleDemoAdminPreview(enabled: Boolean) {
        _uiState.update {
            it.copy(
                isDemoAdminPreview = enabled,
                statusBanner = if (enabled) "DEMO ADMIN PREVIEW enabled (local only — server writes require verified admin role)." else "Exited Demo Admin preview."
            )
        }
    }

    fun toggleLessonComplete(lessonId: String, courseId: String) {
        val state = _uiState.value
        val newCompleted = lessonId !in state.completedLessonIds
        _uiState.update {
            val next = if (newCompleted) it.completedLessonIds + lessonId else it.completedLessonIds - lessonId
            it.copy(completedLessonIds = next)
        }
        if (state.isSignedIn) {
            viewModelScope.launch {
                val result = repository.setLessonCompleted(lessonId, courseId, newCompleted)
                if (result.isFailure) {
                    showError("Couldn't sync progress to Firestore: ${result.exceptionOrNull()?.localizedMessage}")
                }
            }
        }
    }

    fun toggleReservation(classItem: LiveClassItem) {
        val state = _uiState.value
        val tier = state.previewTier
        if (tier.liveClassesPerWeek == 0) {
            showError("Live classes require NOBEL (2/week) or SUPREME (3/week). Switch Demo Preview tier or upgrade when payments go live.")
            return
        }
        if (classItem.eligibleTier == MembershipTier.SUPREME && tier != MembershipTier.SUPREME) {
            showError("This masterclass is exclusive to SUPREME members.")
            return
        }
        val alreadyBooked = classItem.id in state.reservedClassIds
        if (!alreadyBooked && classItem.bookedSeats >= classItem.maxSeats) {
            showError("This live session has reached its maximum seat limit.")
            return
        }

        val nextStatus = if (alreadyBooked) "CANCELLED" else "RESERVED"
        _uiState.update {
            val updated = if (alreadyBooked) it.reservedClassIds - classItem.id else it.reservedClassIds + classItem.id
            val note = DemoNotification(
                id = "res_${System.currentTimeMillis()}",
                title = if (alreadyBooked) "Reservation Cancelled (Demo)" else "Seat Reserved (Demo)",
                message = "${classItem.title} · ${classItem.scheduledLabel}. Email delivery unavailable in Demo Mode.",
                channel = "In-App Only",
                timeLabel = "Just now"
            )
            it.copy(
                reservedClassIds = updated,
                notifications = listOf(note) + it.notifications,
                statusBanner = if (alreadyBooked) "Cancelled demo seat for ${classItem.title}." else "Demo seat reserved for ${classItem.title} (no live meeting link issued)."
            )
        }

        if (state.isSignedIn) {
            viewModelScope.launch {
                val res = repository.saveReservation(classItem, nextStatus)
                if (res.isFailure) {
                    showError("Reservation sync failed: ${res.exceptionOrNull()?.localizedMessage}")
                }
            }
        }
    }

    fun updateProfile(displayName: String, bio: String, skillLevel: SkillLevel, goalMinutes: Int) {
        val state = _uiState.value
        if (!state.isSignedIn) {
            _uiState.update {
                it.copy(
                    userDisplayName = displayName.ifBlank { "Guest Guitarist" },
                    statusBanner = "Updated local Demo Mode profile. Sign in with Google to save to Firestore."
                )
            }
            return
        }
        viewModelScope.launch {
            val res = repository.ensureOrUpdateProfile(displayName, state.userEmail, bio, skillLevel, goalMinutes)
            if (res.isSuccess) {
                showStatus("Profile saved to Firestore.")
            } else {
                showError("Failed to save profile: ${res.exceptionOrNull()?.localizedMessage}")
            }
        }
    }

    fun updateFullProfileAndAvatar(
        displayName: String,
        username: String,
        bio: String,
        skillLevel: SkillLevel,
        goalMinutes: Int,
        avatarType: String,
        avatarPresetId: String,
        photoDataBase64: String,
        communityMuted: Boolean
    ) {
        val state = _uiState.value
        val safeName = displayName.trim().ifBlank { "Guitarist" }.take(80)
        val safeUsername = username.trim().replace(Regex("[^a-zA-Z0-9_]"), "").take(32)
        val safeType = if (avatarType in listOf("DEFAULT", "PRESET", "UPLOAD")) avatarType else "DEFAULT"
        val safePhoto = if (safeType == "UPLOAD" && photoDataBase64.length <= 120_000) photoDataBase64 else ""

        _uiState.update {
            it.copy(
                userDisplayName = safeName,
                localUsername = safeUsername,
                localAvatarType = safeType,
                localAvatarPresetId = avatarPresetId.ifBlank { "default_pick" },
                localPhotoDataBase64 = safePhoto,
                localCommunityMuted = communityMuted
            )
        }

        if (!state.isSignedIn) {
            showStatus("Profile & avatar updated locally for preview. Sign in with Google to persist to Firestore.")
            return
        }

        viewModelScope.launch {
            val res = repository.updateAvatarAndProfile(
                displayName = safeName,
                username = safeUsername,
                email = state.userEmail,
                bio = bio,
                skillLevel = skillLevel,
                practiceGoalMinutes = goalMinutes,
                avatarType = safeType,
                avatarPresetId = avatarPresetId,
                photoDataBase64 = safePhoto,
                communityMuted = communityMuted
            )
            if (res.isSuccess) showStatus("Profile & avatar saved securely to Firestore.")
            else showError("Failed to save profile: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun sendCommunityMessage(body: String, replyTo: CommunityMessageDoc? = null, isAnnouncement: Boolean = false) {
        val state = _uiState.value
        if (!state.isSignedIn || !state.hasCommunityAccess) {
            showError("GUITARVERSE COMMUNITY requires a verified active NOBEL, SUPREME, or ADMIN account.")
            return
        }
        val clean = body.trim()
        if (clean.isEmpty()) return
        val allowAnn = isAnnouncement && state.isVerifiedAdmin
        viewModelScope.launch {
            val res = repository.sendCommunityMessage(
                senderName = state.userDisplayName,
                senderBadge = state.communitySenderBadge,
                senderAvatarPresetId = state.avatarPresetId,
                body = clean,
                replyTo = replyTo,
                isAnnouncement = allowAnn,
                isPinned = allowAnn
            )
            if (res.isFailure) {
                showError("Message blocked: ${res.exceptionOrNull()?.localizedMessage}")
            }
        }
    }

    fun editCommunityMessage(messageId: String, newBody: String) {
        if (!_uiState.value.hasCommunityAccess) {
            showError("Community access required to edit messages.")
            return
        }
        viewModelScope.launch {
            val res = repository.editCommunityMessage(messageId, newBody)
            if (res.isSuccess) showStatus("Message updated.")
            else showError("Edit failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun deleteCommunityMessage(messageId: String) {
        if (!_uiState.value.hasCommunityAccess) {
            showError("Community access required to delete messages.")
            return
        }
        viewModelScope.launch {
            val res = repository.deleteCommunityMessage(messageId)
            if (res.isSuccess) showStatus("Message deleted.")
            else showError("Delete failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun togglePinMessage(messageId: String, pinned: Boolean) {
        if (!_uiState.value.isVerifiedAdmin) {
            showError("Only verified admins can pin or unpin messages.")
            return
        }
        viewModelScope.launch {
            val res = repository.setMessagePinned(messageId, pinned)
            if (res.isSuccess) showStatus(if (pinned) "Announcement pinned." else "Announcement unpinned.")
            else showError("Pin update failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun reportCommunityMessage(messageId: String, reason: String) {
        if (!_uiState.value.hasCommunityAccess) {
            showError("Community access required to report messages.")
            return
        }
        viewModelScope.launch {
            val res = repository.reportCommunityMessage(messageId, reason)
            if (res.isSuccess) showStatus("Report submitted for admin review.")
            else showError("Report failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun submitContact(name: String, email: String, subject: String, message: String, onDone: () -> Unit) {
        if (name.isBlank() || email.isBlank() || !email.contains("@") || subject.isBlank() || message.trim().length < 5) {
            showError("Please complete all fields with a valid email and message (5+ chars).")
            return
        }
        if (!_uiState.value.isSignedIn) {
            showStatus("Demo Mode: Inquiry validated locally. Sign in with Google to store it in Firestore (email delivery not configured).")
            onDone()
            return
        }
        viewModelScope.launch {
            val res = repository.submitContactInquiry(name, email, subject, message)
            if (res.isSuccess) {
                showStatus("Inquiry saved securely to Firestore (email notification provider not configured).")
                onDone()
            } else {
                showError("Could not submit inquiry: ${res.exceptionOrNull()?.localizedMessage}")
            }
        }
    }

    // Admin actions
    fun addCourse(
        title: String,
        description: String,
        category: CourseCategory,
        difficulty: SkillLevel,
        requiredTier: MembershipTier,
        durationLabel: String
    ) {
        if (title.trim().length < 2 || description.trim().length < 5) {
            showError("Enter a valid course title and description.")
            return
        }
        val state = _uiState.value
        if (state.isVerifiedAdmin) {
            viewModelScope.launch {
                val res = repository.createCourseAsAdmin(title, description, category, difficulty, requiredTier, durationLabel, true)
                if (res.isSuccess) showStatus("Course published to Firestore.")
                else showError("Admin course write failed: ${res.exceptionOrNull()?.localizedMessage}")
            }
        } else {
            val localCourse = Course(
                id = "demo_course_${System.currentTimeMillis()}",
                title = title.trim(),
                description = description.trim(),
                category = if (category == CourseCategory.ALL) CourseCategory.ELECTRIC else category,
                difficulty = difficulty,
                instructor = state.instructorName,
                requiredTier = requiredTier,
                durationLabel = durationLabel.ifBlank { "2h 00m" },
                isAcousticArt = category == CourseCategory.ACOUSTIC,
                modules = emptyList(),
                published = true,
                isCustomAdmin = true
            )
            _uiState.update {
                it.copy(
                    localAdminCourses = listOf(localCourse) + it.localAdminCourses,
                    statusBanner = "Demo Admin: Course added locally (not persisted to server)."
                )
            }
        }
    }

    fun deleteCourse(course: Course) {
        val state = _uiState.value
        if (course.isCustomAdmin && state.isVerifiedAdmin && !course.id.startsWith("demo_course_")) {
            viewModelScope.launch {
                val res = repository.deleteCourseAsAdmin(course.id)
                if (res.isSuccess) showStatus("Course deleted from Firestore.")
                else showError("Delete failed: ${res.exceptionOrNull()?.localizedMessage}")
            }
        } else {
            _uiState.update {
                it.copy(
                    localAdminCourses = it.localAdminCourses.filterNot { c -> c.id == course.id },
                    statusBanner = "Removed local demo course."
                )
            }
        }
    }

    fun addLiveClass(
        title: String,
        scheduledLabel: String,
        durationMinutes: Int,
        eligibleTier: MembershipTier,
        maxSeats: Int
    ) {
        if (title.trim().length < 2 || scheduledLabel.trim().length < 2) {
            showError("Enter class title and schedule time.")
            return
        }
        val state = _uiState.value
        if (state.isVerifiedAdmin) {
            viewModelScope.launch {
                val res = repository.createLiveClassAsAdmin(
                    title,
                    state.instructorName,
                    scheduledLabel,
                    durationMinutes,
                    eligibleTier,
                    maxSeats
                )
                if (res.isSuccess) showStatus("Live class scheduled in Firestore.")
                else showError("Schedule failed: ${res.exceptionOrNull()?.localizedMessage}")
            }
        } else {
            val localClass = LiveClassItem(
                id = "demo_live_${System.currentTimeMillis()}",
                title = title.trim(),
                instructor = state.instructorName,
                category = "Live Class (Demo)",
                scheduledLabel = scheduledLabel.trim(),
                durationMinutes = durationMinutes.coerceIn(15, 240),
                eligibleTier = if (eligibleTier == MembershipTier.SUPREME) MembershipTier.SUPREME else MembershipTier.NOBEL,
                maxSeats = maxSeats.coerceIn(1, 500),
                bookedSeats = 0,
                isCustomAdmin = true
            )
            _uiState.update {
                it.copy(
                    localAdminLiveClasses = listOf(localClass) + it.localAdminLiveClasses,
                    statusBanner = "Demo Admin: Live class added locally (not persisted to server)."
                )
            }
        }
    }

    fun updateSiteSettings(
        heroHeading: String,
        heroSubtitle: String,
        instructorName: String,
        instructorBio: String,
        supremeLiveDuration: String
    ) {
        _uiState.update {
            it.copy(
                heroHeading = heroHeading.ifBlank { it.heroHeading },
                heroSubtitle = heroSubtitle.ifBlank { it.heroSubtitle },
                instructorName = instructorName.ifBlank { it.instructorName },
                instructorBio = instructorBio.ifBlank { it.instructorBio },
                supremeLiveDuration = supremeLiveDuration.ifBlank { DemoCatalog.DEFAULT_SUPREME_LIVE_DURATION },
                statusBanner = "Site settings updated in current session preview."
            )
        }
    }

    // Multi-Admin & Multi-Teacher Management (Super Admin & Staff)
    private fun sha256Hex(raw: String): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun inviteStaffAsSuperAdmin(
        fullName: String,
        email: String,
        role: UserRole,
        permissions: List<String>,
        assignedCourseIds: List<String>,
        onCreated: (String) -> Unit
    ) {
        val state = _uiState.value
        if (!state.isSuperAdmin) {
            showError("Only a verified SUPER ADMIN can invite teachers or administrators.")
            return
        }
        val cleanName = fullName.trim()
        val cleanEmail = email.trim().lowercase()
        if (cleanName.length < 2 || !cleanEmail.contains("@")) {
            showError("Enter a valid full name and email address.")
            return
        }
        if (role != UserRole.ADMIN && role != UserRole.TEACHER) {
            showError("Invitations can only assign ADMIN or TEACHER roles.")
            return
        }
        val validPermKeys = AcademyPermissions.all.map { it.key }.toSet()
        val filteredPerms = permissions.filter { it in validPermKeys }
        val oneTimeToken = "GV-${UUID.randomUUID().toString().replace("-", "").take(16).uppercase()}"
        val tokenHash = sha256Hex(oneTimeToken)

        viewModelScope.launch {
            val res = repository.createStaffInvitationAsSuperAdmin(
                fullName = cleanName,
                email = cleanEmail,
                role = role,
                permissions = filteredPerms,
                assignedCourseIds = assignedCourseIds,
                tokenHash = tokenHash
            )
            if (res.isSuccess) {
                showStatus("Invite saved with SHA-256 token hash. Email delivery requires backend SMTP/Resend.")
                onCreated(oneTimeToken)
            } else {
                showError("Invite failed: ${res.exceptionOrNull()?.localizedMessage}")
            }
        }
    }

    fun updateStaffPermissions(staffId: String, permissions: List<String>) {
        if (!_uiState.value.isSuperAdmin) {
            showError("Only a verified SUPER ADMIN can modify staff permissions.")
            return
        }
        val validPermKeys = AcademyPermissions.all.map { it.key }.toSet()
        val filtered = permissions.filter { it in validPermKeys }
        viewModelScope.launch {
            val res = repository.updateStaffPermissionsAsSuperAdmin(staffId, filtered)
            if (res.isSuccess) showStatus("Staff permissions updated in Firestore.")
            else showError("Permission update failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun toggleStaffStatus(staff: StaffAccountDoc, newStatus: String) {
        val state = _uiState.value
        if (!state.isSuperAdmin) {
            showError("Only a verified SUPER ADMIN can suspend or restore staff accounts.")
            return
        }
        if (newStatus !in listOf("ACTIVE", "SUSPENDED", "REMOVED")) return
        if (staff.role == UserRole.SUPER_ADMIN.name && newStatus != "ACTIVE") {
            val activeSupers = state.staffAccounts.count {
                it.role == UserRole.SUPER_ADMIN.name && it.status == "ACTIVE"
            }
            if (activeSupers <= 1) {
                showError("Blocked: You cannot suspend or remove the final active SUPER ADMIN account.")
                return
            }
        }
        viewModelScope.launch {
            val res = repository.setStaffStatusAsSuperAdmin(staff.id.ifBlank { staff.userId }, newStatus)
            if (res.isSuccess) showStatus("${staff.fullName} status changed to $newStatus.")
            else showError("Status update failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun assignCourseToTeacher(teacherId: String, teacherName: String, courseId: String) {
        if (!_uiState.value.isSuperAdmin) {
            showError("Only a verified SUPER ADMIN can assign courses to teachers.")
            return
        }
        viewModelScope.launch {
            val res = repository.assignCourseToTeacherAsSuperAdmin(teacherId, teacherName, courseId)
            if (res.isSuccess) showStatus("Course assigned to $teacherName.")
            else showError("Assignment failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun removeTeacherAssignment(assignmentId: String) {
        if (!_uiState.value.isSuperAdmin) {
            showError("Only a verified SUPER ADMIN can remove course assignments.")
            return
        }
        viewModelScope.launch {
            val res = repository.removeTeacherAssignmentAsSuperAdmin(assignmentId)
            if (res.isSuccess) showStatus("Teacher course assignment removed.")
            else showError("Removal failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun submitVideoForApproval(videoTitle: String, courseId: String) {
        val state = _uiState.value
        if (!state.isSignedIn || !state.isActiveStaff) {
            showError("Only verified teachers or admins can submit lesson drafts for approval.")
            return
        }
        if (videoTitle.trim().length < 3 || courseId.isBlank()) {
            showError("Enter a video title (3+ chars) and select an assigned course.")
            return
        }
        if (state.isTeacher && courseId !in state.assignedCourseIds) {
            showError("Teachers may only submit videos for their assigned courses.")
            return
        }
        viewModelScope.launch {
            val res = repository.submitVideoApproval(videoTitle, courseId, state.userDisplayName)
            if (res.isSuccess) showStatus("Video draft submitted for admin publishing approval.")
            else showError("Submission failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    fun reviewVideoApproval(requestId: String, approved: Boolean, note: String) {
        val state = _uiState.value
        if (!state.hasPermission("publish_videos")) {
            showError("You need the publish_videos permission or SUPER ADMIN role to review drafts.")
            return
        }
        viewModelScope.launch {
            val res = repository.reviewVideoApprovalAsAdmin(requestId, approved, note)
            if (res.isSuccess) showStatus(if (approved) "Video draft approved for publishing." else "Video draft rejected with review note.")
            else showError("Review failed: ${res.exceptionOrNull()?.localizedMessage}")
        }
    }

    // Metronome controls
    fun setBpm(bpm: Int) {
        _uiState.update { it.copy(bpm = bpm.coerceIn(40, 220)) }
    }

    fun setBeatsPerMeasure(beats: Int) {
        _uiState.update { it.copy(beatsPerMeasure = beats, currentBeat = 0) }
    }

    fun toggleMetronome() {
        if (_uiState.value.metronomePlaying) {
            stopMetronome()
        } else {
            startMetronome()
        }
    }

    private fun startMetronome() {
        metronomeJob?.cancel()
        _uiState.update { it.copy(metronomePlaying = true, currentBeat = 0) }
        metronomeJob = viewModelScope.launch(Dispatchers.Default) {
            var beat = 0
            while (true) {
                val snap = _uiState.value
                val beatsCount = snap.beatsPerMeasure.coerceAtLeast(1)
                val beatIndex = beat % beatsCount
                _uiState.update { it.copy(currentBeat = beatIndex) }
                metronomeEngine.playBeat(isAccent = beatIndex == 0)
                val intervalMs = (60_000L / snap.bpm.coerceIn(40, 220))
                delay(intervalMs)
                beat++
            }
        }
    }

    private fun stopMetronome() {
        metronomeJob?.cancel()
        metronomeJob = null
        _uiState.update { it.copy(metronomePlaying = false, currentBeat = 0) }
    }

    // Practice timer controls
    fun setTimerFocus(focus: String) {
        _uiState.update { it.copy(timerFocusArea = focus) }
    }

    fun toggleTimer() {
        if (_uiState.value.timerRunning) {
            timerJob?.cancel()
            timerJob = null
            _uiState.update { it.copy(timerRunning = false) }
        } else {
            _uiState.update { it.copy(timerRunning = true) }
            timerJob = viewModelScope.launch {
                while (true) {
                    delay(1000L)
                    _uiState.update { it.copy(timerElapsedSeconds = it.timerElapsedSeconds + 1) }
                }
            }
        }
    }

    fun resetTimer() {
        timerJob?.cancel()
        timerJob = null
        _uiState.update { it.copy(timerRunning = false, timerElapsedSeconds = 0) }
    }

    fun saveTimerSession(notes: String) {
        val state = _uiState.value
        val seconds = state.timerElapsedSeconds.coerceAtLeast(1)
        if (state.timerElapsedSeconds == 0) {
            showError("Start the practice timer before saving a session.")
            return
        }
        resetTimer()
        if (state.isSignedIn) {
            viewModelScope.launch {
                val res = repository.logPracticeSession(state.timerFocusArea, seconds, state.bpm, notes)
                if (res.isSuccess) showStatus("Practice session saved to Firestore!")
                else showError("Could not save session: ${res.exceptionOrNull()?.localizedMessage}")
            }
        } else {
            val item = PracticeSessionItem(
                id = "demo_s_${System.currentTimeMillis()}",
                focusArea = state.timerFocusArea,
                durationSeconds = seconds,
                bpm = state.bpm,
                notes = notes.ifBlank { "Practice session" },
                timestampLabel = "Local Demo Log",
                syncedToCloud = false
            )
            _uiState.update {
                it.copy(
                    demoSessions = listOf(item) + it.demoSessions,
                    statusBanner = "Saved to Demo Mode practice history. Sign in with Google to sync."
                )
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        stopMetronome()
        timerJob?.cancel()
        communityJob?.cancel()
        adminStudentsJob?.cancel()
        staffAccountsJob?.cancel()
        teacherAssignmentsJob?.cancel()
        videoApprovalsJob?.cancel()
    }

    private companion object {
        const val TAG = "AcademyVM"
    }
}
