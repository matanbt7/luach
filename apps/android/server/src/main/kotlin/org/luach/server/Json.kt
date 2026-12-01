package org.luach.server

import java.math.BigDecimal

/**
 * Minimal strict JSON (RFC 8259) for the device server: no dependency, identical on Android and the JVM.
 * Values: null, Boolean, String, JNum (exact decimal), List<Any?>, Map<String, Any?> (insertion order kept).
 */
class JNum(val raw: String) {
    val decimal: BigDecimal = BigDecimal(raw)
    val isInteger: Boolean get() = decimal.stripTrailingZeros().scale() <= 0
    fun toDouble(): Double = decimal.toDouble()
    fun toLong(): Long = decimal.toLong()
    override fun equals(other: Any?): Boolean = other is JNum && decimal.compareTo(other.decimal) == 0
    override fun hashCode(): Int = decimal.stripTrailingZeros().hashCode()
    override fun toString(): String = raw

    companion object {
        fun of(n: Number): JNum = when (n) {
            is Int, is Long, is Short, is Byte -> JNum(n.toString())
            is Double -> if (n == Math.floor(n) && !n.isInfinite() && Math.abs(n) < 1e15) JNum(n.toLong().toString()) else JNum(BigDecimal(n).toPlainString())
            else -> JNum(BigDecimal(n.toString()).toPlainString())
        }
    }
}

class JsonError(message: String) : Exception(message)

object Json {
    fun parse(text: String): Any? {
        val p = Parser(text)
        p.ws()
        val v = p.value(0)
        p.ws()
        if (p.i != text.length) throw JsonError("trailing characters at ${p.i}")
        return v
    }

    fun write(v: Any?): String = StringBuilder().also { write(v, it) }.toString()

    private fun write(v: Any?, sb: StringBuilder) {
        when (v) {
            null -> sb.append("null")
            is Boolean -> sb.append(v)
            is JNum -> sb.append(v.raw)
            is Int, is Long -> sb.append(v.toString())
            is Number -> sb.append(JNum.of(v).raw)
            is String -> str(v, sb)
            is Map<*, *> -> {
                sb.append('{')
                var first = true
                for ((k, x) in v) {
                    if (!first) sb.append(',')
                    first = false
                    str(k.toString(), sb); sb.append(':'); write(x, sb)
                }
                sb.append('}')
            }
            is Iterable<*> -> {
                sb.append('[')
                var first = true
                for (x in v) { if (!first) sb.append(','); first = false; write(x, sb) }
                sb.append(']')
            }
            else -> str(v.toString(), sb)
        }
    }

    private fun str(s: String, sb: StringBuilder) {
        sb.append('"')
        for (c in s) {
            when {
                c == '"' -> sb.append("\\\"")
                c == '\\' -> sb.append("\\\\")
                c == '\n' -> sb.append("\\n")
                c == '\r' -> sb.append("\\r")
                c == '\t' -> sb.append("\\t")
                c < ' ' || c == ' ' || c == ' ' -> sb.append(String.format("\\u%04x", c.code))
                else -> sb.append(c)
            }
        }
        sb.append('"')
    }

    private class Parser(val s: String) {
        var i = 0
        fun ws() { while (i < s.length && (s[i] == ' ' || s[i] == '\t' || s[i] == '\n' || s[i] == '\r')) i++ }
        fun value(depth: Int): Any? {
            if (depth > 64) throw JsonError("nested too deep")
            if (i >= s.length) throw JsonError("unexpected end")
            return when (val c = s[i]) {
                '{' -> obj(depth)
                '[' -> arr(depth)
                '"' -> string()
                't' -> lit("true", true)
                'f' -> lit("false", false)
                'n' -> lit("null", null)
                else -> if (c == '-' || c in '0'..'9') num() else throw JsonError("unexpected '$c' at $i")
            }
        }
        fun lit(word: String, v: Any?): Any? {
            if (!s.startsWith(word, i)) throw JsonError("bad literal at $i")
            i += word.length
            return v
        }
        fun obj(depth: Int): Map<String, Any?> {
            i++
            val m = LinkedHashMap<String, Any?>()
            ws()
            if (i < s.length && s[i] == '}') { i++; return m }
            while (true) {
                ws()
                if (i >= s.length || s[i] != '"') throw JsonError("expected key at $i")
                val k = string()
                ws()
                if (i >= s.length || s[i] != ':') throw JsonError("expected ':' at $i")
                i++; ws()
                m[k] = value(depth + 1)
                ws()
                if (i >= s.length) throw JsonError("unexpected end")
                if (s[i] == ',') { i++; continue }
                if (s[i] == '}') { i++; return m }
                throw JsonError("expected ',' or '}' at $i")
            }
        }
        fun arr(depth: Int): List<Any?> {
            i++
            val out = ArrayList<Any?>()
            ws()
            if (i < s.length && s[i] == ']') { i++; return out }
            while (true) {
                ws()
                out.add(value(depth + 1))
                ws()
                if (i >= s.length) throw JsonError("unexpected end")
                if (s[i] == ',') { i++; continue }
                if (s[i] == ']') { i++; return out }
                throw JsonError("expected ',' or ']' at $i")
            }
        }
        fun string(): String {
            i++
            val sb = StringBuilder()
            while (true) {
                if (i >= s.length) throw JsonError("unterminated string")
                val c = s[i++]
                when {
                    c == '"' -> return sb.toString()
                    c == '\\' -> {
                        if (i >= s.length) throw JsonError("bad escape")
                        when (val e = s[i++]) {
                            '"' -> sb.append('"'); '\\' -> sb.append('\\'); '/' -> sb.append('/')
                            'b' -> sb.append('\b'); 'f' -> sb.append('\u000c'); 'n' -> sb.append('\n')
                            'r' -> sb.append('\r'); 't' -> sb.append('\t')
                            'u' -> {
                                if (i + 4 > s.length) throw JsonError("bad \\u escape")
                                sb.append(s.substring(i, i + 4).toIntOrNull(16)?.toChar() ?: throw JsonError("bad \\u escape"))
                                i += 4
                            }
                            else -> throw JsonError("bad escape '\\$e'")
                        }
                    }
                    c < ' ' -> throw JsonError("control character in string")
                    else -> sb.append(c)
                }
            }
        }
        fun num(): JNum {
            val start = i
            if (s[i] == '-') i++
            if (i >= s.length) throw JsonError("bad number")
            if (s[i] == '0') i++ else if (s[i] in '1'..'9') { while (i < s.length && s[i].isDigit()) i++ } else throw JsonError("bad number")
            if (i < s.length && s[i] == '.') { i++; val d = i; while (i < s.length && s[i].isDigit()) i++; if (i == d) throw JsonError("bad number") }
            if (i < s.length && (s[i] == 'e' || s[i] == 'E')) {
                i++
                if (i < s.length && (s[i] == '+' || s[i] == '-')) i++
                val d = i; while (i < s.length && s[i].isDigit()) i++; if (i == d) throw JsonError("bad number")
            }
            return JNum(s.substring(start, i))
        }
    }
}

// ---------------------------------------------------------------- small accessors
@Suppress("UNCHECKED_CAST")
fun Any?.obj(): Map<String, Any?>? = this as? Map<String, Any?>
fun Any?.list(): List<Any?>? = this as? List<Any?>
fun Any?.num(): JNum? = this as? JNum
fun Any?.str(): String? = this as? String
fun jobj(vararg pairs: Pair<String, Any?>): LinkedHashMap<String, Any?> = linkedMapOf(*pairs)

/** Deep copy (documents are mutated by migrations). */
fun deepCopy(v: Any?): Any? = when (v) {
    is Map<*, *> -> LinkedHashMap<String, Any?>().also { m -> v.forEach { (k, x) -> m[k.toString()] = deepCopy(x) } }
    is List<*> -> v.map { deepCopy(it) }
    else -> v
}
