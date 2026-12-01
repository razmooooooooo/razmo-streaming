const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

const app = express();
const PORT = process.env.PORT || 3000;

// Important pour Render (proxy)
app.set('trust proxy', 1);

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

// ===== Transport email (Brevo) =====
const transporter = nodemailer.createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
    }
});

async function sendVerificationEmail(user, req) {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const link = `${baseUrl}/verify?token=${user.token}`;

    await transporter.sendMail({
        from: 'RAZMO Streaming <c5e453001@smtp-brevo.com>',
        to: user.email,
        subject: '🎬 Confirme ton compte RAZMO',
        html: `
            <div style="font-family:Segoe UI,Arial,sans-serif;background:#0b0d12;color:#fff;padding:40px;text-align:center;">
                <h1 style="color:#e50914;">🎬 RAZMO Streaming</h1>
                <p>Salut <b>${user.username}</b> !</p>
                <p>Pour activer ton compte, clique sur le bouton ci-dessous :</p>
                <p style="margin:30px 0;">
                    <a href="${link}" style="background:#e50914;color:#fff;padding:14px 30px;border-radius:8px;text-decoration:none;font-weight:bold;">
                        Confirmer mon email
                    </a>
                </p>
                <p style="font-size:12px;color:#888;">Si le bouton ne marche pas, copie ce lien :<br>${link}</p>
            </div>`
    });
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

// ===== INSCRIPTION =====
app.post('/register', async (req, res) => {
    try {
        const { username, email, password } = req.body;
        if (!username || !email || !password) {
            return res.json({ success: false, message: 'Tous les champs sont requis' });
        }
        if (password.length < 6) {
            return res.json({ success: false, message: 'Mot de passe trop court (min 6)' });
        }
        const users = loadUsers();
        if (users.find(u => u.email === email)) {
            return res.json({ success: false, message: 'Email déjà utilisé' });
        }

        const token = crypto.randomBytes(32).toString('hex');
        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = {
            id: Date.now(), username, email,
            password: hashedPassword,
            verified: false, token,
            createdAt: new Date().toISOString()
        };
        users.push(newUser);
        saveUsers(users);

        await sendVerificationEmail(newUser, req);
        res.json({ success: true, needVerify: true, email });
    } catch (e) {
        console.error('Erreur register:', e);
        res.json({ success: false, message: 'Erreur serveur, réessaie' });
    }
});

// ===== CONFIRMATION EMAIL =====
app.get('/verify', (req, res) => {
    const { token } = req.query;
    const users = loadUsers();
    const user = users.find(u => u.token === token);
    if (!user) {
        return res.send('<h2 style="font-family:sans-serif;text-align:center;margin-top:50px;">❌ Lien invalide ou expiré</h2>');
    }
    user.verified = true;
    user.token = null;
    saveUsers(users);
    res.send(`
        <div style="font-family:Segoe UI,Arial,sans-serif;background:#0b0d12;color:#fff;text-align:center;padding:60px;">
            <h1 style="color:#22c55e;">✅ Compte activé !</h1>
            <p>Ton email est confirmé, ${user.username}.</p>
            <a href="/login" style="display:inline-block;margin-top:20px;background:#e50914;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;">Se connecter</a>
        </div>`);
});

// ===== Renvoyer l'email =====
app.post('/resend', async (req, res) => {
    const { email } = req.body;
    const users = loadUsers();
    const user = users.find(u => u.email === email);
    if (!user || user.verified) {
        return res.json({ success: false, message: 'Compte introuvable ou déjà activé' });
    }
    user.token = crypto.randomBytes(32).toString('hex');
    saveUsers(users);
    await sendVerificationEmail(user, req);
    res.json({ success: true });
});

// ===== CONNEXION =====
app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    const users = loadUsers();
    const user = users.find(u => u.email === email);

    if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.json({ success: false, message: 'Email ou mot de passe incorrect' });
    }
    if (!user.verified) {
        return res.json({ success: false, notVerified: true, email });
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