package com.mogap.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.FilterChip
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import android.content.Intent
import android.net.Uri
import com.mogap.app.core.net.BannerItem
import com.mogap.app.core.net.BootstrapResponse
import com.mogap.app.core.net.CategoryItem
import com.mogap.app.data.repo.UiState
import com.mogap.app.ui.components.ErrorState
import com.mogap.app.ui.components.HomeShimmer
import com.mogap.app.ui.components.MainShell
import com.mogap.app.ui.components.SectionRow
import com.mogap.app.ui.components.posterUrl
import com.mogap.app.ui.theme.MogapSurfaceLight
import com.mogap.app.ui.theme.MogapTextSecondary
import kotlinx.coroutines.delay

@Composable
fun HomeScreen(
    onOpenTitle: (String) -> Unit,
    onOpenCategory: (String) -> Unit,
    currentTab: String,
    onTabSelected: (String) -> Unit
) {
    val vm: HomeViewModel = viewModel()
    val state by vm.state.collectAsState()
    val announcement by vm.announcement.collectAsState()
    val forceUpdate by vm.forceUpdate.collectAsState()
    val context = LocalContext.current

    if (forceUpdate) {
        AlertDialog(
            onDismissRequest = { },
            title = { Text("به‌روزرسانی جدید", fontWeight = FontWeight.Bold) },
            text = { Text("نسخه جدیدی از مو‌گپ منتشر شده است. برای ادامه، لطفاً برنامه را به‌روزرسانی کنید.") },
            confirmButton = {
                TextButton(onClick = {
                    runCatching {
                        context.startActivity(
                            Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/kmdnne3-lang/mogap/releases/latest"))
                        )
                    }
                }) {
                    Text("دانلود نسخه جدید", color = com.mogap.app.ui.theme.MogapRed)
                }
            }
        )
    }

    MainShell(currentTab = currentTab, onTabSelected = onTabSelected) {
        when (val s = state) {
            is UiState.Loading -> HomeShimmer()
            is UiState.Error -> ErrorState(message = s.message, onRetry = { vm.load() })
            is UiState.Success -> HomeContent(s.data, announcement, onOpenTitle, onOpenCategory)
            is UiState.Idle -> {}
        }
    }
}

@Composable
private fun HomeContent(
    data: BootstrapResponse,
    announcement: String,
    onOpenTitle: (String) -> Unit,
    onOpenCategory: (String) -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        if (announcement.isNotBlank()) {
            item(key = "announcement") {
                Text(
                    announcement,
                    style = MaterialTheme.typography.bodySmall,
                    color = com.mogap.app.ui.theme.MogapRed,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(MogapSurfaceLight)
                        .padding(12.dp)
                )
            }
        }
        if (data.banners.isNotEmpty()) {
            item(key = "banners") { BannerPager(data.banners, onOpenTitle) }
        }
        if (data.categories.isNotEmpty()) {
            item(key = "categories") { CategoryChips(data.categories, onOpenCategory) }
        }
        if (data.featured.isNotEmpty()) {
            item(key = "featured") { SectionRow("پیشنهاد ویژه", data.featured, onOpenTitle) }
        }
        data.sections.forEachIndexed { index, section ->
            item(key = "section_$index") {
                SectionRow(section.name.ifBlank { "پیشنهاد مو‌گپ" }, section.items, onOpenTitle)
            }
        }
        item(key = "footer") { Spacer(Modifier.height(24.dp)) }
    }
}

@Composable
private fun BannerPager(banners: List<BannerItem>, onOpenTitle: (String) -> Unit) {
    val pagerState = rememberPagerState(pageCount = { banners.size })

    LaunchedEffect(banners.size) {
        if (banners.size > 1) {
            while (true) {
                delay(4000)
                val target = (pagerState.currentPage + 1) % banners.size
                runCatching { pagerState.animateScrollToPage(target) }
            }
        }
    }

    HorizontalPager(
        state = pagerState,
        modifier = Modifier
            .fillMaxWidth()
            .height(210.dp)
            .padding(horizontal = 16.dp)
    ) { page ->
        val banner = banners[page]
        Box(
            modifier = Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(14.dp))
                .background(MogapSurfaceLight)
                .clickable { onOpenTitle(banner.titleId) }
        ) {
            val url = posterUrl(banner.image)
            if (url != null) {
                AsyncImage(
                    model = url,
                    contentDescription = null,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.55f)),
                            startY = 300f
                        )
                    )
            )
        }
    }
}

@Composable
private fun CategoryChips(categories: List<CategoryItem>, onOpenCategory: (String) -> Unit) {
    LazyRow(
        contentPadding = PaddingValues(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        items(categories, key = { it.id }) { category ->
            FilterChip(
                selected = false,
                onClick = { onOpenCategory(category.slug) },
                label = { Text(category.name) }
            )
        }
    }
}
