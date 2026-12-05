import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ToastProvider } from './toast';
import { getToken } from './api';
import Login from './pages/Login';
import Layout from './pages/Layout';
import Dashboard from './pages/Dashboard';
import Titles from './pages/Titles';
import TitleEditor from './pages/TitleEditor';
import Categories from './pages/Categories';
import Banners from './pages/Banners';
import Extract from './pages/Extract';
import Links from './pages/Links';
import Vip from './pages/Vip';
import Notifications from './pages/Notifications';
import Admins from './pages/Admins';
import Users from './pages/Users';
import Settings from './pages/Settings';
import Audit from './pages/Audit';
import ChangePassword from './pages/ChangePassword';

function RequireAuth({ children }: { children: React.ReactNode }) {
  if (!getToken()) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="titles" element={<Titles />} />
            <Route path="titles/new" element={<TitleEditor />} />
            <Route path="titles/:id" element={<TitleEditor />} />
            <Route path="categories" element={<Categories />} />
            <Route path="banners" element={<Banners />} />
            <Route path="links" element={<Links />} />
            <Route path="extract" element={<Extract />} />
            <Route path="vip" element={<Vip />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="users" element={<Users />} />
            <Route path="admins" element={<Admins />} />
            <Route path="settings" element={<Settings />} />
            <Route path="audit" element={<Audit />} />
            <Route path="password" element={<ChangePassword />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
