const express = require('express');
const cors = require('cors');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const tempDir = path.join(__dirname, 'temp');
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);

// Pembersih nama file agar aman di head unit mobil jadul & flashdisk
function bersihkanNamaFile(judul) {
  return judul
    .replace(/[^\w\s-]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .substring(0, 60) || 'media-youtube';
}

// 1. Endpoint ambil info video
app.get('/api/info', (req, res) => {
  const videoUrl = req.query.url;
  if (!videoUrl) return res.status(400).json({ error: 'URL tidak valid' });

  execFile('yt-dlp', ['--dump-json', '--no-playlist', videoUrl], (err, stdout) => {
    if (err) return res.status(500).json({ error: 'Gagal mengambil info video. Pastikan link benar.' });
    const info = JSON.parse(stdout);
    res.json({
      title: info.title,
      thumbnail: info.thumbnail,
      duration: info.duration_string
    });
  });
});

// 2. Endpoint download MP3 Universal & MP4 dengan Pilihan Resolusi
app.get('/api/download', (req, res) => {
  const { url, format, quality } = req.query;
  if (!url || !['mp3', 'mp4'].includes(format)) {
    return res.status(400).send('Parameter URL atau format salah.');
  }

  execFile('yt-dlp', ['--get-title', '--no-playlist', url], (titleErr, titleOut) => {
    const namaBersih = titleErr ? `media-${Date.now()}` : bersihkanNamaFile(titleOut);
    const fileId = Date.now();
    const outputTemplate = path.join(tempDir, `${fileId}.%(ext)s`);

    let args = [];

    if (format === 'mp3') {
      // MP3 Murni CBR 192kbps 44.1kHz Stereo tanpa cover art berat (kebaca di semua perangkat)
      args = [
        '-x',
        '--audio-format', 'mp3',
        '--postprocessor-args', 'ffmpeg:-codec:a libmp3lame -b:a 192k -ar 44100 -ac 2 -map_metadata -1 -id3v2_version 3',
        '--no-playlist',
        '-o', outputTemplate,
        url
      ];
    } else {
      // Filter resolusi MP4 sesuai pilihan user (default: best / tertinggi)
      const maxHeight = ['360', '480', '720', '1080'].includes(quality) ? quality : null;
      const formatFilter = maxHeight
        ? `bestvideo[height<=${maxHeight}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${maxHeight}][ext=mp4]/best[height<=${maxHeight}]`
        : 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best';

      args = [
        '-f', formatFilter,
        '--merge-output-format', 'mp4',
        '--no-playlist',
        '-o', outputTemplate,
        url
      ];
    }

    execFile('yt-dlp', args, (err) => {
      if (err) {
        console.error(err);
        return res.status(500).send('Gagal mengunduh media.');
      }

      const labelResolusi = format === 'mp4' && quality && quality !== 'best' ? `-${quality}p` : '';
      const finalFile = path.join(tempDir, `${fileId}.${format}`);

      res.download(finalFile, `${namaBersih}${labelResolusi}.${format}`, () => {
        if (fs.existsSync(finalFile)) fs.unlinkSync(finalFile);
      });
    });
  });
});

app.listen(PORT, () => {
  console.log(`Server berjalan bersih di http://localhost:${PORT}`);
});