package com.mogap.app.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import com.mogap.app.ui.theme.MogapRed
import com.mogap.app.ui.theme.MogapSurface

@Composable
fun MainShell(
    currentTab: String,
    onTabSelected: (String) -> Unit,
    content: @Composable () -> Unit
) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = {
            NavigationBar(containerColor = MogapSurface) {
                MainShellTab("home", "خانه", Icons.Filled.Home, currentTab, onTabSelected)
                MainShellTab("search", "جست‌وجو", Icons.Filled.Search, currentTab, onTabSelected)
                MainShellTab("catalog", "دسته‌بندی", Icons.Filled.GridView, currentTab, onTabSelected)
                MainShellTab("profile", "پروفایل", Icons.Filled.Person, currentTab, onTabSelected)
            }
        }
    ) { padding ->
        Box(Modifier.padding(padding)) {
            content()
        }
    }
}

@Composable
private fun MainShellTab(
    tab: String,
    label: String,
    icon: ImageVector,
    current: String,
    onSelect: (String) -> Unit
) {
    androidx.compose.material3.NavigationBarItem(
        selected = current == tab,
        onClick = { onSelect(tab) },
        icon = { Icon(icon, contentDescription = label) },
        label = { Text(label) },
        colors = androidx.compose.material3.NavigationBarItemDefaults.colors(
            selectedIconColor = MogapRed,
            selectedTextColor = MogapRed,
            indicatorColor = MogapRed.copy(alpha = 0.15f)
        )
    )
}
