import { ImageUp, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '../../api/client';
import { api } from '../../api/endpoints';
import { useAuth, useCurrentUser } from '../../auth/AuthProvider';
import { Avatar } from '../../components/Avatar';
import { ErrorAlert } from '../../components/forms';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { PageHeader } from '../../layout/PageHeader';
import { roleLabels } from '../../navigation/menu';
import { toAvatarDataUrl } from './avatar-image';

/** Source file limit; the stored picture is a 256px JPEG whatever the source size. */
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;

/** Pengaturan > Profil Saya (MS9): the logged-in user's own profile picture. */
export function ProfilePage() {
  const user = useCurrentUser();
  const { signedIn } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(avatar: string | null, done: string) {
    const { user: updated } = await api.updateAvatar({ avatar });
    signedIn(updated);
    toast.success(done);
  }

  async function pick(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = '';
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('File harus berupa gambar (JPG, PNG, atau WebP).');
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setError('Ukuran gambar paling besar 10 MB.');
      return;
    }
    setBusy(true);
    try {
      let avatar: string;
      try {
        avatar = await toAvatarDataUrl(file);
      } catch {
        setError('Gambar tidak dapat dibaca. Coba file JPG atau PNG lain.');
        return;
      }
      await save(avatar, 'Foto profil disimpan.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setError(null);
    setBusy(true);
    try {
      await save(null, 'Foto profil dihapus.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="max-w-md">
      <PageHeader
        title="Profil Saya"
        description="Foto profil tampil di menu samping, layar kasir, dan layar masuk."
      />
      <Card className="space-y-5 p-7">
        <div className="flex items-center gap-5">
          <Avatar name={user.name} src={user.avatar} className="size-24 text-4xl" />
          <div className="min-w-0">
            <div className="truncate text-lg font-semibold">{user.name}</div>
            <div className="truncate text-muted-foreground">
              {roleLabels[user.role]} · <span className="font-mono">{user.username}</span>
            </div>
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-label="File foto profil"
          data-testid="avatar-file"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <ErrorAlert message={error} />
        <div className="flex flex-wrap gap-3">
          <Button disabled={busy} onClick={() => inputRef.current?.click()}>
            <ImageUp className="size-[18px]" aria-hidden />
            {busy ? 'Menyimpan…' : user.avatar ? 'Ganti foto' : 'Unggah foto'}
          </Button>
          {user.avatar && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void remove()}
              data-testid="avatar-remove"
            >
              <Trash2 className="size-[18px]" aria-hidden />
              Hapus foto
            </Button>
          )}
        </div>
        <p className="text-sm text-subtle-foreground">
          Gambar dipotong persegi dari tengah dan diperkecil otomatis.
        </p>
      </Card>
    </section>
  );
}
