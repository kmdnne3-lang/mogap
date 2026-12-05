package com.mogap.app.ui.screens

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mogap.app.core.net.BootstrapResponse
import com.mogap.app.data.repo.Repository
import com.mogap.app.data.repo.UiState
import com.mogap.app.data.repo.friendlyError
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class HomeViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = Repository.get(app)

    private val _state = MutableStateFlow<UiState<BootstrapResponse>>(UiState.Loading)
    val state: StateFlow<UiState<BootstrapResponse>> = _state

    init {
        load()
    }

    fun load() {
        _state.value = UiState.Loading
        viewModelScope.launch {
            _state.value = try {
                UiState.Success(repo.bootstrap())
            } catch (e: Exception) {
                UiState.Error(friendlyError(e))
            }
        }
    }
}
