package org.luach.server

import java.io.File
import java.io.InputStream
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

class ApiError(val code: String, message: String, val extra: Map<String, Any?> = emptyMap()) : Exception(message)

private val ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)
/** Like JavaScript's Date.toISOString(): always milliseconds and "Z". */
fun iso(ms: Long): String = ISO.format(Instant.ofEpochMilli(ms))
fun parseIso(s: String): Long = Instant.parse(s).toEpochMilli()

val random = SecureRandom()
fun randomB64url(bytes: Int): String = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(bytes).also { random.nextBytes(it) })
fun sha256hex(b: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }
fun sha256hex(s: String): String = sha256hex(s.toByteArray(Charsets.UTF_8))
fun safeEqual(a: String, b: String): Boolean = MessageDigest.isEqual(a.toByteArray(), b.toByteArray())

// ---------------------------------------------------------------- holy lock (1:1 port of server-node/src/lock.ts)
data class Span(val enter: Long, var exit: Long, var kind: String, var label: String)
data class Schedule(val validFrom: Long, val validTo: Long, val windows: List<Span>, val postedAt: String? = null) {
    fun toJson(): Map<String, Any?> = jobj(
        "validFrom" to iso(validFrom), "validTo" to iso(validTo),
        "windows" to windows.map { jobj("enter" to iso(it.enter), "exit" to iso(it.exit), "kind" to it.kind, "label" to it.label) },
        "postedAt" to postedAt,
    )
    companion object {
        fun fromJson(m: Map<String, Any?>): Schedule = Schedule(
            parseIso(m["validFrom"].str()!!), parseIso(m["validTo"].str()!!),
            m["windows"].list()!!.map { w -> val o = w.obj()!!; Span(parseIso(o["enter"].str()!!), parseIso(o["exit"].str()!!), o["kind"].str()!!, o["label"].str() ?: "") },
            m["postedAt"].str(),
        )
    }
}

object Lock {
    var horizonMs: Long = 24 * 3600_000L

    fun merged(windows: List<Span>): List<Span> {
        val out = ArrayList<Span>()
        for (s in windows.filter { it.exit > it.enter }.sortedBy { it.enter }) {
            val last = out.lastOrNull()
            if (last != null && s.enter <= last.exit) {
                last.exit = maxOf(last.exit, s.exit)
                if (last.kind != s.kind) last.kind = "mixed"
                if (s.label.isNotEmpty() && !last.label.contains(s.label)) last.label = if (last.label.isNotEmpty()) "${last.label} · ${s.label}" else s.label
            } else out.add(s.copy())
        }
        return out
    }
    fun active(s: Schedule?, now: Long): Span? = s?.let { merged(it.windows).firstOrNull { w -> w.enter <= now && now < w.exit } }
    fun covered(s: Schedule?, at: Long): Boolean = s != null && s.validFrom <= at && at + horizonMs <= s.validTo
    fun state(s: Schedule?, now: Long): Map<String, Any?> {
        val span = active(s, now)
        return jobj(
            "locked" to (span != null), "until" to span?.let { iso(it.exit) }, "kind" to span?.kind, "label" to span?.label,
            "stale" to !covered(s, now), "validTo" to s?.let { iso(it.validTo) },
        )
    }
    /** null = allowed; else the error to throw. Locked wins over unknown. */
    fun mutationGate(s: Schedule?, now: Long): ApiError? {
        active(s, now)?.let { return holyLocked(it.exit) }
        if (!covered(s, now)) return lockUnknown()
        return null
    }
    fun timeGate(s: Schedule?, currentNow: Long, proposedNow: Long): ApiError? {
        for (t in listOf(currentNow, proposedNow)) active(s, t)?.let { return holyLocked(it.exit) }
        if (!covered(s, proposedNow)) return lockUnknown()
        return null
    }
    /** A new schedule may extend, never cut short, the window in force right now. */
    fun keepActive(old: Schedule?, next: Schedule, now: Long): Schedule {
        val a = active(old, now) ?: return next
        val na = active(next, now)
        if (na != null && na.exit >= a.exit) return next
        val windows = merged(next.windows + a.copy()).map { it.copy(label = it.label.take(80)) }
        return next.copy(windows = windows)
    }
    private fun holyLocked(exit: Long) = ApiError("HOLY_LOCKED", "changes are locked during Shabbat and Yom Tov", jobj("until" to iso(exit)))
    private fun lockUnknown() = ApiError("LOCK_UNKNOWN", "the device does not know whether this is a holy time; locked until the board posts its schedule")
}

// ---------------------------------------------------------------- pairing (port of pairing.ts)
class Pairing(private val clock: () -> Long, private val ttlMs: Long, private val maxPerWindow: Int, private val windowMs: Long,
              private val lockoutMs: Long, private val maxPerCode: Int) {
    private class Active(val code: String, val nonce: String, val expiresAt: Long, var failures: Int = 0)
    private var active: Active? = null
    private val failures = ArrayList<Long>()
    private var lockedUntil = 0L

    @Synchronized fun issue(): Map<String, Any?> {
        val a = Active(String.format("%06d", random.nextInt(1_000_000)), randomB64url(16), clock() + ttlMs)
        active = a
        return jobj("code" to a.code, "nonce" to a.nonce, "expiresAt" to iso(a.expiresAt))
    }

    /** null = paired (code consumed); else the error. */
    @Synchronized fun redeem(code: String?, nonce: String?): ApiError? {
        val now = clock()
        if (now < lockedUntil) {
            val sec = Math.ceil((lockedUntil - now) / 1000.0).toLong()
            return ApiError("PAIR_RATE_LIMIT", "too many wrong codes; wait and try again", jobj("retryAfterSec" to sec))
        }
        val a = active
        val match = a != null && now < a.expiresAt && ((code != null && safeEqual(code, a.code)) || (nonce != null && safeEqual(nonce, a.nonce)))
        if (match) { active = null; return null }
        failures.removeAll { now - it >= windowMs }
        failures.add(now)
        if (a != null) { a.failures++; if (a.failures >= maxPerCode || now >= a.expiresAt) active = null }
        if (failures.size >= maxPerWindow) { lockedUntil = now + lockoutMs; failures.clear() }
        return ApiError("PAIR_INVALID", "wrong or expired code")
    }
}

// ---------------------------------------------------------------- storage (files under dataDir)
private fun atomicWrite(f: File, bytes: ByteArray) {
    f.parentFile?.mkdirs()
    val tmp = File(f.parentFile, ".${f.name}.tmp")
    tmp.outputStream().use { it.write(bytes); it.fd.sync() }
    if (!tmp.renameTo(f)) { f.delete(); if (!tmp.renameTo(f)) throw java.io.IOException("cannot replace $f") }
}

data class Envelope(val rev: Int, val schemaVersion: Int, val data: Any?) {
    fun toJson(): Map<String, Any?> = jobj("rev" to rev, "schemaVersion" to schemaVersion, "data" to data)
}

class DocStore(dataDir: File, private val keep: Int) {
    private val dir = File(dataDir, "docs").also { it.mkdirs() }
    @Synchronized fun get(name: String): Envelope? {
        val f = File(dir, "$name.json")
        if (!f.isFile) return null
        val m = Json.parse(f.readText()).obj()!!
        return Envelope(m["rev"].num()!!.toLong().toInt(), m["schemaVersion"].num()!!.toLong().toInt(), m["data"])
    }
    /** Writes all docs (each atomically) and keeps the last `keep` revisions of each. */
    @Synchronized fun write(docs: List<Pair<String, Envelope>>) {
        val bytes = docs.map { (n, e) -> n to Json.write(e.toJson()).toByteArray() }
        for ((n, b) in bytes) {
            val e = docs.first { it.first == n }.second
            val revs = File(dir, "$n.revs").also { it.mkdirs() }
            atomicWrite(File(revs, String.format("%010d.json", e.rev)), b)
            revs.listFiles()?.sortedBy { it.name }?.dropLast(keep)?.forEach { it.delete() }
        }
        for ((n, b) in bytes) atomicWrite(File(dir, "$n.json"), b)
    }
}

class AssetStore(dataDir: File, private val quota: Long) {
    private val dir = File(dataDir, "assets").also { it.mkdirs() }
    private fun f(id: String) = File(dir, id)
    @Synchronized fun has(id: String) = f(id).isFile
    @Synchronized fun get(id: String): ByteArray? = f(id).takeIf { it.isFile }?.readBytes()
    @Synchronized fun put(id: String, b: ByteArray): Boolean {
        val existed = has(id)
        val used = dir.listFiles()?.filter { it.isFile && it.name != id }?.sumOf { it.length() } ?: 0
        if (used + b.size > quota) throw ApiError("QUOTA_EXCEEDED", "asset quota exceeded ($used of $quota bytes used)")
        atomicWrite(f(id), b)
        return existed
    }
    @Synchronized fun delete(id: String): Boolean = f(id).isFile && f(id).delete()
}

class TokenRecord(val id: String, val name: String, val hash: String, val createdAt: String, var lastSeen: String?) {
    fun toJson(): Map<String, Any?> = jobj("id" to id, "name" to name, "hash" to hash, "createdAt" to createdAt, "lastSeen" to lastSeen)
}

class DeviceState(var deviceId: String, val tokens: MutableList<TokenRecord>, var timeOffsetMs: Long, var holy: Schedule?)

class DeviceStore(dataDir: File) {
    private val f = File(dataDir, "device.json")
    fun load(): DeviceState {
        if (!f.isFile) return DeviceState(randomB64url(9), ArrayList(), 0, null)
        val m = Json.parse(f.readText()).obj()!!
        return DeviceState(
            m["deviceId"].str()!!,
            m["tokens"].list()!!.map { t -> val o = t.obj()!!; TokenRecord(o["id"].str()!!, o["name"].str()!!, o["hash"].str()!!, o["createdAt"].str()!!, o["lastSeen"].str()) }.toMutableList(),
            m["timeOffsetMs"].num()?.toLong() ?: 0,
            m["holy"].obj()?.let { Schedule.fromJson(it) },
        )
    }
    @Synchronized fun save(s: DeviceState) {
        atomicWrite(f, Json.write(jobj("deviceId" to s.deviceId, "tokens" to s.tokens.map { it.toJson() }, "timeOffsetMs" to s.timeOffsetMs, "holy" to s.holy?.toJson())).toByteArray())
    }
}

// ---------------------------------------------------------------- live events (SSE)
class EventHub(private val max: Int, private val keepaliveMs: Long) {
    inner class Client : InputStream() {
        private val q = LinkedBlockingQueue<ByteArray>()
        private var cur: ByteArray = ByteArray(0)
        private var pos = 0
        @Volatile var closed = false
        fun send(s: String) { if (!closed) q.offer(s.toByteArray(Charsets.UTF_8)) }
        override fun read(): Int {
            val b = ByteArray(1)
            return if (read(b, 0, 1) < 0) -1 else b[0].toInt() and 0xff
        }
        override fun read(b: ByteArray, off: Int, len: Int): Int {
            while (pos >= cur.size) {
                if (closed) return -1
                cur = q.poll(keepaliveMs, TimeUnit.MILLISECONDS) ?: ": keepalive\n\n".toByteArray()
                pos = 0
            }
            val n = minOf(len, cur.size - pos)
            System.arraycopy(cur, pos, b, off, n)
            pos += n
            return n
        }
        override fun available(): Int = cur.size - pos
        override fun close() { closed = true; clients.remove(this) }
    }

    private val clients = CopyOnWriteArrayList<Client>()
    val size: Int get() = clients.size
    fun open(): Client? = if (clients.size >= max) null else Client().also { clients.add(it) }
    fun emit(type: String, data: Any?) {
        val msg = "event: $type\ndata: ${Json.write(data)}\n\n"
        for (c in clients) c.send(msg)
    }
    fun closeAll() { for (c in clients) c.close() }
}
