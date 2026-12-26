package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.CommunityMessageDoc
import com.example.ui.components.GlassCard
import com.example.ui.components.GradientActionButton
import com.example.ui.components.SectionHeader
import com.example.ui.components.UserAvatarView
import com.example.ui.theme.AccentGold
import com.example.ui.theme.AccentNeon
import com.example.ui.theme.AccentPrimary
import com.example.ui.theme.StatusError
import com.example.ui.theme.StudioBg
import com.example.ui.theme.StudioBgSecondary
import com.example.ui.theme.StudioCard
import com.example.ui.theme.StudioOutline
import com.example.ui.theme.TextMuted
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary
import com.example.viewmodel.AcademyUiState

private val CHAT_EMOJIS = listOf("🎸", "🔥", "🎵", "👏", "🙌", "⚡", "🎯", "🤘")

@Composable
fun CommunityScreen(
    state: AcademyUiState,
    onBack: () -> Unit,
    onOpenPlans: () -> Unit,
    onSendMessage: (body: String, replyTo: CommunityMessageDoc?, isAnnouncement: Boolean) -> Unit,
    onEditMessage: (messageId: String, newBody: String) -> Unit,
    onDeleteMessage: (messageId: String) -> Unit,
    onTogglePin: (messageId: String, pinned: Boolean) -> Unit,
    onReportMessage: (messageId: String, reason: String) -> Unit,
    modifier: Modifier = Modifier
) {
    BackHandler(onBack = onBack)

    var draft by remember { mutableStateOf("") }
    var replyTarget by remember { mutableStateOf<CommunityMessageDoc?>(null) }
    var editingTarget by remember { mutableStateOf<CommunityMessageDoc?>(null) }
    var postAsAnnouncement by remember { mutableStateOf(false) }
    var reportTarget by remember { mutableStateOf<CommunityMessageDoc?>(null) }
    var deleteTarget by remember { mutableStateOf<CommunityMessageDoc?>(null) }

    val pinnedAnnouncements = remember(state.communityMessages) {
        state.communityMessages.filter { it.isPinned }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(StudioBg)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack, modifier = Modifier.testTag("community_back_button")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = TextPrimary)
            }
            SectionHeader(
                eyebrow = "NOBEL · SUPREME · ADMIN",
                title = "GUITARVERSE COMMUNITY",
                modifier = Modifier.weight(1f)
            )
        }

        if (!state.hasCommunityAccess) {
            Box(
                modifier = Modifier.fillMaxSize().padding(24.dp),
                contentAlignment = Alignment.Center
            ) {
                GlassCard(
                    modifier = Modifier.fillMaxWidth(),
                    borderBrush = Brush.linearGradient(listOf(AccentGold, AccentNeon))
                ) {
                    Icon(Icons.Filled.Lock, contentDescription = null, tint = AccentGold, modifier = Modifier.size(40.dp))
                    Spacer(Modifier.height(10.dp))
                    Text("Exclusive Member Lounge", style = MaterialTheme.typography.titleLarge, color = TextPrimary)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = if (!state.isSignedIn) {
                            "Sign in with Google to verify your membership entitlement. GUITARVERSE COMMUNITY is enforced server-side for active NOBEL, SUPREME, and verified ADMIN accounts."
                        } else {
                            "Your account does not currently have a verified NOBEL or SUPREME entitlement in Firestore. BASIC and STANDARD plans cannot read or post in the community lounge."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary
                    )
                    Spacer(Modifier.height(14.dp))
                    GradientActionButton(
                        text = "VIEW MEMBERSHIP PLANS",
                        onClick = onOpenPlans,
                        modifier = Modifier.fillMaxWidth(),
                        testTag = "community_upgrade_button"
                    )
                }
            }
            return@Column
        }

        // Pinned Announcements bar
        if (pinnedAnnouncements.isNotEmpty()) {
            Surface(
                color = AccentGold.copy(alpha = 0.14f),
                border = BorderStroke(1.dp, AccentGold.copy(alpha = 0.6f)),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Filled.Campaign, contentDescription = null, tint = AccentGold, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = pinnedAnnouncements.last().body,
                        style = MaterialTheme.typography.bodySmall,
                        color = AccentGold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        // Messages feed
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (state.communityMessages.isEmpty()) {
                item {
                    GlassCard(modifier = Modifier.fillMaxWidth()) {
                        Text("Lounge Ready", style = MaterialTheme.typography.titleMedium, color = AccentNeon)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "No real messages yet. Be the first verified member to start a guitar conversation.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondary
                        )
                    }
                }
            }
            items(state.communityMessages, key = { it.id }) { msg ->
                CommunityMessageCard(
                    msg = msg,
                    isOwn = msg.senderId == state.userId,
                    isAdmin = state.isVerifiedAdmin,
                    onReply = { replyTarget = msg; editingTarget = null },
                    onEdit = { editingTarget = msg; replyTarget = null; draft = msg.body },
                    onDelete = { deleteTarget = msg },
                    onTogglePin = { onTogglePin(msg.id, !msg.isPinned) },
                    onReport = { reportTarget = msg }
                )
            }
        }

        // Composer area
        Surface(color = StudioBgSecondary, tonalElevation = 4.dp, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                if (replyTarget != null) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(bottom = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            "Replying to ${replyTarget?.senderName}: ${replyTarget?.body?.take(48)}",
                            style = MaterialTheme.typography.labelSmall,
                            color = AccentNeon,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(onClick = { replyTarget = null }) {
                            Icon(Icons.Filled.Close, contentDescription = "Cancel reply", tint = TextSecondary, modifier = Modifier.size(18.dp))
                        }
                    }
                }
                if (editingTarget != null) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(bottom = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("Editing message", style = MaterialTheme.typography.labelSmall, color = AccentGold)
                        IconButton(onClick = { editingTarget = null; draft = "" }) {
                            Icon(Icons.Filled.Close, contentDescription = "Cancel edit", tint = TextSecondary, modifier = Modifier.size(18.dp))
                        }
                    }
                }

                // Quick emoji bar
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    CHAT_EMOJIS.forEach { em ->
                        FilterChip(
                            selected = false,
                            onClick = { draft += em },
                            label = { Text(em) },
                            colors = FilterChipDefaults.filterChipColors(containerColor = StudioCard)
                        )
                    }
                }

                if (state.isVerifiedAdmin && editingTarget == null) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Switch(
                            checked = postAsAnnouncement,
                            onCheckedChange = { postAsAnnouncement = it },
                            colors = SwitchDefaults.colors(checkedTrackColor = AccentGold)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text("Post as Pinned Announcement", style = MaterialTheme.typography.labelSmall, color = AccentGold)
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { draft = it.take(2000) },
                        placeholder = { Text("Share a riff tip or question…", color = TextMuted) },
                        maxLines = 3,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = AccentNeon,
                            unfocusedBorderColor = StudioOutline,
                            focusedTextColor = TextPrimary,
                            unfocusedTextColor = TextPrimary
                        ),
                        modifier = Modifier.weight(1f).testTag("community_message_input")
                    )
                    Spacer(Modifier.width(6.dp))
                    IconButton(
                        onClick = {
                            val text = draft.trim()
                            if (text.isNotEmpty()) {
                                val ed = editingTarget
                                if (ed != null) {
                                    onEditMessage(ed.id, text)
                                    editingTarget = null
                                } else {
                                    onSendMessage(text, replyTarget, postAsAnnouncement && state.isVerifiedAdmin)
                                    replyTarget = null
                                    postAsAnnouncement = false
                                }
                                draft = ""
                            }
                        },
                        modifier = Modifier.testTag("community_send_button")
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send", tint = AccentNeon)
                    }
                }
            }
        }
    }

    reportTarget?.let { target ->
        var reason by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { reportTarget = null },
            containerColor = StudioCard,
            title = { Text("Report Message", color = TextPrimary) },
            text = {
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it.take(500) },
                    label = { Text("Reason (min 3 chars)") },
                    minLines = 2
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    if (reason.trim().length >= 3) {
                        onReportMessage(target.id, reason.trim())
                        reportTarget = null
                    }
                }) { Text("Submit Report", color = StatusError, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = { reportTarget = null }) { Text("Cancel", color = TextSecondary) }
            }
        )
    }

    deleteTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            containerColor = StudioCard,
            title = { Text("Delete Message?", color = TextPrimary) },
            text = { Text("This permanently removes the message from Firestore.", color = TextSecondary) },
            confirmButton = {
                TextButton(onClick = {
                    onDeleteMessage(target.id)
                    deleteTarget = null
                }) { Text("Delete", color = StatusError, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(onClick = { deleteTarget = null }) { Text("Cancel", color = TextSecondary) }
            }
        )
    }
}

@Composable
private fun CommunityMessageCard(
    msg: CommunityMessageDoc,
    isOwn: Boolean,
    isAdmin: Boolean,
    onReply: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onTogglePin: () -> Unit,
    onReport: () -> Unit
) {
    val badgeColor: Color = when (msg.senderBadge) {
        "ADMIN" -> AccentGold
        "SUPREME" -> Color(0xFFF5C542)
        else -> AccentNeon
    }

    GlassCard(
        modifier = Modifier.fillMaxWidth(),
        borderBrush = Brush.linearGradient(
            if (msg.isAnnouncement || msg.isPinned) listOf(AccentGold, AccentNeon)
            else if (isOwn) listOf(AccentNeon, AccentPrimary)
            else listOf(StudioOutline, StudioOutline)
        ),
        contentPadding = PaddingValues(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            UserAvatarView(
                avatarType = "PRESET",
                avatarPresetId = msg.senderAvatarPresetId.ifBlank { "default_pick" },
                photoDataBase64 = "",
                size = 36.dp,
                borderColor = badgeColor
            )
            Spacer(Modifier.width(8.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(msg.senderName, style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                    Surface(
                        color = badgeColor.copy(alpha = 0.18f),
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(1.dp, badgeColor)
                    ) {
                        Text(
                            msg.senderBadge,
                            style = MaterialTheme.typography.labelSmall,
                            color = badgeColor,
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp)
                        )
                    }
                    if (msg.isPinned) {
                        Icon(Icons.Filled.PushPin, contentDescription = "Pinned", tint = AccentGold, modifier = Modifier.size(14.dp))
                    }
                }
                Text(
                    text = (msg.createdAt?.toDate()?.toString()?.take(16) ?: "Sending…") + if (msg.edited) " · edited" else "",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextMuted
                )
            }
        }

        if (msg.replyToId.isNotBlank()) {
            Spacer(Modifier.height(6.dp))
            Surface(
                color = StudioBg,
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = "↳ ${msg.replyToSender}: ${msg.replyToSnippet}",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }
        }

        Spacer(Modifier.height(6.dp))
        Text(msg.body, style = MaterialTheme.typography.bodyMedium, color = TextPrimary)

        Spacer(Modifier.height(4.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            IconButton(onClick = onReply) {
                Icon(Icons.AutoMirrored.Filled.Reply, contentDescription = "Reply", tint = TextSecondary, modifier = Modifier.size(18.dp))
            }
            if (isOwn) {
                IconButton(onClick = onEdit) {
                    Icon(Icons.Filled.Edit, contentDescription = "Edit", tint = TextSecondary, modifier = Modifier.size(18.dp))
                }
            }
            if (isOwn || isAdmin) {
                IconButton(onClick = onDelete) {
                    Icon(Icons.Filled.Delete, contentDescription = "Delete", tint = StatusError.copy(alpha = 0.8f), modifier = Modifier.size(18.dp))
                }
            }
            if (isAdmin) {
                IconButton(onClick = onTogglePin) {
                    Icon(
                        Icons.Filled.PushPin,
                        contentDescription = if (msg.isPinned) "Unpin" else "Pin",
                        tint = if (msg.isPinned) AccentGold else TextSecondary,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
            if (!isOwn) {
                IconButton(onClick = onReport) {
                    Icon(Icons.Filled.Flag, contentDescription = "Report", tint = TextMuted, modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}
