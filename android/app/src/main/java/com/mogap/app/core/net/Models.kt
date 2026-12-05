package com.mogap.app.core.net

import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonPrimitive

/**
 * Server ids/ratings may arrive as JSON numbers or strings; normalize both to String.
 */
object FlexibleIdSerializer : KSerializer<String> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("FlexibleId", PrimitiveKind.STRING)

    override fun deserialize(decoder: Decoder): String {
        return try {
            val el = (decoder as JsonDecoder).decodeJsonElement()
            when {
                el is JsonNull -> ""
                el is JsonPrimitive -> el.content
                else -> el.toString()
            }
        } catch (t: Throwable) {
            try { decoder.decodeString() } catch (t2: Throwable) { "" }
        }
    }

    override fun serialize(encoder: Encoder, value: String) = encoder.encodeString(value)
}

/** Accepts true/false, 0/1, "0"/"1", "true"/"false" — whatever the server sends. */
object FlexibleBoolSerializer : KSerializer<Boolean> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("FlexibleBool", PrimitiveKind.BOOLEAN)

    override fun deserialize(decoder: Decoder): Boolean {
        return try {
            val el = (decoder as JsonDecoder).decodeJsonElement()
            when (el) {
                is JsonNull -> false
                is JsonPrimitive -> when (el.content.lowercase()) {
                    "true", "1", "yes" -> true
                    else -> el.booleanOrNull ?: false
                }
                else -> false
            }
        } catch (t: Throwable) {
            try { decoder.decodeBoolean() } catch (t2: Throwable) { false }
        }
    }

    override fun serialize(encoder: Encoder, value: Boolean) = encoder.encodeBoolean(value)
}

@Serializable
data class SourceItem(
    val quality: String = "",
    val url: String = ""
)

@Serializable
data class TitleItem(
    @Serializable(with = FlexibleIdSerializer::class) val id: String,
    val type: String = "movie",
    val name: String = "",
    val nameEn: String? = null,
    val year: Int? = null,
    val imdb: Double? = null,
    val genres: List<String> = emptyList(),
    val poster: String? = null,
    val backdrop: String? = null,
    val description: String? = null,
    @Serializable(with = FlexibleIdSerializer::class) val category: String? = null,
    @Serializable(with = FlexibleBoolSerializer::class) val featured: Boolean = false,
    val rating: Double? = null,
    val views: Long? = null,
    val downloads: Long? = null,
    val country: String? = null,
    val director: String? = null,
    val actors: String? = null,
    val ageRating: String? = null,
    val durationMin: Int? = null,
    val trailer: String? = null
)

@Serializable
data class EpisodeItem(
    @Serializable(with = FlexibleIdSerializer::class) val id: String,
    @SerialName("seasonId")
    @Serializable(with = FlexibleIdSerializer::class) val seasonId: String? = null,
    val number: Int = 0,
    val name: String = "",
    val durationMin: Int = 0,
    // Server may send a boolean flag or a URL string; keep raw and inspect only if string.
    val subtitle: JsonElement? = null,
    val sizeMb: Double? = null,
    val image: String? = null,
    val sources: List<SourceItem> = emptyList()
)

@Serializable
data class SeasonItem(
    @Serializable(with = FlexibleIdSerializer::class) val id: String,
    val number: Int = 0,
    val name: String = "",
    val eps: List<EpisodeItem> = emptyList()
)

@Serializable
data class TitleDetailResponse(
    val title: TitleItem,
    val seasons: List<SeasonItem> = emptyList(),
    val episode: EpisodeItem? = null,
    val related: List<TitleItem> = emptyList()
)

@Serializable
data class BannerItem(
    @Serializable(with = FlexibleIdSerializer::class) val id: String,
    @Serializable(with = FlexibleIdSerializer::class) val titleId: String,
    val image: String = ""
)

@Serializable
data class CategoryItem(
    @Serializable(with = FlexibleIdSerializer::class) val id: String,
    val name: String = "",
    val slug: String = ""
)

@Serializable
data class SectionItem(
    val key: String = "",
    val name: String = "",
    val items: List<TitleItem> = emptyList()
)

@Serializable
data class BootstrapResponse(
    val banners: List<BannerItem> = emptyList(),
    val categories: List<CategoryItem> = emptyList(),
    val featured: List<TitleItem> = emptyList(),
    val sections: List<SectionItem> = emptyList()
)

@Serializable
data class TitlesResponse(
    val items: List<TitleItem> = emptyList(),
    val total: Int = 0,
    val page: Int = 1
)

@Serializable
data class StreamResponse(
    val url: String = "",
    val exp: Long = 0
)

@Serializable
data class UserProfile(
    @Serializable(with = FlexibleIdSerializer::class) val id: String = "",
    val name: String = "",
    val email: String = "",
    val createdAt: Long? = null,
    val vipUntil: Long? = null
)

@Serializable
data class AuthResponse(
    val token: String = "",
    val user: UserProfile? = null
)

@Serializable
data class NotificationItem(
    @Serializable(with = FlexibleIdSerializer::class) val id: String,
    val title: String = "",
    val body: String = "",
    val kind: String = "general",
    val createdAt: Long? = null
)

@Serializable
data class NotificationsResponse(
    val notifications: List<NotificationItem> = emptyList()
)

@Serializable
data class PlanItem(
    @Serializable(with = FlexibleIdSerializer::class) val id: String,
    val name: String = "",
    val description: String = "",
    val price: Long = 0,
    val durationDays: Int = 30
)

@Serializable
data class PlansResponse(
    val plans: List<PlanItem> = emptyList()
)

@Serializable
data class AppSettingsResponse(
    val about: String? = null,
    val version: String? = null,
    @SerialName("force_update") val forceUpdate: Boolean = false,
    @SerialName("min_ver") val minVer: String? = null,
    val announcement: String? = null,
    @SerialName("app_name") val appName: String? = null,
    @SerialName("app_logo") val appLogo: String? = null
)
