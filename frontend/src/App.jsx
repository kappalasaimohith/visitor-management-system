import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";

const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const VisitorForm = lazy(() => import("./pages/VisitorForm"));
const ResidentVisitorList = lazy(() => import("./pages/ResidentVisitorList"));
const GuardVisitorList = lazy(() => import("./pages/GuardVisitorList"));
const FrequentVisitors = lazy(() => import("./pages/FrequentVisitors"));
const Parcels = lazy(() => import("./pages/Parcels"));
const Chat = lazy(() => import("./pages/Chat"));
const Broadcasts = lazy(() => import("./pages/Broadcasts"));
const AuditEvents = lazy(() => import("./pages/AuditEvents"));
const AdminConsole = lazy(() => import("./pages/AdminConsole"));
const Profile = lazy(() => import("./pages/Profile"));
const Watchlist = lazy(() => import("./pages/Watchlist"));
const Incidents = lazy(() => import("./pages/Incidents"));

function PageFallback() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-600" />
    </div>
  );
}

function App() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Public routes */}
        <Route path="/" element={<Login />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Protected routes */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/visitor"
          element={
            <ProtectedRoute allowedRoles={["resident", "admin"]}>
              <VisitorForm />
            </ProtectedRoute>
          }
        />
        <Route
          path="/resident-visitors"
          element={
            <ProtectedRoute allowedRoles={["resident", "admin"]}>
              <ResidentVisitorList />
            </ProtectedRoute>
          }
        />
        <Route
          path="/guard-visitors"
          element={
            <ProtectedRoute allowedRoles={["guard", "admin"]}>
              <GuardVisitorList />
            </ProtectedRoute>
          }
        />
        <Route
          path="/trusted-passes"
          element={
            <ProtectedRoute>
              <FrequentVisitors />
            </ProtectedRoute>
          }
        />
        <Route
          path="/parcels"
          element={
            <ProtectedRoute>
              <Parcels />
            </ProtectedRoute>
          }
        />
        <Route
          path="/watchlist"
          element={
            <ProtectedRoute>
              <Watchlist />
            </ProtectedRoute>
          }
        />
        <Route
          path="/incidents"
          element={
            <ProtectedRoute>
              <Incidents />
            </ProtectedRoute>
          }
        />
        <Route
          path="/chat"
          element={
            <ProtectedRoute>
              <Chat />
            </ProtectedRoute>
          }
        />
        <Route
          path="/broadcasts"
          element={
            <ProtectedRoute>
              <Broadcasts />
            </ProtectedRoute>
          }
        />
        <Route
          path="/audit"
          element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <AuditEvents />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <AdminConsole />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default App;
