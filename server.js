const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Servir les fichiers statiques (HTML, CSS, JS)
app.use(express.static(path.join(__dirname, 'public')));

// 🎬 SCANNER AUTOMATIQUE DU DOSSIER VIDEOS
app.get('/api/local-videos', (req, res) => {
    const videosDir = path.join(__dirname, 'videos');
    
    // Si le dossier n'existe pas, on le crée
    if (!fs.existsSync(videosDir)) {
        fs.mkdirSync(videosDir);
    }

    const files = fs.readdirSync(videosDir);
    const videos = files
        .filter(f => f.endsWith('.mp4') || f.endsWith('.mkv') || f.endsWith('.webm'))
        .map(f => {
            // On essaie de deviner le titre et la saison/épisode depuis le nom du fichier
            // Ex: "Blade.Runner.2099.S01E01.mp4"
            const match = f.match(/(.+?)[.\s]S(\d{1,2})E(\d{1,2})/i);
            return {
                fileName: f,
                relPath: `videos/${f}`,
                url: `/videos/${f}`,
                title: match ? match[1].replace(/[.\_]/g, ' ') : f.replace(/\.[^/.]+$/, ""),
                season: match ? parseInt(match[2]) : null,
                episode: match ? parseInt(match[3]) : null
            };
        });

    res.json(videos);
});

// 📥 SERVIR LES FICHIERS VIDÉO (Streaming & Téléchargement)
app.get('/videos/:filename', (req, res) => {
    const filePath = path.join(__dirname, 'videos', req.params.filename);
    
    if (!fs.existsSync(filePath)) {
        return res.status(404).send('Fichier non trouvé');
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
        // Mode Streaming (pour la lecture fluide)
        const parts = range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        const chunksize = (end - start) + 1;
        const file = fs.createReadStream(filePath, { start, end });
        
        res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': chunksize,
            'Content-Type': 'video/mp4',
        });
        file.pipe(res);
    } else {
        // Mode Téléchargement complet
        res.writeHead(200, {
            'Content-Length': fileSize,
            'Content-Type': 'video/mp4',
            'Content-Disposition': `attachment; filename="${req.params.filename}"`
        });
        fs.createReadStream(filePath).pipe(res);
    }
});

app.listen(PORT, () => {
    console.log(`✅ Serveur Goster lancé sur http://localhost:${PORT}`);
});