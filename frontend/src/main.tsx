import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { App } from '@/app/App';
import { createStore } from '@/app/store';
import { restoreSession } from '@/features/auth/authSlice';

// Importing a feature module registers its endpoints on the shared api slice.
import '@/features/auth/api';
import '@/features/health/api';
import '@/features/plants/api';
import '@/features/calculations/api';
import '@/features/chemicals/api';
import '@/features/users/api';
import '@/features/dashboard/api';
import '@/features/water-quality/api';
import '@/styles/index.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root container #root is missing from index.html');

const store = createStore();

// The refresh cookie is the only durable part of a session, so ask the API once at
// boot whether one exists. Until it answers, the UI shows a loader rather than
// flashing the login screen at a user who is already signed in.
void store.dispatch(restoreSession());

createRoot(container).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <App />
        <Toaster position="top-right" richColors closeButton />
      </BrowserRouter>
    </Provider>
  </StrictMode>
);
