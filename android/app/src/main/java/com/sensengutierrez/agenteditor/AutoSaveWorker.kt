package com.sensengutierrez.agenteditor

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.delay
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * Waits for an edit to finish, then saves it straight into the phone's gallery.
 *
 * The free server forgets every file when it restarts or goes to sleep, so the edit
 * has to come down to the phone as soon as it's done. Asking for the job every few
 * seconds also keeps the server awake while the agents are working.
 */
class AutoSaveWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    private val notifId = id.hashCode()

    override suspend fun doWork(): Result {
        val ctx = applicationContext
        val jobId = inputData.getString(KEY_JOB) ?: return Result.failure()
        if (!Prefs.autoSave(ctx) || Saver.isSaved(ctx, jobId)) return Result.success()
        val server = Prefs.server(ctx)
        val started = System.currentTimeMillis()
        try {
            while (true) {
                if (isStopped) return Result.retry()
                val job = try {
                    Api.job(server, jobId)
                } catch (e: HttpError) {
                    if (e.code == 404) {
                        notify("Nawala ang edit sa server", "Na-restart ang server bago natapos. I-upload ulit.", null)
                        return Result.failure()
                    }
                    throw e
                }
                when {
                    job.status == "failed" -> return Result.failure()
                    !job.busy && job.finalOutput != null -> {
                        val photo = job.kind == "photo"
                        val out = job.finalOutput
                        trySetForeground("Sine-save sa Gallery: ${job.originalName}")
                        Saver.saveNow(ctx, server + out, Saver.fileName(job.originalName, out, photo), photo, job.id, job.thumb)
                        notify("Na-save sa Gallery ✓", "${job.originalName} (album \"AgentEditor\")", job.id)
                        return Result.success()
                    }
                    !job.busy -> return Result.failure()
                }
                // Give up after 2 hours; the job screen still has the Save button.
                if (System.currentTimeMillis() - started > 2 * 3600_000L) return Result.failure()
                trySetForeground("Ine-edit pa: ${job.originalName}. Auto-save pag tapos.")
                delay(POLL_MS)
            }
        } catch (e: IOException) {
            // No signal or the server is waking up: try again in a bit.
            return if (runAttemptCount < 20) Result.retry() else Result.failure()
        }
    }

    private suspend fun trySetForeground(text: String) {
        val n = NotificationCompat.Builder(applicationContext, App.CHANNEL_UPLOADS)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Auto-save")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
        try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ForegroundInfo(notifId, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                ForegroundInfo(notifId, n)
            }
            setForeground(info)
        } catch (_: Exception) {
            // Android may refuse a foreground service from the background; the worker still runs.
        }
    }

    private fun notify(title: String, text: String, jobId: String?) {
        val i = Intent(applicationContext, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        if (jobId != null) i.putExtra(MainActivity.EXTRA_JOB, jobId)
        val pi = PendingIntent.getActivity(applicationContext, (jobId ?: title).hashCode(), i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = NotificationCompat.Builder(applicationContext, App.CHANNEL_DONE)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle(title)
            .setContentText(text)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        try {
            NotificationManagerCompat.from(applicationContext).notify((jobId ?: title).hashCode() + 1, n)
        } catch (_: SecurityException) {
            // Notifications not allowed.
        }
    }

    companion object {
        const val KEY_JOB = "jobId"
        private const val POLL_MS = 4000L

        /** Start watching a job; does nothing if it's already being watched. */
        fun enqueue(ctx: Context, jobId: String) {
            if (!Prefs.autoSave(ctx)) return
            val req = OneTimeWorkRequestBuilder<AutoSaveWorker>()
                .setInputData(workDataOf(KEY_JOB to jobId))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.LINEAR, 20, TimeUnit.SECONDS)
                .addTag("autosave")
                .build()
            WorkManager.getInstance(ctx).enqueueUniqueWork("autosave-$jobId", ExistingWorkPolicy.KEEP, req)
        }
    }
}
