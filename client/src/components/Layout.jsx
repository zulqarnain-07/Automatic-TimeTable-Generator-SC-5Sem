import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Msg } from './ui.jsx';

const coordinatorNav = [
  ['/', 'Dashboard'], ['/teachers', 'Teachers'], ['/courses', 'Courses'], ['/sections', 'Sections'], ['/rooms', 'Rooms'],
  ['/assignments', 'Assignments'], ['/time-setup', 'Time setup'], ['/generate', 'Generate'], ['/timetables', 'Timetables'], ['/compare', 'Compare'], ['/users', 'Users'],
];

export default function Layout() {
  const { user, logout, notice, dismissNotice } = useAuth();
  const nav = user.role === 'coordinator' ? coordinatorNav : [['/', user.role === 'teacher' ? 'My timetable' : 'Section timetable']];
  return (
    <>
      <header className="top no-print">
        <div className="brand">Automatic Timetable Generator</div>
        <nav className="nav">
          {nav.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
        </nav>
        <div className="who">
          <span>{user.name} ({user.role})</span>
          <button className="btn plain" style={{ color: 'var(--sand)' }} onClick={logout}>Sign out</button>
        </div>
      </header>
      <main className="page">
        <Msg kind="info" onClose={dismissNotice}>{notice}</Msg>
        <Outlet />
      </main>
    </>
  );
}
