package com.mogap.app.data.repo

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import java.io.File
import com.mogap.app.core.crypto.EnvelopeException
import com.mogap.app.core.net.Api
import com.mogap.app.core.net.AuthResponse
import com.mogap.app.core.net.BootstrapResponse
import com.mogap.app.core.net.NotificationItem
import com.mogap.app.core.net.PlanItem
import com.mogap.app.core.net.StreamResponse
import com.mogap.app.core.net.TitleDetailResponse
import com.mogap.app.core.net.TitleItem
import com.mogap.app.core.net.TitlesResponse
import com.mogap.app.core.net.UserProfile
import com.mogap.app.core.net.absoluteUrl
import com.mogap.app.core.storage.SecureStore
import com.mogap.app.data.local.AppDatabase
import com.mogap.app.data.local.FavoriteEntity
import com.mogap.app.data.local.WatchProgressEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import java.io.IOException

/** Result-like UI state used by all screens. */
sealed class UiState<out T> {
    data object Idle : UiState<Nothing>()
    data object Loading : UiState<Nothing>()
    data class Success<T>(val data: T) : UiState<T>()
    data class Error(val message: String) : UiState<Nothing>()
}

fun friendlyError(t: Throwable): String = when (t) {
    is EnvelopeException -> when (t.code) {
        "unauthorized", "bad_token", "invalid_token" -> "نشست شما منقضی شده است؛ دوباره وارد شوید"
        "bad_credentials", "auth_failed" -> "ایمیل یا رمز عبور اشتباه است"
        "email_taken" -> "این ایمیل قبلاً ثبت شده است"
        "rate_limited" -> "درخواست‌ها بیش از حد مجاز است؛ چند لحظه بعد تلاش کنید"
        "not_found" -> "موردی یافت نشد"
        else -> "خطای سرور (${t.code})"
    }
    is IOException -> "خطای شبکه؛ اتصال اینترنت را بررسی کنید"
    else -> "خطای نامشخص؛ دوباره تلاش کنید"
}

class Repository private constructor(private val context: Context) {

    private val db: AppDatabase get() = AppDatabase.get(context)
    private val secure: SecureStore get() = SecureStore.get(context)

    // ---------- auth ----------

    suspend fun login(email: String, password: String): AuthResponse = withContext(Dispatchers.IO) {
        val res = Api.login(email, password)
        if (res.token.isBlank()) throw EnvelopeException("auth_failed")
        secure.saveAuth(res.token, res.user?.name.orEmpty(), res.user?.email ?: email)
        res
    }

    suspend fun register(email: String, password: String, name: String): AuthResponse =
        withContext(Dispatchers.IO) {
            val res = Api.register(email, password, name)
            if (res.token.isBlank()) throw EnvelopeException("auth_failed")
            secure.saveAuth(res.token, name, email)
            res
        }

    suspend fun me(): UserProfile {
        val token = secure.authToken ?: throw EnvelopeException("unauthorized")
        return Api.me(token)
    }

    fun hasToken(): Boolean = !secure.authToken.isNullOrBlank()

    fun storedUserName(): String? = secure.userName

    fun storedUserEmail(): String? = secure.userEmail

    suspend fun logout() = withContext(Dispatchers.IO) { secure.clear() }

    // ---------- catalog ----------

    suspend fun bootstrap(): BootstrapResponse = Api.bootstrap()

    suspend fun search(query: String, page: Int = 1): TitlesResponse =
        Api.titles(q = query, page = page)

    suspend fun catalog(cat: String, page: Int = 1): TitlesResponse =
        Api.titles(cat = cat, page = page)

    suspend fun titleDetail(id: String): TitleDetailResponse = Api.titleDetail(id)

    suspend fun settings() = Api.appSettings()

    suspend fun notifications(): List<NotificationItem> = withContext(Dispatchers.IO) {
        val token = secure.authToken ?: return@withContext emptyList()
        try {
            Api.notifications(token).notifications
        } catch (t: Throwable) {
            emptyList()
        }
    }

    suspend fun plans(): List<PlanItem> = Api.plans().plans

    suspend fun stream(episodeId: String, quality: String? = null): StreamResponse {
        val res = Api.streamToken(episodeId, quality)
        return res.copy(url = absoluteUrl(res.url) ?: res.url)
    }

    /** Resolve a download URL (counts as a download server-side) and enqueue it in DownloadManager. */
    suspend fun startDownload(context: Context, episodeId: String, quality: String?, fileName: String): String {
        val url = resolveDownloadUrl(episodeId, quality)
        val dir = context.getExternalFilesDir(Environment.DIRECTORY_MOVIES)
        val req = DownloadManager.Request(Uri.parse(url))
            .setTitle(fileName)
            .setDescription("MoGap")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_MOVIES, "MoGap/$fileName")
            .setAllowedOverMetered(true)
            .setAllowedOverRoaming(true)
        val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        dm.enqueue(req)
        if (dir != null) File(dir, "MoGap").mkdirs()
        return url
    }

    /** Resolve the direct download URL without starting any download (for ADM / external managers). */
    suspend fun resolveDownloadUrl(episodeId: String, quality: String?): String {
        val res = Api.streamToken(episodeId, quality, kind = "download")
        val url = absoluteUrl(res.url) ?: res.url
        if (!url.startsWith("http")) throw EnvelopeException("no_source")
        return url
    }

    // ---------- favorites (Room) ----------

    fun favorites(): Flow<List<FavoriteEntity>> = db.favoriteDao().all()

    fun favoriteFlow(titleId: String): Flow<Boolean> = db.favoriteDao().isFavoriteFlow(titleId)

    suspend fun toggleFavorite(title: TitleItem) = withContext(Dispatchers.IO) {
        val dao = db.favoriteDao()
        if (dao.isFavorite(title.id)) {
            dao.delete(title.id)
        } else {
            dao.upsert(
                FavoriteEntity(
                    titleId = title.id,
                    name = title.name,
                    poster = title.poster.orEmpty(),
                    addedAt = System.currentTimeMillis()
                )
            )
        }
    }

    suspend fun syncFavoritesToServer(): List<String>? = withContext(Dispatchers.IO) {
        val token = secure.authToken ?: return@withContext null
        try {
            Api.syncFavorites(token, db.favoriteDao().allIds())
        } catch (t: Throwable) {
            null
        }
    }

    // ---------- watch progress (Room) ----------

    fun continueWatching(): Flow<List<WatchProgressEntity>> = db.watchDao().recent()

    suspend fun progressFor(titleId: String): WatchProgressEntity? = db.watchDao().byTitle(titleId)

    suspend fun saveProgress(entity: WatchProgressEntity) = withContext(Dispatchers.IO) {
        db.watchDao().upsert(entity)
    }

    companion object {
        @Volatile
        private var instance: Repository? = null

        fun get(context: Context): Repository =
            instance ?: synchronized(this) {
                instance ?: Repository(context.applicationContext).also { instance = it }
            }
    }
}
