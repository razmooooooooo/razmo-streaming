let localVideos = [];

// Charger la liste des vidéos locales depuis ton serveur
async function fetchLocalVideos() {
  try {
    const res = await fetch('/api/local-videos');
    localVideos = await res.json();
  } catch (e) {
    console.warn('Impossible de charger les vidéos locales:', e);
    localVideos = [];
  }
}

// Trouver une vidéo locale correspondant au titre/saison/épisode
function findMatchingVideo(title, seasonNum, epNum) {
  if (!localVideos.length || !title) return null;
  
  const cleanTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  const sTag = seasonNum ? `s${String(seasonNum).padStart(2, '0')}` : '';
  const eTag = epNum ? `e${String(epNum).padStart(2, '0')}` : '';

  // Recherche précise Saison + Épisode
  if (sTag && eTag) {
    const match = localVideos.find(v => {
      const path = v.relPath.toLowerCase();
      return path.includes(sTag) && path.includes(eTag) && 
             (!cleanTitle || path.replace(/[^a-z0-9]/g, '').includes(cleanTitle));
    });
    if (match) return match;
  }

  // Recherche par titre seul
  return localVideos.find(v => 
    cleanTitle && v.relPath.toLowerCase().replace(/[^a-z0-9]/g, '').includes(cleanTitle)
  ) || null;
}

// Mettre à jour le bouton télécharger et le statut
function updateMediaSource() {
  if (!window.currentMedia) return;
  
  const title = window.currentMedia.title || window.currentMedia.name;
  const isTv = window.currentMedia.media_type === 'tv' || (!window.currentMedia.title && !!window.currentMedia.name);
  const seasonNum = isTv ? Number(document.getElementById('seasonSelect').value || 1) : null;
  const epNum = isTv ? Number(document.getElementById('episodeSelect').value || 1) : null;

  const matched = findMatchingVideo(title, seasonNum, epNum);
  const dlBtn = document.getElementById('downloadBtn');
  const statusEl = document.getElementById('fileStatus');

  if (matched) {
    dlBtn.href = `/download?file=${encodeURIComponent(matched.relPath)}`;
    dlBtn.classList.remove('opacity-50', 'pointer-events-none');
    statusEl.textContent = `✅ Fichier local : ${matched.relPath}`;
    statusEl.className = 'text-xs text-green-400 h-4';
  } else {
    dlBtn.href = '#';
    dlBtn.classList.add('opacity-50', 'pointer-events-none');
    statusEl.textContent = isTv
      ? `S${seasonNum} E${epNum} — Vidéo TMDB/YouTube uniquement`
      : 'Vidéo TMDB/YouTube uniquement';
    statusEl.className = 'text-xs text-gray-400 h-4';
  }
}

// Ouvrir le lecteur
async function openPlayer() {
  if (!window.currentMedia) return;
  
  const container = document.getElementById('playerContainer');
  const title = window.currentMedia.title || window.currentMedia.name;
  const isTv = window.currentMedia.media_type === 'tv' || (!window.currentMedia.title && !!window.currentMedia.name);
  const seasonNum = isTv ? Number(document.getElementById('seasonSelect').value || 1) : null;
  const epNum = isTv ? Number(document.getElementById('episodeSelect').value || 1) : null;

  // Priorité : fichier local
  const matched = findMatchingVideo(title, seasonNum, epNum);
  if (matched) {
    container.innerHTML = `<video src="${matched.url}" controls autoplay class="w-full h-full bg-black"></video>`;
    document.getElementById('playerModal').classList.remove('hidden');
    return;
  }

  // Fallback : YouTube via TMDB
  const typePath = isTv ? 'tv' : 'movie';
  const videos = await getVideos(typePath, window.currentMedia.id);
  const video = videos.find(v => v.site === 'YouTube' && v.type === 'Trailer') || videos.find(v => v.site === 'YouTube');

  if (video) {
    container.innerHTML = `<iframe class="w-full h-full" src="https://www.youtube.com/embed/${video.key}?autoplay=1&rel=0" allow="autoplay; encrypted-media" allowfullscreen></iframe>`;
    document.getElementById('playerModal').classList.remove('hidden');
  } else {
    alert("Aucune vidéo disponible pour ce titre.");
  }
}

function closePlayer() {
  document.getElementById('playerContainer').innerHTML = '';
  document.getElementById('playerModal').classList.add('hidden');
}