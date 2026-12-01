require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: 'razmo-secret-key-2026',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 }
}));

app.use(express.static(path.join(__dirname, 'public')));

// ===== Base MongoDB =====
mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log('✅ MongoDB connecté'))
    .catch(err => console.error('❌ MongoDB:', err.message));

const userSchema = new mongoose.Schema({
    username: String,
    email: { type: String, unique: true, lowercase: true },
    password: String,
    verified: { type: Boolean, default: false },
    token: String,
    createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', userSchema);

// ===== Email (Brevo) =====
const transporter = nodemailer.createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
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
                <p>Pour activer ton compte, clique sur le bouton :</p>
                <p style="margin:30px 0;">
                    <a href="${link}" style="background:#e50914;color:#fff;padding:14px 30px;border-radius:8px;text-decoration:none;font-weight:bold;">
                        Confirmer mon email
                    </a>
                </p>
                <p style="font-size:12px;color:#888;">Sinon copie ce lien :<br>${link}</p>
            </div>`
    });
}

function requireAuth(req, res, next) {
    if (req.session.userId) next();
    else res.redirect('/login');
}

app.get('/login', (req, res) => {
    if (req.session.userId) return res.redirect('/');
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// ===== INSCRIPTION =====
app.post('/register', async (req, res) => {
    try {
        const { username, email, password } = req.body;
        if (!username || !email || !password)
            return res.json({ success: false, message: 'Tous les champs sont requis' });
        if (password.length < 6)
            return res.json({ success: false, message: 'Mot de passe trop court (min 6)' });

        const existing = await User.findOne({ email: email.toLowerCase() });
        if (existing) return res.json({ success: false, message: 'Email déjà utilisé' });

        const hashed = await bcrypt.hash(password, 10);
        const token = crypto.randomBytes(32).toString('hex');
        const user = await User.create({ username, email, password: hashed, verified: false, token });

        await sendVerificationEmail(user, req);
        res.json({ success: true, needVerify: true, email });
    } catch (e) {
        console.error('Erreur register:', e);
        res.json({ success: false, message: 'Erreur serveur, réessaie' });
    }
});

// ===== CONFIRMATION =====
app.get('/verify', async (req, res) => {
    const user = await User.findOne({ token: req.query.token });
    if (!user)
        return res.send('<h2 style="font-family:sans-serif;text-align:center;margin-top:50px;">❌ Lien invalide</h2>');
    user.verified = true;
    user.token = null;
    await user.save();
    res.send(`
        <div style="font-family:Segoe UI,Arial,sans-serif;background:#0b0d12;color:#fff;text-align:center;padding:60px;">
            <h1 style="color:#22c55e;">✅ Compte activé !</h1>
            <p>Ton email est confirmé, ${user.username}.</p>
            <a href="/login" style="display:inline-block;margin-top:20px;background:#e50914;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;">Se connecter</a>
        </div>`);
});

// ===== RENVoyer =====
app.post('/resend', async (req, res) => {
    const user = await User.findOne({ email: (req.body.email || '').toLowerCase() });
    if (!user || user.verified)
        return res.json({ success: false, message: 'Compte introuvable ou déjà activé' });
    user.token = crypto.randomBytes(32).toString('hex');
    await user.save();
    await sendVerificationEmail(user, req);
    res.json({ success: true });
});

// ===== CONNEXION =====
app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email: (email || '').toLowerCase() });
    if (!user || !(await bcrypt.compare(password, user.password)))
        return res.json({ success: false, message: 'Email ou mot de passe incorrect' });
    if (!user.verified)
        return res.json({ success: false, notVerified: true, email });

    req.session.userId = user._id;
    req.session.username = user.username;
    res.json({ success: true });
});

app.get('/logout', (req, res) => { req.session.destroy(); res.redirect('/login'); });

app.get('/api/me', (req, res) => {
    if (req.session.userId) res.json({ connected: true, username: req.session.username });
    else res.json({ connected: false });
});

app.get('/', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/api/local-videos', requireAuth, (req, res) => {
    const videosDir = path.join(__dirname, 'videos');
    if (!fs.existsSync(videosDir)) fs.mkdirSync(videosDir);
    const files = fs.readdirSync(videosDir);
    const videos = files
        .filter(f => f.endsWith('.mp4') || f.endsWith('.mkv') || f.endsWith('.webm'))
        .map(f => {
            const match = f.match(/(.+?)[.\s]S(\d{1,2})E(\d{1,2})/i);
            return {
                fileName: f, relPath: `videos/${f}`, url: `/videos/${f}`,
                title: match ? match[1].replace(/[.\_]/g, ' ') : f.replace(/\.[^/.]+$/, ""),
                season: match ? parseInt(match[2]) : null,
                episode: match ? parseInt(match[3]) : null
            };
        });
    res.json(videos);
});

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
            'Accept-Ranges': 'bytes', 'Content-Length': chunksize, 'Content-Type': 'video/mp4',
        });
        file.pipe(res);
    } else {
        res.writeHead(200, { 'Content-Length': fileSize, 'Content-Type': 'video/mp4' });
        fs.createReadStream(filePath).pipe(res);
    }
});
// ===== RESET (à utiliser UNE SEULE FOIS) =====
app.get('/reset', async (req, res) => {
    try {
        // Supprimer tous les anciens comptes
        await User.deleteMany({});
        console.log('🗑️ Tous les comptes supprimés');

        // Créer ton compte admin (vérifié automatiquement)
        const hashedPassword = await bcrypt.hash('hamza123', 10);
        await User.create({
            username: 'Hamza',
            email: 'hamza.ouerdane@gmail.com',
            password: hashedPassword,
            verified: true,
            token: null
        });
        console.log('✅ Compte Hamza créé');

        res.send(`
            <div style="font-family:Segoe UI,Arial,sans-serif;background:#0b0d12;color:#fff;text-align:center;padding:60px;">
                <h1 style="color:#22c55e;">✅ Reset réussi !</h1>
                <p>Tous les anciens comptes ont été supprimés.</p>
                <p>Ton compte a été créé :</p>
                <ul style="list-style:none;padding:0;">
                    <li><b>Email :</b> hamza.ouerdane@gmail.com</li>
                    <li><b>Mot de passe :</b> hamza123</li>
                </ul>
                <a href="/login" style="display:inline-block;margin-top:20px;background:#e50914;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:bold;">Se connecter</a>
            </div>
        `);
    } catch (e) {
        console.error('Erreur reset:', e);
        res.send('❌ Erreur lors du reset');
    }
});
app.listen(PORT, () => {
    console.log(`✅ Serveur RAZMO lancé sur http://localhost:${PORT}`);
});