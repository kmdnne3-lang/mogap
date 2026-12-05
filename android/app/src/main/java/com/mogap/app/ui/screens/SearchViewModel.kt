package com.mogap.app.ui.screens

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mogap.app.core.net.TitleItem
import com.mogap.app.data.repo.Repository
import com.mogap.app.data.repo.UiState
import com.mogap.app.data.repo.friendlyError
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class SearchViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = Repository.get(app)

    private val _query = MutableStateFlow("")
    val query: StateFlow<String> = _query

    private val _results = MutableStateFlow<UiState<List<TitleItem>>>(UiState.Idle)
    val results: StateFlow<UiState<List<TitleItem>>> = _results

    private var job: Job? = null

    fun onQueryChange(value: String) {
        _query.value = value
        job?.cancel()
        val q = value.trim()
        if (q.isEmpty()) {
            _results.value = UiState.Idle
            return
        }
        job = viewModelScope.launch {
            delay(400) // debounce
            search(q)
        }
    }

    fun retry() {
        val q = _query.value.trim()
        if (q.isEmpty()) return
        job?.cancel()
        job = viewModelScope.launch { search(q) }
    }

    private suspend fun search(q: String) {
        _results.value = UiState.Loading
        _results.value = try {
            UiState.Success(repo.search(q).items.distinctBy { it.id })
        } catch (e: Exception) {
            UiState.Error(friendlyError(e))
        }
    }
}
