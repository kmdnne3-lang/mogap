package com.mogap.app.core.net

import com.mogap.app.BuildConfig
import com.mogap.app.core.crypto.EnvelopeCrypto
import com.mogap.app.core.crypto.EnvelopeException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

val mogapJson: Json = Json {
    ignoreUnknownKeys = true
    isLenient = true
    coerceInputValues = true
    explicitNulls = false
    encodeDefaults = true
}

/** API media URLs may be relative ("/v1/stream/...") — make them absolute. */
fun absoluteUrl(url: String?): String? = when {
    url.isNullOrBlank() -> null
    url.startsWith("/") -> BuildConfig.API_BASE + url
    else -> url
}

/** Thin typed wrapper over the encrypted envelope transport. */
object Api {

    private suspend fun call(path: String, body: JsonObject): JsonObject =
        EnvelopeCrypto.post(path, body)

    suspend fun bootstrap(): BootstrapResponse = withContext(Dispatchers.IO) {
        mogapJson.decodeFromJsonElement(call("/v1/app/bootstrap", JsonObject(emptyMap())))
    }

    suspend fun titles(
        q: String? = null,
        cat: String? = null,
        type: String? = null,
        page: Int = 1
    ): TitlesResponse = withContext(Dispatchers.IO) {
        val body = buildJsonObject {
            if (!q.isNullOrBlank()) put("q", q)
            if (!cat.isNullOrBlank()) put("cat", cat)
            if (!type.isNullOrBlank()) put("type", type)
            put("page", page)
        }
        mogapJson.decodeFromJsonElement(call("/v1/app/titles", body))
    }

    suspend fun titleDetail(id: String): TitleDetailResponse = withContext(Dispatchers.IO) {
        val body = buildJsonObject { put("id", id) }
        mogapJson.decodeFromJsonElement(call("/v1/app/title", body))
    }

    suspend fun streamToken(episodeId: String, quality: String? = null, kind: String? = null): StreamResponse =
        withContext(Dispatchers.IO) {
            val body = buildJsonObject {
                put("episodeId", episodeId)
                if (!quality.isNullOrBlank()) put("quality", quality)
                if (!kind.isNullOrBlank()) put("kind", kind)
            }
            mogapJson.decodeFromJsonElement(call("/v1/app/stream-token", body))
        }

    suspend fun login(email: String, password: String): AuthResponse = withContext(Dispatchers.IO) {
        val body = buildJsonObject {
            put("email", email)
            put("password", password)
        }
        mogapJson.decodeFromJsonElement(call("/v1/app/auth/login", body))
    }

    suspend fun register(email: String, password: String, name: String): AuthResponse =
        withContext(Dispatchers.IO) {
            val body = buildJsonObject {
                put("email", email)
                put("password", password)
                put("name", name)
            }
            mogapJson.decodeFromJsonElement(call("/v1/app/auth/register", body))
        }

    suspend fun me(token: String): UserProfile = withContext(Dispatchers.IO) {
        val body = buildJsonObject { put("token", token) }
        val data = call("/v1/app/me", body)
        val user = data["user"] ?: throw EnvelopeException("no_user")
        mogapJson.decodeFromJsonElement(user)
    }

    suspend fun syncFavorites(token: String, ids: List<String>): List<String> =
        withContext(Dispatchers.IO) {
            val body = buildJsonObject {
                put("token", token)
                put("favorites", kotlinx.serialization.json.buildJsonArray {
                    ids.forEach { id ->
                        addJsonObject {
                            put("titleId", id)
                            put("action", "add")
                        }
                    }
                })
            }
            val data = call("/v1/app/favorites", body)
            val arr = data["favorites"] as? JsonArray
            arr?.map { it.jsonPrimitive.content } ?: emptyList()
        }

    suspend fun appSettings(): AppSettingsResponse = withContext(Dispatchers.IO) {
        mogapJson.decodeFromJsonElement(call("/v1/app/settings", JsonObject(emptyMap())))
    }

    suspend fun notifications(token: String): NotificationsResponse = withContext(Dispatchers.IO) {
        val body = buildJsonObject { put("token", token) }
        mogapJson.decodeFromJsonElement(call("/v1/app/notifications", body))
    }

    suspend fun plans(): PlansResponse = withContext(Dispatchers.IO) {
        mogapJson.decodeFromJsonElement(call("/v1/app/plans", JsonObject(emptyMap())))
    }
}
