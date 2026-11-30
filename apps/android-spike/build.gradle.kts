// Root build file. Versions pinned here; module config lives in app/build.gradle.kts.
// AGP 8.5.x needs Gradle >= 8.7 and JDK 17 (see gradle/wrapper/gradle-wrapper.properties).
plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
