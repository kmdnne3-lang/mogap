package com.mogap.app.core.crypto

import android.util.Base64
import com.mogap.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.ByteArrayOutputStream
import java.math.BigInteger
import java.security.AlgorithmParameters
import javax.crypto.KeyAgreement
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Thrown for every encrypted-envelope failure; [code] is the server error code or an HTTP marker. */
class EnvelopeException(val code: String) : Exception("MoGap envelope error: $code")

/**
 * Implements the MoGap end-to-end envelope protocol:
 * ephemeral ECDH P-256 -> HKDF-SHA256(salt="mogap-v1-envelope", info="aes-256-gcm", L=32)
 * -> AES-256-GCM (12-byte IV, 128-bit tag). See docs/API_SPEC.md section 1.
 */
object EnvelopeCrypto {

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    private val random = SecureRandom()

    @Volatile
    private var serverPublicKey: ECPublicKey? = null

    @Volatile
    var keyId: String? = null
        private set

    private val b64Flags = Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP

    fun b64urlEncode(bytes: ByteArray): String = Base64.encodeToString(bytes, b64Flags)

    fun b64urlDecode(value: String): ByteArray = Base64.decode(value, b64Flags)

    private val ecParams: ECParameterSpec by lazy {
        val params = AlgorithmParameters.getInstance("EC")
        params.init(ECGenParameterSpec("secp256r1"))
        params.getParameterSpec(ECParameterSpec::class.java)
    }

    /** GET {API_BASE}/v1/keys and cache the server P-256 public key. */
    suspend fun fetchServerKey() = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url(BuildConfig.API_BASE + "/v1/keys")
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw EnvelopeException("http_${response.code}")
            val root = json.parseToJsonElement(text).jsonObject
            val pub = root["pub"]?.jsonObject ?: throw EnvelopeException("bad_keys_response")
            val xB64 = pub["x"]?.jsonPrimitive?.content ?: throw EnvelopeException("bad_keys_response")
            val yB64 = pub["y"]?.jsonPrimitive?.content ?: throw EnvelopeException("bad_keys_response")
            val x = b64urlDecode(xB64)
            val y = b64urlDecode(yB64)
            val spec = ECPublicKeySpec(ECPoint(BigInteger(1, x), BigInteger(1, y)), ecParams)
            serverPublicKey = KeyFactory.getInstance("EC").generatePublic(spec) as ECPublicKey
            keyId = root["kid"]?.jsonPrimitive?.content
        }
    }

    /**
     * Encrypts [body] with a fresh ephemeral key, POSTs the envelope to API_BASE + [path]
     * and returns the decrypted `data` object. Throws [EnvelopeException] on any failure.
     */
    suspend fun post(path: String, body: JsonObject): JsonObject = withContext(Dispatchers.IO) {
        var serverPub = serverPublicKey
        if (serverPub == null) {
            fetchServerKey()
            serverPub = serverPublicKey ?: throw EnvelopeException("no_server_key")
        }

        // 1. ephemeral P-256 keypair + ECDH shared secret
        val keyPair = generateP256()
        val sharedSecret = ecdhSharedSecret(keyPair.private as ECPrivateKey, serverPub)

        // 2. HKDF-SHA256 -> AES-256 key
        val aesKey = hkdfSha256(
            ikm = sharedSecret,
            salt = "mogap-v1-envelope".toByteArray(Charsets.UTF_8),
            info = "aes-256-gcm".toByteArray(Charsets.UTF_8),
            length = 32
        )

        // 3. plaintext envelope
        val iv = ByteArray(12).also { random.nextBytes(it) }
        val nonce = ByteArray(8).also { random.nextBytes(it) }
            .joinToString("") { "%02x".format(it) }
        val plaintext = buildJsonObject {
            put("path", path)
            put("ts", System.currentTimeMillis())
            put("nonce", nonce)
            put("body", body)
        }
        val ciphertext = aesGcmEncrypt(aesKey, iv, plaintext.toString().toByteArray(Charsets.UTF_8))

        // 4. wire envelope
        val ephemeralPub = keyPair.public as ECPublicKey
        val wire = buildJsonObject {
            put("epk", buildJsonObject {
                put("kty", "EC")
                put("crv", "P-256")
                put("x", b64urlEncode(coordinateBytes(ephemeralPub.w.affineX)))
                put("y", b64urlEncode(coordinateBytes(ephemeralPub.w.affineY)))
            })
            put("iv", b64urlEncode(iv))
            put("ct", b64urlEncode(ciphertext))
        }

        // 5. POST
        val httpRequest = Request.Builder()
            .url(BuildConfig.API_BASE + path)
            .header("Content-Type", "application/json")
            .post(wire.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        client.newCall(httpRequest).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val code = runCatching {
                    json.parseToJsonElement(text).jsonObject["error"]?.jsonPrimitive?.content
                }.getOrNull()
                throw EnvelopeException(code ?: "http_${response.code}")
            }
            val envelope = json.parseToJsonElement(text).jsonObject
            val respIvB64 = envelope["iv"]?.jsonPrimitive?.content
            val respCtB64 = envelope["ct"]?.jsonPrimitive?.content
            if (respIvB64 == null || respCtB64 == null) {
                throw EnvelopeException(envelope["error"]?.jsonPrimitive?.content ?: "bad_envelope")
            }
            // 6. decrypt with the SAME derived key
            val plainBytes = aesGcmDecrypt(aesKey, b64urlDecode(respIvB64), b64urlDecode(respCtB64))
            val result = json.parseToJsonElement(plainBytes.decodeToString()).jsonObject
            val ok = result["ok"]?.jsonPrimitive?.booleanOrNull
            if (ok != true) {
                throw EnvelopeException(result["error"]?.jsonPrimitive?.content ?: "unknown_error")
            }
            result["data"]?.jsonObject ?: JsonObject(emptyMap())
        }
    }

    // ---------- internals ----------

    private fun generateP256(): KeyPair {
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec("secp256r1"), random)
        return generator.generateKeyPair()
    }

    private fun ecdhSharedSecret(privateKey: ECPrivateKey, publicKey: ECPublicKey): ByteArray {
        val agreement = KeyAgreement.getInstance("ECDH")
        agreement.init(privateKey)
        agreement.doPhase(publicKey, true)
        return leftPad32(agreement.generateSecret())
    }

    /** Left-pad (or trim) to exactly 32 bytes, big-endian unsigned. */
    private fun leftPad32(bytes: ByteArray): ByteArray {
        val trimmed = if (bytes.size > 32) bytes.copyOfRange(bytes.size - 32, bytes.size) else bytes
        val out = ByteArray(32)
        System.arraycopy(trimmed, 0, out, 32 - trimmed.size, trimmed.size)
        return out
    }

    /** EC curve coordinate as exactly 32 unsigned bytes (strips leading 0x00, left-pads). */
    private fun coordinateBytes(coordinate: BigInteger): ByteArray = leftPad32(coordinate.toByteArray())

    /** Hand-rolled RFC 5869 HKDF with HMAC-SHA256 (extract + expand). */
    private fun hkdfSha256(ikm: ByteArray, salt: ByteArray, info: ByteArray, length: Int): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        // extract
        mac.init(SecretKeySpec(salt, "HmacSHA256"))
        val prk = mac.doFinal(ikm)
        // expand
        mac.init(SecretKeySpec(prk, "HmacSHA256"))
        val stream = ByteArrayOutputStream()
        var previous = ByteArray(0)
        var counter = 1
        while (stream.size() < length) {
            mac.update(previous)
            mac.update(info)
            mac.update(counter.toByte())
            previous = mac.doFinal()
            stream.write(previous)
            counter++
        }
        return stream.toByteArray().copyOf(length)
    }

    private fun aesGcmEncrypt(key: ByteArray, iv: ByteArray, plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        return cipher.doFinal(plain)
    }

    private fun aesGcmDecrypt(key: ByteArray, iv: ByteArray, ciphertext: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        return cipher.doFinal(ciphertext)
    }
}
