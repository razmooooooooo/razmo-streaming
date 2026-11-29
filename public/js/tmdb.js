// Configuration TMDB
const API_KEY = 'c0ff9589d20f8e04d6a3c4adbce2b217';
const IMG_BASE = 'https://image.tmdb.org/t/p';

// Fonctions utilitaires pour l'API
async function fetchTMDB(endpoint, params = '') {
  const url = `https://api.themoviedb.org/3${endpoint}?api_key=${API_KEY}&language=fr-FR${params}`;
  const res = await fetch(url);
  return res.json();
}

async function getTrending(type = 'all') {
  return fetchTMDB(`/trending/${type}/week`);
}

async function searchMulti(query) {
  return fetchTMDB('/search/multi', `&query=${encodeURIComponent(query)}`);
}

async function getTvDetails(id) {
  return fetchTMDB(`/tv/${id}`);
}

async function getSeasonEpisodes(tvId, seasonNum) {
  return fetchTMDB(`/tv/${tvId}/season/${seasonNum}`);
}

async function getVideos(mediaType, id) {
  // Essaye d'abord en français, puis en anglais si rien trouvé
  let data = await fetchTMDB(`/${mediaType}/${id}/videos`);
  if (!data.results?.length) {
    data = await fetch(`https://api.themoviedb.org/3/${mediaType}/${id}/videos?api_key=${API_KEY}&language=en-US`).then(r => r.json());
  }
  return data.results || [];
}