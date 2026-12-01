package org.luach.server

import fi.iki.elonen.NanoHTTPD
import java.io.ByteArrayInputStream
import java.io.File
import java.net.Inet4Address
import java.net.NetworkInterface
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction

/** Where board.html / admin.html / assets come from (a folder on the PC, the APK's assets on Android). */
fun interface StaticSource { fun read(segments: List<String>): ByteArray? }

class FolderStatic(root: File) : StaticSource {
    private val real = root.canonicalFile
    override fun read(segments: List<String>): ByteArray? {
        val f = File(real, segments.joinToString(File.separator)).canonicalFile
        if (!f.path.startsWith(real.path + File.separator) || !f.isFile || f.length() > 50L * 1024 * 1024) return null
        return f.readBytes()
    }
}

class ServerOptions(
    val dataDir: File,
    val contract: Contract,
    val static: StaticSource?,
    val testMode: Boolean = false,
    val internalSecret: String = randomB64url(32),
    val exposeInternalSecret: Boolean = true,
    val platform: String = "jvm",
    val clock: () -> Long = { System.currentTimeMillis() },
    val log: (String) -> Unit = {},
    /** the board's liveness ping (/internal/heartbeat): the Android watchdog reloads a board that stops */
    val onHeartbeat: (String?) -> Unit = {},
)

/**
 * The device API (packages/contract/src/api.ts) in Kotlin, for the Android TV app. Same rules as
 * packages/server-node (checked by packages/conformance): Host allow-list, same-origin writes, Bearer
 * tokens, loopback-only /internal/..., and the holy lock (423 inside a window, 503 when unknown).
 */
class DeviceServer(private val o: ServerOptions, host: String, port: Int) : NanoHTTPD(host, port) {
    private val c = o.contract
    private val L = c.limits
    private var skewMs = 0L
    private fun deviceNow() = o.clock() + skewMs
    private val deviceStore = DeviceStore(o.dataDir)
    private val device: DeviceState = deviceStore.load().also { deviceStore.save(it) }
    private val docs = DocStore(o.dataDir, c.limit("docRevisionsKept").toInt())
    private val assets = AssetStore(o.dataDir, c.limit("assetQuotaBytes"))
    private val hub = EventHub(c.limit("maxSseClients").toInt(), c.limit("sseKeepaliveMs"))
    private val pairing = Pairing(::deviceNow, c.limit("pairCodeTtlMs"), c.limit("pairMaxFailuresPerWindow").toInt(),
        c.limit("pairWindowMs"), c.limit("pairLockoutMs"), c.limit("pairMaxFailuresPerCode").toInt())
    private val docLock = Any()
    private var lastHeartbeat: Long? = null
    private var lastLockKey = ""
    private val lockTimer = java.util.Timer("luach-lock", true)
    private val internalHeader = (c.meta["internalSecretHeader"] as String).lowercase()

    init {
        Lock.horizonMs = c.holyMs("scheduleHorizonMs")
        lastLockKey = lockKey(lockNow())
    }

    val internalSecret: String get() = o.internalSecret
    private fun effectiveNow() = deviceNow() + device.timeOffsetMs
    private fun lockNow() = Lock.state(device.holy, effectiveNow())
    private fun lockKey(l: Map<String, Any?>) = "${l["locked"]}|${l["until"]}|${l["stale"]}|${l["validTo"]}"
    private fun checkLockChange() {
        val l = lockNow(); val k = lockKey(l)
        if (k != lastLockKey) { lastLockKey = k; hub.emit("lock-changed", l) }
    }
    private fun saveDevice() = synchronized(device) { deviceStore.save(device) }
    private fun requireUnlocked() { Lock.mutationGate(device.holy, effectiveNow())?.let { throw it } }

    fun startServer(): DeviceServer {
        start(SOCKET_READ_TIMEOUT, false)
        lockTimer.schedule(object : java.util.TimerTask() { override fun run() { runCatching { checkLockChange() } } }, 1000, 1000)
        o.log("luach device server on port $listeningPort")
        return this
    }
    fun stopServer() { lockTimer.cancel(); hub.closeAll(); stop() }

    // gzip would buffer the SSE stream (NanoHTTPD gzips text/* by default)
    override fun useGzipWhenAccepted(r: Response): Boolean = false

    // ------------------------------------------------------------ responses
    private class St(private val code: Int) : Response.IStatus {
        override fun getRequestStatus() = code
        override fun getDescription() = "$code"
    }
    private fun json(data: Any?, status: Int = 200, headers: Map<String, String> = emptyMap()): Response {
        val r = newFixedLengthResponse(St(status), "application/json; charset=utf-8", Json.write(data))
        r.addHeader("cache-control", "no-store")
        headers.forEach { (k, v) -> r.addHeader(k, v) }
        return r
    }
    private fun error(e: ApiError): Response {
        val body = jobj("error" to e.code, "message" to (e.message ?: "")).also { it.putAll(e.extra) }
        val h = (e.extra["retryAfterSec"] as? Number)?.let { mapOf("retry-after" to it.toString()) } ?: emptyMap()
        return json(body, c.status(e.code), h)
    }
    private fun secure(r: Response): Response {
        r.addHeader("x-content-type-options", "nosniff")
        r.addHeader("referrer-policy", "no-referrer")
        r.addHeader("cross-origin-resource-policy", "same-origin")
        r.addHeader("x-frame-options", "DENY")
        return r
    }

    // ------------------------------------------------------------ request helpers
    private class Req(val s: IHTTPSession) {
        val path: String = s.uri ?: "/"
        val method: Method = s.method
        fun header(name: String): String? = s.headers[name.lowercase()]
        fun query(name: String): String? = s.parameters[name]?.firstOrNull()
        var token: TokenRecord? = null
    }

    private fun readBody(r: Req, max: Long): ByteArray {
        val len = r.header("content-length")?.let { it.toLongOrNull() ?: throw ApiError("VALIDATION", "bad Content-Length") } ?: 0L
        if (len < 0) throw ApiError("VALIDATION", "bad Content-Length")
        if (len > max) throw ApiError("TOO_LARGE", "body larger than $max bytes")
        val buf = ByteArray(len.toInt())
        var off = 0
        val input = r.s.inputStream
        while (off < buf.size) { val n = input.read(buf, off, buf.size - off); if (n < 0) break; off += n }
        return if (off == buf.size) buf else buf.copyOf(off)
    }
    private fun readJson(r: Req, max: Long): Any? {
        val b = readBody(r, max)
        if (b.isEmpty()) return LinkedHashMap<String, Any?>()
        try {
            val text = Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(b)).toString()
            return Json.parse(text)
        } catch (_: CharacterCodingException) { throw ApiError("VALIDATION", "body is not valid UTF-8 JSON") } catch (_: JsonError) { throw ApiError("VALIDATION", "body is not valid UTF-8 JSON") }
    }

    // ------------------------------------------------------------ host / origin / loopback
    private val v4 = Regex("^(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)(\\.(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)){3}$")
    private fun isV6(s: String) = s.contains(':') && Regex("^[0-9a-fA-F:.]+$").matches(s) && runCatching { java.net.InetAddress.getByName(s) }.isSuccess
    private fun hostName(host: String): String? {
        Regex("^\\[([0-9a-fA-F:.]+)\\](?::(\\d{1,5}))?$").matchEntire(host)?.let { return if (isV6(it.groupValues[1])) it.groupValues[1].lowercase() else null }
        val m = Regex("^([^:\\[\\]]+)(?::(\\d{1,5}))?$").matchEntire(host) ?: return null
        return m.groupValues[1].lowercase().removeSuffix(".")
    }
    private fun allowedHost(host: String?): Boolean {
        if (host == null || host.length > 255) return false
        val n = hostName(host) ?: return false
        if (n == "localhost" || v4.matches(n) || isV6(n)) return true
        return Regex("^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+local$", RegexOption.IGNORE_CASE).matches(n)
    }
    private fun loopbackAddr(a: String?): Boolean {
        if (a == null) return false
        val x = a.lowercase()
        if (x == "::1" || x == "0:0:0:0:0:0:0:1") return true
        val v = x.removePrefix("::ffff:")
        return v4.matches(v) && v.startsWith("127.")
    }
    private fun loopbackHost(host: String?): Boolean { val n = host?.let { hostName(it) }; return n == "localhost" || loopbackAddr(n) }
    private fun sameOrigin(origin: String, host: String): Boolean = runCatching {
        val u = java.net.URI(origin)
        (u.scheme == "http" || u.scheme == "https") && (u.rawAuthority ?: "").lowercase() == host.lowercase()
    }.getOrDefault(false)

    // ------------------------------------------------------------ tokens
    private fun mintToken(name: String, replaceSameName: Boolean): Map<String, Any?> {
        val token = randomB64url(32)
        synchronized(device) {
            if (replaceSameName) device.tokens.removeAll { it.name == name }
            val rec = TokenRecord(randomB64url(6).replace("-", "a").replace("_", "b").lowercase().take(12), name, sha256hex(token), iso(deviceNow()), null)
            device.tokens.add(rec)
            while (device.tokens.size > c.limit("maxTokens")) device.tokens.remove(device.tokens.minByOrNull { parseIso(it.lastSeen ?: it.createdAt) })
            return jobj("token" to token, "tokenId" to rec.id)
        }
    }
    private fun findToken(r: Req, allowQuery: Boolean): TokenRecord? {
        val h = r.header("authorization")
        val presented = if (h != null) Regex("^Bearer\\s+([A-Za-z0-9_-]{20,100})\\s*$").matchEntire(h)?.groupValues?.get(1)
        else if (allowQuery) r.query("access_token") else null
        if (presented == null || presented.length > 100) return null
        val hash = sha256hex(presented)
        return synchronized(device) { device.tokens.firstOrNull { safeEqual(it.hash, hash) } }
    }

    // ------------------------------------------------------------ dispatch
    override fun serve(session: IHTTPSession): Response {
        val r = Req(session)
        val res = try {
            route(r)
        } catch (e: ApiError) {
            error(e).also { if (e.code == "TOO_LARGE") it.closeConnection(true) }
        } catch (e: Exception) {
            o.log("error ${r.method} ${r.path}: $e")
            error(ApiError("INTERNAL", "internal error"))
        }
        return secure(res)
    }

    private fun route(r: Req): Response {
        if (!allowedHost(r.header("host"))) throw ApiError("FORBIDDEN", "Host must be an IP address, localhost or *.local")
        if (r.method != Method.GET && r.method != Method.HEAD) {
            val origin = r.header("origin")
            if (origin != null && !sameOrigin(origin, r.header("host")!!)) throw ApiError("FORBIDDEN", "cross-origin request")
        }
        val p = r.path
        if (p.startsWith("/api/") && p != "/api/info" && p != "/api/pair") {
            val allowQuery = r.method == Method.GET && (p == "/api/events" || p.startsWith("/api/assets/"))
            val rec = findToken(r, allowQuery) ?: throw ApiError("UNAUTHORIZED", "missing or invalid token")
            r.token = rec
            val now = deviceNow()
            if (rec.lastSeen == null || now - parseIso(rec.lastSeen!!) > 60_000) { rec.lastSeen = iso(now); runCatching { saveDevice() } }
        }
        val m = r.method
        return when {
            p == "/api/info" && m == Method.GET -> info()
            p == "/api/pair" && m == Method.POST -> pair(r)
            p.startsWith("/api/docs/") && m == Method.GET -> getDoc(p.removePrefix("/api/docs/"))
            p.startsWith("/api/docs/") && m == Method.PUT -> putDoc(r, p.removePrefix("/api/docs/"))
            p == "/api/docs:batch" && m == Method.POST -> batch(r)
            p.startsWith("/api/assets/") -> asset(r, p.removePrefix("/api/assets/"))
            p == "/api/time" && m == Method.POST -> time(r, gated = true)
            p == "/api/events" && m == Method.GET -> events()
            p == "/api/tokens" && m == Method.GET -> json(device.tokens.map { jobj("id" to it.id, "name" to it.name, "createdAt" to it.createdAt, "lastSeen" to it.lastSeen, "current" to (it.id == r.token!!.id)) })
            p.startsWith("/api/tokens/") && m == Method.DELETE -> { requireUnlocked(); dropToken(p.removePrefix("/api/tokens/")) }
            p == "/api/tokens" && m == Method.DELETE -> { requireUnlocked(); synchronized(device) { device.tokens.removeAll { it.id != r.token!!.id } }; saveDevice(); noContent() }
            p == "/internal/secret" && m == Method.GET -> secret(r)
            p.startsWith("/internal/") -> internal(r)
            p == "/__test/clock" && m == Method.POST && o.testMode -> testClock(r)
            p.startsWith("/api/") || p.startsWith("/internal/") || p.startsWith("/__test/") -> throw ApiError("NOT_FOUND", "no route ${m.name} $p")
            m == Method.GET || m == Method.HEAD -> static(p)
            else -> throw ApiError("NOT_FOUND", "no route ${m.name} $p")
        }
    }

    private fun noContent(): Response = newFixedLengthResponse(St(204), "text/plain", "").also { it.addHeader("cache-control", "no-store") }

    private fun info(): Response = json(jobj(
        "app" to "luach", "apiVersion" to c.apiVersion, "serverVersion" to "0.1.0", "platform" to o.platform,
        "deviceId" to device.deviceId, "now" to effectiveNow(), "deviceNow" to deviceNow(), "timeOffsetMs" to device.timeOffsetMs,
        "lock" to lockNow(), "schemaVersions" to c.docNames.associateWith { c.current(it) },
        "lanAddresses" to lanAddresses(), "port" to listeningPort, "testMode" to o.testMode,
        "boardHeartbeatAt" to lastHeartbeat?.let { iso(it) },
    ))

    private fun pair(r: Req): Response {
        requireUnlocked()
        val req = c.parse("pair-request", readJson(r, 4096), "pair request") { v, out ->
            if ((v["code"] == null) == (v["nonce"] == null)) out.add(Issue(emptyList(), "send exactly one of code or nonce"))
        }
        pairing.redeem(req["code"].str(), req["nonce"].str())?.let { throw it }
        val minted = mintToken(req["clientName"].str()!!, false)
        saveDevice()
        return json(minted)
    }

    // ------------------------------------------------------------ documents
    private fun docName(n: String): String = if (n in c.docNames) n else throw ApiError("NOT_FOUND", "no document \"${n.take(40)}\"")

    private fun migrateAndValidate(name: String, schemaVersion: Int, data: Any?, prefix: List<Any>): Any? {
        val migrated = try { c.migrate(name, schemaVersion, data) } catch (e: SchemaError) { throw ApiError(e.code, e.message ?: "") }
        val issues = c.validateDoc(name, migrated)
        if (issues.isNotEmpty()) throw ApiError("VALIDATION", "invalid $name", jobj("issues" to issues.take(50).map { Issue(prefix + it.path, it.message).toJson() }))
        return migrated
    }

    private fun getDoc(n: String): Response {
        val name = docName(n)
        val stored = docs.get(name) ?: throw ApiError("NOT_FOUND", "$name has not been written yet")
        val doc = if (stored.schemaVersion < c.current(name)) Envelope(stored.rev, c.current(name), c.migrate(name, stored.schemaVersion, stored.data)) else stored
        return json(doc.toJson(), 200, mapOf("etag" to "\"${doc.rev}\""))
    }

    private fun ifMatch(h: String?): Int {
        h ?: throw ApiError("REV_REQUIRED", "send If-Match: <rev> (0 to create)")
        val m = Regex("^\\s*(?:W/)?\"?(\\d{1,15})\"?\\s*$").matchEntire(h) ?: throw ApiError("VALIDATION", "If-Match must be a revision number")
        return m.groupValues[1].toLong().toInt()
    }

    private fun putDoc(r: Req, n: String): Response {
        val name = docName(n)
        val expect = ifMatch(r.header("if-match"))
        requireUnlocked()
        val put = c.parse("doc-put-request", readJson(r, minOf(c.maxBytes(name), c.limit("jsonBodyBytes"))), "document")
        val data = migrateAndValidate(name, put["schemaVersion"].num()!!.toLong().toInt(), put["data"], listOf("data"))
        val next = synchronized(docLock) {
            requireUnlocked()
            val cur = docs.get(name)?.rev ?: 0
            if (expect != cur) throw ApiError("REV_CONFLICT", "$name is at rev $cur", jobj("rev" to cur))
            Envelope(cur + 1, c.current(name), data).also { docs.write(listOf(name to it)) }
        }
        hub.emit("doc-changed", jobj("name" to name, "rev" to next.rev))
        if (name == "wizard") hub.emit("wizard", jobj("rev" to next.rev))
        return json(jobj("rev" to next.rev, "schemaVersion" to next.schemaVersion), 200, mapOf("etag" to "\"${next.rev}\""))
    }

    private fun batch(r: Req): Response {
        requireUnlocked()
        val b = c.parse("batch-request", readJson(r, c.limit("batchBodyBytes")), "batch") { v, out ->
            val names = v["docs"].list()!!.map { it.obj()!!["name"] }
            if (names.toSet().size != names.size) out.add(Issue(listOf("docs"), "each document at most once"))
        }
        val prepared = b["docs"].list()!!.mapIndexed { i, d ->
            val o = d.obj()!!
            val name = o["name"].str()!!
            if (Json.write(o["data"]).toByteArray().size > c.maxBytes(name)) throw ApiError("TOO_LARGE", "$name larger than ${c.maxBytes(name)} bytes")
            Triple(name, o["ifMatch"].num()?.toLong()?.toInt(), migrateAndValidate(name, o["schemaVersion"].num()!!.toLong().toInt(), o["data"], listOf("docs", i, "data")))
        }
        val written = synchronized(docLock) {
            requireUnlocked()
            val out = prepared.map { (name, im, data) ->
                val cur = docs.get(name)?.rev ?: 0
                if (im != null && im != cur) throw ApiError("REV_CONFLICT", "$name is at rev $cur", jobj("rev" to cur))
                name to Envelope(cur + 1, c.current(name), data)
            }
            docs.write(out)
            out
        }
        for ((name, e) in written) {
            hub.emit("doc-changed", jobj("name" to name, "rev" to e.rev))
            if (name == "wizard") hub.emit("wizard", jobj("rev" to e.rev))
        }
        return json(jobj("docs" to written.map { (n, e) -> jobj("name" to n, "rev" to e.rev, "schemaVersion" to e.schemaVersion) }))
    }

    // ------------------------------------------------------------ assets
    private fun sniff(b: ByteArray): String? = when {
        b.size >= 3 && b[0] == 0xff.toByte() && b[1] == 0xd8.toByte() && b[2] == 0xff.toByte() -> "image/jpeg"
        b.size >= 8 && b.copyOf(8).contentEquals(byteArrayOf(0x89.toByte(), 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) -> "image/png"
        b.size >= 12 && b[0] == 0x52.toByte() && b[1] == 0x49.toByte() && b[2] == 0x46.toByte() && b[3] == 0x46.toByte()
            && b[8] == 0x57.toByte() && b[9] == 0x45.toByte() && b[10] == 0x42.toByte() && b[11] == 0x50.toByte() -> "image/webp"
        else -> null
    }

    private fun asset(r: Req, raw: String): Response {
        if (!Regex("^[0-9a-f]{64}$").matches(raw)) throw ApiError("NOT_FOUND", "asset ids are 64 lower-case hex chars")
        return when (r.method) {
            Method.PUT -> {
                requireUnlocked()
                val type = (r.header("content-type") ?: "").substringBefore(';').trim().lowercase()
                if (type !in c.assetTypes) throw ApiError("UNSUPPORTED_MEDIA", "Content-Type must be one of ${c.assetTypes.joinToString(", ")}")
                val body = readBody(r, c.limit("assetBytes"))
                if (sniff(body) != type) throw ApiError("UNSUPPORTED_MEDIA", "body is not a valid $type")
                if (sha256hex(body) != raw) throw ApiError("HASH_MISMATCH", "SHA-256 of the body does not match the URL")
                val existed = assets.put(raw, body)
                json(jobj("sha256" to raw, "size" to body.size, "type" to type), if (existed) 200 else 201)
            }
            Method.GET -> {
                val b = assets.get(raw) ?: throw ApiError("NOT_FOUND", "no such asset")
                newFixedLengthResponse(Response.Status.OK, sniff(b) ?: "application/octet-stream", ByteArrayInputStream(b), b.size.toLong()).also {
                    it.addHeader("cache-control", "private, max-age=31536000, immutable"); it.addHeader("etag", "\"$raw\"")
                }
            }
            Method.DELETE -> { requireUnlocked(); if (!assets.delete(raw)) throw ApiError("NOT_FOUND", "no such asset"); noContent() }
            else -> throw ApiError("NOT_FOUND", "no route")
        }
    }

    // ------------------------------------------------------------ time
    private fun applyTime(req: Map<String, Any?>, arrivedAt: Long, gated: Boolean): Map<String, Any?> {
        val newOffset = if (req.containsKey("adjustMs")) device.timeOffsetMs + req["adjustMs"].num()!!.toLong()
        else req["clientNow"].num()!!.toLong() + Math.round((req["rttMs"].num()?.toLong() ?: 0) / 2.0) - arrivedAt
        if (gated) {
            val proposed = arrivedAt + newOffset
            Lock.timeGate(device.holy, arrivedAt + device.timeOffsetMs, proposed)?.let {
                if (it.code == "LOCK_UNKNOWN") hub.emit("schedule-needed", jobj("at" to iso(proposed)))
                throw it
            }
        }
        device.timeOffsetMs = newOffset
        val out = jobj("timeOffsetMs" to newOffset, "now" to deviceNow() + newOffset)
        hub.emit("time-offset", out)
        checkLockChange()
        return out
    }
    private fun time(r: Req, gated: Boolean): Response {
        val arrivedAt = deviceNow()
        val out = applyTime(c.parse("time-request", readJson(r, 4096), "time request"), arrivedAt, gated)
        saveDevice()
        return json(out)
    }

    // ------------------------------------------------------------ events
    private fun events(): Response {
        val client = hub.open() ?: throw ApiError("TOO_MANY", "too many event listeners", jobj("retryAfterSec" to 10))
        client.send("retry: 3000\n\n")
        client.send("event: ready\ndata: ${Json.write(jobj("lock" to lockNow(), "now" to effectiveNow()))}\n\n")
        val res = newChunkedResponse(Response.Status.OK, "text/event-stream; charset=utf-8", client)
        res.addHeader("cache-control", "no-store")
        return res
    }

    private fun dropToken(id: String): Response {
        val removed = synchronized(device) { device.tokens.removeAll { it.id == id } }
        if (!removed) throw ApiError("NOT_FOUND", "no such token")
        saveDevice()
        return noContent()
    }

    // ------------------------------------------------------------ internal (the board on this device)
    private fun secret(r: Req): Response {
        if (!o.exposeInternalSecret) throw ApiError("NOT_FOUND", "not available")
        val origin = r.header("origin"); val site = r.header("sec-fetch-site"); val host = r.header("host")
        if (!loopbackAddr(r.s.remoteIpAddress) || !loopbackHost(host) || (origin != null && !sameOrigin(origin, host!!))
            || (site != null && site != "same-origin" && site != "none")) throw ApiError("FORBIDDEN", "loopback same-origin only")
        return json(jobj("secret" to o.internalSecret))
    }

    private fun internal(r: Req): Response {
        val presented = r.header(internalHeader) ?: ""
        if (!loopbackAddr(r.s.remoteIpAddress) || !safeEqual(presented, o.internalSecret)) throw ApiError("FORBIDDEN", "internal endpoints are for the board on this device")
        if (r.method != Method.POST) throw ApiError("NOT_FOUND", "no route")
        return when (r.path) {
            "/internal/pair-code" -> json(pairing.issue())
            "/internal/holy-windows" -> {
                val posted = c.parse("holy-schedule-post", readJson(r, 256L * 1024), "holy schedule") { v, out -> c.refineSchedule(v, out) }
                val next = Schedule.fromJson(posted)
                val kept = Lock.keepActive(device.holy, next, effectiveNow())
                synchronized(device) { device.holy = kept.copy(postedAt = iso(deviceNow())) }
                saveDevice()
                checkLockChange()
                json(jobj("lock" to lockNow()))
            }
            "/internal/heartbeat" -> {
                val hb = c.parse("heartbeat", readJson(r, 4096), "heartbeat")
                lastHeartbeat = deviceNow()
                o.onHeartbeat(hb["page"].str())
                json(jobj("ok" to true, "deviceNow" to lastHeartbeat))
            }
            "/internal/token" -> { val v = c.parse("client-name", readJson(r, 4096), "token request"); val t = mintToken(v["clientName"].str()!!, true); saveDevice(); json(t) }
            "/internal/time" -> time(r, gated = false)
            "/internal/alert" -> { hub.emit("alert", c.parse("alert-event", readJson(r, 64L * 1024), "alert")); json(jobj("ok" to true)) }
            else -> throw ApiError("NOT_FOUND", "no route")
        }
    }

    private fun testClock(r: Req): Response {
        val t = c.parse("test-clock", readJson(r, 4096), "clock")
        t["now"].num()?.let { skewMs = it.toLong() - o.clock() }
        t["advanceMs"].num()?.let { skewMs += it.toLong() }
        t["timeOffsetMs"].num()?.let { device.timeOffsetMs = it.toLong(); saveDevice() }
        checkLockChange()
        return json(jobj("deviceNow" to deviceNow(), "timeOffsetMs" to device.timeOffsetMs, "now" to effectiveNow()))
    }

    // ------------------------------------------------------------ static files
    private val reserved = Regex("^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\\..*)?$", RegexOption.IGNORE_CASE)
    private val badChars = Regex("[\\\\/:*?\"<>|\\u0000-\\u001f\\u007f]")
    /** NanoHTTPD gives the path already percent-decoded once; segments are checked and never decoded again. */
    private fun segments(path: String): List<String>? {
        if (!path.startsWith("/")) return null
        val parts = path.substring(1).split('/').toMutableList()
        if (parts.size > 16) return null
        if (parts.last() == "") parts[parts.size - 1] = "index.html"
        for (s in parts) {
            if (s.isEmpty() || s.length > 128 || s.startsWith(".") || badChars.containsMatchIn(s) || s.endsWith(".") || s.endsWith(" ") || reserved.matches(s)) return null
        }
        return parts
    }
    private val mime = mapOf(
        "html" to "text/html; charset=utf-8", "js" to "text/javascript; charset=utf-8", "mjs" to "text/javascript; charset=utf-8",
        "css" to "text/css; charset=utf-8", "json" to "application/json; charset=utf-8", "svg" to "image/svg+xml", "png" to "image/png",
        "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "webp" to "image/webp", "ico" to "image/x-icon", "woff" to "font/woff",
        "woff2" to "font/woff2", "ttf" to "font/ttf", "txt" to "text/plain; charset=utf-8", "webmanifest" to "application/manifest+json; charset=utf-8",
    )
    private fun static(path: String): Response {
        val segs = segments(path)
        val bytes = if (segs == null || o.static == null) null else o.static.read(segs)
        if (bytes == null) return newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain; charset=utf-8", "not found")
        val type = mime[segs!!.last().substringAfterLast('.', "").lowercase()] ?: "application/octet-stream"
        return newFixedLengthResponse(Response.Status.OK, type, ByteArrayInputStream(bytes), bytes.size.toLong()).also { it.addHeader("cache-control", "no-cache") }
    }

    private fun lanAddresses(): List<String> = runCatching {
        NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp && !it.isLoopback }
            .flatMap { it.inetAddresses.toList() }.filterIsInstance<Inet4Address>().map { it.hostAddress ?: "" }.filter { it.isNotEmpty() }
    }.getOrDefault(emptyList())
}
