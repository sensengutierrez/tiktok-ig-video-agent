package com.sensengutierrez.agenteditor

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.widget.MediaController
import android.widget.Toast
import android.widget.VideoView
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import coil.compose.AsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

private val ICON = mapOf(
    "cutter" to "✂️", "formatter" to "📐", "captioner" to "💬", "music" to "🎵", "photo" to "🖼️", "reporter" to "📝",
)

private fun statusText(s: String) = when (s) {
    "queued" -> "Nakapila"
    "running" -> "Ginagawa"
    "done" -> "Tapos"
    "skipped" -> "Skipped"
    "failed" -> "May error"
    else -> s
}

private fun statusColor(s: String) = when (s) {
    "running" -> Cyan
    "done" -> Green
    "failed" -> Red
    else -> Muted
}

@Composable
fun Pill(status: String) {
    val c = statusColor(status)
    Text(
        statusText(status),
        color = c,
        fontSize = 11.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(c.copy(alpha = 0.15f)).padding(horizontal = 9.dp, vertical = 3.dp),
    )
}

@Composable
fun JobsScreen(server: String, onOpen: (String) -> Unit) {
    var jobs by remember { mutableStateOf<List<Job>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(server) {
        while (true) {
            try {
                jobs = Api.jobs(server)
                error = null
            } catch (e: Exception) {
                error = e.message ?: "Walang connection"
            }
            delay(if (jobs?.any { it.busy } == true) 2500 else 6000)
        }
    }
    LazyColumn(
        Modifier.fillMaxSize().background(Bg),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item { Text("Reports", fontSize = 22.sp, fontWeight = FontWeight.Bold) }
        error?.let { item { Text(it, color = Red, fontSize = 13.sp) } }
        val list = jobs
        when {
            list == null -> item { Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Pink) } }
            list.isEmpty() -> item { Text("Wala pang na-edit. Mag-upload sa Upload tab.", color = Muted) }
            else -> items(list, key = { it.id }) { j ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Panel).clickable { onOpen(j.id) }.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(52.dp).clip(RoundedCornerShape(10.dp)).background(Color.Black), contentAlignment = Alignment.Center) {
                        if (j.kind == "photo" && j.finalOutput != null) {
                            AsyncImage(model = server + j.finalOutput, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
                        } else {
                            Text(when (j.kind) { "photo" -> "🖼️"; "montage" -> "🎞️"; else -> "🎬" }, fontSize = 24.sp)
                        }
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(j.originalName, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        val done = j.tasks.count { it.status !in listOf("queued", "running") }
                        Text("$done/${j.tasks.size} agents · ${j.createdAt.take(16).replace('T', ' ')}", color = Muted, fontSize = 12.sp)
                    }
                    Pill(j.status)
                }
            }
        }
    }
}

@Composable
fun JobScreen(server: String, id: String, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    var job by remember { mutableStateOf<Job?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var sharing by remember { mutableStateOf(false) }

    LaunchedEffect(id) {
        while (true) {
            try {
                job = Api.job(server, id)
                error = null
            } catch (e: Exception) {
                error = e.message
            }
            if (job?.busy == false) break
            delay(2000)
        }
    }

    LazyColumn(
        Modifier.fillMaxSize().background(Bg),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { TextButton(onClick = onBack) { Text("‹ Reports", color = Cyan) } }
        error?.let { item { Text(it, color = Red) } }
        val j = job
        if (j == null) {
            item { CircularProgressIndicator(color = Pink) }
            return@LazyColumn
        }

        item { Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(j.originalName, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                Pill(j.status)
            }
            val done = j.tasks.count { it.status !in listOf("queued", "running") }
            LinearProgressIndicator(
                progress = { if (j.tasks.isEmpty()) 0f else done.toFloat() / j.tasks.size },
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                color = Pink,
                trackColor = Line,
            )
            Text(
                if (j.status == "queued") "Nakapila pa, may ibang ine-edit. Panoorin sila sa HQ tab!" else "$done sa ${j.tasks.size} agents tapos",
                color = Muted,
                fontSize = 12.sp,
            )
        } }

        val out = j.finalOutput
        if (!j.busy && out != null) {
            val url = server + out
            item {
                Box(Modifier.fillMaxWidth().heightIn(max = 520.dp).clip(RoundedCornerShape(14.dp)).background(Color.Black)) {
                    if (j.kind == "photo") {
                        AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxWidth())
                    } else {
                        AndroidView(
                            factory = { c ->
                                VideoView(c).apply {
                                    setMediaController(MediaController(c).also { it.setAnchorView(this) })
                                    setVideoURI(Uri.parse(url))
                                    setOnPreparedListener { mp -> mp.isLooping = true; start() }
                                }
                            },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 300.dp, max = 520.dp),
                        )
                    }
                }
            }
            item {
                val fileName = Saver.fileName(j.originalName, out, j.kind == "photo")
                val alreadySaved = remember(j.id) { Saver.isSaved(ctx, j.id) }
                val saveState = Saver.states[j.id]
                    ?: if (alreadySaved) Saver.State.Done(if (j.kind == "photo") "Pictures/AgentEditor" else "Movies/AgentEditor") else null
                // The free server forgets files when it restarts, so save it to the phone right away.
                LaunchedEffect(j.id) {
                    if (Prefs.autoSave(ctx) && !alreadySaved && Saver.states[j.id] == null) {
                        Saver.save(ctx, url, fileName, j.kind == "photo", j.id, j.thumb)
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        enabled = saveState !is Saver.State.Saving,
                        onClick = { Saver.save(ctx, url, fileName, j.kind == "photo", j.id, j.thumb) },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = Pink),
                    ) {
                        Text(
                            when (saveState) {
                                is Saver.State.Saving -> "Sine-save ${(saveState.progress * 100).toInt()}%"
                                is Saver.State.Done -> "✓ Na-save"
                                else -> "⬇ I-save sa phone"
                            },
                        )
                    }
                    Button(
                        enabled = !sharing,
                        onClick = {
                            sharing = true
                            scope.launch {
                                try {
                                    share(ctx, url, fileName, if (j.kind == "photo") "image/*" else "video/*")
                                } catch (e: Exception) {
                                    Toast.makeText(ctx, e.message ?: "Hindi ma-share", Toast.LENGTH_LONG).show()
                                }
                                sharing = false
                            }
                        },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2B2B38)),
                    ) { Text(if (sharing) "Hinahanda..." else "↗ Share sa TikTok/IG") }
                }
                when (saveState) {
                    is Saver.State.Saving -> LinearProgressIndicator(
                        progress = { saveState.progress },
                        modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(6.dp)),
                        color = Pink,
                        trackColor = Line,
                    )
                    is Saver.State.Done -> Text("Nasa ${saveState.folder} na. Makikita rin sa Gallery tab at sa Gallery app (album \"AgentEditor\").", color = Green, fontSize = 13.sp)
                    is Saver.State.Failed -> Text("Hindi na-save: ${saveState.message}", color = Red, fontSize = 13.sp)
                    null -> {}
                }
                }
            }
        }

        j.report?.let { r ->
            item {
                Card {
                    Label("📝 Caption para sa post")
                    Text(r.caption)
                    Text(r.hashtags.joinToString(" "), color = Cyan, fontSize = 14.sp)
                    TextButton(onClick = {
                        clipboard.setText(AnnotatedString(r.caption + "\n\n" + r.hashtags.joinToString(" ")))
                        Toast.makeText(ctx, "Na-copy!", Toast.LENGTH_SHORT).show()
                    }) { Text("Copy caption", color = Cyan) }
                    if (r.summary.isNotBlank()) Text(r.summary, color = Muted, fontSize = 13.sp)
                }
            }
        }

        item { Label("Task ng bawat agent") }
        items(j.tasks, key = { it.agent }) { t ->
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Panel).padding(12.dp),
            ) {
                Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(Bg), contentAlignment = Alignment.Center) {
                    Text(ICON[t.agent] ?: "🤖", fontSize = 20.sp)
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(t.title, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        Pill(t.status)
                    }
                    Text(t.task, color = Muted, fontSize = 12.sp)
                    t.summary?.let { Text(it, fontSize = 14.sp, modifier = Modifier.padding(top = 4.dp)) }
                    t.error?.let { Text(it, color = Red, fontSize = 12.sp) }
                    if (t.metrics.isNotEmpty()) {
                        Text(t.metrics.joinToString(" · ") { "${it.first}: ${it.second}" }, color = Muted, fontSize = 11.sp, modifier = Modifier.padding(top = 4.dp))
                    }
                    t.durationMs?.let { Text("⏱ ${"%.1f".format(it / 1000.0)}s", color = Muted, fontSize = 11.sp) }
                }
            }
        }
    }
}

/** Downloads to the app cache and opens the share sheet (TikTok, IG, Messenger...). */
private suspend fun share(ctx: Context, url: String, name: String, mime: String) {
    val f = File(ctx.cacheDir, "shared/$name")
    withContext(Dispatchers.IO) {
        File(ctx.cacheDir, "shared").listFiles()?.forEach { it.delete() }
        Http.download(url, f)
    }
    val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.files", f)
    val send = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    ctx.startActivity(Intent.createChooser(send, "I-share").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}
