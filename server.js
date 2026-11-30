const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const session = require('express-session');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware pour parser les formulaires et JSON
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session (garde l'utilisateur connecté)
app.use(session({
    secret: 'razmo-secret-key-2026',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 } // 7 jours
}));

// Servir les fichiers statiques
app.use(express.static(path.join(__dirname, 'public')));

// Base de données simple en JSON (fichier users.json)
const USERS_FILE = path.join(__dirname, 'users.json');

function loadUsers() {
    if (!fs.existsSync(USERS_FILE)) {
        fs.writeFileSync(USERS_FILE, JSON.stringify([]));
    }
    return JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8'));
}

function saveUsers(users) {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

// Middleware : vérifier si connecté
function requireAuth(req, res, next) {
    if (req.session.userId) {
        next();
    } else {
        res.redirect('/login');
    }
}

// Page de connexion/inscription
app.get('/login', (req, res) => {
    if (req.session.userId) return res.redirect('/');
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// Inscription
app.post('/register', async (req, res) => {
    const { username, email, password } = req.body;
    const users = loadUsers();

    if (users.find(u => u.email === email)) {
        return res.json({ success: false, message: 'Email déjà utilisé' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    users.push({ id: Date.now(), username, email, password: hashedPassword });
    saveUsers(users);

    req.session.userId = users[users.length - 1].id;
    req.session.username = username;
    res.json({ success: true });
});

// Connexion
app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    const users = loadUsers();
    const user = users.find(u => u.email === email);

    if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.json({ success: false, message: 'Email ou mot de passe incorrect' });
    }

    req.session.userId = user.id;
    req.session.username = user.username;
    res.json({ success: true });
});

// Déconnexion
app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

// Info utilisateur connecté
app.get('/api/me', (req, res) => {
    if (req.session.userId) {
        res.json({ connected: true, username: req.session.username });
    } else {
        res.json({ connected: false });
    }
});

// Pages protégées (il faut être connecté)
app.get('/', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// API vidéos (protégée)
app.get('/api/local-videos', requireAuth, (req, res) => {
    const videosDir = path.join(__dirname, 'videos');
    if (!fs.existsSync(videosDir)) fs.mkdirSync(videosDir);

    const files = fs.readdirSync(videosDir);
    const videos = files
        .filter(f => f.endsWith('.mp4') || f.endsWith('.mkv') || f.endsWith('.webm'))
        .map(f => {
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

// Servir les vidéos
app.get('/videos/:filename', requireAuth, (req, res) => {
    const filePath = path.join(__dirname, 'videos', req.params.filename);
    if (!fs.existsSync(filePath)) return res.status(404).send('Fichier non trouvé');

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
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
        res.writeHead(200, {
            'Content-Length': fileSize,
            'Content-Type': 'video/mp4',
        });
        fs.createReadStream(filePath).pipe(res);
    }
});

app.listen(PORT, () => {
    console.log(`✅ Serveur RAZMO lancé sur http://localhost:${PORT}`);
});