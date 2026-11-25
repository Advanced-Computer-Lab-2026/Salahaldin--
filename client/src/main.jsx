import './theme.css';
import './components/paper/paper.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './state/AuthContext.jsx';
import { MenuCountsProvider } from './state/MenuCounts.jsx';
import { RecentStudentsProvider } from './state/RecentStudents.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <MenuCountsProvider>
          <RecentStudentsProvider>
            <App />
          </RecentStudentsProvider>
        </MenuCountsProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);