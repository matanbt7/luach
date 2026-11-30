package org.luach.tv.spike

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.util.Log
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.concurrent.ConcurrentHashMap

/**
 * The TV's IPv4 site-local (192.168/16, 10/8, 172.16/12) addresses on Wi-Fi or Ethernet.
 * These go into the QR code the phone scans: http://<ip>:<port>/phone.html.
 *
 * Kept up to date by a NetworkCallback (DHCP renewals, Wi-Fi <-> Ethernet switches).
 * The active network's addresses are listed first.
 */
object LanAddress {
    private val links = ConcurrentHashMap<Network, LinkProperties>()
    @Volatile private var cached: List<String> = emptyList()
    @Volatile private var cm: ConnectivityManager? = null

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            cm?.getLinkProperties(network)?.let { links[network] = it }
            recompute()
        }

        override fun onLinkPropertiesChanged(network: Network, linkProperties: LinkProperties) {
            links[network] = linkProperties
            recompute()
        }

        override fun onLost(network: Network) {
            links.remove(network)
            recompute()
        }
    }

    fun init(ctx: Context) {
        val c = ctx.applicationContext.getSystemService(ConnectivityManager::class.java) ?: return
        cm = c
        val request = NetworkRequest.Builder()
            .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
            .addTransportType(NetworkCapabilities.TRANSPORT_ETHERNET)
            // A synagogue LAN may have no internet at all; it must still count.
            .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        try {
            c.registerNetworkCallback(request, callback)
        } catch (e: RuntimeException) {
            Log.w(TAG, "registerNetworkCallback failed", e)
        }
        recompute()
    }

    /** Current list; recomputed on demand if the callback has not delivered anything yet. */
    fun ipv4(): List<String> {
        if (cached.isEmpty()) recompute()
        return cached
    }

    @Synchronized
    private fun recompute() {
        val out = LinkedHashSet<String>()
        val c = cm
        if (c != null) {
            val active = c.activeNetwork
            if (active != null && isLan(c, active)) {
                c.getLinkProperties(active)?.let { addV4(it, out) }
            }
            for ((network, lp) in links) {
                if (isLan(c, network)) addV4(lp, out)
            }
        }
        // Fallback for odd AOSP boxes whose Ethernet is not reported through ConnectivityManager.
        if (out.isEmpty()) addFromInterfaces(out)
        if (out.toList() != cached) Log.i(TAG, "LAN addresses: $out")
        cached = out.toList()
    }

    private fun isLan(c: ConnectivityManager, n: Network): Boolean {
        val caps = c.getNetworkCapabilities(n) ?: return false
        return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
    }

    private fun addV4(lp: LinkProperties, out: MutableSet<String>) {
        for (la in lp.linkAddresses) {
            val a = la.address
            if (a is Inet4Address && a.isSiteLocalAddress) a.hostAddress?.let { out.add(it) }
        }
    }

    private fun addFromInterfaces(out: MutableSet<String>) {
        try {
            val ifaces = NetworkInterface.getNetworkInterfaces() ?: return
            for (iface in ifaces.toList()) {
                if (!iface.isUp || iface.isLoopback) continue
                for (a in iface.inetAddresses.toList()) {
                    if (a is Inet4Address && a.isSiteLocalAddress) a.hostAddress?.let { out.add(it) }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "interface enumeration failed", e)
        }
    }
}
