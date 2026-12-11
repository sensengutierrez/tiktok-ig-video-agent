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
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.draw.rotate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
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
    var musicVolume by remember { mutableStateOf(60) }
    var musicStart by remember { mutableStateOf(0) }
    var ducking by remember { mutableStateOf(true) }
    var songLength by remember { mutableStateOf(240) }
    var tracks by remember { mutableStateOf<List<String>>(emptyList()) }
    var combine by remember { mutableStateOf(false) }
    var muteOriginal by remember { mutableStateOf(false) }
    var transition by remember { mutableStateOf("mix") }
    val turns = remember { mutableStateMapOf<Uri, Int>() }

    LaunchedEffect(preselected) {
        if (preselected.isNotEmpty()) {
            preselected.filter { it !in picked }.forEach { picked.add(it) }
            onConsumed()
        }
    }
    LaunchedEffect(server) { tracks = runCatching { Api.music(server) }.getOrDefault(emptyList()) }
    // Song length, so the start slider only covers the song.
    LaunchedEffect(music) {
        if (music.isNotEmpty()) {
            songLength = runCatching { Api.musicLength(server, music).toInt() }.getOrDefault(0).takeIf { it > 0 } ?: 240
        }
    }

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
                        picked.forEachIndexed { index, uri ->
                            Box(Modifier.size(100.dp).clip(RoundedCornerShape(12.dp)).background(Color.Black)) {
                                AsyncImage(
                                    model = uri, contentDescription = null, contentScale = ContentScale.Crop,
                                    modifier = Modifier.matchParentSize().rotate((turns[uri] ?: 0).toFloat()),
                                )
                                Box(
                                    Modifier.align(Alignment.TopStart).padding(4.dp).size(26.dp).clip(CircleShape)
                                        .background(if ((turns[uri] ?: 0) != 0) Pink else Color.Black.copy(alpha = 0.65f))
                                        .clickable { turns[uri] = ((turns[uri] ?: 0) + 90) % 360 },
                                    contentAlignment = Alignment.Center,
                                ) { Text("⟳", color = Color.White) }
                                if (together) {
                                    Text(
                                        "${index + 1}", color = Color.White, fontSize = 12.sp,
                                        modifier = Modifier.align(Alignment.BottomEnd).padding(4.dp).clip(CircleShape).background(Pink)
                                            .padding(horizontal = 7.dp, vertical = 1.dp),
                                    )
                                }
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
                    Text(
                        "${picked.size} file · Kusang inaayos ang ikot ng photos. Kung patagilid pa rin, i-tap ang ⟳.",
                        color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp),
                    )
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
                            "Ang photos ay 3 segundo bawat isa na may slow zoom, at may trending transitions sa bawat cut."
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
                    if (together) {
                        Label("Transition")
                        Choice(
                            listOf(
                                "mix" to "✨ Mix", "zoom" to "💥 Zoom punch", "flash" to "⚡ Flash",
                                "whip" to "💨 Whip pan", "glitch" to "📺 Glitch", "fade" to "🌙 Fade",
                            ),
                            transition,
                        ) { transition = it }
                    }
                    if (hasVideo && !together) {
                        Toggle("✂️ Tanggalin ang dead air", removeSilence) { removeSilence = it }
                        Toggle("💬 Lagyan ng subtitles", captions) { captions = it }
                    }
                    if (hasVideo || together) {
                        Toggle("🔇 Tanggalin ang original na sound", muteOriginal) { muteOriginal = it }
                    }
                    Label("🎵 Background music")
                    if (hasPhoto) {
                        Text(
                            if (music.isNotEmpty()) "Ang photo ay gagawing 10 segundong video na may music at slow zoom."
                            else "Pumili ng music para gawing video ang photo na may kanta.",
                            color = Muted, fontSize = 13.sp,
                        )
                    }
                    MusicPicker(server, tracks, music, musicStart, onChange = {
                        if (it != music) musicStart = 0
                        music = it
                    }, onAdded = { t ->
                        if (t !in tracks) tracks = tracks + t
                        music = t
                        musicStart = 0
                    })
                    if (music.isNotEmpty()) {
                        MusicSlider("🔊 Lakas ng music", "$musicVolume%", musicVolume, 0..100) { musicVolume = it }
                        MusicSlider("⏱️ Simula ng kanta", mmss(musicStart), musicStart, 0..maxOf(1, songLength - 3)) { musicStart = it }
                        Text("Ilipat para magsimula sa chorus. Pindutin ang ▶ para marinig mula doon.", color = Muted, fontSize = 12.sp)
                        if (hasVideo && !muteOriginal) {
                            Toggle("🗣️ Hinaan ang music kapag may nagsasalita", ducking) { ducking = it }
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
                                .put("muteOriginal", muteOriginal).put("transition", transition)
                                .put("musicVolume", musicVolume).put("musicStart", musicStart).put("ducking", ducking)
                            MontageWorker.enqueue(ctx, picked.toList(), opts, rotations = picked.map { turns[it] ?: 0 })
                        } else picked.forEach { uri ->
                            if (music.isNotEmpty() && isImage(ctx, uri)) {
                                // A photo with music becomes its own short video.
                                val clip = JSONObject().put("aspect", photoAspect).put("fit", fit)
                                    .put("removeSilence", false).put("captions", false).put("music", music)
                                    .put("musicVolume", musicVolume).put("musicStart", musicStart).put("ducking", ducking)
                                MontageWorker.enqueue(ctx, listOf(uri), clip, rotations = listOf(turns[uri] ?: 0))
                                return@forEach
                            }
                            val opts = JSONObject()
                                .put("aspect", if (isImage(ctx, uri)) photoAspect else videoAspect)
                                .put("fit", fit).put("removeSilence", removeSilence).put("captions", captions).put("music", music)
                                .put("muteOriginal", muteOriginal).put("rotate", turns[uri] ?: 0)
                                .put("musicVolume", musicVolume).put("musicStart", musicStart).put("ducking", ducking)
                            UploadWorker.enqueue(ctx, uri, opts)
                        }
                        picked.clear()
                        turns.clear()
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
                val rots = w.tags.firstOrNull { it.startsWith("rots:") }?.removePrefix("rots:")?.let { org.json.JSONArray(it) }
                if (group != null && uris != null) {
                    MontageWorker.enqueue(
                        ctx, (0 until uris.length()).map { Uri.parse(uris.getString(it)) }, JSONObject(opts), group,
                        rots?.let { r -> (0 until r.length()).map { r.getInt(it) } } ?: emptyList(),
                    )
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


/** "budots-bounce_128bpm.mp3" or "mine/My Song.mp3" -> "Budots Bounce" / "My Song" */
fun trackTitle(name: String): String =
    name.removePrefix("mine/").substringBeforeLast('.')
        .replace(Regex("[_ ]*\\d{2,3}\\s*bpm", RegexOption.IGNORE_CASE), "")
        .replace(Regex("[-_]+"), " ")
        .split(' ').filter { it.isNotEmpty() }.joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }

private fun mmss(s: Int) = "%d:%02d".format(s / 60, s % 60)

@Composable
private fun MusicSlider(label: String, shown: String, value: Int, range: IntRange, onChange: (Int) -> Unit) {
    Column {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, modifier = Modifier.weight(1f))
            Text(shown, color = Pink, fontWeight = FontWeight.Bold)
        }
        Slider(
            value = value.toFloat(),
            onValueChange = { onChange(it.toInt()) },
            valueRange = range.first.toFloat()..range.last.toFloat(),
            colors = SliderDefaults.colors(thumbColor = Pink, activeTrackColor = Pink),
        )
    }
}

private fun bpmOf(name: String) = Regex("(\\d{2,3})\\s*bpm", RegexOption.IGNORE_CASE).find(name)?.groupValues?.get(1)

/** Pick background music: listen first, or add your own from the phone. */
@Composable
private fun MusicPicker(server: String, tracks: List<String>, value: String, start: Int, onChange: (String) -> Unit, onAdded: (String) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var playing by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("") }
    val player = remember { arrayOfNulls<android.media.MediaPlayer>(1) }
    DisposableEffect(Unit) { onDispose { player[0]?.release(); player[0] = null } }
    fun play(t: String) {
        player[0]?.release()
        player[0] = null
        if (playing == t) { playing = ""; return }
        playing = t
        player[0] = android.media.MediaPlayer().apply {
            setDataSource(server + "/api/music/play?name=" + java.net.URLEncoder.encode(t, "UTF-8").replace("+", "%20"))
            setOnPreparedListener { mp ->
                // The chosen track plays from the chosen start, so you hear what goes in the video.
                if (t == value && start > 0) mp.seekTo((start * 1000).coerceAtMost(maxOf(0, mp.duration - 1000)))
                mp.start()
            }
            setOnCompletionListener { playing = "" }
            setOnErrorListener { _, _, _ -> playing = ""; true }
            prepareAsync()
        }
    }
    val pickAudio = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        status = "Ina-upload ang music..."
        scope.launch {
            try {
                val name = UploadWorker.displayName(ctx, uri)
                val bytes = withContext(Dispatchers.IO) { ctx.contentResolver.openInputStream(uri)!!.use { it.readBytes() } }
                if (bytes.size > 25 * 1024 * 1024) throw IllegalArgumentException("Hanggang 25 MB lang ang music")
                onAdded(Api.uploadMusic(server, name, bytes))
                status = ""
            } catch (e: Exception) {
                status = e.message ?: "Hindi na-upload"
            }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        TrackRow("Walang music", null, value == "", null, onClick = { onChange("") })
        tracks.forEach { t ->
            val sub = if (t.startsWith("mine/")) "Sarili mong music" else bpmOf(t)?.let { "$it BPM · sabay sa beat ang cuts" }
            TrackRow(trackTitle(t), sub, value == t, playing == t, onPlay = { play(t) }, onClick = { onChange(t) })
        }
        Box(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).border(1.dp, Line, RoundedCornerShape(12.dp))
                .clickable { pickAudio.launch("audio/*") }.padding(12.dp),
            contentAlignment = Alignment.Center,
        ) { Text("＋ Sariling music mula sa phone", color = Cyan, fontWeight = FontWeight.Bold) }
        if (status.isNotEmpty()) Text(status, color = Muted, fontSize = 12.sp)
    }
}

@Composable
private fun TrackRow(title: String, sub: String?, selected: Boolean, playing: Boolean?, onPlay: () -> Unit = {}, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
            .background(if (selected) Pink.copy(alpha = 0.15f) else Color.Transparent)
            .border(1.dp, if (selected) Pink else Line, RoundedCornerShape(12.dp)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (playing != null) {
            Box(Modifier.size(46.dp).background(Color.White.copy(alpha = 0.06f)).clickable(onClick = onPlay), contentAlignment = Alignment.Center) {
                Text(if (playing) "⏸" else "▶", color = Color.White)
            }
        }
        Column(Modifier.weight(1f).clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 8.dp)) {
            Text(title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
            if (sub != null) Text(sub, color = Muted, fontSize = 11.sp)
        }
    }
}
