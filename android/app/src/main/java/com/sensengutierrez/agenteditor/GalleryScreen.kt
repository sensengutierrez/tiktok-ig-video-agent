package com.sensengutierrez.agenteditor

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.os.Environment
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject

/** Files this app saved to the phone, so the Gallery can show where each one went. */
object Saved {
    data class Item(
        val jobId: String, val name: String, val photo: Boolean, val downloadId: Long, val thumb: String?, val at: Long,
        /** Gallery address of the file (Android 10+). */
        val uri: String? = null,
    ) {
        /** Folder as the phone's Files app shows it. */
        val folder get() = (if (photo) Environment.DIRECTORY_PICTURES else Environment.DIRECTORY_MOVIES) + "/AgentEditor"
    }

    private fun prefs(ctx: Context) = ctx.getSharedPreferences("saved", Context.MODE_PRIVATE)

    fun add(ctx: Context, item: Item) {
        val a = JSONArray(prefs(ctx).getString("items", "[]"))
        val o = JSONObject().put("jobId", item.jobId).put("name", item.name).put("photo", item.photo)
            .put("downloadId", item.downloadId).put("thumb", item.thumb ?: "").put("at", item.at).put("uri", item.uri ?: "")
        val out = JSONArray().put(o)
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("name") != item.name) out.put(a.getJSONObject(i))
        prefs(ctx).edit().putString("items", out.toString()).apply()
    }

    fun list(ctx: Context): List<Item> {
        val a = JSONArray(prefs(ctx).getString("items", "[]"))
        return (0 until a.length()).map { a.getJSONObject(it) }.map {
            Item(
                it.optString("jobId"), it.optString("name"), it.optBoolean("photo"), it.optLong("downloadId"),
                it.optString("thumb").ifEmpty { null }, it.optLong("at"), it.optString("uri").ifEmpty { null },
            )
        }
    }

    /** Open a saved file in the phone's player or photo viewer. */
    fun open(ctx: Context, item: Item) {
        val dm = ctx.getSystemService(DownloadManager::class.java)
        val uri = item.uri?.let { android.net.Uri.parse(it) }
            ?: try { dm.getUriForDownloadedFile(item.downloadId) } catch (_: Exception) { null }
        if (uri == null) {
            Toast.makeText(ctx, "Hindi na mahanap. Baka binura o hindi pa tapos mag-save.", Toast.LENGTH_LONG).show()
            return
        }
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, if (item.photo) "image/*" else "video/*")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            ctx.startActivity(i)
        } catch (_: Exception) {
            Toast.makeText(ctx, "Walang app na pambukas nito", Toast.LENGTH_SHORT).show()
        }
    }
}

@Composable
fun GalleryScreen(server: String, onOpen: (String) -> Unit) {
    val ctx = LocalContext.current
    var jobs by remember { mutableStateOf<List<Job>?>(null) }
    var saved by remember { mutableStateOf(Saved.list(ctx)) }
    LaunchedEffect(server) {
        while (true) {
            jobs = runCatching { Api.jobs(server) }.getOrDefault(jobs ?: emptyList())
            saved = Saved.list(ctx)
            delay(8000)
        }
    }
    val done = jobs.orEmpty().filter { !it.busy && it.finalOutput != null }

    LazyVerticalGrid(
        columns = GridCells.Adaptive(110.dp),
        modifier = Modifier.fillMaxSize().background(Bg),
        contentPadding = PaddingValues(16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Na-save sa phone mo", fontWeight = FontWeight.Bold, fontSize = 18.sp)
                Text(
                    "Videos: Movies/AgentEditor · Photos: Pictures/AgentEditor\nSa Gallery app, hanapin ang album na \"AgentEditor\".",
                    color = Muted, fontSize = 13.sp,
                )
                if (saved.isEmpty()) {
                    Text("Wala pang na-save. Buksan ang isang edit at pindutin ang ⬇ I-save.", color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp))
                }
            }
        }
        items(saved, key = { "s-" + it.name }) { s ->
            Tile(
                image = s.thumb?.let { server + it },
                badge = if (s.photo) null else "▶",
                title = s.name,
                subtitle = "📁 ${s.folder}",
                onClick = { Saved.open(ctx, s) },
            )
        }
        item(span = { GridItemSpan(maxLineSpan) }) {
            Text("Lahat ng tapos na edit", fontWeight = FontWeight.Bold, fontSize = 18.sp, modifier = Modifier.padding(top = 14.dp))
        }
        if (jobs != null && done.isEmpty()) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Text("Wala pa. Mag-upload sa Upload tab.", color = Muted, fontSize = 13.sp)
            }
        }
        items(done, key = { "j-" + it.id }) { j ->
            Tile(
                image = (j.thumb ?: if (j.kind == "photo") j.finalOutput else null)?.let { server + it },
                badge = when (j.kind) { "photo" -> null; "montage" -> "🎞️"; else -> "▶" },
                title = j.originalName,
                subtitle = null,
                onClick = { onOpen(j.id) },
            )
        }
    }
}

@Composable
private fun Tile(image: String?, badge: String?, title: String, subtitle: String?, onClick: () -> Unit) {
    Box(Modifier.fillMaxWidth().aspectRatio(9f / 14f).clip(RoundedCornerShape(12.dp)).background(Color.Black).clickable(onClick = onClick)) {
        if (image != null) AsyncImage(model = image, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
        else Text("🎬", fontSize = 30.sp, modifier = Modifier.align(Alignment.Center))
        if (badge != null) {
            Text(
                badge, color = Color.White, fontSize = 12.sp,
                modifier = Modifier.align(Alignment.TopEnd).padding(6.dp).clip(RoundedCornerShape(99.dp))
                    .background(Color.Black.copy(alpha = 0.6f)).padding(horizontal = 7.dp, vertical = 2.dp),
            )
        }
        Column(
            Modifier.align(Alignment.BottomStart).fillMaxWidth()
                .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.85f))))
                .padding(start = 6.dp, end = 6.dp, top = 16.dp, bottom = 5.dp),
        ) {
            Text(title, color = Color.White, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (subtitle != null) Text(subtitle, color = Color.White.copy(alpha = 0.75f), fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
