package com.sensengutierrez.agenteditor

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit

/**
 * "Pagsamahin sa isang video": runs after every file of the group is uploaded (and held on the server),
 * then asks the server to join them, in the order they were picked, into one video.
 */
class MontageWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val group = inputData.getString(KEY_GROUP) ?: return@withContext fail("Walang group")
        val count = inputData.getInt(KEY_COUNT, 0)
        val options = JSONObject(inputData.getString(UploadWorker.KEY_OPTIONS) ?: "{}")
        val ids = (0 until count).map { heldId(applicationContext, group, it) ?: return@withContext fail("May file na hindi na-upload") }
        try {
            val body = JSONObject().put("uploads", JSONArray(ids)).put("options", options)
            val job = JSONObject(Http.postJson("${Prefs.server(applicationContext)}/api/montage", body))
            val jobId = job.getString("id")
            forget(applicationContext, group, count)
            notifyDone(jobId, count)
            AutoSaveWorker.enqueue(applicationContext, jobId)
            Result.success(workDataOf(UploadWorker.KEY_JOB to jobId))
        } catch (e: HttpError) {
            if (e.code in 400..499) {
                // The server no longer has some files (e.g. older than a day): upload them again on retry.
                if (e.code == 409) forget(applicationContext, group, count)
                fail(e.message ?: "Error")
            } else if (runAttemptCount < 6) Result.retry() else fail(e.message ?: "Server error")
        } catch (e: IOException) {
            if (runAttemptCount < 6) Result.retry() else fail(e.message ?: "Walang connection")
        }
    }

    private fun fail(msg: String) = Result.failure(workDataOf(UploadWorker.KEY_ERROR to msg))

    private fun notifyDone(jobId: String, count: Int) {
        val i = Intent(applicationContext, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra(MainActivity.EXTRA_JOB, jobId)
        val pi = PendingIntent.getActivity(applicationContext, jobId.hashCode(), i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = NotificationCompat.Builder(applicationContext, App.CHANNEL_DONE)
            .setSmallIcon(android.R.drawable.stat_sys_upload_done)
            .setContentTitle("Na-upload ang $count files")
            .setContentText("Pinagsasama na sa isang video. Tap para makita.")
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        try {
            NotificationManagerCompat.from(applicationContext).notify(jobId.hashCode(), n)
        } catch (_: SecurityException) {
            // Notifications not allowed.
        }
    }

    companion object {
        const val TAG = "montage"
        const val KEY_GROUP = "group"
        const val KEY_COUNT = "count"
        private fun prefs(ctx: Context) = ctx.getSharedPreferences("montage", Context.MODE_PRIVATE)

        fun heldId(ctx: Context, group: String, index: Int): String? = prefs(ctx).getString("$group:$index", null)
        fun saveHeld(ctx: Context, group: String, index: Int, id: String) = prefs(ctx).edit().putString("$group:$index", id).apply()
        private fun forget(ctx: Context, group: String, count: Int) =
            prefs(ctx).edit().apply { (0 until count).forEach { remove("$group:$it") } }.apply()

        /** Upload every file (two at a time), then join them. Retrying with the same group skips files already up. */
        fun enqueue(
            ctx: Context, uris: List<Uri>, options: JSONObject,
            group: String = UUID.randomUUID().toString(),
            /** Clockwise turn for each file (0, 90, 180, 270), chosen by hand. */
            rotations: List<Int> = emptyList(),
        ) {
            val uploads = uris.mapIndexed { i, uri ->
                val o = JSONObject(options.toString()).put("rotate", rotations.getOrElse(i) { 0 })
                UploadWorker.request(ctx, uri, o, group, i)
            }
            val join = OneTimeWorkRequestBuilder<MontageWorker>()
                .setInputData(workDataOf(KEY_GROUP to group, KEY_COUNT to uris.size, UploadWorker.KEY_OPTIONS to options.toString()))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                .addTag(UploadWorker.TAG)
                .addTag(TAG)
                .addTag("name:Montage: ${uris.size} files")
                .addTag("uri:${uris.first()}")
                .addTag("group:$group")
                .addTag("uris:" + JSONArray(uris.map { it.toString() }))
                .addTag("opts:$options")
                .addTag("rots:" + JSONArray(rotations))
                .build()
            WorkManager.getInstance(ctx)
                .beginUniqueWork("montage-$group", ExistingWorkPolicy.REPLACE, uploads)
                .then(join)
                .enqueue()
        }
    }
}
