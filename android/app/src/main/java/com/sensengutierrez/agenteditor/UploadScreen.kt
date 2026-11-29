package com.sensengutierrez.agenteditor

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.work.WorkInfo
import androidx.work.WorkManager
import coil.compose.AsyncImage
import org.json.JSONObject

private fun isImage(ctx: android.content.Context, uri: Uri) =
    ctx.contentResolver.getType(uri)?.startsWith("image/") == true

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun UploadScreen(server: String, preselected: List<Uri>, onConsumed: () -> Unit, onOpenJob: (String) -> Unit) {
    val ctx = LocalContext.current
    val picked = remember { mutableStateListOf<Uri>() }
    var videoAspect by remember { mutableStateOf("9:16") }
    var photoAspect by remember { mutableStateOf("4:5") }
    var fit by remember { mutableStateOf("blur") }
    var removeSilence by remember { mutableStateOf(true) }
    var captions by remember { mutableStateOf(true) }
    var music by remember { mutableStateOf("") }
    var tracks by remember { mutableStateOf<List<String>>(emptyList()) }
    var combine by remember { mutableStateOf(false) }

    LaunchedEffect(preselected) {
        if (preselected.isNotEmpty()) {
            preselected.filter { it !in picked }.forEach { picked.add(it) }
            onConsumed()
        }
    }
    LaunchedEffect(server) { tracks = runCatching { Api.music(server) }.getOrDefault(emptyList()) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(50)) { uris ->
        uris.filter { it !in picked }.forEach { picked.add(it) }
    }
    val pick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)) }

    val works by remember { WorkManager.getInstance(ctx).getWorkInfosByTagFlow(UploadWorker.TAG) }.collectAsState(initial = emptyList())
    val together = combine && picked.size >= 2
    val hasVideo = picked.any { !isImage(ctx, it) }
    val hasPhoto = picked.any { isImage(ctx, it) } && !together

    LazyColumn(
        Modifier.fillMaxWidth().background(Bg),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            if (picked.isEmpty()) {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Panel)
                        .border(2.dp, Line, RoundedCornerShape(20.dp)).clickable { pick() }.padding(vertical = 40.dp, horizontal = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text("＋", color = Pink, fontSize = 44.sp)
                    Text("Pumili ng videos o photos", fontWeight = FontWeight.Bold)
                    Text("Pwede madami sabay (hanggang 50)", color = Muted, fontSize = 13.sp)
                }
            } else {
                Column {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        picked.forEach { uri ->
                            Box(Modifier.size(100.dp).clip(RoundedCornerShape(12.dp)).background(Color.Black)) {
                                AsyncImage(model = uri, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
                                Box(
                                    Modifier.align(Alignment.TopEnd).padding(4.dp).size(26.dp).clip(CircleShape)
                                        .background(Color.Black.copy(alpha = 0.65f)).clickable { picked.remove(uri) },
                                    contentAlignment = Alignment.Center,
                                ) { Text("×", color = Color.White) }
                                if (!isImage(ctx, uri)) Text("▶", color = Color.White, modifier = Modifier.align(Alignment.BottomStart).padding(6.dp))
                            }
                        }
                        Box(
                            Modifier.size(100.dp).clip(RoundedCornerShape(12.dp)).background(Panel).clickable { pick() },
                            contentAlignment = Alignment.Center,
                        ) { Text("＋", color = Pink, fontSize = 32.sp) }
                    }
                    Text("${picked.size} file", color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp))
                }
            }
        }

        if (picked.size >= 2) {
            item {
                Card {
                    Choice(listOf("each" to "Isa-isang i-edit", "one" to "🎞️ Pagsamahin sa isang video"), if (together) "one" else "each") {
                        combine = it == "one"
                    }
                    Text(
                        if (together) "Gagawing isang video ang ${picked.size} files, sunod-sunod ayon sa pagkakapili. " +
                            "Ang photos ay 3 segundo bawat isa na may slow zoom, may fade sa pagitan."
                        else "Bawat file ay may sariling edit.",
                        color = Muted, fontSize = 13.sp,
                    )
                }
            }
        }

        if (picked.isNotEmpty()) {
            item {
                Card {
                    if (hasVideo || together) {
                        Label(if (together) "Size ng video" else "Video size")
                        Choice(listOf("9:16" to "9:16 TikTok", "4:5" to "4:5 IG", "1:1" to "1:1"), videoAspect) { videoAspect = it }
                    }
                    if (hasPhoto) {
                        Label("Photo size")
                        Choice(listOf("9:16" to "9:16 TikTok", "4:5" to "4:5 IG", "1:1" to "1:1"), photoAspect) { photoAspect = it }
                    }
                    Choice(listOf("blur" to "Blur background", "crop" to "Crop to fill"), fit) { fit = it }
                    if (hasVideo && !together) {
                        Toggle("✂️ Tanggalin ang dead air", removeSilence) { removeSilence = it }
                        Toggle("💬 Lagyan ng subtitles", captions) { captions = it }
                    }
                    if (hasVideo || together) {
                        if (tracks.isNotEmpty()) {
                            Label("🎵 Background music")
                            Choice(listOf("" to "Wala") + tracks.map { it to it.substringBeforeLast('.') }, music) { music = it }
                        }
                    }
                }
            }
            item {
                Button(
                    onClick = {
                        if (together) {
                            val opts = JSONObject().put("aspect", videoAspect).put("fit", fit)
                                .put("removeSilence", false).put("captions", false).put("music", music)
                            MontageWorker.enqueue(ctx, picked.toList(), opts)
                        } else picked.forEach { uri ->
                            val opts = JSONObject()
                                .put("aspect", if (isImage(ctx, uri)) photoAspect else videoAspect)
                                .put("fit", fit).put("removeSilence", removeSilence).put("captions", captions).put("music", music)
                            UploadWorker.enqueue(ctx, uri, opts)
                        }
                        picked.clear()
                    },
                    modifier = Modifier.fillMaxWidth().height(54.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Pink),
                ) {
                    Text(
                        if (together) "Gawing isang video (${picked.size})" else "Ipa-edit sa mga agents (${picked.size})",
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }

        if (works.isNotEmpty()) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Uploads", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    TextButton(onClick = { WorkManager.getInstance(ctx).pruneWork() }) { Text("Linisin", color = Cyan) }
                }
            }
            items(works.sortedBy { it.state.isFinished }, key = { it.id.toString() }) { w -> UploadRow(w, onOpenJob) }
        }
    }
}

@Composable
private fun UploadRow(w: WorkInfo, onOpenJob: (String) -> Unit) {
    val ctx = LocalContext.current
    val name = w.tags.firstOrNull { it.startsWith("name:") }?.removePrefix("name:") ?: "file"
    val uri = w.tags.firstOrNull { it.startsWith("uri:") }?.removePrefix("uri:")
    val progress = w.progress.getFloat(UploadWorker.KEY_PROGRESS, 0f)
    val jobId = w.outputData.getString(UploadWorker.KEY_JOB)
    val isMontage = MontageWorker.TAG in w.tags
    val partOfMontage = !isMontage && w.tags.any { it.startsWith("group:") }
    val failed = w.outputData.getString(UploadWorker.KEY_ERROR) ?: if (isMontage) "may file na hindi na-upload" else ""
    val (label, color) = when {
        partOfMontage && w.state == WorkInfo.State.SUCCEEDED -> "Na-upload ✓ hinihintay ang iba" to Green
        isMontage && w.state == WorkInfo.State.BLOCKED -> "Hinihintay ma-upload lahat" to Muted
        isMontage && w.state == WorkInfo.State.RUNNING -> "Pinagsasama..." to Cyan
        isMontage && w.state == WorkInfo.State.SUCCEEDED -> "Pinagsasama na sa isang video ✓" to Green
        w.state == WorkInfo.State.ENQUEUED -> (if (w.runAttemptCount > 0) "Mahina signal, uulitin..." else "Nakapila") to Muted
        w.state == WorkInfo.State.RUNNING -> "Ina-upload ${(progress * 100).toInt()}%" to Cyan
        w.state == WorkInfo.State.SUCCEEDED -> "Na-upload ✓ ine-edit na" to Green
        w.state == WorkInfo.State.FAILED -> "Hindi na-upload: $failed" to Red
        w.state == WorkInfo.State.CANCELLED -> "Kinansela" to Muted
        else -> "Nakapila" to Muted
    }
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Panel).padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(46.dp).clip(RoundedCornerShape(10.dp)).background(Color.Black)) {
            if (uri != null) AsyncImage(model = Uri.parse(uri), contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
        }
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(name, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(label, fontSize = 11.sp, color = color, maxLines = 2)
            if (!w.state.isFinished) {
                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier.fillMaxWidth().padding(top = 4.dp).height(5.dp).clip(RoundedCornerShape(5.dp)),
                    color = Pink,
                    trackColor = Line,
                )
            }
        }
        when {
            jobId != null -> TextButton(onClick = { onOpenJob(jobId) }) { Text("Tingnan", color = Cyan) }
            isMontage && (w.state == WorkInfo.State.FAILED || w.state == WorkInfo.State.CANCELLED) -> TextButton(onClick = {
                val group = w.tags.firstOrNull { it.startsWith("group:") }?.removePrefix("group:")
                val uris = w.tags.firstOrNull { it.startsWith("uris:") }?.removePrefix("uris:")?.let { org.json.JSONArray(it) }
                val opts = w.tags.firstOrNull { it.startsWith("opts:") }?.removePrefix("opts:") ?: "{}"
                if (group != null && uris != null) {
                    MontageWorker.enqueue(ctx, (0 until uris.length()).map { Uri.parse(uris.getString(it)) }, JSONObject(opts), group)
                }
            }) { Text("Ulitin", color = Cyan) }
            partOfMontage && w.state.isFinished -> {}
            w.state == WorkInfo.State.FAILED && uri != null -> TextButton(onClick = {
                val opts = w.tags.firstOrNull { it.startsWith("opts:") }?.removePrefix("opts:") ?: "{}"
                UploadWorker.enqueue(ctx, Uri.parse(uri), JSONObject(opts))
            }) { Text("Ulitin", color = Cyan) }
            !w.state.isFinished -> TextButton(onClick = { WorkManager.getInstance(ctx).cancelWorkById(w.id) }) { Text("×", color = Muted) }
        }
    }
}

@Composable
fun Card(content: @Composable () -> Unit) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Panel).border(1.dp, Line, RoundedCornerShape(16.dp)).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) { content() }
}

@Composable
fun Label(text: String) = Text(text, fontWeight = FontWeight.Bold, fontSize = 15.sp)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Choice(options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        options.forEach { (value, label) ->
            FilterChip(
                selected = selected == value,
                onClick = { onSelect(value) },
                label = { Text(label) },
                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = Pink, selectedLabelColor = Color.White),
            )
        }
    }
}

@Composable
fun Toggle(label: String, value: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().clickable { onChange(!value) }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f))
        Switch(checked = value, onCheckedChange = onChange, colors = SwitchDefaults.colors(checkedTrackColor = Pink))
    }
}

