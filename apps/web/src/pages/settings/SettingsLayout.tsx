import { Moon, Sun } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router';
import { health } from '../../api/endpoints';
import { useCurrentUser } from '../../auth/AuthProvider';
import { Button } from '../../components/ui/button';
import { PageTabs } from '../../layout/PageTabs';
import { settingsHomeFor, settingsTabsFor } from '../../navigation/menu';
import { useTheme } from '../../theme/ThemeProvider';

/** Light/dark toggle, shown on every Pengaturan tab (own preference, no owner PIN needed). */
function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  return (
    <fieldset className="flex items-center gap-2 border-0 p-0">
      <legend className="label-caps">Tema</legend>
      <Button
        type="button"
        size="sm"
        variant={theme === 'light' ? 'default' : 'outline'}
        aria-pressed={theme === 'light'}
        onClick={() => setTheme('light')}
      >
        <Sun aria-hidden className="size-4" />
        Terang
      </Button>
      <Button
        type="button"
        size="sm"
        variant={theme === 'dark' ? 'default' : 'outline'}
        aria-pressed={theme === 'dark'}
        onClick={() => setTheme('dark')}
      >
        <Moon aria-hidden className="size-4" />
        Gelap
      </Button>
    </fieldset>
  );
}

/** Pengaturan: tabs for its sub-pages above the content; the app version at the bottom. */
export function SettingsLayout() {
  const user = useCurrentUser();
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    health()
      .then((h) => setVersion(h.version))
      .catch(() => undefined);
  }, []);

  return (
    <>
      <div className="mb-4 flex justify-end">
        <ThemeToggle />
      </div>
      <PageTabs label="Pengaturan" items={settingsTabsFor(user.role)} />
      <Outlet />
      <footer className="mt-10 text-sm text-muted-foreground" data-testid="app-version">
        TOKO PODOMORO
        {version && (
          <>
            {' '}
            · versi <span className="font-mono">{version}</span>
          </>
        )}
      </footer>
    </>
  );
}

/** `/pengaturan` opens the first tab the user can use without approval. */
export function SettingsIndex() {
  const user = useCurrentUser();
  return <Navigate to={settingsHomeFor(user.role)} replace />;
}

/** Owner-only settings page; cashiers are sent to their Pengaturan home. */
export function OwnerOnly({ children }: { children: ReactNode }) {
  const user = useCurrentUser();
  if (user.role !== 'owner') return <Navigate to={settingsHomeFor(user.role)} replace />;
  return children;
}
