package com.mogap.app.ui.screens

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mogap.app.data.repo.Repository
import com.mogap.app.data.repo.friendlyError
import kotlinx.coroutines.launch

class AuthViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = Repository.get(app)

    var tabIndex by mutableStateOf(0)
        private set
    var email by mutableStateOf("")
        private set
    var password by mutableStateOf("")
        private set
    var name by mutableStateOf("")
        private set
    var loading by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    fun setTab(index: Int) {
        tabIndex = index
        error = null
    }

    fun onEmailChange(value: String) {
        email = value
        error = null
    }

    fun onPasswordChange(value: String) {
        password = value
        error = null
    }

    fun onNameChange(value: String) {
        name = value
        error = null
    }

    fun submit(onSuccess: () -> Unit) {
        if (loading) return
        val emailTrim = email.trim()
        if (!emailTrim.contains("@") || !emailTrim.contains(".")) {
            error = "ایمیل معتبر نیست"
            return
        }
        if (password.length < 6) {
            error = "رمز عبور باید حداقل ۶ کاراکتر باشد"
            return
        }
        val isLogin = tabIndex == 0
        if (!isLogin && name.trim().isEmpty()) {
            error = "نام را وارد کنید"
            return
        }
        loading = true
        error = null
        viewModelScope.launch {
            try {
                if (isLogin) {
                    repo.login(emailTrim, password)
                } else {
                    repo.register(emailTrim, password, name.trim())
                }
                onSuccess()
            } catch (t: Throwable) {
                error = friendlyError(t)
            } finally {
                loading = false
            }
        }
    }
}
