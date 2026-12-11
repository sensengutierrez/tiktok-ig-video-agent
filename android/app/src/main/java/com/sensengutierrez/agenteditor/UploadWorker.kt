package com.sensengutierrez.agenteditor

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.FileInputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.util.concurrent.TimeUnit
import kotlin.math.min

/**
 * Uploads one file in small pieces, in the background, with a progress notification.
 * If the signal drops, the failed piece is retried; if the app or phone restarts,
 * WorkManager runs this again and it continues from the pieces the server is missing.
 */
class UploadWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    private val notifId = id.hashCode()

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val uri = Uri.parse(inputData.getString(KEY_URI) ?: return@withContext failure("Walang file"))
        val options = inputData.getString(KEY_OPTIONS) ?: "{}"
        val name = inputData.getString(KEY_NAME) ?: "file"
        val group = inputData.getString(KEY_GROUP)
        val index = inputData.getInt(KEY_INDEX, 0)
        try {
            if (group != null) heldAlready(group, index, name)?.let { return@withContext it }
            gate.withPermit { upload(uri, name, JSONObject(options), group, index) }
        } catch (e: HttpError) {
            // 4xx = the server refused this file; retrying won't help.
            if (e.code in 400..499 && e.code != 404 && e.code != 409) failure(e.message ?: "Error")
            else retryOrFail(e)
        } catch (e: IOException) {
            retryOrFail(e)
        } catch (e: SecurityException) {
            failure("Hindi na mabasa ang file. Piliin ulit.")
        }
    }

    private fun retryOrFail(e: Exception) =
        if (runAttemptCount < 6) Result.retry() else failure(e.message ?: "Walang connection")

    private fun failure(msg: String) = Result.failure(workDataOf(KEY_ERROR to msg))

    /** Part of a montage that went up on an earlier try and the server still holds: nothing to send. */
    private fun heldAlready(group: String, index: Int, name: String): Result? {
        val id = MontageWorker.heldId(applicationContext, group, index) ?: return null
        return try {
            val s = JSONObject(Http.get("${Prefs.server(applicationContext)}/api/uploads/$id"))
            if (s.getJSONArray("missing").length() == 0) Result.success(workDataOf(KEY_UPLOAD to id, KEY_NAME to name)) else null
        } catch (e: IOException) {
            null
        }
    }

    private suspend fun upload(uri: Uri, name: String, options: JSONObject, group: String?, index: Int): Result {
        val ctx = applicationContext
        val server = Prefs.server(ctx)
        val cr = ctx.contentResolver
        val mime = cr.getType(uri) ?: if (name.endsWith(".jpg", true) || name.endsWith(".png", true)) "image/jpeg" else "video/mp4"
        val size = cr.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else -1L
        } ?: -1L
        if (size <= 0) return failure("Hindi mabasa ang laki ng file")

        trySetForeground(name, 0f)
        val saved = ctx.getSharedPreferences("uploads", Context.MODE_PRIVATE)
        val key = uri.toString()

        // Resume an earlier attempt if the server still has it.
        var uploadId = saved.getString(key, null)
        var chunkSize = 0L
        var missing: List<Int> = emptyList()
        var chunks = 0
        if (uploadId != null) {
            try {
                val s = JSONObject(Http.get("$server/api/uploads/$uploadId"))
                chunkSize = s.getLong("chunkSize")
                chunks = s.getInt("chunks")
                missing = s.getJSONArray("missing").let { a -> (0 until a.length()).map { a.getInt(it) } }
            } catch (e: HttpError) {
                if (e.code != 404) throw e
                uploadId = null
            }
        }
        if (uploadId == null) {
            val body = JSONObject().put("name", name).put("type", mime).put("size", size).put("options", options)
            val s = JSONObject(Http.postJson("$server/api/uploads", body))
            uploadId = s.getString("id")
            chunkSize = s.getLong("chunkSize")
            chunks = s.getInt("chunks")
            missing = (0 until chunks).toList()
            saved.edit().putString(key, uploadId).apply()
        }

        var sent = (chunks - missing.size).toLong() * chunkSize
        val pfd = cr.openFileDescriptor(uri, "r") ?: throw IOException("Hindi mabuksan ang file")
        pfd.use {
            FileInputStream(it.fileDescriptor).channel.use { ch ->
                for (i in missing) {
                    if (isStopped) throw IOException("Na-stop")
                    val start = i * chunkSize
                    val len = min(chunkSize, size - start).toInt()
                    val buf = ByteBuffer.allocate(len)
                    ch.position(start)
                    while (buf.hasRemaining()) if (ch.read(buf) < 0) break
                    sendPiece("$server/api/uploads/$uploadId/chunks/$i", buf.array())
                    sent += len
                    val p = (sent.toFloat() / size).coerceIn(0f, 1f)
                    setProgress(workDataOf(KEY_PROGRESS to p, KEY_NAME to name))
                    trySetForeground(name, p)
                }
            }
        }

        if (group != null) {
            // Keep it on the server until the whole montage is up.
            Http.postJson("$server/api/uploads/$uploadId/complete", JSONObject().put("hold", true))
            saved.edit().remove(key).apply()
            MontageWorker.saveHeld(ctx, group, index, uploadId!!)
            return Result.success(workDataOf(KEY_UPLOAD to uploadId, KEY_NAME to name))
        }
        val job = JSONObject(Http.postJson("$server/api/uploads/$uploadId/complete"))
        saved.edit().remove(key).apply()
        val jobId = job.getString("id")
        notifyDone(name, jobId)
        AutoSaveWorker.enqueue(ctx, jobId)
        return Result.success(workDataOf(KEY_JOB to jobId, KEY_NAME to name))
    }

    /** A piece gets a few quick retries before the whole upload backs off. */
    private suspend fun sendPiece(url: String, data: ByteArray) {
        var wait = 1000L
        repeat(5) { attempt ->
            try {
                Http.send(url, "PUT", data, "application/octet-stream")
                return
            } catch (e: HttpError) {
                if (e.code in 400..499) throw e
                if (attempt == 4) throw e
            } catch (e: IOException) {
                if (attempt == 4) throw e
            }
            delay(wait)
            wait = min(wait * 2, 15_000)
        }
    }

    private fun openAppIntent(jobId: String? = null): PendingIntent {
        val i = Intent(applicationContext, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        if (jobId != null) i.putExtra(MainActivity.EXTRA_JOB, jobId)
        return PendingIntent.getActivity(applicationContext, jobId?.hashCode() ?: 0, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private suspend fun trySetForeground(name: String, p: Float) {
        val n = NotificationCompat.Builder(applicationContext, App.CHANNEL_UPLOADS)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("Ina-upload: $name")
            .setContentText("${(p * 100).toInt()}%")
            .setProgress(100, (p * 100).toInt(), false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openAppIntent())
            .build()
        try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ForegroundInfo(notifId, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                ForegroundInfo(notifId, n)
            }
            setForeground(info)
        } catch (_: Exception) {
            // Android may refuse a foreground service when the app is in the background; the upload still runs.
        }
    }

    private fun notifyDone(name: String, jobId: String) {
        val n = NotificationCompat.Builder(applicationContext, App.CHANNEL_DONE)
            .setSmallIcon(android.R.drawable.stat_sys_upload_done)
            .setContentTitle("Na-upload na: $name")
            .setContentText("Ine-edit na ng mga agents. Tap para makita.")
            .setAutoCancel(true)
            .setContentIntent(openAppIntent(jobId))
            .build()
        try {
            NotificationManagerCompat.from(applicationContext).notify(jobId.hashCode(), n)
        } catch (_: SecurityException) {
            // Notifications not allowed.
        }
    }

    companion object {
        const val TAG = "upload"
        const val KEY_URI = "uri"
        const val KEY_NAME = "name"
        const val KEY_OPTIONS = "options"
        const val KEY_PROGRESS = "progress"
        const val KEY_JOB = "jobId"
        const val KEY_ERROR = "error"
        const val KEY_GROUP = "group"
        const val KEY_INDEX = "index"
        const val KEY_UPLOAD = "uploadId"

        /** Two files at a time: quicker on good signal, gentle on a weak one. */
        private val gate = Semaphore(2)

        fun displayName(ctx: Context, uri: Uri): String =
            ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst() && !c.isNull(0)) c.getString(0) else null
            } ?: uri.lastPathSegment ?: "file"

        fun enqueue(ctx: Context, uri: Uri, options: JSONObject) {
            WorkManager.getInstance(ctx).enqueue(request(ctx, uri, options))
        }

        /** One file's upload. With a group, the file is kept on the server for a montage. */
        fun request(ctx: Context, uri: Uri, options: JSONObject, group: String? = null, index: Int = 0): androidx.work.OneTimeWorkRequest {
            try {
                ctx.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } catch (_: SecurityException) {
                // Not every source allows it; the upload usually starts right away anyway.
            }
            val name = displayName(ctx, uri)
            val data = workDataOf(
                KEY_URI to uri.toString(), KEY_NAME to name, KEY_OPTIONS to options.toString(),
                KEY_GROUP to group, KEY_INDEX to index,
            )
            val b = OneTimeWorkRequestBuilder<UploadWorker>()
                .setInputData(data)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                .addTag(TAG)
                .addTag("name:$name")
                .addTag("uri:$uri")
                .addTag("opts:$options")
            if (group != null) b.addTag("group:$group")
            return b.build()
        }

    }
}
