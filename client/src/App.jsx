import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Teachers from './pages/Teachers.jsx';
import Courses from './pages/Courses.jsx';
import Sections from './pages/Sections.jsx';
import Rooms from './pages/Rooms.jsx';
import Assignments from './pages/Assignments.jsx';
import TimeSetup from './pages/TimeSetup.jsx';
import Generate from './pages/Generate.jsx';
import Timetables from './pages/Timetables.jsx';
import TimetableView from './pages/TimetableView.jsx';
import Compare from './pages/Compare.jsx';
import Users from './pages/Users.jsx';
import MyTimetable from './pages/MyTimetable.jsx';

export default function App() {
  const { user, ready } = useAuth();
  if (!ready) return <p style={{ padding: 24 }}>Loading...</p>;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  const coordinator = user.role === 'coordinator';
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={coordinator ? <Dashboard /> : <MyTimetable />} />
        {coordinator && (
          <>
            <Route path="teachers" element={<Teachers />} />
            <Route path="courses" element={<Courses />} />
            <Route path="sections" element={<Sections />} />
            <Route path="rooms" element={<Rooms />} />
            <Route path="assignments" element={<Assignments />} />
            <Route path="time-setup" element={<TimeSetup />} />
            <Route path="generate" element={<Generate />} />
            <Route path="timetables" element={<Timetables />} />
            <Route path="timetables/:id" element={<TimetableView />} />
            <Route path="compare" element={<Compare />} />
            <Route path="users" element={<Users />} />
          </>
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
      <Route path="/login" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
