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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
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
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.AcademyPermissions
import com.example.data.Course
import com.example.data.StaffAccountDoc
import com.example.data.UserRole
import com.example.ui.components.GlassCard
import com.example.ui.components.GradientActionButton
import com.example.ui.components.OutlinedButtonColors
import com.example.ui.components.SectionHeader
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
fun StaffManagementScreen(
    state: AcademyUiState,
    onBack: () -> Unit,
    onInviteStaff: (String, String, UserRole, List<String>, List<String>, (String) -> Unit) -> Unit,
    onUpdatePermissions: (String, List<String>) -> Unit,
    onToggleStaffStatus: (StaffAccountDoc, String) -> Unit,
    onAssignCourse: (String, String, String) -> Unit,
    onRemoveAssignment: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    BackHandler(onBack = onBack)

    var showInviteDialog by remember { mutableStateOf(false) }
    var lastInviteCode by remember { mutableStateOf<String?>(null) }
    var editingPermStaff by remember { mutableStateOf<StaffAccountDoc?>(null) }
    var assigningCourseStaff by remember { mutableStateOf<StaffAccountDoc?>(null) }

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
                modifier = Modifier.testTag("staff_mgmt_back_button")
            ) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = TextPrimary)
            }
            SectionHeader(
                eyebrow = "Super Admin Console",
                title = "Staff Management",
                modifier = Modifier.weight(1f)
            )
        }

        LazyColumn(
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                if (!state.isSuperAdmin) {
                    GlassCard(
                        modifier = Modifier.fillMaxWidth(),
                        borderBrush = Brush.linearGradient(listOf(StatusError, AccentGold))
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Security, contentDescription = null, tint = AccentGold, modifier = Modifier.size(22.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("SUPER ADMIN Access Required", style = MaterialTheme.typography.titleMedium, color = AccentGold)
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = "Only the verified academy owner (SUPER ADMIN) can invite staff, assign courses, edit the 19 permission flags, or suspend accounts. Firestore rules enforce this server-side.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondary
                        )
                    }
                } else {
                    GlassCard(
                        modifier = Modifier.fillMaxWidth(),
                        borderBrush = Brush.linearGradient(listOf(AccentGold, AccentNeon))
                    ) {
                        Text("Multi-Admin & Teacher Control", style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Invitations store only SHA-256 token hashes—no plaintext passwords. The final active SUPER ADMIN cannot be suspended.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondary
                        )
                        Spacer(Modifier.height(10.dp))
                        GradientActionButton(
                            text = "+ INVITE TEACHER / ADMIN",
                            onClick = { showInviteDialog = true },
                            modifier = Modifier.fillMaxWidth(),
                            testTag = "staff_invite_button"
                        )
                    }
                }
            }

            if (state.isSuperAdmin) {
                if (lastInviteCode != null) {
                    item {
                        GlassCard(
                            modifier = Modifier.fillMaxWidth(),
                            borderBrush = Brush.linearGradient(listOf(StatusSuccess, AccentNeon)),
                            contentPadding = PaddingValues(14.dp)
                        ) {
                            Text("One-Time Invite Code (Shown Once)", style = MaterialTheme.typography.labelLarge, color = StatusSuccess)
                            Spacer(Modifier.height(4.dp))
                            Text(lastInviteCode ?: "", style = MaterialTheme.typography.headlineSmall, color = TextPrimary)
                            Spacer(Modifier.height(4.dp))
                            Text(
                                "Share securely out-of-band. Only its SHA-256 hash was saved to Firestore (email dispatch requires backend SMTP/Resend).",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary
                            )
                            TextButton(onClick = { lastInviteCode = null }) {
                                Text("Dismiss Code", color = AccentNeon)
                            }
                        }
                    }
                }

                item {
                    Text(
                        text = "STAFF DIRECTORY (${state.staffAccounts.size})",
                        style = MaterialTheme.typography.labelSmall,
                        color = AccentNeon
                    )
                }

                if (state.staffAccounts.isEmpty()) {
                    item {
                        GlassCard(modifier = Modifier.fillMaxWidth()) {
                            Text(
                                text = "No additional staff accounts in Firestore yet. Zero fake staff records are seeded—use Invite Teacher / Admin above to begin.",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary
                            )
                        }
                    }
                } else {
                    items(state.staffAccounts, key = { it.id.ifBlank { it.userId } }) { staff ->
                        val role = UserRole.fromRaw(staff.role)
                        val assignments = state.teacherAssignments.filter { it.teacherId == (staff.userId.ifBlank { staff.id }) }
                        val statusColor = when (staff.status) {
                            "ACTIVE" -> StatusSuccess
                            "SUSPENDED" -> StatusWarning
                            else -> StatusError
                        }
                        GlassCard(modifier = Modifier.fillMaxWidth(), contentPadding = PaddingValues(14.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(staff.fullName.ifBlank { "Unnamed Staff" }, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                                    Text(staff.email.ifBlank { "No email" }, style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                }
                                Surface(
                                    color = statusColor.copy(alpha = 0.16f),
                                    shape = RoundedCornerShape(50),
                                    border = BorderStroke(1.dp, statusColor)
                                ) {
                                    Text(
                                        text = "${role.name} · ${staff.status}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = statusColor,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                    )
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = "Permissions: ${staff.permissions.size} of ${AcademyPermissions.all.size} enabled",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextMuted
                            )
                            if (assignments.isNotEmpty()) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = "Assigned Courses: ${assignments.size}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = AccentNeon
                                )
                                assignments.forEach { a ->
                                    val cTitle = state.allCourses.firstOrNull { it.id == a.courseId }?.title ?: a.courseId
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text("• $cTitle", style = MaterialTheme.typography.bodySmall, color = TextSecondary, modifier = Modifier.weight(1f))
                                        IconButton(onClick = { onRemoveAssignment(a.id) }) {
                                            Icon(Icons.Filled.Delete, contentDescription = "Remove assignment", tint = StatusError, modifier = Modifier.size(18.dp))
                                        }
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedButton(
                                    onClick = { editingPermStaff = staff },
                                    colors = OutlinedButtonColors,
                                    border = BorderStroke(1.dp, AccentNeon.copy(alpha = 0.6f)),
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(Icons.Filled.Tune, contentDescription = null, tint = AccentNeon, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Perms", color = AccentNeon, style = MaterialTheme.typography.labelMedium)
                                }
                                if (role == UserRole.TEACHER) {
                                    OutlinedButton(
                                        onClick = { assigningCourseStaff = staff },
                                        colors = OutlinedButtonColors,
                                        border = BorderStroke(1.dp, AccentPrimary.copy(alpha = 0.7f)),
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Icon(Icons.Filled.MenuBook, contentDescription = null, tint = AccentNeon, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Course", color = TextPrimary, style = MaterialTheme.typography.labelMedium)
                                    }
                                }
                                val nextStatus = if (staff.status == "ACTIVE") "SUSPENDED" else "ACTIVE"
                                OutlinedButton(
                                    onClick = { onToggleStaffStatus(staff, nextStatus) },
                                    colors = OutlinedButtonColors,
                                    border = BorderStroke(1.dp, if (nextStatus == "SUSPENDED") StatusWarning else StatusSuccess),
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(
                                        imageVector = if (nextStatus == "SUSPENDED") Icons.Filled.Block else Icons.Filled.CheckCircle,
                                        contentDescription = null,
                                        tint = if (nextStatus == "SUSPENDED") StatusWarning else StatusSuccess,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        text = if (nextStatus == "SUSPENDED") "Suspend" else "Restore",
                                        color = if (nextStatus == "SUSPENDED") StatusWarning else StatusSuccess,
                                        style = MaterialTheme.typography.labelMedium
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showInviteDialog) {
        InviteStaffDialog(
            courses = state.allCourses,
            onDismiss = { showInviteDialog = false },
            onInvite = { name, email, role, perms, courseIds ->
                onInviteStaff(name, email, role, perms, courseIds) { token ->
                    lastInviteCode = token
                }
                showInviteDialog = false
            }
        )
    }

    editingPermStaff?.let { staff ->
        EditPermissionsDialog(
            staff = staff,
            onDismiss = { editingPermStaff = null },
            onSave = { perms ->
                onUpdatePermissions(staff.id.ifBlank { staff.userId }, perms)
                editingPermStaff = null
            }
        )
    }

    assigningCourseStaff?.let { staff ->
        AssignCourseDialog(
            staff = staff,
            courses = state.allCourses,
            onDismiss = { assigningCourseStaff = null },
            onAssign = { courseId ->
                onAssignCourse(staff.userId.ifBlank { staff.id }, staff.fullName, courseId)
                assigningCourseStaff = null
            }
        )
    }
}

@Composable
private fun InviteStaffDialog(
    courses: List<Course>,
    onDismiss: () -> Unit,
    onInvite: (String, String, UserRole, List<String>, List<String>) -> Unit
) {
    var fullName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var role by remember { mutableStateOf(UserRole.TEACHER) }
    val selectedPerms = remember {
        mutableStateListOf<String>().apply { addAll(AcademyPermissions.defaultTeacherPerms) }
    }
    val selectedCourses = remember { mutableStateListOf<String>() }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = StudioCard,
        title = { Text("Invite Staff Member", color = TextPrimary) },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 420.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = fullName,
                    onValueChange = { fullName = it },
                    label = { Text("Full Name") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = AccentNeon,
                        unfocusedBorderColor = StudioOutline,
                        focusedTextColor = TextPrimary,
                        unfocusedTextColor = TextPrimary
                    ),
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("Email Address") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = AccentNeon,
                        unfocusedBorderColor = StudioOutline,
                        focusedTextColor = TextPrimary,
                        unfocusedTextColor = TextPrimary
                    ),
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(UserRole.TEACHER, UserRole.ADMIN).forEach { r ->
                        FilterChip(
                            selected = role == r,
                            onClick = {
                                role = r
                                selectedPerms.clear()
                                if (r == UserRole.TEACHER) {
                                    selectedPerms.addAll(AcademyPermissions.defaultTeacherPerms)
                                } else {
                                    selectedPerms.addAll(AcademyPermissions.all.map { it.key })
                                }
                            },
                            label = { Text(r.label) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = AccentPrimary,
                                selectedLabelColor = TextPrimary
                            )
                        )
                    }
                }
                Text("Permissions (${selectedPerms.size}/${AcademyPermissions.all.size})", style = MaterialTheme.typography.labelLarge, color = AccentNeon)
                AcademyPermissions.all.forEach { p ->
                    val checked = p.key in selectedPerms
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                        Checkbox(
                            checked = checked,
                            onCheckedChange = { isChecked ->
                                if (isChecked && p.key !in selectedPerms) selectedPerms.add(p.key)
                                else if (!isChecked) selectedPerms.remove(p.key)
                            },
                            colors = CheckboxDefaults.colors(checkedColor = AccentNeon)
                        )
                        Column {
                            Text(p.label, style = MaterialTheme.typography.bodySmall, color = TextPrimary)
                            Text(p.category, style = MaterialTheme.typography.labelSmall, color = TextMuted)
                        }
                    }
                }
                if (role == UserRole.TEACHER && courses.isNotEmpty()) {
                    Text("Initial Assigned Courses", style = MaterialTheme.typography.labelLarge, color = AccentGold)
                    courses.forEach { c ->
                        val checked = c.id in selectedCourses
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                            Checkbox(
                                checked = checked,
                                onCheckedChange = { isChecked ->
                                    if (isChecked && c.id !in selectedCourses) selectedCourses.add(c.id)
                                    else if (!isChecked) selectedCourses.remove(c.id)
                                },
                                colors = CheckboxDefaults.colors(checkedColor = AccentGold)
                            )
                            Text(c.title, style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    onInvite(fullName, email, role, selectedPerms.toList(), selectedCourses.toList())
                }
            ) {
                Icon(Icons.Filled.Add, contentDescription = null, tint = AccentNeon, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("Create Invite", color = AccentNeon, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel", color = TextSecondary) }
        }
    )
}

@Composable
private fun EditPermissionsDialog(
    staff: StaffAccountDoc,
    onDismiss: () -> Unit,
    onSave: (List<String>) -> Unit
) {
    val selected = remember(staff.id) {
        mutableStateListOf<String>().apply { addAll(staff.permissions) }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = StudioCard,
        title = { Text("Permissions · ${staff.fullName}", color = TextPrimary) },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 380.dp)
                    .verticalScroll(rememberScrollState())
            ) {
                AcademyPermissions.all.forEach { p ->
                    val checked = p.key in selected
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                        Checkbox(
                            checked = checked,
                            onCheckedChange = { isChecked ->
                                if (isChecked && p.key !in selected) selected.add(p.key)
                                else if (!isChecked) selected.remove(p.key)
                            },
                            colors = CheckboxDefaults.colors(checkedColor = AccentNeon)
                        )
                        Column {
                            Text(p.label, style = MaterialTheme.typography.bodySmall, color = TextPrimary)
                            Text(p.category, style = MaterialTheme.typography.labelSmall, color = TextMuted)
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(selected.toList()) }) {
                Text("Save", color = AccentNeon, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel", color = TextSecondary) }
        }
    )
}

@Composable
private fun AssignCourseDialog(
    staff: StaffAccountDoc,
    courses: List<Course>,
    onDismiss: () -> Unit,
    onAssign: (String) -> Unit
) {
    var selectedCourseId by remember { mutableStateOf(courses.firstOrNull()?.id ?: "") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = StudioCard,
        title = { Text("Assign Course · ${staff.fullName}", color = TextPrimary) },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 320.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (courses.isEmpty()) {
                    Text("No courses available to assign.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                } else {
                    courses.forEach { c ->
                        FilterChip(
                            selected = selectedCourseId == c.id,
                            onClick = { selectedCourseId = c.id },
                            label = { Text("${c.title} (${c.requiredTier.displayName})", maxLines = 1) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = AccentPrimary,
                                selectedLabelColor = TextPrimary
                            ),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { if (selectedCourseId.isNotBlank()) onAssign(selectedCourseId) }
            ) {
                Text("Assign", color = AccentGold, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel", color = TextSecondary) }
        }
    )
}
