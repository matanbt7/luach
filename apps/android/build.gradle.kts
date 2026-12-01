// Versions pinned here (same as the spike). :server is plain Kotlin/JVM (runs on the PC for the
// conformance suite); :app is the Android TV app that embeds it.
plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
    id("org.jetbrains.kotlin.jvm") version "1.9.24" apply false
}
