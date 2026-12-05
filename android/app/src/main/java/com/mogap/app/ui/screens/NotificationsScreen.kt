package com.mogap.app.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.mogap.app.core.net.NotificationItem
import com.mogap.app.data.repo.Repository
import com.mogap.app.ui.theme.MogapBlack
import com.mogap.app.ui.theme.MogapRed
import com.mogap.app.ui.theme.MogapSurface
import com.mogap.app.ui.theme.MogapSurfaceLight
import com.mogap.app.ui.theme.MogapTextPrimary
import com.mogap.app.ui.theme.MogapTextSecondary
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class NotificationsViewModel(app: android.app.Application) : ViewModel() {
    private val repo = Repository.get(app)

    private val _items = MutableStateFlow<List<NotificationItem>>(emptyList())
    val items: StateFlow<List<NotificationItem>> = _items

    private val _loading = MutableStateFlow(true)
    val loading: StateFlow<Boolean> = _loading

    init {
        viewModelScope.launch {
            _items.value = repo.notifications()
            _loading.value = false
        }
    }
}

@Composable
fun NotificationsScreen(
    onBack: () -> Unit
) {
    val vm: NotificationsViewModel = viewModel()
    val items by vm.items.collectAsState()
    val loading by vm.loading.collectAsState()

    LaunchedEffect(Unit) { }

    Column(modifier = Modifier.fillMaxSize().background(MogapBlack)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "بازگشت", tint = Color.White)
            }
            Text(
                "اعلان‌ها",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = Color.White
            )
        }

        if (loading) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("در حال بارگذاری...", color = MogapTextSecondary)
            }
        } else if (items.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        Icons.Filled.Notifications,
                        contentDescription = null,
                        tint = MogapTextSecondary,
                        modifier = Modifier.size(48.dp)
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "اعلانی وجود ندارد",
                        color = MogapTextSecondary,
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(items.size, key = { items[it].id }) { idx ->
                    NotificationCard(items[idx])
                }
            }
        }
    }
}

@Composable
private fun NotificationCard(n: NotificationItem) {
    val (icon, label) = when (n.kind) {
        "new_movie" -> Icons.Filled.Movie to "فیلم جدید"
        "new_episode" -> Icons.Filled.Campaign to "قسمت جدید"
        "renew" -> Icons.Filled.Star to "یادآوری تمدید"
        else -> Icons.Filled.Notifications to "اطلاعیه"
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MogapSurface)
            .padding(14.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(MogapRed.copy(alpha = 0.15f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(icon, contentDescription = null, tint = MogapRed, modifier = Modifier.size(18.dp))
            }
            Spacer(Modifier.width(10.dp))
            Text(
                n.title.ifBlank { label },
                style = MaterialTheme.typography.titleSmall,
                color = Color.White,
                modifier = Modifier.weight(1f)
            )
            Text(
                label,
                style = MaterialTheme.typography.labelSmall,
                color = MogapRed
            )
        }
        if (n.body.isNotBlank()) {
            Spacer(Modifier.height(8.dp))
            Text(n.body, style = MaterialTheme.typography.bodySmall, color = MogapTextPrimary.copy(alpha = 0.8f))
        }
        n.createdAt?.let {
            Spacer(Modifier.height(6.dp))
            Text(
                SimpleDateFormat("yyyy/MM/dd HH:mm", Locale.getDefault()).format(Date(it)),
                style = MaterialTheme.typography.labelSmall,
                color = MogapTextSecondary
            )
        }
    }
}
