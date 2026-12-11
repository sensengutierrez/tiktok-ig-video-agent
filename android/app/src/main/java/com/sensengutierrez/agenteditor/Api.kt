package com.sensengutierrez.agenteditor

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

object Prefs {
    private fun sp(ctx: Context) = ctx.getSharedPreferences("settings", Context.MODE_PRIVATE)
    fun server(ctx: Context): String =
        (sp(ctx).getString("server", null) ?: BuildConfig.DEFAULT_SERVER).trimEnd('/')
    fun setServer(ctx: Context, v: String) = sp(ctx).edit().putString("server", v.trim().trimEnd('/')).apply()
    fun adminKey(ctx: Context): String = sp(ctx).getString("adminKey", "") ?: ""
    fun setAdminKey(ctx: Context, v: String) = sp(ctx).edit().putString("adminKey", v).apply()
    /** Save every finished edit to the phone right away (on by default). */
    fun autoSave(ctx: Context): Boolean = sp(ctx).getBoolean("autoSave", true)
    fun setAutoSave(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("autoSave", v).apply()
}

class HttpError(val code: Int, message: String) : IOException(message)

data class AgentTask(
    val agent: String,
    val title: String,
    val task: String,
    val status: String,
    val summary: String?,
    val error: String?,
    val durationMs: Long?,
    val metrics: List<Pair<String, String>>,
)

data class Report(val caption: String, val hashtags: List<String>, val summary: String)

data class Job(
    val id: String,
    val kind: String,
    val originalName: String,
    val createdAt: String,
    val status: String,
    val tasks: List<AgentTask>,
    val finalOutput: String?,
    val report: Report?,
    val thumb: String? = null,
) {
    val busy get() = status == "queued" || status == "running"
}

private fun JSONObject.str(k: String): String? = if (has(k) && !isNull(k)) getString(k) else null

private fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }

private fun parseJob(o: JSONObject) = Job(
    id = o.getString("id"),
    kind = o.optString("kind", "video"),
    originalName = o.optString("originalName", "file"),
    createdAt = o.optString("createdAt", ""),
    status = o.optString("status", "queued"),
    tasks = (o.optJSONArray("tasks") ?: JSONArray()).objects().map { t ->
        val m = t.optJSONObject("metrics")
        AgentTask(
            agent = t.optString("agent"),
            title = t.optString("title"),
            task = t.optString("task"),
            status = t.optString("status"),
            summary = t.str("summary"),
            error = t.str("error"),
            durationMs = if (t.has("durationMs")) t.optLong("durationMs") else null,
            metrics = m?.keys()?.asSequence()?.map { it to m.get(it).toString() }?.toList() ?: emptyList(),
        )
    },
    finalOutput = o.str("finalOutput"),
    thumb = o.str("thumb"),
    report = o.optJSONObject("report")?.let { r ->
        Report(
            caption = r.optString("caption"),
            hashtags = (r.optJSONArray("hashtags") ?: JSONArray()).let { a -> (0 until a.length()).map { a.getString(it) } },
            summary = r.optString("summary"),
        )
    },
)

object Http {
    fun open(url: String, method: String = "GET", headers: Map<String, String> = emptyMap()): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 30_000
            readTimeout = 120_000
            headers.forEach { (k, v) -> setRequestProperty(k, v) }
        }

    /** Reads the response; throws HttpError with the server's message on 4xx/5xx. */
    fun read(c: HttpURLConnection): String {
        val code = c.responseCode
        val body = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
        c.disconnect()
        if (code >= 400) {
            val msg = runCatching { JSONObject(body).optString("error") }.getOrNull()?.takeIf { it.isNotBlank() }
            throw HttpError(code, msg ?: "Server error $code")
        }
        return body
    }

    fun get(url: String): String = read(open(url))

    fun send(url: String, method: String, body: ByteArray?, contentType: String = "application/json", headers: Map<String, String> = emptyMap()): String {
        val c = open(url, method, headers)
        if (body != null) {
            c.doOutput = true
            c.setRequestProperty("Content-Type", contentType)
            c.setFixedLengthStreamingMode(body.size)
            c.outputStream.use { it.write(body) }
        }
        return read(c)
    }

    fun postJson(url: String, json: JSONObject? = null, headers: Map<String, String> = emptyMap()): String =
        send(url, "POST", (json ?: JSONObject()).toString().toByteArray(), headers = headers)

    /** Download to a file, reporting progress 0..1. */
    fun download(url: String, to: File, onProgress: (Float) -> Unit = {}) {
        val c = open(url)
        if (c.responseCode >= 400) read(c)
        val total = c.contentLengthLong
        to.parentFile?.mkdirs()
        c.inputStream.use { input ->
            to.outputStream().use { out ->
                val buf = ByteArray(64 * 1024)
                var done = 0L
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    done += n
                    if (total > 0) onProgress(done.toFloat() / total)
                }
            }
        }
        c.disconnect()
    }
}

object Api {
    suspend fun jobs(server: String): List<Job> = withContext(Dispatchers.IO) {
        JSONArray(Http.get("$server/api/jobs")).objects().map(::parseJob)
    }

    suspend fun job(server: String, id: String): Job = withContext(Dispatchers.IO) {
        parseJob(JSONObject(Http.get("$server/api/jobs/$id")))
    }

    suspend fun health(server: String): JSONObject = withContext(Dispatchers.IO) { JSONObject(Http.get("$server/api/health")) }

    suspend fun music(server: String): List<String> = withContext(Dispatchers.IO) {
        val a = JSONArray(Http.get("$server/api/music"))
        (0 until a.length()).map { a.getString(it) }
    }

    /** How long a track is, in seconds (0 if unknown). */
    suspend fun musicLength(server: String, name: String): Double = withContext(Dispatchers.IO) {
        val enc = java.net.URLEncoder.encode(name, "UTF-8").replace("+", "%20")
        JSONObject(Http.get("$server/api/music/info?name=$enc")).optDouble("duration", 0.0)
    }

    /** Add your own music. Returns the track name to use as the "music" option. */
    suspend fun uploadMusic(server: String, name: String, bytes: ByteArray): String = withContext(Dispatchers.IO) {
        val enc = java.net.URLEncoder.encode(name, "UTF-8").replace("+", "%20")
        JSONObject(Http.send("$server/api/music/$enc", "PUT", bytes, "application/octet-stream")).getString("track")
    }

    suspend fun deploy(server: String, key: String): Unit = withContext(Dispatchers.IO) {
        Http.postJson("$server/api/admin/deploy", headers = mapOf("x-admin-key" to key))
        Unit
    }
}
