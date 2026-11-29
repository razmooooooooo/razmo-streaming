// Variable globale pour suivre le média sélectionné
window.currentMedia = null;

// Initialisation au chargement de la page
document.addEventListener('DOMContentLoaded', async () => {
  await fetchLocalVideos();
  await loadTrending('all');
});

// Charger les tendances
async function loadTrending(type = 'all') {
  const data = await getTrending(type);
  renderCatalog(data.results || []);
}

// Rechercher
async function searchMedia(query) {
  if (!query.trim()) return loadTrending('all');
  const data = await searchMulti(query);
  const filtered = (data.results || []).filter(i => 
    i.poster_path && (i.media_type === 'movie' || i.media_type === 'tv')
  );
  renderCatalog(filtered);
}

// Afficher la bannière hero
async function setHero(item) {
  window.currentMedia = item;
  const title = item.title || item.name;
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  const isTv = item.media_type === 'tv' || (!item.title && !!item.name);

  // Background
  const bgPath = item.backdrop_path || item.poster_path;
  document.getElementById('hero').style.backgroundImage = `url('${IMG_BASE}/original${bgPath}')`;
  
  // Textes
  document.getElementById('heroTag').textContent = `— ${isTv ? 'SÉRIE' : 'FILM'} • TMDB`;
  document.getElementById('heroTitle').textContent = title;
  document.getElementById('heroMeta').textContent = `${year} • Note ${item.vote_average ? item.vote_average.toFixed(1) : 'N/A'}/10`;
  document.getElementById('heroOverview').textContent = item.overview || 'Aucun synopsis disponible.';

  // Contrôles TV
  const tvControls = document.getElementById('tvControls');
  if (isTv && item.id) {
    tvControls.classList.remove('hidden');
    const detail = await getTvDetails(item.id);
    const seasons = (detail.seasons || []).filter(s => s.season_number > 0);
    
    const seasonSelect = document.getElementById('seasonSelect');
    seasonSelect.innerHTML = seasons.map(s =>
      `<option value="${s.season_number}">Saison ${s.season_number}</option>`
    ).join('');
    
    if (seasons.length) {
      await loadEpisodes(seasons[0].season_number);
    }
  } else {
    tvControls.classList.add('hidden');
  }

  updateMediaSource();
}

// Charger les épisodes d'une saison
async function loadEpisodes(seasonNumber) {
  if (!window.currentMedia) return;
  const data = await getSeasonEpisodes(window.currentMedia.id, seasonNumber);
  const episodes = data.episodes || [];
  
  const epSelect = document.getElementById('episodeSelect');
  epSelect.innerHTML = episodes.map(ep =>
    `<option value="${ep.episode_number}">Ép. ${ep.episode_number} — ${ep.name || 'Sans titre'}</option>`
  ).join('');
  
  updateMediaSource();
}

// Afficher la grille de catalogues
function renderCatalog(items) {
  if (items.length) setHero(items[0]);
  
  const grid = document.getElementById('catalogGrid');
  grid.innerHTML = items.slice(0, 12).map(item => {
    const safeItem = JSON.stringify(item).replace(/'/g, "&apos;");
    return `
      <div onclick='setHero(${safeItem})'
           class="group cursor-pointer rounded-xl overflow-hidden bg-white/5 border border-white/10 hover:scale-105 hover:border-white/30 transition-all duration-300">
        <img src="${IMG_BASE}/w500${item.poster_path}" alt="${item.title || item.name}" 
             class="w-full aspect-[2/3] object-cover group-hover:opacity-90 transition" loading="lazy" />
        <div class="p-2.5">
          <p class="text-xs font-semibold truncate">${item.title || item.name}</p>
          <p class="text-[10px] text-gray-400 mt-0.5">${item.media_type === 'tv' ? 'Série' : 'Film'} • ${(item.vote_average || 0).toFixed(1)}</p>
        </div>
      </div>
    `;
  }).join('');
}