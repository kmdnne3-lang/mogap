package com.mogap.app.ui.screens

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mogap.app.core.net.CategoryItem
import com.mogap.app.core.net.TitleItem
import com.mogap.app.data.repo.Repository
import com.mogap.app.data.repo.UiState
import com.mogap.app.data.repo.friendlyError
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class CatalogViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = Repository.get(app)

    private val _categories = MutableStateFlow<UiState<List<CategoryItem>>>(UiState.Idle)
    val categories: StateFlow<UiState<List<CategoryItem>>> = _categories

    private val _titles = MutableStateFlow<UiState<List<TitleItem>>>(UiState.Idle)
    val titles: StateFlow<UiState<List<TitleItem>>> = _titles

    var loadingMore by mutableStateOf(false)
        private set

    var currentCat: String = "all"
        private set

    private var page = 1
    private var total = 0

    val hasMore: Boolean
        get() {
            val s = _titles.value
            return s is UiState.Success && s.data.size < total
        }

    fun load(catId: String) {
        if (catId == currentCat && catId == "all" && _categories.value is UiState.Success) return
        if (catId == currentCat && catId != "all" && _titles.value is UiState.Success) return
        currentCat = catId
        page = 1
        total = 0
        if (catId == "all") {
            _titles.value = UiState.Idle
            _categories.value = UiState.Loading
            viewModelScope.launch {
                _categories.value = try {
                    UiState.Success(repo.bootstrap().categories)
                } catch (e: Exception) {
                    UiState.Error(friendlyError(e))
                }
            }
        } else {
            _categories.value = UiState.Idle
            _titles.value = UiState.Loading
            viewModelScope.launch {
                _titles.value = try {
                    val res = repo.catalog(catId, 1)
                    total = res.total
                    UiState.Success(res.items.distinctBy { it.id })
                } catch (e: Exception) {
                    UiState.Error(friendlyError(e))
                }
            }
        }
    }

    fun loadMore() {
        if (!hasMore || loadingMore || currentCat == "all") return
        loadingMore = true
        val next = page + 1
        viewModelScope.launch {
            try {
                val res = repo.catalog(currentCat, next)
                page = next
                total = res.total
                val existing = when (val cur = _titles.value) {
                    is UiState.Success -> cur.data
                    else -> emptyList()
                }
                val merged = existing + res.items.filter { candidate ->
                    existing.none { it.id == candidate.id }
                }
                _titles.value = UiState.Success(merged)
            } catch (e: Exception) {
                // keep the existing page on failure
            } finally {
                loadingMore = false
            }
        }
    }
}
