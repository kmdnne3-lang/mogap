package com.mogap.app.ui.screens

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mogap.app.BuildConfig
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

    /** اعلان تنظیم‌شده در پنل مدیریت (خالی = بدون اعلان) */
    private val _announcement = MutableStateFlow("")
    val announcement: StateFlow<String> = _announcement

    /** true اگر پنل اعلام به‌روزرسانی اجباری کرده باشد */
    private val _forceUpdate = MutableStateFlow(false)
    val forceUpdate: StateFlow<Boolean> = _forceUpdate

    init {
        load()
        loadSettings()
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

    private fun loadSettings() {
        viewModelScope.launch {
            try {
                val s = repo.settings()
                _announcement.value = s.announcement.orEmpty()
                val minVer = s.minVer.orEmpty().trim()
                if (minVer.isNotEmpty() && compareVersions(BuildConfig.VERSION_NAME, minVer) < 0) {
                    _forceUpdate.value = s.forceUpdate
                } else {
                    _forceUpdate.value = false
                }
            } catch (_: Throwable) {
            }
        }
    }

    private fun compareVersions(a: String, b: String): Int {
        fun parts(v: String) = v.split(".").map { it.trim().toIntOrNull() ?: 0 }
        val pa = parts(a)
        val pb = parts(b)
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val x = pa.getOrElse(i) { 0 }
            val y = pb.getOrElse(i) { 0 }
            if (x != y) return x - y
        }
        return 0
    }
}
