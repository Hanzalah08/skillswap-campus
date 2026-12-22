import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const AUDIO_MIME_TO_EXT: Record<string, string> = {
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
};

const DOC_MIME_TO_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/markdown': '.md',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

function makeSafeStorage(prefix: string, extResolver: (file: Express.Multer.File) => string) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }
      cb(null, UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = extResolver(file);
      const unique = `${prefix}${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
      cb(null, unique);
    },
  });
}

export const uploadImage = multer({
  storage: makeSafeStorage('', (file) => IMAGE_MIME_TO_EXT[file.mimetype] || '.jpg'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_MIME_TO_EXT[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, WebP, or GIF image files are allowed.'));
    }
  },
});

export const uploadAudio = multer({
  storage: makeSafeStorage('voice-', (file) => {
    const baseMime = file.mimetype.split(';')[0].trim();
    return AUDIO_MIME_TO_EXT[baseMime] || '.webm';
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const baseMime = file.mimetype.split(';')[0].trim();
    if (AUDIO_MIME_TO_EXT[baseMime] || baseMime.startsWith('audio/')) {
      cb(null, true);
    } else {
      cb(new Error('Only audio files are allowed for voice messages.'));
    }
  },
});

export const uploadStudyFile = multer({
  storage: makeSafeStorage('note-', (file) => {
    if (DOC_MIME_TO_EXT[file.mimetype]) return DOC_MIME_TO_EXT[file.mimetype];
    const ext = path.extname(file.originalname).toLowerCase();
    return ['.pdf', '.txt', '.md', '.zip', '.png', '.jpg', '.jpeg', '.webp'].includes(ext)
      ? ext
      : '.txt';
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExt = ['.pdf', '.txt', '.md', '.zip', '.png', '.jpg', '.jpeg', '.webp'];
    if (DOC_MIME_TO_EXT[file.mimetype] || allowedExt.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Allowed study attachments: PDF, TXT, MD, ZIP, PNG, JPG, WebP (max 10MB).'));
    }
  },
});

export function validateMagicBytes(
  filePath: string,
  kind: 'image' | 'audio' | 'document'
): boolean {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    fs.closeSync(fd);
    if (bytesRead < 2) return false;

    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng =
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isGif = buf.subarray(0, 4).toString('ascii') === 'GIF8';
    const isWebp =
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP';

    if (kind === 'image') {
      return isJpeg || isPng || isGif || isWebp;
    }

    if (kind === 'audio') {
      const isWebm = buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
      const isOgg = buf.subarray(0, 4).toString('ascii') === 'OggS';
      const isWav =
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WAVE';
      const isId3 = buf.subarray(0, 3).toString('ascii') === 'ID3';
      const isMp3Sync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
      const isMp4 = buf.subarray(4, 8).toString('ascii') === 'ftyp';
      return isWebm || isOgg || isWav || isId3 || isMp3Sync || isMp4;
    }

    const isPdf = buf.subarray(0, 5).toString('ascii') === '%PDF-';
    const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.txt' || ext === '.md') {
      // Reject binary executables / null bytes
      return !buf.subarray(0, bytesRead).includes(0x00);
    }
    return isPdf || isZip || isJpeg || isPng || isWebp;
  } catch {
    return false;
  }
}

export function safeDeleteUpload(uploadUrlOrPath: string): void {
  try {
    if (!uploadUrlOrPath || !uploadUrlOrPath.startsWith('/uploads/')) return;
    const filename = path.basename(uploadUrlOrPath);
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return;
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Non-fatal cleanup
  }
}
