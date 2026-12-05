package com.mogap.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.mogap.app.data.repo.UiState
import com.mogap.app.ui.components.ErrorState
import com.mogap.app.ui.components.LoadingState
import com.mogap.app.ui.components.MainShell
import com.mogap.app.ui.components.TitleCard
import com.mogap.app.ui.theme.MogapDivider
import com.mogap.app.ui.theme.MogapRed
import com.mogap.app.ui.theme.MogapSurface
import com.mogap.app.ui.theme.MogapTextSecondary

@Composable
fun SearchScreen(
    currentTab: String,
    onTabSelected: (String) -> Unit,
    onOpenTitle: (String) -> Unit
) {
    val vm: SearchViewModel = viewModel()
    val query by vm.query.collectAsState()
    val results by vm.results.collectAsState()

    MainShell(currentTab = currentTab, onTabSelected = onTabSelected) {
        Column(modifier = Modifier.fillMaxSize()) {
            OutlinedTextField(
                value = query,
                onValueChange = vm::onQueryChange,
                placeholder = {
                    Text("نام فیلم یا سریال را جست‌وجو کنید", color = MogapTextSecondary)
                },
                leadingIcon = {
                    Icon(Icons.Filled.Search, contentDescription = null, tint = MogapTextSecondary)
                },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MogapRed,
                    unfocusedBorderColor = MogapDivider,
                    cursorColor = MogapRed,
                    focusedContainerColor = MogapSurface,
                    unfocusedContainerColor = MogapSurface
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
            )

            when (val s = results) {
                is UiState.Idle -> {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            Icons.Filled.Search,
                            contentDescription = null,
                            tint = MogapTextSecondary.copy(alpha = 0.5f),
                            modifier = Modifier.size(48.dp)
                        )
                        Text(
                            "چیزی را جست‌وجو کنید",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MogapTextSecondary
                        )
                    }
                }
                is UiState.Loading -> LoadingState()
                is UiState.Error -> ErrorState(message = s.message, onRetry = { vm.retry() })
                is UiState.Success -> {
                    if (s.data.isEmpty()) {
                        Column(
                            modifier = Modifier.fillMaxSize(),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center
                        ) {
                            Text(
                                "نتیجه‌ای یافت نشد",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MogapTextSecondary
                            )
                        }
                    } else {
                        LazyVerticalGrid(
                            columns = GridCells.Fixed(3),
                            contentPadding = PaddingValues(16.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                            modifier = Modifier.fillMaxSize()
                        ) {
                            items(s.data, key = { it.id }) { title ->
                                TitleCard(title = title, onClick = { onOpenTitle(title.id) })
                            }
                        }
                    }
                }
            }
        }
    }
}
