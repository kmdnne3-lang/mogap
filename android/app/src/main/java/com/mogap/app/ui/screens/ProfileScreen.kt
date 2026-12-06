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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.mogap.app.BuildConfig
import com.mogap.app.core.net.TitleItem
import com.mogap.app.data.local.WatchProgressEntity
import com.mogap.app.ui.components.MainShell
import com.mogap.app.ui.components.TitleCard
import com.mogap.app.ui.components.posterUrl
import com.mogap.app.ui.theme.MogapRed
import com.mogap.app.ui.theme.MogapSurface
import com.mogap.app.ui.theme.MogapSurfaceLight
import com.mogap.app.ui.theme.MogapTextSecondary

@Composable
fun ProfileScreen(
    currentTab: String,
    onTabSelected: (String) -> Unit,
    onOpenTitle: (String) -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenVip: () -> Unit,
    onLoggedOut: () -> Unit
) {
    val vm: ProfileViewModel = viewModel()
    val favorites by vm.favorites.collectAsState()
    val history by vm.continueWatching.collectAsState()
    val about by vm.about.collectAsState()
    val profile by vm.profile.collectAsState()

    MainShell(currentTab = currentTab, onTabSelected = onTabSelected) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "user") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(56.dp)
                            .clip(CircleShape)
                            .background(MogapRed.copy(alpha = 0.15f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            vm.userName.take(1),
                            color = MogapRed,
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text(
                            vm.userName,
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                        if (vm.userEmail.isNotBlank()) {
                            Text(
                                vm.userEmail,
                                style = MaterialTheme.typography.bodySmall,
                                color = MogapTextSecondary
                            )
                        }
                    }
                }
            }

            item(key = "actions") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    val vipUntil = profile?.vipUntil
                    val vipActive = vipUntil != null && vipUntil > System.currentTimeMillis()
                    ActionRow(
                        icon = { Icon(Icons.Filled.Star, contentDescription = null, tint = if (vipActive) MogapRed else MogapTextSecondary, modifier = Modifier.size(20.dp)) },
                        title = if (vipActive) "اشتراک ویژه — فعال" else "اشتراک ویژه (VIP)",
                        subtitle = if (vipActive && vipUntil != null)
                            "تا " + java.text.SimpleDateFormat("yyyy/MM/dd", java.util.Locale.getDefault()).format(java.util.Date(vipUntil))
                        else "ارتقا به حساب ویژه",
                        onClick = onOpenVip
                    )
                    ActionRow(
                        icon = { Icon(Icons.Filled.Notifications, contentDescription = null, tint = MogapTextSecondary, modifier = Modifier.size(20.dp)) },
                        title = "اعلان‌ها",
                        subtitle = "اطلاعیه‌ها و خبرهای جدید",
                        onClick = onOpenNotifications
                    )
                }
            }

            item(key = "fav_header") {
                Text(
                    "علاقه‌مندی‌ها",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground
                )
            }

            if (favorites.isEmpty()) {
                item(key = "fav_empty") {
                    Text(
                        "لیست علاقه‌مندی‌های شما خالی است",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MogapTextSecondary
                    )
                }
            } else {
                favorites.chunked(3).forEach { rowItems ->
                    item(key = "fav_row_${rowItems.first().titleId}") {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            rowItems.forEach { favorite ->
                                TitleCard(
                                    title = TitleItem(
                                        id = favorite.titleId,
                                        name = favorite.name,
                                        poster = favorite.poster
                                    ),
                                    onClick = { onOpenTitle(favorite.titleId) },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            repeat(3 - rowItems.size) { Spacer(Modifier.weight(1f)) }
                        }
                    }
                }
            }

            item(key = "watch_header") {
                Text(
                    "ادامه تماشا",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground
                )
            }

            if (history.isEmpty()) {
                item(key = "watch_empty") {
                    Text(
                        "هنوز چیزی تماشا نکرده‌اید",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MogapTextSecondary
                    )
                }
            } else {
                history.forEach { progress ->
                    item(key = "watch_${progress.titleId}") {
                        ContinueWatchingCard(progress) { onOpenTitle(progress.titleId) }
                    }
                }
            }

            if (about.isNotBlank()) {
                item(key = "about") {
                    Column {
                        Text(
                            "درباره ما",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            about,
                            style = MaterialTheme.typography.bodySmall,
                            color = MogapTextSecondary
                        )
                    }
                }
            }

            item(key = "version") {
                Text(
                    "نسخه " + BuildConfig.VERSION_NAME,
                    style = MaterialTheme.typography.labelMedium,
                    color = MogapTextSecondary
                )
            }

            item(key = "logout") {
                Button(
                    onClick = { vm.logout(onDone = onLoggedOut) },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MogapRed.copy(alpha = 0.15f),
                        contentColor = MogapRed
                    ),
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Text("خروج از حساب کاربری", fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun ActionRow(
    icon: @Composable () -> Unit,
    title: String,
    subtitle: String,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MogapSurface)
            .clickable(onClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(38.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(MogapSurfaceLight),
            contentAlignment = Alignment.Center
        ) {
            icon()
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = Color.White)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MogapTextSecondary)
        }
        Text("‹", color = MogapTextSecondary, style = MaterialTheme.typography.titleMedium)
    }
}

@Composable
private fun ContinueWatchingCard(progress: WatchProgressEntity, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MogapSurface)
            .clickable(onClick = onClick)
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .width(64.dp)
                .height(92.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(MogapSurfaceLight)
        ) {
            posterUrl(progress.poster)?.let { url ->
                AsyncImage(
                    model = url,
                    contentDescription = null,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop
                )
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                progress.name,
                style = MaterialTheme.typography.titleSmall,
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                progress.episodeName.ifBlank { "قسمت" },
                style = MaterialTheme.typography.bodySmall,
                color = MogapTextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(6.dp))
            if (progress.durationMs > 0) {
                LinearProgressIndicator(
                    progress = {
                        (progress.positionMs.toFloat() / progress.durationMs).coerceIn(0f, 1f)
                    },
                    color = MogapRed,
                    trackColor = MogapSurfaceLight,
                    modifier = Modifier.fillMaxWidth().height(4.dp)
                )
            }
        }
    }
}
