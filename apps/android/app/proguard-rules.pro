# Minification is off for the spike (isMinifyEnabled = false), these rules only matter
# if someone turns it on later.

# NanoHTTPD uses reflection-free code, but keep it intact to be safe.
-keep class fi.iki.elonen.** { *; }
-dontwarn fi.iki.elonen.**

# Manifest-referenced components are kept by AAPT automatically; nothing else is reflective.
