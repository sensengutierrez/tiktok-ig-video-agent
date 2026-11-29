package com.sensengutierrez.agenteditor

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val Pink = Color(0xFFFF3B6B)
val Cyan = Color(0xFF25F4EE)
val Green = Color(0xFF3DDC84)
val Red = Color(0xFFFF5555)
val Bg = Color(0xFF0F0F14)
val Panel = Color(0xFF191922)
val Line = Color(0xFF2A2A36)
val Muted = Color(0xFF9A9AAB)

@Composable
fun AgentEditorTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Pink,
            onPrimary = Color.White,
            secondary = Cyan,
            background = Bg,
            onBackground = Color(0xFFF1F1F5),
            surface = Bg,
            onSurface = Color(0xFFF1F1F5),
            surfaceVariant = Panel,
            onSurfaceVariant = Muted,
            surfaceContainer = Panel,
            outline = Line,
            error = Red,
        ),
        content = content,
    )
}
