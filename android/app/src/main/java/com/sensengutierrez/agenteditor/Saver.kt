package com.sensengutierrez.agenteditor

import android.app.DownloadManager
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.runtime.mutableStateMapOf
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.IOException

/**
 * Saves a finished edit into the phone's gallery (Movies/AgentEditor or Pictures/AgentEditor),
 * downloading it in the app so the screen can show the progress.
 * Keeps going if you leave the screen; the state lives here, not in the screen.
 */
object Saver {
    sealed interface State {
        data class Saving(val progress: Float) : State
        data class Done(val folder: String) : State
        data class Failed(val message: String) : State
    }

    /** Save state per job id, watched by the job screen. */
    val states = mutableStateMapOf<String, State>()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    /**
     * Phone storage refuses names with : / \ * ? " < > | (a montage was named "Montage: 4 video, 7 photo"),
     * which is why saving failed. Keep letters, numbers, spaces, dots, dashes and commas only.
     */
    fun safeName(name: String): String {
        val ext = name.substringAfterLast('.', "")
        val base = name.substringBeforeLast('.')
            .replace(Regex("[^\\p{L}\\p{N} ._,()-]+"), " ")
            .replace(Regex("\\s+"), " ").trim().trimEnd('.').take(80)
            .ifEmpty { "edit" }
        return if (ext.isNotEmpty()) "$base.$ext" else base
    }

    fun save(ctx: Context, url: String, rawName: String, photo: Boolean, jobId: String, thumb: String?) {
        if (states[jobId] is State.Saving) return
        val app = ctx.applicationContext
        scope.launch {
            try {
                saveNow(app, url, rawName, photo, jobId, thumb)
            } catch (_: Exception) {
                // saveNow already put the reason on the screen.
            }
        }
    }

    /** True if this job's edit is already in the phone's gallery. */
    fun isSaved(ctx: Context, jobId: String) = Saved.list(ctx).any { it.jobId == jobId }

    /**
     * Downloads the edit into the gallery and waits for it. Used by the button and by
     * [AutoSaveWorker], which saves each edit the moment it's done (the free server forgets files when it restarts).
     */
    suspend fun saveNow(ctx: Context, url: String, rawName: String, photo: Boolean, jobId: String, thumb: String?): String {
        val app = ctx.applicationContext
        val name = safeName(rawName)
        val dir = if (photo) Environment.DIRECTORY_PICTURES else Environment.DIRECTORY_MOVIES
        val folder = "$dir/AgentEditor"
        withContext(Dispatchers.Main) { states[jobId] = State.Saving(0f) }
        try {
            val saved = withContext(Dispatchers.IO) {
                if (Build.VERSION.SDK_INT >= 29) saveToMediaStore(app, url, name, photo, folder) { p ->
                    scope.launch { if (states[jobId] is State.Saving) states[jobId] = State.Saving(p) }
                } else saveWithDownloadManager(app, url, name, dir)
            }
            Saved.add(app, Saved.Item(jobId, name, photo, saved.second, thumb, System.currentTimeMillis(), saved.first?.toString()))
            withContext(Dispatchers.Main) { states[jobId] = State.Done(folder) }
            return folder
        } catch (e: Exception) {
            withContext(Dispatchers.Main) { states[jobId] = State.Failed(friendly(e)) }
            throw e
        }
    }

    /** File name used for a job's edit, the same for the button and auto-save. */
    fun fileName(originalName: String, output: String, photo: Boolean): String {
        val ext = output.substringAfterLast('.', if (photo) "jpg" else "mp4")
        return safeName(originalName.substringBeforeLast('.') + "-edited.$ext")
    }

    private fun friendly(e: Exception): String = when {
        e is HttpError && e.code == 404 -> "Wala na ang file sa server (na-restart ito). I-upload ulit para ma-edit uli. Simula ngayon, auto-save na ito pagkatapos ng edit."
        e is HttpError -> "Server error ${e.code}. Subukan ulit."
        e is IOException -> "Naputol ang connection. Subukan ulit."
        else -> e.message ?: "Hindi na-save"
    }

    /** Android 10+: write straight into the gallery, no storage permission needed. */
    private fun saveToMediaStore(ctx: Context, url: String, name: String, photo: Boolean, folder: String, onProgress: (Float) -> Unit): Pair<Uri?, Long> {
        val cr = ctx.contentResolver
        val collection =
            if (photo) MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            else MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, if (photo) "image/jpeg" else "video/mp4")
            put(MediaStore.MediaColumns.RELATIVE_PATH, folder)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val uri = cr.insert(collection, values) ?: throw IOException("Hindi makagawa ng file sa gallery")
        try {
            val c = Http.open(url)
            if (c.responseCode >= 400) Http.read(c)
            val total = c.contentLengthLong
            var last = -1
            c.inputStream.use { input ->
                (cr.openOutputStream(uri) ?: throw IOException("Hindi mabuksan ang file")).use { out ->
                    val buf = ByteArray(64 * 1024)
                    var done = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        if (total > 0) {
                            val pct = (done * 100 / total).toInt()
                            if (pct != last) {
                                last = pct
                                onProgress(done.toFloat() / total)
                            }
                        }
                    }
                }
            }
            c.disconnect()
            cr.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            return uri to -1L
        } catch (e: Exception) {
            cr.delete(uri, null, null)
            throw e
        }
    }

    /** Android 8–9: let the system download it (with a safe file name). */
    private fun saveWithDownloadManager(ctx: Context, url: String, name: String, dir: String): Pair<Uri?, Long> {
        val dm = ctx.getSystemService(DownloadManager::class.java)
        val req = DownloadManager.Request(Uri.parse(url))
            .setTitle(name)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalPublicDir(dir, "AgentEditor/$name")
        @Suppress("DEPRECATION")
        req.allowScanningByMediaScanner()
        return null to dm.enqueue(req)
    }
}
