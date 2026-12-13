import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  ForgotPasswordGuard,
  ForgotPasswordPage,
  LoginPage,
  SetNewPasswordPage,
  SignupDetailsPage,
  SignupPage,
  WaitForIdGuard,
  WaitForIdPage,
} from './features/accounts';
import { AIGuidance } from './features/ai-guidance';
import { CommunityPage } from './features/community';
import { CalendarPage } from './features/calendar';
import { LostFoundPage } from './features/lost-found';
import { ProfilePage } from './features/profile';
import { UserAdminPage } from './features/user-admin';
import { PabxDirectoryPage } from './features/pabx';
import { FacultyHoursPage } from './features/faculty-hours';
import { CgpaPage } from './features/cgpa';
import { CoverPageGeneratorPage } from './features/cover-page';
import { AppShell } from './features/shell';

export default function App() {
  return (
    <ForgotPasswordGuard>
      <WaitForIdGuard>
      <Routes>
        {/* Authentication routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/signup/details" element={<SignupDetailsPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/set-new-password" element={<SetNewPasswordPage />} />
        <Route path="/waiting-for-id" element={<WaitForIdPage />} />

        {/* CampusConnect Application routes */}
        <Route path="/" element={<CommunityPage />} />
        <Route path="/ai-guidance" element={<AIGuidance />} />
        <Route path="/lost-found" element={<LostFoundPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/manage-users" element={<UserAdminPage />} />
        <Route path="/calendar" element={<AppShell><CalendarPage /></AppShell>} />
        <Route path="/pabx" element={<PabxDirectoryPage />} />
        <Route path="/faculty-hours" element={<FacultyHoursPage />} />
        <Route path="/cgpa" element={<CgpaPage />} />
        <Route path="/cover-page" element={<CoverPageGeneratorPage />} />

        {/* Catch-all redirect to Home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </WaitForIdGuard>
    </ForgotPasswordGuard>
  );
}
