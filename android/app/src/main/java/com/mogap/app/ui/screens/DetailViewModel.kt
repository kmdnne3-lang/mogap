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
}
