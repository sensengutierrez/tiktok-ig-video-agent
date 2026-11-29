package com.sensengutierrez.agenteditor

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File

/**
 * Auto-update: every GitHub build publishes version.json next to the APK.
 * If its versionCode is higher than ours, the app offers to download and install it.
 */
object Updater {
    data class Info(val versionCode: Int, val versionName: String, val apkUrl: String, val notes: String)

    suspend fun check(): Info? = withContext(Dispatchers.IO) {
        try {
            val o = JSONObject(Http.get(BuildConfig.UPDATE_URL + "?t=" + System.currentTimeMillis()))
            val info = Info(
                versionCode = o.getInt("versionCode"),
                versionName = o.optString("versionName"),
                apkUrl = o.getString("apkUrl"),
                notes = o.optString("notes"),
            )
            if (info.versionCode > BuildConfig.VERSION_CODE) info else null
        } catch (_: Exception) {
            null
        }
    }

    suspend fun download(ctx: Context, info: Info, onProgress: (Float) -> Unit): File = withContext(Dispatchers.IO) {
        val f = File(ctx.cacheDir, "updates/agent-editor-${info.versionCode}.apk")
        File(ctx.cacheDir, "updates").listFiles()?.forEach { if (it != f) it.delete() }
        Http.download(info.apkUrl, f, onProgress)
        f
    }

    /** Opens the system installer. Returns false if the user must first allow installs from this app. */
    fun install(ctx: Context, apk: File): Boolean {
        if (!ctx.packageManager.canRequestPackageInstalls()) {
            ctx.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
            return false
        }
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.files", apk)
        ctx.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        return true
    }
}
