plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The version can be bumped from the command line to test "recovery after app update"
// without editing this file:
//   gradlew assembleDebug -PspikeVersionCode=2 -PspikeVersionName=0.1.1-spike
val spikeVersionCode = (project.findProperty("spikeVersionCode") as String?)?.toInt() ?: 1
val spikeVersionName = (project.findProperty("spikeVersionName") as String?) ?: "0.1.0-spike"

android {
    namespace = "org.luach.tv.spike"
    compileSdk = 35

    defaultConfig {
        applicationId = "org.luach.tv.spike"
        minSdk = 28
        targetSdk = 35
        versionCode = spikeVersionCode
        versionName = spikeVersionName
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            // Spike only: sign release with the debug key so it can be sideloaded as-is.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        buildConfig = true
    }
    lint {
        // Throwaway measurement build: never fail the build on lint.
        abortOnError = false
    }
}

dependencies {
    // No Google Play services / Firebase: the APK must run on Fire OS and plain AOSP boxes.
    implementation("androidx.core:core-ktx:1.13.1")
    // Tiny embedded HTTP server. We never call its multipart parser (session.parseBody);
    // request bodies are read manually in DeviceServer.readBody().
    implementation("org.nanohttpd:nanohttpd:2.3.1")
}
