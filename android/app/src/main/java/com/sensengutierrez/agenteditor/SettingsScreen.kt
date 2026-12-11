package com.sensengutierrez.agenteditor

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(server: String, onServerChange: (String) -> Unit, onUpdateFound: (Updater.Info) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var liveVersion by remember { mutableStateOf("…") }
    var deployReady by remember { mutableStateOf<Boolean?>(null) }
    var key by remember { mutableStateOf(Prefs.adminKey(ctx)) }
    var deployState by remember { mutableStateOf("") }
    var deploying by remember { mutableStateOf(false) }
    var serverField by remember { mutableStateOf(server) }
    var updateMsg by remember { mutableStateOf("") }
    var autoSave by remember { mutableStateOf(Prefs.autoSave(ctx)) }

    LaunchedEffect(server) {
        try {
            val h = Api.health(server)
            liveVersion = h.optString("version", "?")
            deployReady = h.optBoolean("deploy", false)
        } catch (e: Exception) {
            liveVersion = "offline"
        }
    }

    Column(
        Modifier.fillMaxSize().background(Bg).verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Settings", fontSize = 22.sp, fontWeight = FontWeight.Bold)

        Card {
            Label("💾 Auto-save")
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("I-save agad sa Gallery pag tapos ang edit", fontWeight = FontWeight.Bold)
                    Text(
                        "Nabubura ang files sa libreng server pag nag-restart ito, kaya dina-download agad sa phone mo (album \"AgentEditor\").",
                        color = Muted, fontSize = 13.sp,
                    )
                }
                Switch(
                    checked = autoSave,
                    onCheckedChange = { autoSave = it; Prefs.setAutoSave(ctx, it) },
                    colors = SwitchDefaults.colors(checkedTrackColor = Pink),
                )
            }
        }

        Card {
            Label("📱 App")
            KV("Version ng app", BuildConfig.VERSION_NAME)
            Button(
                onClick = {
                    updateMsg = "Chine-check..."
                    scope.launch {
                        val info = Updater.check()
                        if (info != null) {
                            updateMsg = ""
                            onUpdateFound(info)
                        } else {
                            updateMsg = "✓ Pinakabago na ang app mo"
                        }
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = Panel),
                shape = RoundedCornerShape(12.dp),
            ) { Text("Check for update") }
            if (updateMsg.isNotEmpty()) Text(updateMsg, color = if (updateMsg.startsWith("✓")) Green else Muted, fontSize = 13.sp)
        }

        Card {
            Label("🚀 Deploy ng site")
            KV("Live na version", liveVersion)
            when (deployReady) {
                false -> {
                    Text("Isang beses na setup sa Render:", color = Muted, fontSize = 13.sp)
                    Text(
                        "1. Render → tiktok-ig-video-agent → Settings → Deploy Hook → kopyahin ang URL\n" +
                            "2. Environment → Add Environment Variable:\n   RENDER_DEPLOY_HOOK_URL = yung kinopya mo\n   ADMIN_KEY = kahit anong PIN mo\n" +
                            "3. Save, hintayin mag-restart, balik dito.",
                        fontSize = 13.sp,
                    )
                }
                else -> {
                    OutlinedTextField(
                        value = key,
                        onValueChange = { key = it },
                        label = { Text("Admin key") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        enabled = key.isNotBlank() && !deploying,
                        onClick = {
                            Prefs.setAdminKey(ctx, key)
                            deploying = true
                            deployState = "Sinisimulan..."
                            scope.launch {
                                try {
                                    val from = liveVersion
                                    Api.deploy(server, key)
                                    deployState = "Nagde-deploy na... (3–6 mins). Pwede mo munang iwan."
                                    // Watch for the new version to come up.
                                    repeat(60) {
                                        delay(10_000)
                                        val v = runCatching { Api.health(server).optString("version") }.getOrNull()
                                        if (v != null && v != from) {
                                            liveVersion = v
                                            deployState = "✓ Live na ang $v!"
                                            deploying = false
                                            return@launch
                                        }
                                    }
                                    deployState = "Matagal. I-check sa Render dashboard."
                                } catch (e: Exception) {
                                    deployState = e.message ?: "Error"
                                }
                                deploying = false
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(containerColor = Pink),
                        shape = RoundedCornerShape(12.dp),
                    ) { Text("Deploy latest update", fontWeight = FontWeight.Bold) }
                }
            }
            if (deployState.isNotEmpty()) Text(deployState, color = if (deployState.startsWith("✓")) Green else Muted, fontSize = 13.sp)
        }

        Card {
            Label("🌐 Server")
            OutlinedTextField(
                value = serverField,
                onValueChange = { serverField = it },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                modifier = Modifier.fillMaxWidth(),
            )
            Row {
                TextButton(onClick = { onServerChange(serverField) }) { Text("I-save", color = Cyan) }
                TextButton(onClick = {
                    serverField = BuildConfig.DEFAULT_SERVER
                    onServerChange(BuildConfig.DEFAULT_SERVER)
                }) { Text("Default", color = Muted) }
            }
        }
    }
}

@Composable
fun KV(k: String, v: String) {
    Row(Modifier.fillMaxWidth()) {
        Text(k, modifier = Modifier.weight(1f), fontSize = 14.sp)
        Text(v, fontFamily = FontFamily.Monospace, fontSize = 13.sp)
    }
}
