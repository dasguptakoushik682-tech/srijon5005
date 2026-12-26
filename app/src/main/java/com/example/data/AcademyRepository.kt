package com.example.data

import android.content.Context
import com.example.R
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await

class AcademyRepository(
    private val db: FirebaseFirestore,
    private val auth: FirebaseAuth = Firebase.auth
) {
    constructor(context: Context) : this(
        FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        )
    )

    private fun requireUserId(): String =
        auth.currentUser?.uid
            ?: throw IllegalStateException("Please sign in with Google before syncing to the cloud.")

    fun observeProfile(userId: String): Flow<UserProfileDoc?> = flow {
        val path = "users/$userId"
        emitAll(
            db.collection("users").document(userId)
                .snapshots()
                .map { snapshot ->
                    if (snapshot.exists()) {
                        snapshot.toObject(UserProfileDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    } else null
                }
                .catch { error ->
                    val fsErr = error.findFirestoreError()
                    if (fsErr == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(fsErr ?: error, OperationType.GET, path)
                    }
                    throw error
                }
        )
    }

    fun observeLessonProgress(userId: String): Flow<Map<String, Boolean>> = flow {
        val path = "users/$userId/lessonProgress"
        emitAll(
            db.collection("users").document(userId).collection("lessonProgress")
                .snapshots()
                .map { snap ->
                    snap.toObjects(LessonProgressDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        .associate { it.lessonId to it.completed }
                }
                .catch { error ->
                    val fsErr = error.findFirestoreError()
                    if (fsErr == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(fsErr ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    fun observePracticeSessions(userId: String): Flow<List<PracticeSessionDoc>> = flow {
        val path = "users/$userId/practiceSessions"
        emitAll(
            db.collection("users").document(userId).collection("practiceSessions")
                .snapshots()
                .map { snap ->
                    snap.toObjects(PracticeSessionDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        .sortedByDescending { it.createdAt?.seconds ?: 0L }
                }
                .catch { error ->
                    val fsErr = error.findFirestoreError()
                    if (fsErr == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(fsErr ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    fun observeReservations(userId: String): Flow<List<ReservationDoc>> = flow {
        val path = "users/$userId/reservations"
        emitAll(
            db.collection("users").document(userId).collection("reservations")
                .snapshots()
                .map { snap ->
                    snap.toObjects(ReservationDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }
                .catch { error ->
                    val fsErr = error.findFirestoreError()
                    if (fsErr == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(fsErr ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    fun observePublishedCourses(userId: String): Flow<List<CourseDoc>> = flow {
        val path = "courses"
        emitAll(
            db.collection("courses")
                .whereEqualTo("published", true)
                .snapshots()
                .map { snap ->
                    snap.toObjects(CourseDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }
                .catch { error ->
                    val fsErr = error.findFirestoreError()
                    if (fsErr == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(fsErr ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    fun observePublishedLiveClasses(userId: String): Flow<List<LiveClassDoc>> = flow {
        val path = "liveClasses"
        emitAll(
            db.collection("liveClasses")
                .whereEqualTo("published", true)
                .snapshots()
                .map { snap ->
                    snap.toObjects(LiveClassDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }
                .catch { error ->
                    val fsErr = error.findFirestoreError()
                    if (fsErr == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == userId) {
                        handleFirestoreError(fsErr ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    suspend fun ensureOrUpdateProfile(
        displayName: String,
        email: String?,
        bio: String,
        skillLevel: SkillLevel,
        practiceGoalMinutes: Int
    ): Result<Unit> {
        var path = "users"
        return try {
            val uid = requireUserId()
            val safeName = displayName.trim().ifBlank { "Guitarist" }.take(80)
            val safeBio = bio.trim().take(400)
            val safeGoal = practiceGoalMinutes.coerceIn(10, 4200)
            val docRef = db.collection("users").document(uid)
            path = docRef.path

            val existing = docRef.get().await()
            if (existing.exists()) {
                val updates = mutableMapOf<String, Any>(
                    "displayName" to safeName,
                    "bio" to safeBio,
                    "skillLevel" to skillLevel.name,
                    "practiceGoalMinutes" to safeGoal.toLong(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                if (!email.isNullOrBlank()) {
                    updates["email"] = email.take(160)
                }
                docRef.update(updates).await()
            } else {
                val payload = mutableMapOf<String, Any>(
                    "userId" to uid,
                    "displayName" to safeName,
                    "bio" to safeBio,
                    "skillLevel" to skillLevel.name,
                    "practiceGoalMinutes" to safeGoal.toLong(),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                if (!email.isNullOrBlank()) {
                    payload["email"] = email.take(160)
                }
                docRef.set(payload).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun setLessonCompleted(
        lessonId: String,
        courseId: String,
        completed: Boolean
    ): Result<Unit> {
        var path = "users/lessonProgress"
        return try {
            val uid = requireUserId()
            require(lessonId.isNotBlank() && courseId.isNotBlank()) { "Invalid lesson or course ID." }
            val docRef = db.collection("users").document(uid)
                .collection("lessonProgress").document(lessonId)
            path = docRef.path
            val existing = docRef.get().await()
            if (existing.exists()) {
                docRef.update(
                    mapOf(
                        "completed" to completed,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            } else {
                docRef.set(
                    mapOf(
                        "userId" to uid,
                        "lessonId" to lessonId,
                        "courseId" to courseId,
                        "completed" to completed,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun logPracticeSession(
        focusArea: String,
        durationSeconds: Int,
        bpm: Int,
        notes: String
    ): Result<Unit> {
        var path = "users/practiceSessions"
        return try {
            val uid = requireUserId()
            val safeFocus = focusArea.trim().ifBlank { "General Practice" }.take(80)
            val safeDuration = durationSeconds.coerceIn(1, 86400).toLong()
            val safeBpm = bpm.coerceIn(40, 240).toLong()
            val safeNotes = notes.trim().take(300)
            val docRef = db.collection("users").document(uid)
                .collection("practiceSessions").document()
            path = docRef.path
            val payload = mapOf(
                "userId" to uid,
                "focusArea" to safeFocus,
                "durationSeconds" to safeDuration,
                "bpm" to safeBpm,
                "notes" to safeNotes,
                "createdAt" to FieldValue.serverTimestamp()
            )
            docRef.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun saveReservation(
        classItem: LiveClassItem,
        status: String
    ): Result<Unit> {
        var path = "users/reservations"
        return try {
            val uid = requireUserId()
            val docRef = db.collection("users").document(uid)
                .collection("reservations").document(classItem.id)
            path = docRef.path
            val existing = docRef.get().await()
            if (existing.exists()) {
                docRef.update(
                    mapOf(
                        "status" to status,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            } else {
                docRef.set(
                    mapOf(
                        "userId" to uid,
                        "classId" to classItem.id,
                        "classTitle" to classItem.title.take(140),
                        "scheduledLabel" to classItem.scheduledLabel.take(100),
                        "status" to status,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun submitContactInquiry(
        name: String,
        email: String,
        subject: String,
        message: String
    ): Result<Unit> {
        var path = "contactInquiries"
        return try {
            val uid = requireUserId()
            require(name.trim().isNotEmpty()) { "Name is required." }
            require(email.trim().length >= 3 && email.contains("@")) { "Enter a valid email address." }
            require(subject.trim().isNotEmpty()) { "Subject is required." }
            require(message.trim().length >= 5) { "Message must be at least 5 characters." }

            val docRef = db.collection("contactInquiries").document()
            path = docRef.path
            docRef.set(
                mapOf(
                    "userId" to uid,
                    "name" to name.trim().take(80),
                    "email" to email.trim().take(160),
                    "subject" to subject.trim().take(140),
                    "message" to message.trim().take(2000),
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun createCourseAsAdmin(
        title: String,
        description: String,
        category: CourseCategory,
        difficulty: SkillLevel,
        requiredTier: MembershipTier,
        durationLabel: String,
        published: Boolean
    ): Result<Unit> {
        var path = "courses"
        return try {
            val uid = requireUserId()
            val catEnum = if (category == CourseCategory.ALL) CourseCategory.ELECTRIC else category
            val docRef = db.collection("courses").document()
            path = docRef.path
            docRef.set(
                mapOf(
                    "ownerId" to uid,
                    "title" to title.trim().take(120),
                    "description" to description.trim().take(1000),
                    "category" to catEnum.name,
                    "difficulty" to difficulty.name,
                    "requiredTier" to requiredTier.name,
                    "durationLabel" to durationLabel.trim().ifBlank { "1h 00m" }.take(40),
                    "published" to published,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun deleteCourseAsAdmin(courseId: String): Result<Unit> {
        val path = "courses/$courseId"
        return try {
            requireUserId()
            db.collection("courses").document(courseId).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            Result.failure(e)
        }
    }

    suspend fun createLiveClassAsAdmin(
        title: String,
        instructor: String,
        scheduledLabel: String,
        durationMinutes: Int,
        eligibleTier: MembershipTier,
        maxSeats: Int
    ): Result<Unit> {
        var path = "liveClasses"
        return try {
            val uid = requireUserId()
            val safeTier = if (eligibleTier == MembershipTier.SUPREME) MembershipTier.SUPREME else MembershipTier.NOBEL
            val docRef = db.collection("liveClasses").document()
            path = docRef.path
            docRef.set(
                mapOf(
                    "ownerId" to uid,
                    "title" to title.trim().take(120),
                    "instructor" to instructor.trim().ifBlank { DemoCatalog.DEFAULT_INSTRUCTOR }.take(80),
                    "scheduledLabel" to scheduledLabel.trim().take(100),
                    "durationMinutes" to durationMinutes.coerceIn(15, 240).toLong(),
                    "eligibleTier" to safeTier.name,
                    "maxSeats" to maxSeats.coerceIn(1, 500).toLong(),
                    "status" to "SCHEDULED",
                    "published" to true,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateAvatarAndProfile(
        displayName: String,
        username: String,
        email: String?,
        bio: String,
        skillLevel: SkillLevel,
        practiceGoalMinutes: Int,
        avatarType: String,
        avatarPresetId: String,
        photoDataBase64: String,
        communityMuted: Boolean
    ): Result<Unit> {
        var path = "users"
        return try {
            val uid = requireUserId()
            val safeName = displayName.trim().ifBlank { "Guitarist" }.take(80)
            val safeUsername = username.trim().replace(Regex("[^a-zA-Z0-9_]"), "").take(32)
            val safeBio = bio.trim().take(400)
            val safeGoal = practiceGoalMinutes.coerceIn(10, 4200)
            val safeType = if (avatarType in listOf("DEFAULT", "PRESET", "UPLOAD")) avatarType else "DEFAULT"
            val safePreset = avatarPresetId.take(40).ifBlank { "default_pick" }
            val safePhoto = if (safeType == "UPLOAD" && photoDataBase64.length <= 120000) photoDataBase64 else ""

            val docRef = db.collection("users").document(uid)
            path = docRef.path
            val existing = docRef.get().await()
            val data = mutableMapOf<String, Any>(
                "displayName" to safeName,
                "username" to safeUsername,
                "bio" to safeBio,
                "skillLevel" to skillLevel.name,
                "practiceGoalMinutes" to safeGoal.toLong(),
                "avatarType" to safeType,
                "avatarPresetId" to safePreset,
                "photoDataBase64" to safePhoto,
                "communityMuted" to communityMuted,
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (!email.isNullOrBlank()) data["email"] = email.take(160)
            if (existing.exists()) {
                docRef.update(data).await()
            } else {
                data["userId"] = uid
                data["createdAt"] = FieldValue.serverTimestamp()
                docRef.set(data).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    fun observeEntitlement(userId: String): Flow<MembershipEntitlementDoc?> = flow {
        val path = "membershipEntitlements/$userId"
        emitAll(
            db.collection("membershipEntitlements").document(userId)
                .snapshots()
                .map { snap ->
                    if (snap.exists()) snap.toObject(MembershipEntitlementDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    else null
                }
                .catch { error ->
                    if (error is CancellationException) throw error
                    emit(null)
                }
        )
    }

    fun observeCommunityMessages(limitCount: Long = 100L): Flow<List<CommunityMessageDoc>> = flow {
        val path = "communityMessages"
        emitAll(
            db.collection("communityMessages")
                .orderBy("createdAt")
                .limitToLast(limitCount)
                .snapshots()
                .map { snap ->
                    snap.toObjects(CommunityMessageDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }
                .catch { error ->
                    val fsErr = error.findFirestoreError()
                    if (fsErr == null && error is CancellationException) throw error
                    handleFirestoreError(fsErr ?: error, OperationType.LIST, path)
                    throw error
                }
        )
    }

    suspend fun sendCommunityMessage(
        senderName: String,
        senderBadge: String,
        senderAvatarPresetId: String,
        body: String,
        replyTo: CommunityMessageDoc? = null,
        isAnnouncement: Boolean = false,
        isPinned: Boolean = false
    ): Result<Unit> {
        val path = "communityMessages"
        return try {
            val uid = requireUserId()
            val cleanBody = body.trim()
            require(cleanBody.isNotEmpty() && cleanBody.length <= 2000) { "Message must be 1–2000 characters." }
            val docRef = db.collection("communityMessages").document()
            val payload = mutableMapOf<String, Any>(
                "senderId" to uid,
                "senderName" to senderName.trim().ifBlank { "Guitarist" }.take(80),
                "senderBadge" to senderBadge,
                "senderAvatarPresetId" to senderAvatarPresetId.take(40).ifBlank { "default_pick" },
                "body" to cleanBody,
                "isAnnouncement" to isAnnouncement,
                "isPinned" to isPinned,
                "edited" to false,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (replyTo != null) {
                payload["replyToId"] = replyTo.id.take(128)
                payload["replyToSender"] = replyTo.senderName.take(80)
                payload["replyToSnippet"] = replyTo.body.take(160)
            }
            docRef.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun editCommunityMessage(messageId: String, newBody: String): Result<Unit> {
        val path = "communityMessages/$messageId"
        return try {
            requireUserId()
            val cleanBody = newBody.trim()
            require(cleanBody.isNotEmpty() && cleanBody.length <= 2000) { "Message must be 1–2000 characters." }
            db.collection("communityMessages").document(messageId).update(
                mapOf("body" to cleanBody, "edited" to true, "updatedAt" to FieldValue.serverTimestamp())
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun deleteCommunityMessage(messageId: String): Result<Unit> {
        val path = "communityMessages/$messageId"
        return try {
            requireUserId()
            db.collection("communityMessages").document(messageId).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            Result.failure(e)
        }
    }

    suspend fun setMessagePinned(messageId: String, pinned: Boolean): Result<Unit> {
        val path = "communityMessages/$messageId"
        return try {
            requireUserId()
            db.collection("communityMessages").document(messageId).update(
                mapOf("isPinned" to pinned, "updatedAt" to FieldValue.serverTimestamp())
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun reportCommunityMessage(messageId: String, reason: String): Result<Unit> {
        val path = "communityReports"
        return try {
            val uid = requireUserId()
            val clean = reason.trim().take(500)
            require(clean.length >= 3) { "Please describe the issue (3+ characters)." }
            db.collection("communityReports").document().set(
                mapOf(
                    "messageId" to messageId.take(128),
                    "reporterId" to uid,
                    "reason" to clean,
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    fun observeAllStudentsAsAdmin(): Flow<List<UserProfileDoc>> = flow {
        val path = "users"
        emitAll(
            db.collection("users")
                .snapshots()
                .map { snap ->
                    snap.toObjects(UserProfileDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                }
                .catch { error ->
                    if (error is CancellationException) throw error
                    emit(emptyList())
                }
        )
    }

    suspend fun checkAdminStatus(userId: String): Boolean {
        return try {
            val user = auth.currentUser ?: return false
            if (user.email == "dasguptakoushik682@gmail.com" && user.isEmailVerified) {
                return true
            }
            val doc = db.collection("admins").document(userId).get().await()
            if (doc.exists()) return true
            val staff = db.collection("staffAccounts").document(userId).get().await()
            val role = staff.getString("role")
            val status = staff.getString("status")
            status == "ACTIVE" && (role == "SUPER_ADMIN" || role == "ADMIN")
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            false
        }
    }

    suspend fun getVerifiedStaffAccount(userId: String): StaffAccountDoc? {
        return try {
            val user = auth.currentUser ?: return null
            if (user.email == "dasguptakoushik682@gmail.com" && user.isEmailVerified) {
                return StaffAccountDoc(
                    id = userId,
                    userId = userId,
                    fullName = user.displayName ?: "Academy Owner",
                    email = user.email ?: "",
                    role = "SUPER_ADMIN",
                    status = "ACTIVE",
                    permissions = AcademyPermissions.all.map { it.key }
                )
            }
            val doc = db.collection("staffAccounts").document(userId).get().await()
            if (doc.exists()) doc.toObject(StaffAccountDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
            else null
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }
    }

    fun observeStaffAccountsAsSuperAdmin(): Flow<List<StaffAccountDoc>> = flow {
        emitAll(
            db.collection("staffAccounts")
                .snapshots()
                .map { snap -> snap.toObjects(StaffAccountDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .catch { error ->
                    if (error is CancellationException) throw error
                    emit(emptyList())
                }
        )
    }

    fun observeTeacherAssignments(): Flow<List<TeacherCourseAssignmentDoc>> = flow {
        emitAll(
            db.collection("teacherCourseAssignments")
                .snapshots()
                .map { snap -> snap.toObjects(TeacherCourseAssignmentDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .catch { error ->
                    if (error is CancellationException) throw error
                    emit(emptyList())
                }
        )
    }

    fun observeVideoApprovals(): Flow<List<VideoApprovalRequestDoc>> = flow {
        emitAll(
            db.collection("videoApprovalRequests")
                .snapshots()
                .map { snap -> snap.toObjects(VideoApprovalRequestDoc::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .catch { error ->
                    if (error is CancellationException) throw error
                    emit(emptyList())
                }
        )
    }

    suspend fun createStaffInvitationAsSuperAdmin(
        fullName: String,
        email: String,
        role: UserRole,
        permissions: List<String>,
        assignedCourseIds: List<String>,
        tokenHash: String
    ): Result<Unit> {
        val path = "staffInvitations"
        return try {
            val uid = requireUserId()
            require(role == UserRole.ADMIN || role == UserRole.TEACHER) { "Only ADMIN or TEACHER invitations allowed." }
            db.collection("staffInvitations").document().set(
                mapOf(
                    "fullName" to fullName.trim().take(80),
                    "email" to email.trim().lowercase().take(160),
                    "role" to role.name,
                    "permissions" to permissions,
                    "assignedCourseIds" to assignedCourseIds,
                    "tokenHash" to tokenHash,
                    "status" to "PENDING",
                    "invitedBy" to uid,
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateStaffPermissionsAsSuperAdmin(staffId: String, permissions: List<String>): Result<Unit> {
        val path = "staffAccounts/$staffId"
        return try {
            requireUserId()
            db.collection("staffAccounts").document(staffId).update(
                mapOf("permissions" to permissions, "updatedAt" to FieldValue.serverTimestamp())
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun setStaffStatusAsSuperAdmin(staffId: String, status: String): Result<Unit> {
        val path = "staffAccounts/$staffId"
        return try {
            requireUserId()
            db.collection("staffAccounts").document(staffId).update(
                mapOf("status" to status, "updatedAt" to FieldValue.serverTimestamp())
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun assignCourseToTeacherAsSuperAdmin(teacherId: String, teacherName: String, courseId: String): Result<Unit> {
        val docId = "${teacherId}_${courseId}"
        val path = "teacherCourseAssignments/$docId"
        return try {
            val uid = requireUserId()
            db.collection("teacherCourseAssignments").document(docId).set(
                mapOf(
                    "teacherId" to teacherId,
                    "teacherName" to teacherName.take(80),
                    "courseId" to courseId,
                    "assignedBy" to uid,
                    "createdAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun removeTeacherAssignmentAsSuperAdmin(assignmentId: String): Result<Unit> {
        val path = "teacherCourseAssignments/$assignmentId"
        return try {
            requireUserId()
            db.collection("teacherCourseAssignments").document(assignmentId).delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            Result.failure(e)
        }
    }

    suspend fun submitVideoApproval(videoTitle: String, courseId: String, submittedByName: String): Result<Unit> {
        val path = "videoApprovalRequests"
        return try {
            val uid = requireUserId()
            db.collection("videoApprovalRequests").document().set(
                mapOf(
                    "videoTitle" to videoTitle.trim().take(120),
                    "courseId" to courseId.take(128),
                    "submittedBy" to uid,
                    "submittedByName" to submittedByName.take(80),
                    "status" to "PENDING",
                    "reviewNote" to "",
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun reviewVideoApprovalAsAdmin(requestId: String, approved: Boolean, note: String): Result<Unit> {
        val path = "videoApprovalRequests/$requestId"
        return try {
            requireUserId()
            db.collection("videoApprovalRequests").document(requestId).update(
                mapOf(
                    "status" to if (approved) "APPROVED" else "REJECTED",
                    "reviewNote" to note.trim().take(300),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    private fun Throwable.findFirestoreError(): FirebaseFirestoreException? =
        generateSequence(this) { it.cause }
            .filterIsInstance<FirebaseFirestoreException>()
            .firstOrNull()
}
