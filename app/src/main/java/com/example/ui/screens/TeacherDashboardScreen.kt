package com.example.ui.screens

import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.Course
import com.example.ui.components.GlassCard
import com.example.ui.components.GradientActionButton
import com.example.ui.components.OutlinedButtonColors
import com.example.ui.components.SectionHeader
import com.example.ui.components.TierBadge
import com.example.ui.theme.AccentGold
import com.example.ui.theme.AccentNeon
import com.example.ui.theme.AccentPrimary
import com.example.ui.theme.StatusError
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.StatusWarning
import com.example.ui.theme.StudioBg
import com.example.ui.theme.StudioCard
import com.example.ui.theme.StudioOutline
import com.example.ui.theme.TextMuted
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary
import com.example.viewmodel.AcademyUiState

@Composable
fun TeacherDashboardScreen(
    state: AcademyUiState,
    onBack: () -> Unit,
    onSubmitVideoApproval: (String, String) -> Unit,
    onOpenCourse: (Course) -> Unit,
    onOpenCommunity: () -> Unit,
    onOpenProfile: () -> Unit,
    modifier: Modifier = Modifier
) {
    BackHandler(onBack = onBack)

    val visibleCourses = remember(state.allCourses, state.assignedCourseIds, state.isVerifiedAdmin) {
        if (state.isVerifiedAdmin) state.allCourses
        else state.allCourses.filter { it.id in state.assignedCourseIds }
    }
    val myApprovals = remember(state.videoApprovals, state.userId, state.isVerifiedAdmin) {
        if (state.isVerifiedAdmin) state.videoApprovals
        else state.videoApprovals.filter { it.submittedBy == state.userId }
    }

    var showSubmitDialog by remember { mutableStateOf(false) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(StudioBg)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(
                onClick = onBack,
                modifier = Modifier.testTag("teacher_dashboard_back_button")
            ) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = TextPrimary)
            }
            SectionHeader(
                eyebrow = "Instructor Workspace",
                title = "Teacher Dashboard",
                modifier = Modifier.weight(1f)
            )
        }

        LazyColumn(
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                GlassCard(
                    modifier = Modifier.fillMaxWidth(),
                    borderBrush = Brush.linearGradient(
                        if (state.isActiveStaff) listOf(StatusSuccess, AccentNeon) else listOf(StatusWarning, StudioOutline)
                    )
                ) {
                    Text(
                        text = if (state.isActiveStaff) "Verified ${state.userRole.label} Access" else "Staff Verification Required",
                        style = MaterialTheme.typography.titleMedium,
                        color = if (state.isActiveStaff) StatusSuccess else StatusWarning
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = if (state.isActiveStaff) {
                            "Submit recorded lesson drafts for approval before publishing. Direct publish requires the publish_videos permission."
                        } else {
                            "Sign in with an active TEACHER or ADMIN account assigned by the SUPER ADMIN to access course drafts and submissions."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = onOpenCommunity,
                            colors = OutlinedButtonColors,
                            border = BorderStroke(1.dp, AccentGold.copy(alpha = 0.7f)),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Filled.Forum, contentDescription = null, tint = AccentGold, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Community", color = AccentGold, style = MaterialTheme.typography.labelLarge)
                        }
                        OutlinedButton(
                            onClick = onOpenProfile,
                            colors = OutlinedButtonColors,
                            border = BorderStroke(1.dp, AccentNeon.copy(alpha = 0.7f)),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Filled.Person, contentDescription = null, tint = AccentNeon, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Profile", color = AccentNeon, style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }

            if (state.isActiveStaff) {
                item {
                    GradientActionButton(
                        text = "+ SUBMIT LESSON DRAFT FOR APPROVAL",
                        onClick = { showSubmitDialog = true },
                        modifier = Modifier.fillMaxWidth(),
                        testTag = "teacher_submit_draft_button"
                    )
                }

                item {
                    Text(
                        text = if (state.isVerifiedAdmin) "ALL COURSES (${visibleCourses.size})" else "ASSIGNED COURSES (${visibleCourses.size})",
                        style = MaterialTheme.typography.labelSmall,
                        color = AccentNeon
                    )
                }

                if (visibleCourses.isEmpty()) {
                    item {
                        GlassCard(modifier = Modifier.fillMaxWidth()) {
                            Text(
                                text = "No courses have been assigned to you yet. Ask the SUPER ADMIN to assign courses in Staff Management.",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary
                            )
                        }
                    }
                } else {
                    items(visibleCourses, key = { it.id }) { course ->
                        GlassCard(
                            modifier = Modifier.fillMaxWidth(),
                            contentPadding = PaddingValues(14.dp),
                            onClick = { onOpenCourse(course) }
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                                    Icon(Icons.Filled.MenuBook, contentDescription = null, tint = AccentNeon, modifier = Modifier.size(20.dp))
                                    Spacer(Modifier.width(10.dp))
                                    Column {
                                        Text(course.title, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                                        Text("${course.category.label} · ${course.durationLabel}", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                    }
                                }
                                TierBadge(course.requiredTier)
                            }
                        }
                    }
                }

                item {
                    Text(
                        text = "VIDEO APPROVAL REQUESTS (${myApprovals.size})",
                        style = MaterialTheme.typography.labelSmall,
                        color = AccentGold
                    )
                }

                if (myApprovals.isEmpty()) {
                    item {
                        GlassCard(modifier = Modifier.fillMaxWidth()) {
                            Text(
                                text = "No lesson video drafts submitted yet.",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary
                            )
                        }
                    }
                } else {
                    items(myApprovals, key = { it.id }) { req ->
                        val chipColor = when (req.status) {
                            "APPROVED" -> StatusSuccess
                            "REJECTED" -> StatusError
                            else -> StatusWarning
                        }
                        val courseTitle = state.allCourses.firstOrNull { it.id == req.courseId }?.title ?: req.courseId
                        GlassCard(modifier = Modifier.fillMaxWidth(), contentPadding = PaddingValues(14.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(req.videoTitle, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                                    Text("Course: $courseTitle", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                    if (req.reviewNote.isNotBlank()) {
                                        Text("Reviewer note: ${req.reviewNote}", style = MaterialTheme.typography.labelSmall, color = TextMuted)
                                    }
                                }
                                Surface(
                                    color = chipColor.copy(alpha = 0.16f),
                                    shape = RoundedCornerShape(50),
                                    border = BorderStroke(1.dp, chipColor)
                                ) {
                                    Text(
                                        text = req.status,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = chipColor,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showSubmitDialog) {
        SubmitVideoDraftDialog(
            courses = visibleCourses,
            onDismiss = { showSubmitDialog = false },
            onSubmit = { title, courseId ->
                onSubmitVideoApproval(title, courseId)
                showSubmitDialog = false
            }
        )
    }
}

@Composable
private fun SubmitVideoDraftDialog(
    courses: List<Course>,
    onDismiss: () -> Unit,
    onSubmit: (String, String) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var courseId by remember { mutableStateOf(courses.firstOrNull()?.id ?: "") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = StudioCard,
        title = { Text("Submit Video Draft", color = TextPrimary) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Lesson Video Title") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = AccentNeon,
                        unfocusedBorderColor = StudioOutline,
                        focusedTextColor = TextPrimary,
                        unfocusedTextColor = TextPrimary
                    ),
                    modifier = Modifier.fillMaxWidth()
                )
                Text("Select Course", style = MaterialTheme.typography.labelLarge, color = AccentNeon)
                if (courses.isEmpty()) {
                    Text("No assigned courses available.", style = MaterialTheme.typography.bodySmall, color = StatusWarning)
                } else {
                    courses.take(6).forEach { c ->
                        FilterChip(
                            selected = courseId == c.id,
                            onClick = { courseId = c.id },
                            label = { Text(c.title, maxLines = 1) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = AccentPrimary,
                                selectedLabelColor = TextPrimary
                            ),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
                Text(
                    "Note: Actual video binary upload uses signed CDN URLs when configured; this records the approval request in Firestore.",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextMuted
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { onSubmit(title, courseId) }) {
                Icon(Icons.Filled.UploadFile, contentDescription = null, tint = AccentNeon, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("Submit", color = AccentNeon, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel", color = TextSecondary) }
        }
    )
}
