plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// CI passes the run number so every build is newer than the last one (needed for auto-update).
val buildNumber = (System.getenv("APP_BUILD") ?: "1").toInt()

android {
    namespace = "com.sensengutierrez.agenteditor"
    compileSdk = 35

    defaultConfig {
        // Same id as the old web-wrapper app, so this installs over it.
        applicationId = "com.sensengutierrez.agenteditor"
        minSdk = 26
        targetSdk = 35
        versionCode = 100 + buildNumber
        versionName = "2.0.$buildNumber"
        buildConfigField("String", "DEFAULT_SERVER", "\"https://tiktok-ig-video-agent.onrender.com\"")
        buildConfigField("String", "UPDATE_URL", "\"https://github.com/sensengutierrez/tiktok-ig-video-agent/releases/download/apk-latest/version.json\"")
    }

    signingConfigs {
        // A fixed key kept in the repo (not secret), so each new APK can update the installed one.
        create("shared") {
            storeFile = file("../signing.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("shared")
        }
        debug {
            signingConfig = signingConfigs.getByName("shared")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("io.coil-kt:coil-compose:2.7.0")
    implementation("io.coil-kt:coil-video:2.7.0")
}
