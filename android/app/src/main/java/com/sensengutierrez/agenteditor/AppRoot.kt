package com.sensengutierrez.agenteditor

import android.Manifest
import android.content.res.Configuration
import android.annotation.SuppressLint
import android.net.Uri
import android.os.Build
import android.view.ViewGroup
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class Tab(val label: String) { HQ("HQ"), Upload("Upload"), Gallery("Gallery"), Jobs("Reports"), Settings("Settings") }

@Composable
fun AppRoot(shared: MutableState<List<Uri>>, openJob: MutableState<String?>) {
    val ctx = LocalContext.current
    var tab by rememberSaveable { mutableStateOf(Tab.HQ) }
    var server by remember { mutableStateOf(Prefs.server(ctx)) }
    var update by remember { mutableStateOf<Updater.Info?>(null) }

    // Ask once for notifications so upload progress shows in the status bar.
    val notifPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= 33) notifPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        update = Updater.check()
    }
    // Edits still running (e.g. started before this update or from the website): save them when they finish.
    LaunchedEffect(server) {
        try {
            Api.jobs(server).filter { it.busy }.forEach { AutoSaveWorker.enqueue(ctx, it.id) }
        } catch (_: Exception) {
            // Server asleep or offline; the job screen saves it too.
        }
    }
    LaunchedEffect(shared.value) { if (shared.value.isNotEmpty()) tab = Tab.Upload }
    LaunchedEffect(openJob.value) { if (openJob.value != null) tab = Tab.Jobs }

    val job = openJob.value
    BackHandler(enabled = job != null || tab != Tab.HQ) {
        if (job != null) openJob.value = null else tab = Tab.HQ
    }

    val hq = rememberHQWeb(server)
    val landscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    val select: (Tab) -> Unit = { t ->
        tab = t
        if (t != Tab.Jobs) openJob.value = null
    }
    val content: @Composable () -> Unit = {
        Box(Modifier.fillMaxSize()) {
            // The 3D HQ stays loaded so switching back to it is instant.
            HQWeb(hq, visible = tab == Tab.HQ)
            when (tab) {
                Tab.HQ -> {}
                Tab.Upload -> UploadScreen(
                    server = server,
                    preselected = shared.value,
                    onConsumed = { shared.value = emptyList() },
                    onOpenJob = { openJob.value = it; tab = Tab.Jobs },
                )
                Tab.Gallery -> GalleryScreen(server, onOpen = { openJob.value = it; tab = Tab.Jobs })
                Tab.Jobs -> if (job != null) JobScreen(server, job, onBack = { openJob.value = null })
                    else JobsScreen(server, onOpen = { openJob.value = it })
                Tab.Settings -> SettingsScreen(
                    server = server,
                    onServerChange = { Prefs.setServer(ctx, it); server = Prefs.server(ctx) },
                    onUpdateFound = { update = it },
                )
            }
        }
    }

    if (landscape) {
        // Landscape: tabs move to a slim rail on the left so the HQ gets the full height.
        Row(Modifier.fillMaxSize().background(Bg).windowInsetsPadding(WindowInsets.systemBars)) {
            NavigationRail(containerColor = Panel) {
                Spacer(Modifier.weight(1f))
                Tab.entries.forEach { t ->
                    NavigationRailItem(
                        selected = tab == t,
                        onClick = { select(t) },
                        icon = { TabIcon(t) },
                        label = { Text(t.label) },
                        colors = NavigationRailItemDefaults.colors(indicatorColor = Pink.copy(alpha = 0.25f)),
                    )
                }
                Spacer(Modifier.weight(1f))
            }
            Box(Modifier.weight(1f).fillMaxSize()) { content() }
        }
    } else {
        Scaffold(
            containerColor = Bg,
            bottomBar = {
                NavigationBar(containerColor = Panel) {
                    Tab.entries.forEach { t ->
                        NavigationBarItem(
                            selected = tab == t,
                            onClick = { select(t) },
                            icon = { TabIcon(t) },
                            label = { Text(t.label) },
                            colors = NavigationBarItemDefaults.colors(indicatorColor = Pink.copy(alpha = 0.25f)),
                        )
                    }
                }
            },
        ) { pad ->
            Box(Modifier.padding(pad).fillMaxSize()) { content() }
        }
    }

    update?.let { info -> UpdateDialog(info, onDismiss = { update = null }) }
}

@Composable
private fun TabIcon(t: Tab) = when (t) {
    Tab.HQ -> Icon(Icons.Filled.Home, contentDescription = t.label)
    Tab.Upload -> Icon(Icons.Filled.Add, contentDescription = t.label)
    // No picture icon in the core icon set; an emoji reads clearly.
    Tab.Gallery -> Text("🖼️", fontSize = 20.sp)
    Tab.Jobs -> Icon(Icons.AutoMirrored.Filled.List, contentDescription = t.label)
    Tab.Settings -> Icon(Icons.Filled.Settings, contentDescription = t.label)
}

class HQWebState(val web: WebView, val voice: VoiceBridge) {
    var loading by mutableStateOf(true)
}

/** One WebView for the whole app, so rotating or switching tabs never reloads the HQ. */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun rememberHQWeb(server: String): HQWebState {
    val ctx = LocalContext.current
    return remember(server) {
        val web = WebView(ctx)
        val voice = VoiceBridge(ctx)
        val state = HQWebState(web, voice)
        web.apply {
            setBackgroundColor(android.graphics.Color.rgb(15, 15, 20))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            // Let the HQ play its sounds without waiting for a tap.
            settings.mediaPlaybackRequiresUserGesture = false
            addJavascriptInterface(voice, "AgentVoice")
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    state.loading = false
                    sendViewport(web)
                }
            }
            // Tell the page its real size every time the WebView is laid out (e.g. after turning
            // the phone). The WebView can keep reporting the landscape size to CSS, which left the
            // portrait HQ with the agent list covering the office.
            addOnLayoutChangeListener { v, l, t, r, b, oldL, oldT, oldR, oldB ->
                if (r - l != oldR - oldL || b - t != oldB - oldT) sendViewport(v as WebView)
            }
            loadUrl("$server/?embed=1#/")
        }
        state
    }
}

/** Pass the WebView's size in CSS pixels to the page (web/src/viewport.ts). */
private fun sendViewport(web: WebView) {
    val d = web.resources.displayMetrics.density
    val w = (web.width / d).toInt()
    val h = (web.height / d).toInt()
    if (w <= 0 || h <= 0) return
    web.evaluateJavascript(
        "window.__appViewport={w:$w,h:$h};window.dispatchEvent(new Event('appviewport'))",
        null,
    )
}

@Composable
fun HQWeb(state: HQWebState, visible: Boolean) {
    val web = state.web
    LaunchedEffect(visible) {
        if (visible) web.onResume() else {
            web.onPause()
            state.voice.stop()
        }
    }
    // App in the background: pause the HQ and stop any voice.
    val owner = LocalLifecycleOwner.current
    DisposableEffect(owner, visible) {
        val obs = LifecycleEventObserver { _, e ->
            when (e) {
                Lifecycle.Event.ON_STOP -> {
                    web.onPause()
                    state.voice.stop()
                }
                Lifecycle.Event.ON_START -> if (visible) web.onResume()
                else -> {}
            }
        }
        owner.lifecycle.addObserver(obs)
        onDispose { owner.lifecycle.removeObserver(obs) }
    }
    if (!visible) return
    // After turning the phone, re-attach the page and tell it the new size, so the portrait
    // layout doesn't keep the landscape one (agent list covering the office, half-empty screen).
    val orientation = LocalConfiguration.current.orientation
    LaunchedEffect(orientation) {
        for (wait in listOf(150L, 600L, 1500L)) {
            delay(wait)
            web.requestLayout()
            sendViewport(web)
        }
    }
    Box(Modifier.fillMaxSize()) {
        key(orientation) {
            AndroidView(
                factory = {
                    (web.parent as? ViewGroup)?.removeView(web)
                    web
                },
                modifier = Modifier.fillMaxSize(),
            )
        }
        if (state.loading) {
            Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                CircularProgressIndicator(color = Pink)
                Text("Ginigising ang server... (hanggang 1 minuto)", color = Muted, modifier = Modifier.padding(top = 12.dp))
            }
        }
    }
}

@Composable
fun UpdateDialog(info: Updater.Info, onDismiss: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var progress by remember { mutableStateOf<Float?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = { if (progress == null) onDismiss() },
        title = { Text("May bagong update! (v${info.versionName})") },
        text = {
            Column {
                Text(info.notes.ifBlank { "Mas bagong version ng Agent Editor." })
                progress?.let {
                    LinearProgressIndicator(progress = { it }, modifier = Modifier.padding(top = 12.dp), color = Pink)
                    Text("Dina-download... ${(it * 100).toInt()}%", color = Muted)
                }
                error?.let { Text(it, color = Red) }
            }
        },
        confirmButton = {
            TextButton(enabled = progress == null, onClick = {
                progress = 0f
                error = null
                scope.launch {
                    try {
                        val apk = Updater.download(ctx, info) { p -> progress = p }
                        if (!Updater.install(ctx, apk)) error = "I-allow ang \"Install unknown apps\" para sa Agent Editor, tapos pindutin ulit ang Update."
                    } catch (e: Exception) {
                        error = e.message ?: "Hindi na-download"
                    }
                    progress = null
                }
            }) { Text("Update na") }
        },
        dismissButton = { TextButton(enabled = progress == null, onClick = onDismiss) { Text("Mamaya") } },
    )
}
