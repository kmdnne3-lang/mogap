package com.mogap.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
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

@Composable
fun CatalogScreen(
    catId: String,
    currentTab: String,
    onTabSelected: (String) -> Unit,
    onOpenTitle: (String) -> Unit,
    onOpenCategory: (String) -> Unit
) {
    val vm: CatalogViewModel = viewModel()
    LaunchedEffect(catId) { vm.load(catId) }

    val categories by vm.categories.collectAsState()
    val titles by vm.titles.collectAsState()

    MainShell(currentTab = currentTab, onTabSelected = onTabSelected) {
        Column(modifier = Modifier.fillMaxSize()) {
            Text(
                if (catId == "all") "دسته‌بندی‌ها" else "عناوین دسته‌بندی",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.padding(16.dp)
            )

            if (catId == "all") {
                when (val s = categories) {
                    is UiState.Loading -> LoadingState()
                    is UiState.Error -> ErrorState(message = s.message, onRetry = { vm.load("all") })
                    is UiState.Success -> LazyVerticalGrid(
                        columns = GridCells.Fixed(2),
                        contentPadding = PaddingValues(16.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        items(s.data, key = { it.id }) { category ->
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(86.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(MogapSurface)
                                    .border(1.dp, MogapDivider, RoundedCornerShape(14.dp))
                                    .clickable { onOpenCategory(category.slug) },
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    category.name,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MogapRed,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                    is UiState.Idle -> {}
                }
            } else {
                when (val s = titles) {
                    is UiState.Loading -> LoadingState()
                    is UiState.Error -> ErrorState(message = s.message, onRetry = { vm.load(catId) })
                    is UiState.Success -> {
                        if (s.data.isEmpty()) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                Text(
                                    "موردی در این دسته‌بندی یافت نشد",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        } else {
                            Column(modifier = Modifier.fillMaxSize()) {
                                LazyVerticalGrid(
                                    columns = GridCells.Fixed(3),
                                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(14.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    items(s.data, key = { it.id }) { title ->
                                        TitleCard(title = title, onClick = { onOpenTitle(title.id) })
                                    }
                                }
                                if (vm.hasMore) {
                                    Button(
                                        onClick = { vm.loadMore() },
                                        enabled = !vm.loadingMore,
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = MogapRed,
                                            contentColor = Color.White
                                        ),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(16.dp)
                                            .height(48.dp),
                                        shape = RoundedCornerShape(12.dp)
                                    ) {
                                        if (vm.loadingMore) {
                                            CircularProgressIndicator(
                                                modifier = Modifier.height(20.dp),
                                                color = Color.White,
                                                strokeWidth = 2.dp
                                            )
                                        } else {
                                            Text("نمایش بیشتر")
                                        }
                                    }
                                }
                            }
                        }
                    }
                    is UiState.Idle -> {}
                }
            }
        }
    }
}
