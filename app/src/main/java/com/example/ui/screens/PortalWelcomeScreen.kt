package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.example.data.UserRole
import com.example.ui.components.GlassCard
import com.example.ui.components.GradientActionButton
import com.example.ui.components.OutlinedButtonColors
import com.example.ui.components.SectionHeader
import com.example.ui.theme.AccentGold
import com.example.ui.theme.AccentNeon
import com.example.ui.theme.AccentPrimary
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.StudioBg
import com.example.ui.theme.StudioOutline
import com.example.ui.theme.TextMuted
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary
import com.example.viewmodel.AcademyUiState

@Composable
fun PortalWelcomeScreen(
    state: AcademyUiState,
    authLoading: Boolean,
    onBack: () -> Unit,
    onGoogleSignIn: () -> Unit,
    onOpenAdminConsole: () -> Unit,
    onOpenTeacherDashboard: () -> Unit,
    onOpenStaffManagement: () -> Unit,
    onOpenStudentHub: () -> Unit,
    onOpenPlans: () -> Unit,
    modifier: Modifier = Modifier
) {
    BackHandler(onBack = onBack)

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
                modifier = Modifier.testTag("portal_welcome_back_button")
            ) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = TextPrimary)
            }
            SectionHeader(
                eyebrow = "Role-Verified Gateway",
                title = "Academy Portals",
                modifier = Modifier.weight(1f)
            )
        }

        LazyColumn(
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            item {
                Text(
                    text = "WELCOME TO GUITARVERSE ACADEMY",
                    style = MaterialTheme.typography.headlineSmall,
                    color = TextPrimary
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "Choose your portal. Staff access is verified server-side via Google Sign-In and Firestore security rules—no hardcoded passwords are used.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary
                )
            }

            // Current verified role status banner
            item {
                GlassCard(
                    modifier = Modifier.fillMaxWidth(),
                    borderBrush = Brush.linearGradient(
                        if (state.isSignedIn) listOf(StatusSuccess, AccentNeon) else listOf(StudioOutline, AccentPrimary)
                    ),
                    contentPadding = PaddingValues(14.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            Icon(
                                imageVector = if (state.isSignedIn) Icons.Filled.VerifiedUser else Icons.Filled.Security,
                                contentDescription = null,
                                tint = if (state.isSignedIn) StatusSuccess else AccentGold,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text(
                                    text = if (state.isSignedIn) "Signed in: ${state.userDisplayName}" else "Guest Session",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = TextPrimary
                                )
                                Text(
                                    text = if (state.isSignedIn) "Verified Role: ${state.userRole.label}" else "Sign in with Google to verify your role",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (state.isSignedIn) StatusSuccess else TextSecondary
                                )
                            }
                        }
                        Surface(
                            color = roleAccentColor(state.userRole).copy(alpha = 0.16f),
                            shape = RoundedCornerShape(50),
                            border = BorderStroke(1.dp, roleAccentColor(state.userRole))
                        ) {
                            Text(
                                text = state.userRole.name,
                                style = MaterialTheme.typography.labelSmall,
                                color = roleAccentColor(state.userRole),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                            )
                        }
                    }
                    if (!state.isSignedIn) {
                        Spacer(Modifier.height(10.dp))
                        if (authLoading) {
                            Box(
                                modifier = Modifier.fillMaxWidth().height(48.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                CircularProgressIndicator(color = AccentNeon, strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
                            }
                        } else {
                            GradientActionButton(
                                text = "SIGN IN WITH GOOGLE",
                                onClick = onGoogleSignIn,
                                modifier = Modifier.fillMaxWidth(),
                                testTag = "portal_google_sign_in_button"
                            )
                        }
                    }
                }
            }

            // ADMIN & TEACHER PORTAL Card
            item {
                GlassCard(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("portal_admin_card"),
                    borderBrush = Brush.linearGradient(listOf(AccentGold, AccentPrimary)),
                    contentPadding = PaddingValues(18.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(48.dp)
                                .background(AccentGold.copy(alpha = 0.16f), RoundedCornerShape(14.dp))
                                .border(1.dp, AccentGold.copy(alpha = 0.7f), RoundedCornerShape(14.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Filled.AdminPanelSettings, contentDescription = "Admin Portal", tint = AccentGold, modifier = Modifier.size(26.dp))
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text("ADMIN PORTAL", style = MaterialTheme.typography.titleLarge, color = TextPrimary)
                            Text("Super Admin, Admins & Teachers", style = MaterialTheme.typography.labelSmall, color = AccentGold)
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = "Manage courses, approve teacher video drafts, schedule live classes, moderate GUITARVERSE COMMUNITY, manage coupons, and invite staff with granular permissions.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary
                    )
                    Spacer(Modifier.height(14.dp))
                    GradientActionButton(
                        text = if (state.isVerifiedAdmin) "OPEN ADMIN CONSOLE" else "PREVIEW ADMIN CONSOLE",
                        onClick = onOpenAdminConsole,
                        modifier = Modifier.fillMaxWidth(),
                        testTag = "portal_open_admin_button"
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = onOpenTeacherDashboard,
                            colors = OutlinedButtonColors,
                            border = BorderStroke(1.dp, AccentNeon.copy(alpha = 0.7f)),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("portal_open_teacher_button")
                        ) {
                            Text("Teacher Deck", color = AccentNeon, style = MaterialTheme.typography.labelLarge, maxLines = 1)
                        }
                        if (state.isSuperAdmin) {
                            OutlinedButton(
                                onClick = onOpenStaffManagement,
                                colors = OutlinedButtonColors,
                                border = BorderStroke(1.dp, AccentGold.copy(alpha = 0.8f)),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("portal_open_staff_button")
                            ) {
                                Text("Staff Mgmt", color = AccentGold, style = MaterialTheme.typography.labelLarge, maxLines = 1)
                            }
                        }
                    }
                }
            }

            // STUDENT PORTAL Card
            item {
                GlassCard(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("portal_student_card"),
                    borderBrush = Brush.linearGradient(listOf(AccentNeon, AccentPrimary)),
                    contentPadding = PaddingValues(18.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(48.dp)
                                .background(AccentNeon.copy(alpha = 0.16f), RoundedCornerShape(14.dp))
                                .border(1.dp, AccentNeon.copy(alpha = 0.7f), RoundedCornerShape(14.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Filled.School, contentDescription = "Student Portal", tint = AccentNeon, modifier = Modifier.size(26.dp))
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text("STUDENT PORTAL", style = MaterialTheme.typography.titleLarge, color = TextPrimary)
                            Text("Lessons, Practice Studio & Memberships", style = MaterialTheme.typography.labelSmall, color = AccentNeon)
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = "Access acoustic & electric courses, track practice progress with the metronome studio, customize your avatar profile, book live classes, and join the exclusive community.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary
                    )
                    Spacer(Modifier.height(14.dp))
                    GradientActionButton(
                        text = "OPEN STUDENT HUB",
                        onClick = onOpenStudentHub,
                        modifier = Modifier.fillMaxWidth(),
                        testTag = "portal_open_student_button"
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = onOpenPlans,
                        colors = OutlinedButtonColors,
                        border = BorderStroke(1.dp, StudioOutline),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("portal_open_plans_button")
                    ) {
                        Text("View Membership Plans (BASIC ₹599 – SUPREME ₹9,999)", color = TextPrimary, style = MaterialTheme.typography.labelMedium, maxLines = 1)
                    }
                }
            }

            item {
                Text(
                    text = "Security Note: Switching UI screens never grants backend privileges. All Firestore reads/writes for staff, approvals, and students are strictly enforced by server-side security rules.",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextMuted,
                    modifier = Modifier.padding(top = 4.dp, bottom = 12.dp)
                )
            }
        }
    }
}

internal fun roleAccentColor(role: UserRole): Color = when (role) {
    UserRole.SUPER_ADMIN -> AccentGold
    UserRole.ADMIN -> AccentNeon
    UserRole.TEACHER -> StatusSuccess
    UserRole.STUDENT -> AccentPrimary
}
