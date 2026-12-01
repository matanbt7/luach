package org.luach.server

import java.time.Instant
import java.time.ZoneId

/** A validation problem, as in the contract's ValidationIssue. */
data class Issue(val path: List<Any>, val message: String) {
    fun toJson(): Map<String, Any?> = jobj("path" to path, "message" to message)
}

/**
 * JSON Schema (draft 2020-12) subset used by packages/contract/schema (exported from the zod schemas):
 * type, properties, required, additionalProperties (false or a schema), propertyNames, enum, const,
 * min/maxLength, pattern, minimum/maximum, min/maxItems, items, anyOf, oneOf, format date-time.
 */
object Schema {
    private val regexCache = HashMap<String, Regex>()
    private fun regex(p: String) = synchronized(regexCache) { regexCache.getOrPut(p) { Regex(p) } }
    private val DATE_TIME = Regex("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d{1,9})?)?(Z|[+-]\\d{2}:\\d{2})$")

    fun validate(schema: Map<String, Any?>, v: Any?, path: List<Any> = emptyList(), out: MutableList<Issue> = ArrayList()): MutableList<Issue> {
        for (key in listOf("anyOf", "oneOf")) {
            val alts = schema[key].list() ?: continue
            if (alts.none { validate(it.obj()!!, v, path).isEmpty() }) {
                // report the alternative that got furthest (fewest issues) so the message is useful
                val best = alts.map { validate(it.obj()!!, v, path) }.minByOrNull { it.size }
                if (best != null && best.isNotEmpty() && alts.size <= 2) out.addAll(best) else out.add(Issue(path, "invalid input"))
            }
        }
        schema["type"]?.let { t ->
            val types = (t as? List<*>)?.map { it.toString() } ?: listOf(t.toString())
            if (types.none { typeOk(it, v) }) { out.add(Issue(path, "expected ${types.joinToString("|")}")); return out }
        }
        if (schema.containsKey("const") && !same(schema["const"], v)) out.add(Issue(path, "expected ${Json.write(schema["const"])}"))
        schema["enum"].list()?.let { e -> if (e.none { same(it, v) }) out.add(Issue(path, "expected one of ${e.joinToString("|") { Json.write(it) }}")) }
        when (v) {
            is String -> {
                schema["minLength"].num()?.let { if (v.length < it.toLong()) out.add(Issue(path, "too short (min ${it.raw})")) }
                schema["maxLength"].num()?.let { if (v.length > it.toLong()) out.add(Issue(path, "too long (max ${it.raw})")) }
                schema["pattern"].str()?.let { if (!regex(it).containsMatchIn(v)) out.add(Issue(path, "invalid format")) }
                if (schema["format"] == "date-time" && !isDateTime(v)) out.add(Issue(path, "invalid date-time"))
            }
            is JNum -> {
                schema["minimum"].num()?.let { if (v.decimal < it.decimal) out.add(Issue(path, "too small (min ${it.raw})")) }
                schema["maximum"].num()?.let { if (v.decimal > it.decimal) out.add(Issue(path, "too big (max ${it.raw})")) }
                schema["exclusiveMinimum"].num()?.let { if (v.decimal <= it.decimal) out.add(Issue(path, "too small")) }
                schema["exclusiveMaximum"].num()?.let { if (v.decimal >= it.decimal) out.add(Issue(path, "too big")) }
            }
            is List<*> -> {
                schema["minItems"].num()?.let { if (v.size < it.toLong()) out.add(Issue(path, "too few items (min ${it.raw})")) }
                schema["maxItems"].num()?.let { if (v.size > it.toLong()) out.add(Issue(path, "too many items (max ${it.raw})")) }
                schema["items"].obj()?.let { item -> v.forEachIndexed { idx, x -> validate(item, x, path + idx, out) } }
            }
            is Map<*, *> -> {
                val props = schema["properties"].obj() ?: emptyMap()
                for (r in schema["required"].list() ?: emptyList()) {
                    if (!v.containsKey(r)) out.add(Issue(path + r.toString(), "required"))
                }
                val names = schema["propertyNames"].obj()
                val extra = schema["additionalProperties"]
                for ((k, x) in v) {
                    val key = k.toString()
                    if (names != null) validate(names, key, path + key, out)
                    val ps = props[key].obj()
                    when {
                        ps != null -> validate(ps, x, path + key, out)
                        extra == false -> out.add(Issue(path + key, "unrecognized key"))
                        extra is Map<*, *> -> validate(extra.obj()!!, x, path + key, out)
                    }
                }
            }
        }
        return out
    }

    private fun typeOk(t: String, v: Any?): Boolean = when (t) {
        "string" -> v is String
        "number" -> v is JNum
        "integer" -> v is JNum && v.isInteger
        "boolean" -> v is Boolean
        "object" -> v is Map<*, *>
        "array" -> v is List<*>
        "null" -> v == null
        else -> true
    }

    private fun same(a: Any?, b: Any?): Boolean = when {
        a is JNum && b is JNum -> a == b
        else -> a == b
    }

    fun isDateTime(s: String): Boolean = DATE_TIME.matches(s) && runCatching { java.time.OffsetDateTime.parse(s) }.isSuccess
}

/**
 * The contract, read from packages/contract/schema (exported from the TypeScript source of truth):
 * JSON schemas + contract-meta.json (limits, error codes, document versions and defaults).
 * Cross-field rules (zod refinements) are written out below, one function per document.
 */
class Contract(load: (String) -> String) {
    val meta: Map<String, Any?> = Json.parse(load("contract-meta.json")).obj()!!
    private val schemas = HashMap<String, Map<String, Any?>>()
    private val loader = load

    fun schema(name: String): Map<String, Any?> = synchronized(schemas) { schemas.getOrPut(name) { Json.parse(loader("$name.json")).obj()!! } }

    val limits: Map<String, Any?> = meta["limits"].obj()!!
    fun limit(name: String): Long = limits[name].num()!!.toLong()
    val apiVersion: Long = meta["apiVersion"].num()!!.toLong()
    val holy: Map<String, Any?> = meta["holy"].obj()!!
    fun holyMs(name: String): Long = holy[name].num()!!.toLong()
    val assetTypes: List<String> = meta["assetTypes"].list()!!.map { it.toString() }
    private val docs: Map<String, Any?> = meta["docs"].obj()!!
    val docNames: List<String> = docs.keys.toList()
    fun first(doc: String): Int = docs[doc].obj()!!["first"].num()!!.toLong().toInt()
    fun current(doc: String): Int = docs[doc].obj()!!["current"].num()!!.toLong().toInt()
    fun maxBytes(doc: String): Long = docs[doc].obj()!!["maxBytes"].num()!!.toLong()
    fun empty(doc: String): Any? = deepCopy(docs[doc].obj()!!["empty"])
    fun status(code: String): Int = meta["errorStatus"].obj()!![code].num()!!.toLong().toInt()

    // ------------------------------------------------------------ documents
    fun validateDoc(name: String, data: Any?): List<Issue> {
        val issues = Schema.validate(schema("$name.v1"), data)
        if (issues.isEmpty()) {
            when (name) {
                "settings" -> refineSettings(data.obj()!!, issues)
                "content" -> refineContent(data.obj()!!, issues)
            }
        }
        return issues
    }

    /** settings v0 (the reference engine's BoardConfig) -> v1. Mirrors settingsV0toV1 in contract/src/docs.ts. */
    fun migrate(name: String, schemaVersion: Int, data: Any?): Any? {
        var d = deepCopy(data)
        var v = schemaVersion
        if (v > current(name)) throw SchemaError("SCHEMA_TOO_NEW", "schemaVersion $v is newer than this device supports (${current(name)}); update the app")
        if (v < first(name)) throw SchemaError("VALIDATION", "schemaVersion $v is too old to migrate (oldest supported: ${first(name)})")
        while (v < current(name)) {
            d = when (name to v) {
                "settings" to 0 -> settingsV0toV1(d)
                else -> throw SchemaError("VALIDATION", "no migration for $name v$v")
            }
            v++
        }
        return d
    }

    private fun settingsV0toV1(raw: Any?): Any? {
        val v0 = raw.obj() ?: throw SchemaError("VALIDATION", "cannot migrate settings: not an object")
        val base = empty("settings").obj()!!.toMutableMap()
        val il = v0["il"] == true
        val walled = v0["walledCity"] == true
        val nusach = v0["nusach"].str() ?: "ashkenaz"
        val shulName = v0["shulName"].str()
        base["shul"] = jobj("name" to (if (shulName.isNullOrEmpty()) base["shul"].obj()!!["name"] else shulName))
        base["location"] = jobj(
            "source" to "manual", "lat" to v0["latitude"], "lon" to v0["longitude"], "elevation" to (v0["elevation"] ?: JNum("0")),
            "useElevation" to (v0["useElevation"] == true), "tzid" to v0["tzid"], "il" to il, "walledCity" to walled,
        )
        base["community"] = base["community"].obj()!!.toMutableMap().also {
            it["profile"] = nusach
            it["zmanimProfile"] = if (nusach == "chabad") "baalHatanya" else "gra"
        }
        base["shabbat"] = base["shabbat"].obj()!!.toMutableMap().also {
            it["candleMins"] = v0["candleLightingMins"] ?: JNum(if (il) (if (walled) "40" else "20") else "18")
            it["motzash"] = if (v0.containsKey("havdalahMins")) jobj("method" to "mins", "value" to v0["havdalahMins"])
            else jobj("method" to "deg", "value" to (v0["havdalahDeg"] ?: JNum("8.5")))
        }
        return base
    }

    private fun refineSettings(s: Map<String, Any?>, out: MutableList<Issue>) {
        val loc = s["location"].obj()!!
        val tz = loc["tzid"].str()!!
        if (runCatching { ZoneId.of(tz) }.isFailure) out.add(Issue(listOf("location", "tzid"), "unknown time zone \"$tz\""))
        if (loc["source"] == "city" && loc["cityId"] == null) out.add(Issue(listOf("location", "cityId"), "cityId is required when source is \"city\""))
        val shabbat = s["shabbat"].obj()!!
        val m = shabbat["motzash"].obj()!!
        val value = m["value"].num()?.toDouble()
        when (m["method"]) {
            "deg" -> if (value == null || value < 3 || value > 20) out.add(Issue(listOf("shabbat", "motzash", "value"), "degrees method needs value 3-20"))
            "mins" -> if (value == null || value < 10 || value > 120) out.add(Issue(listOf("shabbat", "motzash", "value"), "minutes method needs value 10-120"))
            "rt" -> if (value != null && (value < 50 || value > 120)) out.add(Issue(listOf("shabbat", "motzash", "value"), "Rabbeinu Tam minutes must be 50-120"))
        }
        val mode = shabbat["mode"].obj()!!
        if ((mode["policy"] == "rotate" || mode["showClock"] == true) && mode["approvedBy"] == null) {
            out.add(Issue(listOf("shabbat", "mode", "approvedBy"), "rotate mode and a running clock on Shabbat need \"approved by Rav ___\" (HALACHA.md section 2)"))
        }
        shabbat["earlyShabbat"].obj()?.let { e ->
            if ((e["fromMonthDay"] == null) != (e["toMonthDay"] == null)) out.add(Issue(listOf("shabbat", "earlyShabbat"), "fromMonthDay and toMonthDay go together"))
        }
        val display = s["display"].obj()!!
        if ((display["dimFrom"] == null) != (display["dimTo"] == null)) out.add(Issue(listOf("display"), "dimFrom and dimTo go together"))
        if ((s["zmanim"].obj()!!["offsets"].obj()?.size ?: 0) > 40) out.add(Issue(listOf("zmanim", "offsets"), "at most 40 offsets"))
        uniqueIds(s["prayers"].list(), listOf("prayers"), out)
        uniqueIds(s["screens"].list(), listOf("screens"), out)
    }

    private fun refineContent(c: Map<String, Any?>, out: MutableList<Issue>) {
        for (key in listOf("messages", "yahrzeits", "shiurim", "refuah", "donors", "donationQr", "mazaltov")) uniqueIds(c[key].list(), listOf(key), out)
        c["messages"].list()?.forEachIndexed { i, m ->
            val from = m.obj()!!["from"].str()
            val until = m.obj()!!["until"].str()
            if (from != null && until != null && Instant.parse(from) >= Instant.parse(until)) out.add(Issue(listOf("messages", i, "until"), "until must be after from"))
        }
    }

    private fun uniqueIds(list: List<Any?>?, path: List<Any>, out: MutableList<Issue>) {
        val seen = HashSet<String>()
        list?.forEachIndexed { i, x -> val id = x.obj()?.get("id").str(); if (id != null && !seen.add(id)) out.add(Issue(path + i + "id", "duplicate id \"$id\"")) }
    }

    // ------------------------------------------------------------ requests
    fun parse(schemaName: String, value: Any?, what: String, extra: (Map<String, Any?>, MutableList<Issue>) -> Unit = { _, _ -> }): Map<String, Any?> {
        val issues = Schema.validate(schema(schemaName), value)
        if (issues.isEmpty()) extra(value.obj()!!, issues)
        if (issues.isNotEmpty()) throw ApiError("VALIDATION", "invalid $what", jobj("issues" to issues.take(50).map { it.toJson() }))
        return value.obj()!!
    }

    fun refineSchedule(s: Map<String, Any?>, out: MutableList<Issue>) {
        val from = Instant.parse(s["validFrom"].str()).toEpochMilli()
        val to = Instant.parse(s["validTo"].str()).toEpochMilli()
        if (to <= from) out.add(Issue(listOf("validTo"), "validTo must be after validFrom"))
        if (to - from > holyMs("maxScheduleSpanMs")) out.add(Issue(listOf("validTo"), "schedule spans more than 400 days"))
        var prevExit = Long.MIN_VALUE
        s["windows"].list()!!.forEachIndexed { i, w ->
            val enter = Instant.parse(w.obj()!!["enter"].str()).toEpochMilli()
            val exit = Instant.parse(w.obj()!!["exit"].str()).toEpochMilli()
            if (exit <= enter) out.add(Issue(listOf("windows", i, "exit"), "exit must be after enter"))
            if (exit - enter > holyMs("maxWindowMs")) out.add(Issue(listOf("windows", i), "window longer than 4 days"))
            if (enter < prevExit) out.add(Issue(listOf("windows", i, "enter"), "windows must be sorted and must not overlap"))
            prevExit = maxOf(prevExit, exit)
        }
    }
}

class SchemaError(val code: String, message: String) : Exception(message)
