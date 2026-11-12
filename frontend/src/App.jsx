import { Navigate, Route, Routes } from 'react-router-dom'
import {
  ForgotPasswordGuard,
  ForgotPasswordPage,
  LoginPage,
  SetNewPasswordPage,
  SignupDetailsPage,
  SignupPage,
} from './features/accounts'
import { AIGuidance } from './features/ai-guidance'
import { HomePage } from './features/home'
import { CalendarPage } from './features/calendar'

export default function App() {
  return (
    <ForgotPasswordGuard>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/signup/details" element={<SignupDetailsPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/set-new-password" element={<SetNewPasswordPage />} />
        <Route path="/" element={<HomePage />} />
        <Route path="/ai-guidance" element={<AIGuidance />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ForgotPasswordGuard>
  )
}