import { useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";

import Shell from "../components/Shell";
import AuthForm from "../pages/AuthForm";
import AttemptReview from "../pages/instructor/AttemptReview";
import ExamAttempts from "../pages/instructor/ExamAttempts";
import ExamEditor from "../pages/instructor/ExamEditor";
import InstructorDashboard from "../pages/instructor/InstructorDashboard";
import AttemptReport from "../pages/instructor/AttemptReport";
import NetworkReport from "../pages/instructor/NetworkReport";
import LiveMonitor from "../pages/instructor/LiveMonitor";
import PrepareExam from "../pages/student/PrepareExam";
import StudentDashboard from "../pages/student/StudentDashboard";
import TakeExam from "../pages/student/TakeExam";
import { tokenStore } from "../services/api";
import { useAuth } from "../stores/auth";
import type { Role } from "../types";

function RequireRole({ roles }: { roles: Role[] }) {
  const user = useAuth((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}

export default function App() {
  const { user, loadMe } = useAuth();
  const [ready, setReady] = useState(!tokenStore.get());

  useEffect(() => {
    if (tokenStore.get()) loadMe().finally(() => setReady(true));
  }, [loadMe]);

  useEffect(() => {
    const onLost = () => useAuth.getState().logout();
    window.addEventListener("eg:auth-lost", onLost);
    return () => window.removeEventListener("eg:auth-lost", onLost);
  }, []);

  if (!ready) return null;
  const home = !user ? "/login" : user.role === "student" ? "/student" : "/instructor";
  return (
    <Routes>
      <Route path="/login" element={<AuthForm mode="login" />} />
      <Route path="/register" element={<AuthForm mode="register" />} />
      <Route path="/" element={<Navigate to={home} replace />} />
      <Route element={<RequireRole roles={["student"]} />}>
        <Route path="/student/attempts/:id" element={<TakeExam />} />
        <Route element={<Shell />}>
          <Route path="/student" element={<StudentDashboard />} />
          <Route path="/student/exams/:examId/prepare" element={<PrepareExam />} />
        </Route>
      </Route>
      <Route element={<RequireRole roles={["instructor", "admin"]} />}>
        <Route element={<Shell />}>
          <Route path="/instructor" element={<InstructorDashboard />} />
          <Route path="/instructor/exams/new" element={<ExamEditor />} />
          <Route path="/instructor/exams/:id" element={<ExamEditor />} />
          <Route path="/instructor/exams/:id/attempts" element={<ExamAttempts />} />
          <Route path="/instructor/exams/:id/monitor" element={<LiveMonitor />} />
          <Route path="/instructor/attempts/:id" element={<AttemptReview />} />
          <Route path="/instructor/attempts/:id/report" element={<AttemptReport />} />
          <Route path="/instructor/exams/:id/network" element={<NetworkReport />} />
        </Route>
      </Route>
    </Routes>
  );
}
