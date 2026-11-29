package com.sensengutierrez.agenteditor

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import android.webkit.JavascriptInterface
import java.util.Locale

/**
 * Lets the HQ page speak with Android's own text-to-speech (free, works offline, has Filipino voices).
 * The page calls window.AgentVoice.speak(text, "tl" | "en", pitch, rate, voiceIndex).
 */
class VoiceBridge(ctx: Context) : TextToSpeech.OnInitListener {
    private val tts = TextToSpeech(ctx.applicationContext, this)
    @Volatile private var ready = false

    override fun onInit(status: Int) {
        ready = status == TextToSpeech.SUCCESS
    }

    private fun voicesFor(lang: String): List<Voice> {
        val codes = if (lang == "tl") setOf("fil", "tl") else setOf("en")
        return runCatching {
            tts.voices.orEmpty()
                .filter { it.locale.language in codes && !it.isNetworkConnectionRequired }
                .sortedBy { it.name }
        }.getOrDefault(emptyList())
    }

    @JavascriptInterface
    fun speak(text: String, lang: String, pitch: Float, rate: Float, voice: Int) {
        if (!ready || tts.isSpeaking) return
        val voices = voicesFor(lang)
        if (voices.isNotEmpty()) {
            tts.voice = voices[voice.mod(voices.size)]
        } else {
            val locale = if (lang == "tl") Locale("fil", "PH") else Locale.US
            if (tts.setLanguage(locale) < 0) tts.setLanguage(Locale.US)
        }
        tts.setPitch(pitch)
        tts.setSpeechRate(rate)
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "hq")
    }

    @JavascriptInterface
    fun stop() {
        if (ready) tts.stop()
    }

    fun shutdown() = tts.shutdown()
}
