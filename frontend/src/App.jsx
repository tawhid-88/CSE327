import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  ForgotPasswordGuard,
  ForgotPasswordPage,
  LoginPage,
  SetNewPasswordPage,
  SignupDetailsPage,
  SignupPage,
} from './features/accounts';
import { AIGuidance } from './features/ai-guidance';
import { HomePage } from './features/home';
import { CalendarPage } from './features/calendar';
import { LostFoundPage } from './features/lost-found';
import { AppShell } from './features/shell';

export default function App() {
  return (
    <ForgotPasswordGuard>
      <Routes>
        {/* Authentication routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/signup/details" element={<SignupDetailsPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/set-new-password" element={<SetNewPasswordPage />} />

        {/* CampusConnect Application routes */}
        <Route path="/" element={<HomePage />} />
        <Route path="/ai-guidance" element={<AIGuidance />} />
        <Route path="/lost-found" element={<LostFoundPage />} />
        <Route path="/calendar" element={<AppShell><CalendarPage /></AppShell>} />

        {/* Catch-all redirect to Home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ForgotPasswordGuard>
  );
}
