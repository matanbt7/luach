plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// gradlew :app:assembleRelease -PluachVersionCode=2 -PluachVersionName=0.1.1
val luachVersionCode = (project.findProperty("luachVersionCode") as String?)?.toInt() ?: 1
val luachVersionName = (project.findProperty("luachVersionName") as String?) ?: "0.1.0"

// The board, the phone admin and the contract schemas are built elsewhere and copied into the APK:
//   apps/web/dist            -> assets/www       (npm run build -w @luach/web)
//   packages/contract/schema -> assets/contract  (npx tsx packages/contract/scripts/export-json-schema.ts)
val repo = rootDir.resolve("../..")
val generatedAssets = layout.buildDirectory.dir("generated/luach-assets")
val copyLuachAssets by tasks.registering(Sync::class) {
    from(repo.resolve("apps/web/dist")) { into("www") }
    from(repo.resolve("packages/contract/schema")) { into("contract") }
    into(generatedAssets)
    doFirst {
        check(repo.resolve("apps/web/dist/board.html").isFile) { "build the board first: npm run build -w @luach/web" }
        check(repo.resolve("packages/contract/schema/contract-meta.json").isFile) { "export the contract schemas first" }
    }
}

android {
    namespace = "org.luach.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "org.luach.tv"
        minSdk = 28
        targetSdk = 35
        versionCode = luachVersionCode
        versionName = luachVersionName
    }

    sourceSets["main"].assets.srcDir(generatedAssets)

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Until a real release key exists: signed with the debug key so it can be sideloaded.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { buildConfig = true }
    lint { abortOnError = false }
}

tasks.named("preBuild") { dependsOn(copyLuachAssets) }

dependencies {
    // No Google Play services / Firebase: the APK must run on Fire OS and plain AOSP boxes.
    implementation(project(":server"))
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("org.nanohttpd:nanohttpd:2.3.1")
}
