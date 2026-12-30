import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Shell } from './app/Shell';
import { StoreProvider } from './app/store';

const Board = lazy(() => import('./pages/Board'));
const Declare = lazy(() => import('./pages/Declare'));
const Room = lazy(() => import('./pages/Room'));
const Incidents = lazy(() => import('./pages/Incidents'));
const Breach = lazy(() => import('./pages/Breach'));
const Actions = lazy(() => import('./pages/Actions'));
const Metrics = lazy(() => import('./pages/Metrics'));
const Playbooks = lazy(() => import('./pages/Playbooks'));
const NotFound = lazy(() => import('./pages/NotFound'));

export function App() {
  return (
    <BrowserRouter>
      <StoreProvider>
        <Shell>
          <Suspense fallback={<div className="page-loading" aria-busy="true" />}>
            <Routes>
              <Route path="/" element={<Board />} />
              <Route path="/declare" element={<Declare />} />
              <Route path="/incidents" element={<Incidents />} />
              <Route path="/incidents/:id" element={<Room />} />
              <Route path="/breach" element={<Breach />} />
              <Route path="/actions" element={<Actions />} />
              <Route path="/metrics" element={<Metrics />} />
              <Route path="/playbooks" element={<Playbooks />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </Shell>
      </StoreProvider>
    </BrowserRouter>
  );
}
