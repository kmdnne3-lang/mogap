package com.mogap.app.ui.nav

import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.mogap.app.ui.screens.AuthScreen
import com.mogap.app.ui.screens.CatalogScreen
import com.mogap.app.ui.screens.DetailScreen
import com.mogap.app.ui.screens.HomeScreen
import com.mogap.app.ui.screens.NotificationsScreen
import com.mogap.app.ui.screens.PlayerScreen
import com.mogap.app.ui.screens.ProfileScreen
import com.mogap.app.ui.screens.SearchScreen
import com.mogap.app.ui.screens.SplashScreen
import com.mogap.app.ui.screens.VipScreen

object Routes {
    const val SPLASH = "splash"
    const val AUTH = "auth"
    const val HOME = "home"
    const val SEARCH = "search"
    const val PROFILE = "profile"
    const val CATALOG_ALL = "catalog/all"
    const val CATALOG = "catalog/{catId}"
    const val DETAIL = "detail/{titleId}"
    const val NOTIFICATIONS = "notifications"
    const val VIP = "vip"
    const val PLAYER = "player/{titleId}/{episodeId}?url={url}&name={name}&tname={tname}&poster={poster}"

    fun catalog(catId: String) = "catalog/$catId"

    fun detail(titleId: String) = "detail/$titleId"

    fun player(
        titleId: String,
        episodeId: String,
        url: String,
        episodeName: String,
        titleName: String,
        poster: String
    ): String = "player/$titleId/$episodeId" +
        "?url=${Uri.encode(url)}" +
        "&name=${Uri.encode(episodeName)}" +
        "&tname=${Uri.encode(titleName)}" +
        "&poster=${Uri.encode(poster)}"
}

@Composable
fun AppNavHost() {
    val navController = rememberNavController()

    NavHost(navController = navController, startDestination = Routes.SPLASH) {

        composable(Routes.SPLASH) {
            SplashScreen(onNavigate = { route ->
                navController.navigate(route) {
                    popUpTo(Routes.SPLASH) { inclusive = true }
                }
            })
        }

        composable(Routes.AUTH) {
            AuthScreen(onAuthed = {
                navController.navigate(Routes.HOME) {
                    popUpTo(Routes.AUTH) { inclusive = true }
                }
            })
        }

        composable(Routes.HOME) {
            HomeScreen(
                onOpenTitle = { navController.navigate(Routes.detail(it)) },
                onOpenCategory = { navController.navigate(Routes.catalog(it)) },
                currentTab = "home",
                onTabSelected = { navigateTab(navController, it) }
            )
        }

        composable(Routes.SEARCH) {
            SearchScreen(
                currentTab = "search",
                onTabSelected = { navigateTab(navController, it) },
                onOpenTitle = { navController.navigate(Routes.detail(it)) }
            )
        }

        composable(Routes.CATALOG) { entry ->
            val catId = entry.arguments?.getString("catId") ?: "all"
            CatalogScreen(
                catId = catId,
                currentTab = "catalog",
                onTabSelected = { navigateTab(navController, it) },
                onOpenTitle = { navController.navigate(Routes.detail(it)) },
                onOpenCategory = { navController.navigate(Routes.catalog(it)) }
            )
        }

        composable(Routes.DETAIL) { entry ->
            val titleId = entry.arguments?.getString("titleId").orEmpty()
            DetailScreen(
                titleId = titleId,
                onBack = { navController.popBackStack() },
                onOpenTitle = { navController.navigate(Routes.detail(it)) },
                onPlay = { tId, epId, url, epName, tName, poster ->
                    navController.navigate(Routes.player(tId, epId, url, epName, tName, poster))
                }
            )
        }

        composable(
            Routes.PLAYER,
            arguments = listOf(
                navArgument("url") { type = NavType.StringType; defaultValue = "" },
                navArgument("name") { type = NavType.StringType; defaultValue = "" },
                navArgument("tname") { type = NavType.StringType; defaultValue = "" },
                navArgument("poster") { type = NavType.StringType; defaultValue = "" }
            )
        ) { entry ->
            PlayerScreen(
                titleId = entry.arguments?.getString("titleId").orEmpty(),
                episodeId = entry.arguments?.getString("episodeId").orEmpty(),
                url = entry.arguments?.getString("url").orEmpty(),
                episodeName = entry.arguments?.getString("name").orEmpty(),
                titleName = entry.arguments?.getString("tname").orEmpty(),
                poster = entry.arguments?.getString("poster").orEmpty(),
                onBack = { navController.popBackStack() }
            )
        }

        composable(Routes.PROFILE) {
            ProfileScreen(
                currentTab = "profile",
                onTabSelected = { navigateTab(navController, it) },
                onOpenTitle = { navController.navigate(Routes.detail(it)) },
                onOpenNotifications = { navController.navigate(Routes.NOTIFICATIONS) },
                onOpenVip = { navController.navigate(Routes.VIP) },
                onLoggedOut = {
                    navController.navigate(Routes.AUTH) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }

        composable(Routes.NOTIFICATIONS) {
            NotificationsScreen(onBack = { navController.popBackStack() })
        }

        composable(Routes.VIP) {
            VipScreen(onBack = { navController.popBackStack() })
        }
    }
}

private fun navigateTab(navController: NavHostController, tab: String) {
    val route = when (tab) {
        "home" -> Routes.HOME
        "search" -> Routes.SEARCH
        "catalog" -> Routes.CATALOG_ALL
        else -> Routes.PROFILE
    }
    navController.navigate(route) {
        popUpTo(Routes.HOME) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}
