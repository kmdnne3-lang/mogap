package com.mogap.app.ui.screens

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mogap.app.core.net.EpisodeItem
import com.mogap.app.core.net.StreamResponse
import com.mogap.app.core.net.TitleDetailResponse
import com.mogap.app.data.repo.Repository
import com.mogap.app.data.repo.UiState
import com.mogap.app.data.repo.friendlyError
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/** A resolved download ready to be handed to ADM (Advanced Download Manager). */
data class AdmJob(
    val url: String,
    val fileName: String,
    val episode: EpisodeItem,
    val quality: String?,
    val titleName: String
)

class DetailViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = Repository.get(app)

    private val _state = MutableStateFlow<UiState<TitleDetailResponse>>(UiState.Loading)
    val state: StateFlow<UiState<TitleDetailResponse>> = _state

    private val _isFavorite = MutableStateFlow(false)
    val isFavorite: StateFlow<Boolean> = _isFavorite

    private val _playState = MutableStateFlow<UiState<StreamResponse>>(UiState.Idle)
    val playState: StateFlow<UiState<StreamResponse>> = _playState

    private val _downloadState = MutableStateFlow<UiState<String>>(UiState.Idle)
    val downloadState: StateFlow<UiState<String>> = _downloadState

    private val _admState = MutableStateFlow<UiState<AdmJob>>(UiState.Idle)
    val admState: StateFlow<UiState<AdmJob>> = _admState

    var titleId: String = ""
        private set

    var lastEpisode: EpisodeItem? = null
        private set

    private var favJob: Job? = null

    fun load(id: String) {
        if (id == titleId && _state.value is UiState.Success) return
        titleId = id
        lastEpisode = null
        _playState.value = UiState.Idle
        _state.value = UiState.Loading

        favJob?.cancel()
        favJob = viewModelScope.launch {
            repo.favoriteFlow(id).collect { _isFavorite.value = it }
        }

        viewModelScope.launch {
            _state.value = try {
                UiState.Success(repo.titleDetail(id))
            } catch (e: Exception) {
                UiState.Error(friendlyError(e))
            }
        }
    }

    fun toggleFavorite() {
        val title = when (val s = _state.value) {
            is UiState.Success -> s.data.title
            else -> return
        }
        viewModelScope.launch {
            runCatching { repo.toggleFavorite(title) }
        }
    }

    fun play(episode: EpisodeItem, quality: String?) {
        lastEpisode = episode
        _playState.value = UiState.Loading
        viewModelScope.launch {
            _playState.value = try {
                UiState.Success(repo.stream(episode.id, quality))
            } catch (e: Exception) {
                UiState.Error(friendlyError(e))
            }
        }
    }

    fun consumePlay() {
        _playState.value = UiState.Idle
    }

    fun download(episode: EpisodeItem, quality: String?, titleName: String) {
        if (_downloadState.value is UiState.Loading) return
        _downloadState.value = UiState.Loading
        viewModelScope.launch {
            _downloadState.value = try {
                val safeName = titleName.ifBlank { "MoGap" }.replace(Regex("[\\\\/:*?\"<>|]"), "_")
                val q = quality?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""
                val fileName = "$safeName - E${episode.number}$q.mp4"
                repo.startDownload(getApplication(), episode.id, quality, fileName)
                UiState.Success("دانلود شروع شد؛ از نوار اعلان‌ها پیشرفت را ببینید")
            } catch (e: Exception) {
                UiState.Error(friendlyError(e))
            }
        }
    }

    fun consumeDownload() {
        _downloadState.value = UiState.Idle
    }

    /** Resolve the direct link and hand it to the UI so it can launch ADM. */
    fun downloadWithAdm(episode: EpisodeItem, quality: String?, titleName: String) {
        if (_admState.value is UiState.Loading) return
        _admState.value = UiState.Loading
        viewModelScope.launch {
            _admState.value = try {
                val safeName = titleName.ifBlank { "MoGap" }.replace(Regex("[\\\\/:*?\"<>|]"), "_")
                val q = quality?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""
                val fileName = "$safeName - E${episode.number}$q"
                val url = repo.resolveDownloadUrl(episode.id, quality)
                UiState.Success(AdmJob(url, fileName, episode, quality, titleName))
            } catch (e: Exception) {
                UiState.Error(friendlyError(e))
            }
        }
    }

    fun consumeAdm() {
        _admState.value = UiState.Idle
    }
}
