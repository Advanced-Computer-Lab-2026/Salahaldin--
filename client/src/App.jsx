import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './state/AuthContext.jsx';
import { getHomePath, getRoleKey } from './config/navigation.js';
import FullPageStatus from './components/FullPageStatus.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';


function HomeRedirect() {
  const { user, status } = useAuth();
  if (status === 'loading') return <FullPageStatus loading title="Loading" message="Checking your session." />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getHomePath(getRoleKey(user))} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}