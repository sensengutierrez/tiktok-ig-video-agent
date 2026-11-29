package com.sensengutierrez.agenteditor

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.mutableStateOf
import androidx.core.content.IntentCompat

class MainActivity : ComponentActivity() {
    /** Files shared into the app from the gallery, waiting on the Upload screen. */
    private val shared = mutableStateOf<List<Uri>>(emptyList())
    /** Job to open (from a "done uploading" notification). */
    private val openJob = mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handle(intent)
        setContent {
            AgentEditorTheme {
                AppRoot(shared = shared, openJob = openJob)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    private fun handle(intent: Intent?) {
        intent ?: return
        intent.getStringExtra(EXTRA_JOB)?.let { openJob.value = it }
        val uris = when (intent.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE ->
                IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)?.toList() ?: emptyList()
            else -> emptyList()
        }
        if (uris.isNotEmpty()) shared.value = uris
    }

    companion object {
        const val EXTRA_JOB = "job"
    }
}
