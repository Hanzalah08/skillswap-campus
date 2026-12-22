import React, { useState } from 'react';
import { Camera, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractErrorMessage } from '../services/api.ts';
import type { User } from '../types/index.ts';
import { AvatarCropModal } from './AvatarCropModal.tsx';
import { Avatar, Button, Modal } from './ui/index.tsx';

export function PostLoginAvatarModal() {
  const { user, showAvatarPrompt, dismissAvatarPrompt, updateLocalUser } = useAuth();
  const { showToast } = useToast();

  const [cropFile, setCropFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  if (!user) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('Profile picture must be under 5MB.', 'error');
      return;
    }
    setCropFile(file);
  };

  const handleCroppedUpload = async (croppedFile: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('avatar', croppedFile);
      const { data } = await api.post<{ user: User }>('/users/me/avatar', fd);
      updateLocalUser(data.user);
      setCropFile(null);
      dismissAvatarPrompt();
      showToast('Profile picture uploaded!', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to upload profile picture.'), 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <Modal
        open={showAvatarPrompt && !user.avatarUrl && !cropFile}
        onClose={dismissAvatarPrompt}
        title="Upload Profile Picture"
        description="Add or update your profile photo so campus peers can recognize you."
        maxWidth="max-w-md"
      >
        <div className="flex flex-col items-center gap-5 py-2">
          <div className="relative rounded-full ring-4 ring-indigo-100 dark:ring-violet-500/20 shadow-md">
            <Avatar src={user.avatarUrl} name={user.name} size="xl" />
            <label
              title="Choose profile picture"
              className="absolute -bottom-1 -right-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-[var(--brand-ink,#6950D9)] shadow-sm hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-violet-300 transition-colors"
            >
              <Camera className="h-4 w-4" />
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileChange}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>

          <div className="text-center space-y-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{user.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Supports JPG, PNG, WebP, or GIF up to 5MB
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={dismissAvatarPrompt}
              className="flex-1"
            >
              Skip for now
            </Button>
            <label className="inline-flex flex-1 h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[var(--brand-fill,#6950D9)] via-indigo-600 to-cyan-500 px-4 text-sm font-semibold text-white shadow-sm hover:brightness-105 transition">
              <Upload className="h-4 w-4" />
              {user.avatarUrl ? 'Change Picture' : 'Upload Picture'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileChange}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </Modal>

      <AvatarCropModal
        file={cropFile}
        onClose={() => setCropFile(null)}
        onConfirm={handleCroppedUpload}
        loading={uploading}
      />
    </>
  );
}
