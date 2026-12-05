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
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.mogap.app.core.net.PlanItem
import com.mogap.app.core.net.UserProfile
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

class VipViewModel(app: android.app.Application) : ViewModel() {
    private val repo = Repository.get(app)

    private val _plans = MutableStateFlow<List<PlanItem>>(emptyList())
    val plans: StateFlow<List<PlanItem>> = _plans

    private val _profile = MutableStateFlow<UserProfile?>(null)
    val profile: StateFlow<UserProfile?> = _profile

    private val _loading = MutableStateFlow(true)
    val loading: StateFlow<Boolean> = _loading

    init {
        viewModelScope.launch {
            try {
                _plans.value = repo.plans()
            } catch (_: Throwable) {
            }
            try {
                if (repo.hasToken()) _profile.value = repo.me()
            } catch (_: Throwable) {
            }
            _loading.value = false
        }
    }
}

@Composable
fun VipScreen(
    onBack: () -> Unit
) {
    val vm: VipViewModel = viewModel()
    val plans by vm.plans.collectAsState()
    val profile by vm.profile.collectAsState()
    val loading by vm.loading.collectAsState()

    Column(modifier = Modifier.fillMaxSize().background(MogapBlack)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "بازگشت", tint = Color.White)
            }
            Text(
                "اشتراک ویژه (VIP)",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = Color.White
            )
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "status") {
                val vipUntil = profile?.vipUntil
                val active = vipUntil != null && vipUntil > System.currentTimeMillis()
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (active) MogapRed.copy(alpha = 0.12f) else MogapSurface)
                        .padding(16.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            Icons.Filled.Star,
                            contentDescription = null,
                            tint = if (active) MogapRed else MogapTextSecondary,
                            modifier = Modifier.size(22.dp)
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(
                            if (active) "اشتراک ویژه شما فعال است" else "شما عضو ویژه نیستید",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = if (active) MogapRed else Color.White
                        )
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        if (active && vipUntil != null)
                            "تاریخ پایان اشتراک: " +
                                SimpleDateFormat("yyyy/MM/dd", Locale.getDefault()).format(Date(vipUntil))
                        else
                            "با اشتراک ویژه، بدون محدودیت همه فیلم‌ها و سریال‌ها را تماشا و دانلود کنید.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MogapTextSecondary
                    )
                }
            }

            if (loading) {
                item(key = "loading") {
                    Text(
                        "در حال دریافت پلن‌ها...",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MogapTextSecondary
                    )
                }
            } else if (plans.isEmpty()) {
                item(key = "empty") {
                    Text(
                        "در حال حاضر پلنی برای فروش فعال نیست؛ بعداً دوباره بررسی کنید.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MogapTextSecondary
                    )
                }
            } else {
                items(plans.size, key = { plans[it].id }) { idx ->
                    PlanCard(plans[idx])
                }
            }
        }
    }
}

@Composable
private fun PlanCard(plan: PlanItem) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(MogapSurface)
            .padding(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                plan.name,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = Color.White,
                modifier = Modifier.weight(1f)
            )
            Text(
                if (plan.price > 0) "${plan.price} تومان" else "رایگان",
                style = MaterialTheme.typography.titleMedium,
                color = MogapRed,
                fontWeight = FontWeight.Bold
            )
        }
        if (plan.description.isNotBlank()) {
            Spacer(Modifier.height(6.dp))
            Text(plan.description, style = MaterialTheme.typography.bodySmall, color = MogapTextSecondary)
        }
        Spacer(Modifier.height(6.dp))
        Text(
            "مدت اشتراک: ${plan.durationDays} روز",
            style = MaterialTheme.typography.labelMedium,
            color = MogapTextPrimary.copy(alpha = 0.7f)
        )
        Spacer(Modifier.height(12.dp))
        Button(
            onClick = { },
            enabled = false,
            colors = ButtonDefaults.buttonColors(
                containerColor = MogapSurfaceLight,
                contentColor = MogapTextSecondary,
                disabledContainerColor = MogapSurfaceLight,
                disabledContentColor = MogapTextSecondary
            ),
            modifier = Modifier.fillMaxWidth().height(44.dp),
            shape = RoundedCornerShape(10.dp)
        ) {
            Text("فعال‌سازی از طریق پشتیبانی", fontSize = 13.sp)
        }
    }
}
