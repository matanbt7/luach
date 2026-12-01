package org.luach.server

import java.io.File

/**
 * Runs the Kotlin device server on a PC (tests: packages/conformance against the same code the TV runs).
 *   java -jar luach-server.jar --data <dir> --schema <packages/contract/schema> [--static <dir>] [--port 8770] [--test]
 */
fun main(args: Array<String>) {
    fun arg(name: String): String? = args.indexOf(name).takeIf { it >= 0 }?.let { args.getOrNull(it + 1) }
    val schemaDir = File(arg("--schema") ?: error("--schema <dir> is required"))
    val opts = ServerOptions(
        dataDir = File(arg("--data") ?: "./.luach-data-kt").also { it.mkdirs() },
        contract = Contract { name -> File(schemaDir, name).readText() },
        static = arg("--static")?.let { FolderStatic(File(it)) },
        testMode = "--test" in args,
        platform = "jvm",
        log = { println(it) },
    )
    val server = DeviceServer(opts, arg("--host") ?: "127.0.0.1", (arg("--port") ?: "8770").toInt()).startServer()
    println("listening on ${server.listeningPort}")
    Runtime.getRuntime().addShutdownHook(Thread { server.stopServer() })
    Thread.currentThread().join()
}
