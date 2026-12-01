plugins {
    id("org.jetbrains.kotlin.jvm")
    application
}

kotlin { jvmToolchain(17) }

dependencies {
    implementation("org.nanohttpd:nanohttpd:2.3.1")
}

application { mainClass.set("org.luach.server.MainKt") }

// one runnable jar for the conformance run
tasks.register<Jar>("fatJar") {
    archiveFileName.set("luach-server.jar")
    manifest { attributes["Main-Class"] = "org.luach.server.MainKt" }
    duplicatesStrategy = DuplicatesStrategy.EXCLUDE
    from(sourceSets.main.get().output)
    dependsOn(configurations.runtimeClasspath)
    from({ configurations.runtimeClasspath.get().filter { it.name.endsWith("jar") }.map { zipTree(it) } })
}
