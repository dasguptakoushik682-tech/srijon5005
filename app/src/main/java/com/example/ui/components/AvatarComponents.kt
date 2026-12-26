package com.example.ui.components

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.PresetAvatarOption
import com.example.data.PresetAvatars
import com.example.ui.theme.AccentGold
import com.example.ui.theme.AccentNeon
import com.example.ui.theme.StudioBg
import com.example.ui.theme.StudioCard
import com.example.ui.theme.StudioOutline
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary
import java.io.ByteArrayOutputStream
import kotlin.math.min

fun decodeBase64Avatar(base64: String): Bitmap? {
    if (base64.isBlank()) return null
    return try {
        val bytes = Base64.decode(base64, Base64.DEFAULT)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
    } catch (_: Exception) {
        null
    }
}

fun loadBitmapFromUri(context: android.content.Context, uri: Uri): Bitmap? {
    return try {
        context.contentResolver.openInputStream(uri)?.use { stream ->
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeStream(stream, null, bounds)
            val maxDim = maxOf(bounds.outWidth, bounds.outHeight)
            var sample = 1
            while (maxDim / sample > 1024) sample *= 2

            context.contentResolver.openInputStream(uri)?.use { stream2 ->
                val opts = BitmapFactory.Options().apply { inSampleSize = sample }
                BitmapFactory.decodeStream(stream2, null, opts)
            }
        }
    } catch (_: Exception) {
        null
    }
}

fun cropAndEncodeAvatar(
    source: Bitmap,
    zoom: Float,
    offsetXFraction: Float,
    offsetYFraction: Float
): String {
    val size = 256
    val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = AndroidCanvas(out)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)

    val baseSide = min(source.width, source.height).toFloat()
    val cropSide = (baseSide / zoom.coerceIn(1f, 3f)).coerceAtLeast(16f)
    val maxShiftX = ((source.width - cropSide) / 2f).coerceAtLeast(0f)
    val maxShiftY = ((source.height - cropSide) / 2f).coerceAtLeast(0f)

    val centerX = (source.width / 2f) - (offsetXFraction.coerceIn(-1f, 1f) * maxShiftX)
    val centerY = (source.height / 2f) - (offsetYFraction.coerceIn(-1f, 1f) * maxShiftY)

    val left = (centerX - cropSide / 2f).toInt().coerceIn(0, (source.width - 1).coerceAtLeast(0))
    val top = (centerY - cropSide / 2f).toInt().coerceIn(0, (source.height - 1).coerceAtLeast(0))
    val right = (left + cropSide.toInt()).coerceAtMost(source.width)
    val bottom = (top + cropSide.toInt()).coerceAtMost(source.height)

    canvas.drawBitmap(source, Rect(left, top, right, bottom), Rect(0, 0, size, size), paint)
    val baos = ByteArrayOutputStream()
    out.compress(Bitmap.CompressFormat.JPEG, 78, baos)
    return Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
}

@Composable
fun UserAvatarView(
    avatarType: String,
    avatarPresetId: String,
    photoDataBase64: String,
    size: Dp = 52.dp,
    borderColor: Color = AccentNeon,
    modifier: Modifier = Modifier
) {
    val uploadedBitmap = remember(avatarType, photoDataBase64) {
        if (avatarType == "UPLOAD") decodeBase64Avatar(photoDataBase64) else null
    }
    val preset = remember(avatarPresetId) { PresetAvatars.byId(avatarPresetId) }

    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .border(2.dp, borderColor, CircleShape)
            .background(
                Brush.linearGradient(
                    listOf(Color(preset.primaryHex), Color(preset.secondaryHex))
                )
            ),
        contentAlignment = Alignment.Center
    ) {
        if (uploadedBitmap != null) {
            Image(
                bitmap = uploadedBitmap.asImageBitmap(),
                contentDescription = "Uploaded profile photo",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Text(
                text = preset.glyph,
                fontSize = (size.value * 0.44f).sp,
                color = Color.White,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
fun PresetAvatarGrid(
    selectedId: String,
    onSelect: (PresetAvatarOption) -> Unit,
    modifier: Modifier = Modifier
) {
    LazyVerticalGrid(
        columns = GridCells.Fixed(4),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = modifier.height(276.dp)
    ) {
        items(PresetAvatars.all, key = { it.id }) { av ->
            val selected = av.id == selectedId
            Column(
                modifier = Modifier
                    .clip(RoundedCornerShape(14.dp))
                    .background(if (selected) AccentNeon.copy(alpha = 0.22f) else StudioBg)
                    .border(
                        width = if (selected) 2.dp else 1.dp,
                        color = if (selected) AccentNeon else StudioOutline,
                        shape = RoundedCornerShape(14.dp)
                    )
                    .clickable { onSelect(av) }
                    .then(Modifier)
                    .let { m -> m },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Spacer(Modifier.height(6.dp))
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(
                            Brush.linearGradient(listOf(Color(av.primaryHex), Color(av.secondaryHex)))
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Text(av.glyph, fontSize = 18.sp, color = Color.White)
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    text = av.label,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (selected) AccentGold else TextSecondary,
                    maxLines = 1,
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(6.dp))
            }
        }
    }
}

@Composable
fun PhotoCropDialog(
    bitmap: Bitmap,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit
) {
    var zoom by remember { mutableFloatStateOf(1.2f) }
    var offsetX by remember { mutableFloatStateOf(0f) }
    var offsetY by remember { mutableFloatStateOf(0f) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = StudioCard,
        title = { Text("Crop & Zoom Photo", color = TextPrimary) },
        text = {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    "Drag inside the circle to reposition. Adjust zoom below.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(12.dp))
                Box(
                    modifier = Modifier
                        .size(210.dp)
                        .clip(CircleShape)
                        .border(3.dp, AccentNeon, CircleShape)
                        .background(StudioBg)
                        .pointerInput(Unit) {
                            detectDragGestures { change, drag ->
                                change.consume()
                                offsetX = (offsetX + drag.x / 100f).coerceIn(-1f, 1f)
                                offsetY = (offsetY + drag.y / 100f).coerceIn(-1f, 1f)
                            }
                        },
                    contentAlignment = Alignment.Center
                ) {
                    Image(
                        bitmap = bitmap.asImageBitmap(),
                        contentDescription = "Crop preview",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxSize()
                            .graphicsLayer(
                                scaleX = zoom,
                                scaleY = zoom,
                                translationX = offsetX * 60f,
                                translationY = offsetY * 60f
                            )
                    )
                }
                Spacer(Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Zoom", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    Text("${"%.1f".format(zoom)}x", style = MaterialTheme.typography.labelSmall, color = AccentGold)
                }
                Slider(
                    value = zoom,
                    onValueChange = { zoom = it },
                    valueRange = 1f..3f,
                    colors = SliderDefaults.colors(thumbColor = AccentNeon, activeTrackColor = AccentNeon)
                )
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val b64 = cropAndEncodeAvatar(bitmap, zoom, offsetX, offsetY)
                onSave(b64)
            }) {
                Text("Save Photo", color = AccentNeon, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel", color = TextSecondary)
            }
        }
    )
}
