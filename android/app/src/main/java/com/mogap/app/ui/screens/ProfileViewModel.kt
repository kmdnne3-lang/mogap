package com.mogap.app.ui.screens

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mogap.app.data.local.FavoriteEntity
import com.mogap.app.data.local.WatchProgressEntity
import com.mogap.app.data.repo.Repository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class ProfileViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = Repository.get(app)

    val favorites: StateFlow<List<FavoriteEntity>> = repo.favorites()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val continueWatching: StateFlow<List<WatchProgressEntity>> = repo.continueWatching()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val userName: String = repo.storedUserName().orEmpty().ifBlank { "کاربر مهمان" }

    val userEmail: String = repo.storedUserEmail().orEmpty()

    private val _about = MutableStateFlow("")
    val about: StateFlow<String> = _about

    init {
        viewModelScope.launch {
            try {
                _about.value = repo.settings().about.orEmpty()
            } catch (t: Throwable) {
                // settings are informational only; ignore failures
            }
        }
    }

    fun logout(onDone: () -> Unit) {
        viewModelScope.launch {
            repo.logout()
            onDone()
        }
    }
}
