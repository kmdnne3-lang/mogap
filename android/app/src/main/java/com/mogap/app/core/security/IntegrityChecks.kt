package com.mogap.app.core.security

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Debug
import android.util.Log
import com.mogap.app.BuildConfig
import java.io.File
import java.security.MessageDigest

/**
 * Startup integrity gate: debugger, debuggable build, root, signature.
 * Emulator detection is non-fatal (logged only) so QA can test on emulators.
 */
object IntegrityChecks {

    private const val TAG = "MoGapSecurity"

    private val rootPaths = listOf(
        "/system/bin/su",
        "/system/xbin/su",
        "/sbin/su",
        "/system/sd/xbin/su",
        "/system/bin/failsafe/su",
        "/data/local/xbin/su",
        "/data/local/bin/su",
        "/data/local/su",
        "/su/bin/su",
        "/system/bin/busybox",
        "/system/xbin/busybox"
    )

    fun run(context: Context): Boolean {
        if (isDebuggerAttached()) return false
        if (isDebuggableBuild(context)) return false
        if (isRooted()) return false
        if (isSignatureMismatch(context)) return false
        if (isEmulator()) {
            Log.w(TAG, "Running on an emulator; emulator heuristics are non-fatal.")
        }
        return true
    }

    private fun isDebuggerAttached(): Boolean =
        Debug.isDebuggerConnected() || Debug.waitingForDebugger()

    private fun isDebuggableBuild(context: Context): Boolean =
        (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0

    private fun isRooted(): Boolean {
        if (Build.TAGS?.contains("test-keys") == true) return true
        rootPaths.forEach { path ->
            try {
                if (File(path).exists()) return true
            } catch (t: Throwable) {
                // ignore inaccessible paths
            }
        }
        return false
    }

    private fun isEmulator(): Boolean {
        val fingerprint = Build.FINGERPRINT ?: ""
        val model = Build.MODEL ?: ""
        return fingerprint.contains("generic") ||
            fingerprint.contains("goldfish") ||
            fingerprint.contains("emulator") ||
            model.contains("sdk") ||
            model.contains("Emulator") ||
            model.contains("google_sdk")
    }

    private fun isSignatureMismatch(context: Context): Boolean {
        val expected = BuildConfig.APP_SIGNATURE_SHA256
        if (expected.isBlank()) return false
        return try {
            val pm = context.packageManager
            val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val info = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
                info.signingInfo?.apkContentsSigners ?: return false
            } else {
                @Suppress("DEPRECATION")
                val info = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
                info.signatures ?: return false
            }
            val cert = signatures.firstOrNull() ?: return false
            val digest = MessageDigest.getInstance("SHA-256").digest(cert.toByteArray())
            val hex = digest.joinToString("") { "%02x".format(it) }
            !hex.equals(expected, ignoreCase = true)
        } catch (t: Throwable) {
            Log.w(TAG, "Signature check failed", t)
            true
        }
    }
}
