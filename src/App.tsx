import { useEffect, useState } from 'react';
import { ComparePage } from './components/ComparePage';
import { CopyLinkDialog } from './components/CopyLinkDialog';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Home } from './components/Home';
import { useToast } from './components/Toast';
import { TripView } from './components/TripView';
import { navigate, useHashRoute, useTrips } from './hooks';
import { buildIcs, downloadFile } from './lib/ics';
import { decodeTrip, encodeTrip, newId } from './lib/storage';
import { Ticket } from 'lucide-react';
import type { Trip } from './types';

const HOME_TITLE = 'Friday Ticket — Weekend Trip Planner';

export default function App() {
  const route = useHashRoute();
  const toast = useToast();
  const { trips, upsert, remove } = useTrips(() =>
    toast("Couldn't save your changes: this browser's storage is full or blocked. They'll be lost when you close the tab."),
  );

  const deleteTrip = (trip: Trip, { returnTo }: { returnTo?: string } = {}) => {
    remove(trip.id);
    toast('Trip deleted', {
      action: {
        label: 'Undo',
        run: () => {
          upsert(trip);
          if (returnTo) navigate(returnTo);
        },
      },
    });
  };

  const [page, param] = route;
  let content: React.ReactNode;
  // Each page gets its own tab title, so tabs, history and screen readers can tell them apart.
  let title = '';

  if (page === 'trip') {
    const trip = trips.find((t) => t.id === param);
    title = trip ? trip.name.trim() || 'Untitled trip' : 'Trip not found';
    content = trip ? (
      <TripView
        key={trip.id}
        trip={trip}
        onChange={upsert}
        actions={
          <TripActions
            trip={trip}
            onToast={toast}
            onDelete={() => {
              navigate('/');
              deleteTrip(trip, { returnTo: `/trip/${trip.id}` });
            }}
          />
        }
      />
    ) : (
      <NotFound message="That trip isn't saved in this browser." />
    );
  } else if (page === 'share' && param) {
    const shared = decodeTrip(param);
    title = shared ? `${shared.name.trim() || 'Untitled trip'} (shared)` : 'Trip not found';
    content = shared ? (
      <>
        <div className="banner">
          <span>Someone shared this trip with you.</span>
          <button
            className="btn primary small"
            onClick={() => {
              const copy: Trip = { ...shared, id: newId(), createdAt: Date.now() };
              upsert(copy);
              navigate(`/trip/${copy.id}`);
              toast('Saved to your trips');
            }}
          >
            Save a copy to edit
          </button>
        </div>
        <TripView key={param} trip={shared} />
      </>
    ) : (
      <NotFound message="This share link looks broken or incomplete." />
    );
  } else if (page === 'compare') {
    title = 'Compare destinations';
    content = <ComparePage onCreate={upsert} />;
  } else {
    content = (
      <Home
        trips={trips}
        onCreate={upsert}
        onDelete={(id) => {
          const trip = trips.find((t) => t.id === id);
          if (trip) deleteTrip(trip);
        }}
      />
    );
  }

  useEffect(() => {
    document.title = title ? `${title} — Friday Ticket` : HOME_TITLE;
  }, [title]);

  return (
    <>
      <nav className="topbar">
        <a href="#/" className="brand">
          <span className="brand-mark" aria-hidden>
            <Ticket size={18} strokeWidth={2.25} />
          </span>
          Friday Ticket
        </a>
        {page && (
          <a href="#/" className="btn ghost small">
            My trips
          </a>
        )}
      </nav>
      <div className="page" key={route.join('/')}>
        <ErrorBoundary onHome={() => navigate('/')}>{content}</ErrorBoundary>
      </div>
      <footer className="footer">
        Weather by <a href="https://open-meteo.com/">Open-Meteo</a> · Maps &amp; places by{' '}
        <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Your trips stay in your browser.
      </footer>
    </>
  );
}

function TripActions({ trip, onToast, onDelete }: { trip: Trip; onToast: (m: string) => void; onDelete: () => void }) {
  const [copyUrl, setCopyUrl] = useState<string | null>(null);

  const share = async () => {
    const url = `${location.origin}${location.pathname}#/share/${encodeTrip(trip)}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: trip.name, url });
        return;
      } catch {
        // User cancelled the share sheet; fall back to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      onToast('Share link copied to clipboard');
    } catch {
      setCopyUrl(url);
    }
  };

  const downloadTicket = async () => {
    onToast('Printing your ticket…');
    let blob: Blob;
    try {
      const { renderTicket } = await import('./lib/ticketImage');
      blob = await renderTicket(trip);
    } catch (err) {
      // The image code loads on demand, so this also covers being offline or a just-replaced deploy.
      console.error('Ticket image failed:', err);
      onToast("Couldn't print the ticket. Check your connection and try again.");
      return;
    }
    const file = new File([blob], `${slug}-ticket.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ files: [file], title: trip.name });
        return;
      } catch {
        // Share sheet dismissed; fall back to a download.
      }
    }
    downloadFile(file.name, blob);
    onToast('Ticket downloaded');
  };

  const slug =
    trip.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'trip';

  return (
    <>
      <button className="btn primary small" onClick={share}>
        Share
      </button>
      <button
        className="btn ghost small"
        onClick={() => {
          downloadFile(`${slug}.ics`, buildIcs(trip), 'text/calendar');
          onToast('Calendar file downloaded');
        }}
        title="Download a calendar file for Google, Apple or Outlook Calendar"
      >
        Add to calendar
      </button>
      <button className="btn ghost small" onClick={downloadTicket} title="A shareable ticket image with a QR code">
        Ticket image
      </button>
      <button className="btn ghost small" onClick={() => window.print()}>
        Print
      </button>
      <button className="btn danger small" onClick={onDelete}>
        Delete
      </button>
      {copyUrl && <CopyLinkDialog url={copyUrl} onClose={() => setCopyUrl(null)} />}
    </>
  );
}

function NotFound({ message }: { message: string }) {
  return (
    <main className="not-found card">
      <h1>Trip not found</h1>
      <p>{message}</p>
      <a href="#/" className="btn primary">
        Back to my trips
      </a>
    </main>
  );
}
