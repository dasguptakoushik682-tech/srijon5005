package com.example.ui.screens

import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Restore
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.SkillLevel
import com.example.ui.components.GlassCard
import com.example.ui.components.GradientActionButton
import com.example.ui.components.OutlinedButtonColors
import com.example.ui.components.PhotoCropDialog
import com.example.ui.components.PresetAvatarGrid
import com.example.ui.components.SectionHeader
import com.example.ui.components.TierBadge
import com.example.ui.components.UserAvatarView
import com.example.ui.components.loadBitmapFromUri
import com.example.ui.theme.AccentGold
import com.example.ui.theme.AccentNeon
import com.example.ui.theme.AccentPrimary
import com.example.ui.theme.StatusError
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.StudioBg
import com.example.ui.theme.StudioOutline
import com.example.ui.theme.TextMuted
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary
import com.example.viewmodel.AcademyUiState

@Composable
fun ProfileScreen(
    state: AcademyUiState,
    onBack: () -> Unit,
    onSaveProfile: (
        displayName: String,
        username: String,
        bio: String,
        skillLevel: SkillLevel,
        goalMinutes: Int,
        avatarType: String,
        avatarPresetId: String,
        photoDataBase64: String,
        communityMuted: Boolean
    ) -> Unit,
    modifier: Modifier = Modifier
) {
    BackHandler(onBack = onBack)
    val context = LocalContext.current

    var displayName by remember(state.userDisplayName) { mutableStateOf(state.userDisplayName) }
    var username by remember(state.username) { mutableStateOf(state.username) }
    var bio by remember(state.profile?.bio) { mutableStateOf(state.profile?.bio ?: "") }
    var skillLevel by remember(state.profile?.skillLevel) { mutableStateOf(SkillLevel.fromRaw(state.profile?.skillLevel)) }
    var goalMinutes by remember(state.weeklyGoalMinutes) { mutableStateOf(state.weeklyGoalMinutes.toString()) }

    var avatarType by remember(state.avatarType) { mutableStateOf(state.avatarType) }
    var avatarPresetId by remember(state.avatarPresetId) { mutableStateOf(state.avatarPresetId) }
    var photoDataBase64 by remember(state.photoDataBase64) { mutableStateOf(state.photoDataBase64) }
    var communityMuted by remember(state.communityMuted) { mutableStateOf(state.communityMuted) }

    var cropBitmap by remember { mutableStateOf<android.graphics.Bitmap?>(null) }

    // Zero-permission Android Photo Picker (Google Play policy compliant)
    val photoPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            val mime = context.contentResolver.getType(uri) ?: ""
            if (mime.isNotBlank() && !mime.startsWith("image/")) {
                Toast.makeText(context, "Please select a valid image file.", Toast.LENGTH_SHORT).show()
                return@rememberLauncherForActivityResult
            }
            val bmp = loadBitmapFromUri(context, uri)
            if (bmp != null) {
                cropBitmap = bmp
            } else {
                Toast.makeText(context, "Could not read image. Try another photo.", Toast.LENGTH_SHORT).show()
            }
        }
    }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = AccentNeon,
        unfocusedBorderColor = StudioOutline,
        focusedTextColor = TextPrimary,
        unfocusedTextColor = TextPrimary
    )

    val enrolledCourses = remember(state.allCourses, state.activeTier) {
        state.allCourses.filter { state.activeTier.canAccess(it.requiredTier) }
    }
    val totalLessons = remember(enrolledCourses) { enrolledCourses.sumOf { it.totalLessons }.coerceAtLeast(1) }
    val progressRatio = (state.completedLessonIds.size.toFloat() / totalLessons.toFloat()).coerceIn(0f, 1f)

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(StudioBg)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack, modifier = Modifier.testTag("profile_back_button")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = TextPrimary)
            }
            SectionHeader(
                eyebrow = "Account & Avatar",
                title = "My Profile",
                modifier = Modifier.weight(1f)
            )
        }

        LazyColumn(
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Identity Summary Hero
            item {
                GlassCard(
                    modifier = Modifier.fillMaxWidth(),
                    borderBrush = Brush.linearGradient(listOf(AccentNeon, AccentPrimary))
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        UserAvatarView(
                            avatarType = avatarType,
                            avatarPresetId = avatarPresetId,
                            photoDataBase64 = photoDataBase64,
                            size = 76.dp,
                            borderColor = if (state.isVerifiedAdmin) AccentGold else AccentNeon
                        )
                        Spacer(Modifier.width(14.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = displayName.ifBlank { "Guitarist" },
                                style = MaterialTheme.typography.titleLarge,
                                color = TextPrimary
                            )
                            Text(
                                text = if (username.isNotBlank()) "@$username" else "No username set",
                                style = MaterialTheme.typography.labelSmall,
                                color = AccentNeon
                            )
                            Text(
                                text = state.userEmail ?: "Local Preview (Sign in with Google to sync)",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary,
                                maxLines = 1
                            )
                            Spacer(Modifier.height(6.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                TierBadge(state.activeTier)
                                Surface(
                                    color = (if (state.entitlement?.status == "ACTIVE" || state.isSignedIn) StatusSuccess else AccentGold).copy(alpha = 0.16f),
                                    shape = RoundedCornerShape(50),
                                    border = BorderStroke(1.dp, if (state.isSignedIn) StatusSuccess else AccentGold)
                                ) {
                                    Text(
                                        text = state.entitlement?.status ?: if (state.isSignedIn) "SYNCED" else "PREVIEW",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (state.isSignedIn) StatusSuccess else AccentGold,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                    )
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        text = "Joined: ${state.profile?.createdAt?.toDate()?.toString()?.take(10) ?: "Pending Google Sync"} · Lessons Done: ${state.completedLessonIds.size} · Practice: ${state.totalPracticeMinutes}m",
                        style = MaterialTheme.typography.labelSmall,
                        color = TextMuted
                    )
                    Spacer(Modifier.height(8.dp))
                    LinearProgressIndicator(
                        progress = { progressRatio },
                        modifier = Modifier.fillMaxWidth().height(6.dp),
                        color = AccentNeon,
                        trackColor = StudioOutline
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "Eligible Courses: ${enrolledCourses.size} · Learning Progress: ${(progressRatio * 100).toInt()}%",
                        style = MaterialTheme.typography.labelSmall,
                        color = TextSecondary
                    )
                }
            }

            // Option 1: Upload Photo + Crop/Zoom
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Text("Profile Picture", style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "Upload a photo from your gallery (cropped to 256px JPEG, stored privately) or pick a preset avatar below.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        GradientActionButton(
                            text = "Upload Photo",
                            onClick = {
                                photoPickerLauncher.launch(
                                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                )
                            },
                            modifier = Modifier.weight(1f),
                            testTag = "profile_upload_photo_button"
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedButton(
                            onClick = {
                                photoDataBase64 = ""
                                avatarType = "PRESET"
                            },
                            enabled = avatarType == "UPLOAD",
                            colors = OutlinedButtonColors,
                            border = BorderStroke(1.dp, StatusError.copy(alpha = 0.6f)),
                            modifier = Modifier.weight(1f).testTag("profile_remove_photo_button")
                        ) {
                            Icon(Icons.Filled.DeleteOutline, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Remove", style = MaterialTheme.typography.labelSmall)
                        }
                        OutlinedButton(
                            onClick = {
                                photoDataBase64 = ""
                                avatarType = "DEFAULT"
                                avatarPresetId = "default_pick"
                            },
                            colors = OutlinedButtonColors,
                            border = BorderStroke(1.dp, StudioOutline),
                            modifier = Modifier.weight(1f).testTag("profile_restore_default_button")
                        ) {
                            Icon(Icons.Filled.Restore, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Default", style = MaterialTheme.typography.labelSmall)
                        }
                    }

                    Spacer(Modifier.height(14.dp))
                    Text("Or Choose a Preset Avatar", style = MaterialTheme.typography.labelLarge, color = AccentNeon)
                    Spacer(Modifier.height(8.dp))
                    PresetAvatarGrid(
                        selectedId = if (avatarType != "UPLOAD") avatarPresetId else "",
                        onSelect = { opt ->
                            avatarType = "PRESET"
                            avatarPresetId = opt.id
                            photoDataBase64 = ""
                        }
                    )
                }
            }

            // Edit Profile Details
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Text("Edit Profile Information", style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = displayName,
                        onValueChange = { displayName = it.take(80) },
                        label = { Text("Full Name") },
                        singleLine = true,
                        colors = fieldColors,
                        modifier = Modifier.fillMaxWidth().testTag("profile_name_input")
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = username,
                        onValueChange = { username = it.filter { ch -> ch.isLetterOrDigit() || ch == '_' }.take(32) },
                        label = { Text("Username (letters, numbers, _)") },
                        prefix = { Text("@", color = AccentNeon) },
                        singleLine = true,
                        colors = fieldColors,
                        modifier = Modifier.fillMaxWidth().testTag("profile_username_input")
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = bio,
                        onValueChange = { bio = it.take(400) },
                        label = { Text("Musician Bio") },
                        minLines = 2,
                        maxLines = 4,
                        colors = fieldColors,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = goalMinutes,
                        onValueChange = { goalMinutes = it.filter(Char::isDigit).take(4) },
                        label = { Text("Weekly Practice Goal (minutes)") },
                        singleLine = true,
                        colors = fieldColors,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(Modifier.height(10.dp))
                    Text("Skill Level", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    Spacer(Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        SkillLevel.entries.forEach { lvl ->
                            FilterChip(
                                selected = skillLevel == lvl,
                                onClick = { skillLevel = lvl },
                                label = { Text(lvl.label, style = MaterialTheme.typography.labelSmall) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = AccentPrimary,
                                    selectedLabelColor = TextPrimary,
                                    containerColor = StudioBg,
                                    labelColor = TextSecondary
                                )
                            )
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Filled.NotificationsOff, contentDescription = null, tint = TextSecondary, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Column {
                                Text("Mute Community Chat", style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                                Text("Silence alerts from GUITARVERSE COMMUNITY", style = MaterialTheme.typography.labelSmall, color = TextMuted)
                            }
                        }
                        Switch(
                            checked = communityMuted,
                            onCheckedChange = { communityMuted = it },
                            colors = SwitchDefaults.colors(checkedTrackColor = AccentPrimary),
                            modifier = Modifier.testTag("profile_mute_switch")
                        )
                    }
                    Spacer(Modifier.height(16.dp))
                    GradientActionButton(
                        text = "SAVE CHANGES",
                        onClick = {
                            onSaveProfile(
                                displayName,
                                username,
                                bio,
                                skillLevel,
                                (goalMinutes.toIntOrNull() ?: 180).coerceIn(10, 4200),
                                avatarType,
                                avatarPresetId,
                                photoDataBase64,
                                communityMuted
                            )
                        },
                        modifier = Modifier.fillMaxWidth(),
                        testTag = "profile_save_button"
                    )
                }
            }

            // Tier-eligible courses summary
            item {
                GlassCard(modifier = Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Filled.PhotoCamera, contentDescription = null, tint = AccentNeon, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Eligible Courses (${state.activeTier.displayName})", style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                    }
                    Spacer(Modifier.height(6.dp))
                    if (enrolledCourses.isEmpty()) {
                        Text("No courses unlocked for this tier yet.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                    } else {
                        enrolledCourses.take(6).forEach { course ->
                            val done = course.allLessons.count { it.id in state.completedLessonIds }
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(course.title, style = MaterialTheme.typography.bodySmall, color = TextPrimary, modifier = Modifier.weight(1f))
                                Text("$done/${course.totalLessons} lessons", style = MaterialTheme.typography.labelSmall, color = AccentGold)
                            }
                        }
                    }
                }
            }
        }
    }

    cropBitmap?.let { bmp ->
        PhotoCropDialog(
            bitmap = bmp,
            onDismiss = { cropBitmap = null },
            onSave = { encoded ->
                if (encoded.length > 120_000) {
                    Toast.makeText(context, "Image too large after compression. Try zooming in or using another photo.", Toast.LENGTH_LONG).show()
                } else {
                    photoDataBase64 = encoded
                    avatarType = "UPLOAD"
                    cropBitmap = null
                }
            }
        )
    }
}
