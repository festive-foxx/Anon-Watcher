const form = document.querySelector('#unified-form');
const input = document.querySelector('#unified-input');
const searchType = document.querySelector('#search-type');
const resultsPanel = document.querySelector('#results-panel');
const searchStatus = document.querySelector('#search-status');
const resultsTitle = document.querySelector('#results-title');
const searchResults = document.querySelector('#search-results');
const nextPageButton = document.querySelector('#next-page-button');
const recentSearches = document.querySelector('#recent-searches');
const recentSearchList = document.querySelector('#recent-search-list');
const playlistControls = document.querySelector('#playlist-controls');
const playPlaylistButton = document.querySelector('#play-playlist-button');
const player = document.querySelector('#media-player');
const playerWrap = document.querySelector('#player-wrap');
function createYoutubePlayer() {
  const iframe = document.createElement('iframe');
  iframe.id = 'youtube-player';
  iframe.title = 'YouTube video';
  iframe.allow = 'autoplay; encrypted-media; picture-in-picture; web-share; fullscreen';
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  iframe.hidden = true;
  playerWrap.prepend(iframe);
  return iframe;
}
let youtubePlayer = createYoutubePlayer();
const emptyPlayer = document.querySelector('#empty-player');
const playerBar = document.querySelector('#player-bar');
const commentsPanel = document.querySelector('#comments-panel');
const commentsToggle = document.querySelector('#comments-toggle');
const commentsContent = document.querySelector('#comments-content');
const commentsStatus = document.querySelector('#comments-status');
const commentsList = document.querySelector('#comments-list');
const videoLabel = document.querySelector('#video-label');
const sourceLabel = document.querySelector('#source-label');
const shareButton = document.querySelector('#share-button');
const favoriteButton = document.querySelector('#favorite-button');
const theaterButton = document.querySelector('#theater-button');
const loopPlaylistButton = document.querySelector('#loop-playlist-button');
const clearButton = document.querySelector('#clear-button');
const message = document.querySelector('#message');
const libraryDrawer = document.querySelector('#library-drawer');
const libraryButton = document.querySelector('#library-button');
const accountButton = document.querySelector('#account-button');
const accountDialog = document.querySelector('#account-dialog');
const accountStatus = document.querySelector('#account-status');
const accountGuestView = document.querySelector('#account-guest-view');
const accountSignedInView = document.querySelector('#account-signed-in-view');
const accountAuthForm = document.querySelector('#account-auth-form');
const accountEmailInput = document.querySelector('#account-email-input');
const accountPasswordInput = document.querySelector('#account-password-input');
const accountSubmitButton = document.querySelector('#account-submit-button');
const accountLinks = document.querySelector('.account-links');
const resetRequestForm = document.querySelector('#reset-request-form');
const resetEmailInput = document.querySelector('#reset-email-input');
const resetPasswordForm = document.querySelector('#reset-password-form');
const newPasswordInput = document.querySelector('#new-password-input');
const confirmPasswordInput = document.querySelector('#confirm-password-input');
const accountEmail = document.querySelector('#account-email');
const accountModeration = document.querySelector('#account-moderation');
const accountModerationHeading = document.querySelector('#account-moderation-heading');
const accountModerationSummary = document.querySelector('#account-moderation-summary');
const accountStrikeList = document.querySelector('#account-strike-list');
const drawerBackdrop = document.querySelector('#drawer-backdrop');
const settingsDialog = document.querySelector('#settings-dialog');
const apiKeyInput = document.querySelector('#api-key-input');
const settingsStatus = document.querySelector('#settings-status');
const HISTORY_KEY = 'anon-watcher-history';
const SAVED_KEY = 'anon-watcher-saved';
const SEARCHES_KEY = 'anon-watcher-recent-searches';
const SUBSCRIPTIONS_KEY = 'anon-watcher-subscriptions';
const API_KEY = 'anon-watcher-youtube-api-key';
const ACCOUNT_OWNER_KEY = 'anon-watcher-library-owner';
const TERMS_VERSION = '2026-12-10';
const POLICIES_VERSION = '2026-12-10';
let currentMediaUrl = '';
let currentVideoId = '';
let currentPlaylistId = '';
let currentTitle = '';
let currentCommentSource = 'youtube';
let commentsRequestId = 0;
let playlistLoopEnabled = false;
let hlsPlayer = null;
let cancelHlsStartup = null;
let searchRequestId = 0;
let playbackRequestId = 0;
let nextPageToken = '';
let resultMode = 'search';
let resultQuery = '';
let resultType = 'all';
let resultPlaylistId = '';
let youtubeApiPlayer = null;
let youtubePlaybackState = -1;
let signedInUser = null;
let accountMode = 'login';
let pendingResetToken = new URLSearchParams(window.location.hash.slice(1)).get('reset') || '';
let currentChannelId = '';
let currentChannelTab = 'videos';
let channelNextPageToken = '';
let channelPageSearchHidden = true;
let channelRequestId = 0;
const accountSyncQueues = new Map();
let playlistQueue = [];
let playlistQueueIndex = -1;
let miniPlayerDismissed = false;

function setMessage(text) {
  message.textContent = text;
}

function hideComments() {
  commentsRequestId += 1;
  commentsPanel.hidden = true;
  commentsStatus.textContent = '';
  commentsList.replaceChildren();
}

function renderComments(comments, source) {
  commentsList.replaceChildren();
  if (!comments.length) {
    const empty = document.createElement('p');
    empty.className = 'comments-status';
    empty.textContent = 'No comments yet.';
    commentsList.append(empty);
    return;
  }
  for (const comment of comments) {
    const item = document.createElement('article');
    item.className = 'comment-item';
    const meta = document.createElement('div');
    meta.className = 'comment-meta';
    const author = document.createElement('strong');
    author.textContent = comment.author || 'Viewer';
    meta.append(author);
    const timestamp = source === 'youtube' ? comment.publishedAt : comment.createdAt;
    if (timestamp) {
      const time = document.createElement('time');
      const date = new Date(timestamp);
      if (!Number.isNaN(date.getTime())) {
        time.dateTime = date.toISOString();
        time.textContent = date.toLocaleString();
        meta.append(time);
      }
    }
    if (source === 'youtube' && comment.likeCount) {
      const likes = document.createElement('span');
      likes.textContent = `${comment.likeCount} likes`;
      meta.append(likes);
    }
    if (source === 'youtube' && comment.replyCount) {
      const replies = document.createElement('span');
      replies.textContent = `${comment.replyCount} replies`;
      meta.append(replies);
    }
    const body = document.createElement('p');
    body.className = 'comment-body';
    body.textContent = comment.body;
    item.append(meta, body);
    commentsList.append(item);
  }
}

async function loadVideoComments() {
  if (!currentVideoId) return;
  const videoId = currentVideoId;
  const source = currentCommentSource;
  const requestId = ++commentsRequestId;
  commentsStatus.textContent = 'Loading comments…';
  commentsList.replaceChildren();
  try {
    const result = await requestJson(`/api/videos/${encodeURIComponent(videoId)}/comments/${source}`);
    if (requestId !== commentsRequestId || videoId !== currentVideoId || source !== currentCommentSource) return;
    commentsStatus.textContent = '';
    renderComments(result.comments || [], source);
  } catch (error) {
    if (requestId !== commentsRequestId) return;
    commentsStatus.textContent = source === 'youtube' && error.status === 503
      ? 'YouTube comments require a configured YouTube Data API key.'
      : error.message;
  }
}

function showVideoComments() {
  commentsPanel.hidden = false;
  commentsToggle.setAttribute('aria-expanded', 'true');
  commentsToggle.setAttribute('aria-label', 'Collapse comments');
  commentsContent.hidden = false;
  void loadVideoComments();
}

function readLocalList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
  } catch (error) {
    setMessage(`Could not read local data: ${error.message}`);
    return [];
  }
}

function writeLocalList(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    setMessage(`Could not save local data: ${error.message}`);
    return false;
  }
}

function readSubscriptions() {
  return readLocalList(SUBSCRIPTIONS_KEY)
    .filter((entry) => typeof entry.channelId === 'string'
      && /^[A-Za-z0-9_-]{20,64}$/.test(entry.channelId)
      && typeof entry.title === 'string')
    .slice(0, 100);
}

function isSubscribed(channelId) {
  return readSubscriptions().some((entry) => entry.channelId === channelId);
}

function renderChannelList() {
  const channelList = document.querySelector('#channel-list');
  if (!channelList) return;
  channelList.replaceChildren();
  const channels = readSubscriptions();
  if (!channels.length) {
    const featured = document.createElement('button');
    featured.type = 'button';
    featured.className = 'channel-card featured-channel';
    featured.innerHTML = '<span class="channel-avatar">M</span><strong>Markiplier</strong><span>Subscribe</span>';
    featured.addEventListener('click', () => {
      void findFeaturedChannels();
    });
    channelList.append(featured);
    return;
  }
  for (const channel of channels) {
    const item = document.createElement('article');
    item.className = 'channel-card';
    let avatar;
    if (channel.thumbnail) {
      avatar = document.createElement('img');
      avatar.className = 'channel-avatar';
      avatar.src = channel.thumbnail;
      avatar.alt = '';
      avatar.referrerPolicy = 'no-referrer';
    } else {
      avatar = document.createElement('span');
      avatar.className = 'channel-avatar';
      avatar.textContent = channel.title.slice(0, 1).toUpperCase();
    }
    const title = document.createElement('strong');
    title.textContent = channel.title;
    const subscribed = document.createElement('span');
    subscribed.textContent = 'Subscribed';
    item.append(avatar, title, subscribed);
    item.addEventListener('click', () => void openChannel(channel.channelId, channel.title, channel.thumbnail));
    channelList.append(item);
  }
}

async function findFeaturedChannels() {
  try {
    const result = await requestJson('/api/channels/search?q=Markiplier');
    const markiplier = result.items?.[0];
    if (!markiplier) return;
    const channelList = document.querySelector('#channel-list');
    channelList.replaceChildren();
    const item = document.createElement('article');
    item.className = 'channel-card';
    const avatar = document.createElement('span');
    avatar.className = 'channel-avatar';
    avatar.textContent = 'M';
    const title = document.createElement('strong');
    title.textContent = markiplier.title;
    const subscribe = document.createElement('button');
    subscribe.type = 'button';
    subscribe.className = 'subscribe-button';
    subscribe.textContent = isSubscribed(markiplier.id) ? 'Subscribed' : 'Subscribe';
    subscribe.addEventListener('click', () => void toggleSubscription({
      channelId: markiplier.id,
      title: markiplier.title,
      thumbnail: markiplier.thumbnail,
    }, subscribe));
    item.append(avatar, title, subscribe);
    item.addEventListener('click', (event) => {
      if (event.target === subscribe) return;
      void openChannel(markiplier.id, markiplier.title, markiplier.thumbnail);
    });
    channelList.append(item);
  } catch (error) {
    setMessage(error.message);
  }
}

async function toggleSubscription(channel, button) {
  const subscriptions = readSubscriptions();
  const existing = subscriptions.find((entry) => entry.channelId === channel.channelId);
  let updated;
  if (existing) {
    updated = subscriptions.filter((entry) => entry.channelId !== channel.channelId);
  } else {
    updated = [{ ...channel, latestVideoId: '' }, ...subscriptions];
  }
  if (!writeLocalList(SUBSCRIPTIONS_KEY, updated)) return;
  void syncAccountList('subscriptions', updated);
  renderLibrary();
  renderChannelList();
  if (button) {
    button.textContent = existing ? 'Subscribe' : 'Subscribed';
    button.setAttribute('aria-pressed', String(!existing));
  }
  if (!existing && 'Notification' in window) {
    if (Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Browser notification permission is optional.
      }
    }
    await checkSubscriptionUpdates(true);
  }
}

async function checkSubscriptionUpdates(initialCheck = false) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  for (const subscription of readSubscriptions()) {
    try {
      const latest = await requestJson(`/api/channels/${encodeURIComponent(subscription.channelId)}/latest`);
      if (!latest.videoId) continue;
      const updated = readSubscriptions();
      const entry = updated.find((item) => item.channelId === subscription.channelId);
      if (!entry) continue;
      if (entry.latestVideoId && entry.latestVideoId !== latest.videoId) {
        new Notification(`${subscription.title} posted a new video`, {
          body: latest.title,
          icon: latest.thumbnail || undefined,
        });
      }
      if (initialCheck || !entry.latestVideoId) entry.latestVideoId = latest.videoId;
      writeLocalList(SUBSCRIPTIONS_KEY, updated);
      void syncAccountList('subscriptions', updated);
    } catch {
      // A temporary YouTube API failure should not interrupt other subscriptions.
    }
  }
}

function formatCount(value) {
  if (!Number.isFinite(value)) return '';
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

async function openChannel(channelId, fallbackTitle = '', fallbackThumbnail = '') {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(channelId)) return;
  const requestId = ++channelRequestId;
  currentChannelId = channelId;
  currentChannelTab = 'videos';
  channelNextPageToken = '';
  channelPageSearchHidden = document.querySelector('.search-panel').hidden;
  document.querySelector('.unified-search').hidden = true;
  document.querySelector('.channel-strip').hidden = true;
  document.querySelector('.watcher').hidden = true;
  document.querySelector('.search-panel').hidden = true;
  const page = document.querySelector('#channel-page');
  const title = document.querySelector('#channel-page-title');
  const avatar = document.querySelector('#channel-page-avatar');
  const meta = document.querySelector('#channel-page-meta');
  const description = document.querySelector('#channel-page-description');
  const banner = document.querySelector('#channel-banner');
  const grid = document.querySelector('#channel-video-grid');
  const status = document.querySelector('#channel-videos-status');
  const subscribe = document.querySelector('#channel-page-subscribe');
  page.hidden = false;
  title.textContent = fallbackTitle || 'Channel';
  avatar.src = fallbackThumbnail || '';
  avatar.hidden = !fallbackThumbnail;
  meta.textContent = 'Loading channel…';
  description.textContent = '';
  banner.style.backgroundImage = '';
  grid.replaceChildren();
  status.textContent = 'Loading…';
  subscribe.textContent = isSubscribed(channelId) ? 'Subscribed' : 'Subscribe';
  subscribe.setAttribute('aria-pressed', String(isSubscribed(channelId)));
  subscribe.onclick = () => void toggleSubscription({
    channelId,
    title: title.textContent,
    thumbnail: avatar.src || fallbackThumbnail,
  }, subscribe);
  document.querySelectorAll('[data-channel-tab]').forEach((tab) => {
    tab.classList.toggle('is-selected', tab.dataset.channelTab === 'videos');
    tab.setAttribute('aria-pressed', String(tab.dataset.channelTab === 'videos'));
  });
  const sort = document.querySelector('#channel-sort');
  sort.replaceChildren(
    new Option('Newest', 'date'),
    new Option('Most viewed', 'viewCount'),
    new Option('Highest rated', 'rating'),
    new Option('A–Z', 'title'),
  );
  sort.value = 'date';

  const shareUrl = new URL(window.location.href);
  shareUrl.search = '';
  shareUrl.searchParams.set('channel', channelId);
  window.history.replaceState({}, '', shareUrl);
  page.scrollIntoView({ behavior: 'smooth', block: 'start' });

  try {
    let details;
    try {
      details = await requestJson(`/api/channels/${encodeURIComponent(channelId)}`);
    } catch (serverError) {
      let apiKey = '';
      try {
        apiKey = localStorage.getItem(API_KEY) || '';
      } catch {
        throw serverError;
      }
      if (!apiKey) throw serverError;
      const url = new URL('https://www.googleapis.com/youtube/v3/channels');
      url.searchParams.set('part', 'snippet,statistics,brandingSettings');
      url.searchParams.set('id', channelId);
      url.searchParams.set('key', apiKey);
      const response = await fetch(url);
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error?.message || `YouTube returned HTTP ${response.status}.`);
      const channel = result?.items?.[0];
      if (!channel) throw new Error('This YouTube channel could not be found.');
      const thumbnails = channel.snippet?.thumbnails || {};
      details = {
        id: channel.id,
        title: channel.snippet?.title || fallbackTitle,
        description: channel.snippet?.description || '',
        customUrl: channel.snippet?.customUrl || '',
        thumbnail: thumbnails.high?.url || thumbnails.medium?.url || thumbnails.default?.url || fallbackThumbnail,
        banner: channel.brandingSettings?.image?.bannerExternalUrl || '',
        subscriberCount: Number(channel.statistics?.subscriberCount) || null,
        videoCount: Number(channel.statistics?.videoCount) || null,
      };
    }
    if (requestId !== channelRequestId || channelId !== currentChannelId) return;
    title.textContent = details.title || fallbackTitle || 'Channel';
    if (details.thumbnail) {
      avatar.src = details.thumbnail;
      avatar.hidden = false;
    }
    description.textContent = details.description || '';
    if (details.banner) {
      banner.style.backgroundImage = `linear-gradient(135deg, #1d5c7766, #15181633), url("${details.banner}")`;
    }
    const parts = [];
    if (details.customUrl) parts.push(details.customUrl);
    if (details.subscriberCount !== null) parts.push(`${formatCount(details.subscriberCount)} subscribers`);
    if (details.videoCount !== null) parts.push(`${formatCount(details.videoCount)} videos`);
    meta.textContent = parts.join(' · ') || 'YouTube channel';
  } catch (error) {
    meta.textContent = error.message;
  }
  await loadChannelVideos('', false);
}

async function loadChannelVideos(pageToken = '', append = false) {
  if (!currentChannelId) return;
  const requestedChannelId = currentChannelId;
  const requestedTab = currentChannelTab;
  const requestId = channelRequestId;
  const status = document.querySelector('#channel-videos-status');
  const grid = document.querySelector('#channel-video-grid');
  const next = document.querySelector('#channel-next-button');
  const title = document.querySelector('#channel-videos-title');
  const sort = document.querySelector('#channel-sort');
  next.disabled = true;
  status.textContent = 'Loading…';
  if (!append) grid.replaceChildren();
  title.textContent = requestedTab === 'playlists' ? 'Channel playlists' : 'Latest uploads';
  if (requestedTab === 'shorts') title.textContent = 'Shorts';
  try {
    let result;
    const parameters = new URLSearchParams();
    if (pageToken) parameters.set('pageToken', pageToken);
    if (requestedTab !== 'playlists') parameters.set('order', sort.value);
    const endpoint = `/api/channels/${encodeURIComponent(requestedChannelId)}/${requestedTab === 'playlists' ? 'playlists' : requestedTab === 'shorts' ? 'shorts' : 'videos'}${parameters.size ? `?${parameters}` : ''}`;
    try {
      result = await requestJson(endpoint);
    } catch (serverError) {
      const apiKey = localStorage.getItem(API_KEY) || '';
      if (!apiKey) throw serverError;
      const url = new URL(`https://www.googleapis.com/youtube/v3/${requestedTab === 'playlists' ? 'playlists' : 'search'}`);
      url.searchParams.set('part', requestedTab === 'playlists' ? 'snippet,contentDetails' : 'snippet');
      url.searchParams.set('channelId', requestedChannelId);
      if (requestedTab === 'videos' || requestedTab === 'shorts') {
        url.searchParams.set('type', 'video');
        url.searchParams.set('order', sort.value);
      }
      url.searchParams.set('maxResults', '20');
      url.searchParams.set('key', apiKey);
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      const response = await fetch(url);
      const apiResult = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiResult?.error?.message || `YouTube returned HTTP ${response.status}.`);
      if (requestedTab === 'playlists') {
        result = {
          items: (apiResult.items || []).map((item) => {
            if (!/^[A-Za-z0-9_-]{11,128}$/.test(item.id || '')) return null;
            const thumbnails = item.snippet?.thumbnails || {};
            return {
              id: item.id,
              kind: 'playlist',
              title: item.snippet?.title || 'Untitled playlist',
              author: item.snippet?.channelTitle || '',
              channelId: item.snippet?.channelId || currentChannelId,
              thumbnail: thumbnails.high?.url || thumbnails.medium?.url || thumbnails.default?.url || '',
              publishedAt: item.snippet?.publishedAt || '',
              itemCount: Number.isSafeInteger(item.contentDetails?.itemCount)
                ? Number(item.contentDetails.itemCount) : 0,
            };
          }).filter(Boolean),
          nextPageToken: apiResult.nextPageToken || '',
        };
      } else {
        const videos = (apiResult.items || []).map(normalizeApiItem).filter((item) => item && item.kind === 'video');
        if (requestedTab === 'shorts' && videos.length) {
          const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
          detailsUrl.searchParams.set('part', 'contentDetails');
          detailsUrl.searchParams.set('id', videos.map((item) => item.id).join(','));
          detailsUrl.searchParams.set('key', apiKey);
          const detailsResponse = await fetch(detailsUrl);
          const detailsResult = await detailsResponse.json().catch(() => null);
          if (!detailsResponse.ok) throw new Error(detailsResult?.error?.message || `YouTube returned HTTP ${detailsResponse.status}.`);
          const shortIds = new Set((detailsResult.items || []).filter((item) => {
            const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(item.contentDetails?.duration || '');
            if (!match) return false;
            const seconds = Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
            return seconds > 0 && seconds <= 60;
          }).map((item) => item.id));
          result = {
            items: videos.filter((item) => shortIds.has(item.id)),
            nextPageToken: apiResult.nextPageToken || '',
          };
        } else {
          result = {
            items: videos,
            nextPageToken: apiResult.nextPageToken || '',
          };
        }
      }
    }
    if (requestId !== channelRequestId || requestedChannelId !== currentChannelId || requestedTab !== currentChannelTab) return;
    if (requestedTab === 'playlists') {
      result.items.sort((a, b) => {
        if (sort.value === 'title') return (a.title || '').localeCompare(b.title || '');
        if (sort.value === 'itemCount') return (b.itemCount || 0) - (a.itemCount || 0);
        return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
      });
    }
    const fragment = document.createDocumentFragment();
    for (const item of result.items) fragment.append(makeResultCard(item));
    grid.append(fragment);
    channelNextPageToken = result.nextPageToken || '';
    next.hidden = !channelNextPageToken;
    status.textContent = `${grid.children.length} item${grid.children.length === 1 ? '' : 's'}`;
  } catch (error) {
    if (requestId !== channelRequestId || requestedChannelId !== currentChannelId || requestedTab !== currentChannelTab) return;
    status.textContent = error.message;
    next.hidden = true;
  } finally {
    if (requestId === channelRequestId && requestedChannelId === currentChannelId && requestedTab === currentChannelTab) {
      next.disabled = false;
    }
  }
}

function closeChannelPage(updateAddress = true) {
  channelRequestId += 1;
  document.querySelector('#channel-page').hidden = true;
  document.querySelector('.unified-search').hidden = false;
  document.querySelector('.channel-strip').hidden = false;
  document.querySelector('.watcher').hidden = false;
  document.querySelector('.search-panel').hidden = channelPageSearchHidden;
  currentChannelId = '';
  if (updateAddress) {
    const shareUrl = new URL(window.location.href);
    shareUrl.searchParams.delete('channel');
    window.history.replaceState({}, '', shareUrl);
  }
}

function parseYouTubeVideoId(value) {
  const trimmed = value.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;

  let url;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const hostname = url.hostname.toLowerCase();
  const youtubeHosts = new Set([
    'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
    'youtu.be', 'www.youtu.be',
  ]);
  if (!youtubeHosts.has(hostname)) return null;
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Use an HTTP(S) YouTube link without embedded credentials.');
  }

  const videoId = hostname.endsWith('youtu.be')
    ? url.pathname.split('/').filter(Boolean)[0]
    : url.pathname === '/watch'
      ? url.searchParams.get('v')
      : url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
  if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)) return videoId;
  if (!videoId && /^[A-Za-z0-9_-]{11,128}$/.test(url.searchParams.get('list') || '')) return null;
  throw new Error('Enter a valid YouTube video link or 11-character video ID.');
}

function parseYouTubePlaylistId(value) {
  let url;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname.toLowerCase())) return null;
  const playlistId = url.searchParams.get('list');
  return playlistId && /^[A-Za-z0-9_-]{11,128}$/.test(playlistId) ? playlistId : null;
}

function parseMediaUrl(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('Enter a complete direct media URL, including https://.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Use an HTTP(S) media URL without embedded credentials.');
  }
  if (window.location.protocol === 'https:' && url.protocol !== 'https:') {
    throw new Error('Use an HTTPS media URL on this secure page.');
  }
  if (!/\.(?:mp4|m3u8)$/i.test(url.pathname)) {
    throw new Error('Direct playback supports MP4 and HLS (.m3u8) URLs.');
  }
  return url;
}

function formatYouTubeApiError(message) {
  return /quota|Search Queries per day|daily limit/i.test(message)
    ? 'YouTube Data API daily quota exceeded. Try again after the quota resets or configure a different API key.'
    : message;
}

async function requestJson(path) {
  const response = await fetch(path, { headers: { accept: 'application/json' } });
  let result;
  try {
    result = await response.json();
  } catch {
    if (window.location.hostname === 'festive-foxx.github.io') {
      throw new Error('YouTube search requires the Anon Watcher server; GitHub Pages is static.');
    }
    throw new Error('The Anon Watcher server returned an invalid response.');
  }
  if (!response.ok) {
    const error = new Error(formatYouTubeApiError(result.error || `The server returned HTTP ${response.status}.`));
    error.status = response.status;
    throw error;
  }
  return result;
}

async function accountRequest(path, method = 'GET', body) {
  const headers = { accept: 'application/json' };
  if (method !== 'GET') headers['x-requested-with'] = 'AnonWatcher';
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The account service returned an invalid response.');
  }
  if (!response.ok) throw new Error(result.error || `The account service returned HTTP ${response.status}.`);
  return result;
}

function accountLibraryKey(entry) {
  if (entry.kind === 'media') return entry.url;
  return `${entry.kind}:${entry.id}`;
}

function mergeAccountLibrary(kind, localEntries, remoteEntries) {
  const unique = new Map();
  const validEntries = [...localEntries, ...remoteEntries].filter((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    if (kind === 'searches') {
      return typeof entry.query === 'string'
        && entry.query.trim()
        && entry.query.length <= 160
        && ['all', 'video', 'playlist', 'channel'].includes(entry.type);
    }
    if (kind === 'subscriptions') {
      return typeof entry.channelId === 'string'
        && /^[A-Za-z0-9_-]{20,64}$/.test(entry.channelId)
        && typeof entry.title === 'string'
        && entry.title.length <= 500;
    }
    if (!['video', 'playlist', 'media'].includes(entry.kind) || typeof entry.title !== 'string') return false;
    if (entry.kind === 'media') {
      return typeof entry.url === 'string' && entry.url.length <= 2048;
    }
    const idPattern = entry.kind === 'video' ? /^[A-Za-z0-9_-]{11}$/ : /^[A-Za-z0-9_-]{11,128}$/;
    return typeof entry.id === 'string' && idPattern.test(entry.id);
  });
  for (const entry of validEntries) {
    const key = kind === 'searches'
      ? `${entry.type}:${entry.query.toLocaleLowerCase()}`
      : kind === 'subscriptions'
        ? entry.channelId
      : accountLibraryKey(entry);
    if (!unique.has(key)) unique.set(key, entry);
  }
  const entries = [...unique.values()];
  if (kind === 'searches') return entries.slice(0, 8);
  if (kind === 'subscriptions') return entries.slice(0, 100);
  const timestampKey = kind === 'saved' ? 'savedAt' : 'playedAt';
  entries.sort((a, b) => (b[timestampKey] || 0) - (a[timestampKey] || 0));
  return entries.slice(0, kind === 'saved' ? 250 : 50);
}

async function syncAccountLibrary(user) {
  const remote = await accountRequest('/api/account/library');
  const owner = localStorage.getItem(ACCOUNT_OWNER_KEY);
  const canMergeLocal = !owner || owner === String(user.id);
  const lists = {
    saved: mergeAccountLibrary('saved', canMergeLocal ? readLocalList(SAVED_KEY) : [], remote.saved || []),
    history: mergeAccountLibrary('history', canMergeLocal ? readLocalList(HISTORY_KEY) : [], remote.history || []),
    searches: mergeAccountLibrary('searches', canMergeLocal ? readLocalList(SEARCHES_KEY) : [], remote.searches || []),
    subscriptions: mergeAccountLibrary('subscriptions', canMergeLocal ? readLocalList(SUBSCRIPTIONS_KEY) : [], remote.subscriptions || []),
  };
  for (const [kind, entries] of Object.entries(lists)) {
    const key = kind === 'saved'
      ? SAVED_KEY
      : kind === 'history'
        ? HISTORY_KEY
        : kind === 'searches'
          ? SEARCHES_KEY
          : SUBSCRIPTIONS_KEY;
    if (!writeLocalList(key, entries)) throw new Error(`Could not store the synced ${kind} list in this browser.`);
  }
  localStorage.setItem(ACCOUNT_OWNER_KEY, String(user.id));
  await Promise.all(Object.entries(lists).map(([kind, entries]) => (
    accountRequest('/api/account/library', 'PUT', { kind, entries })
  )));
  renderLibrary();
  renderChannelList();
  renderRecentSearches();
  renderQuickAccess();
  updateFavoriteButton();
}

async function syncAccountList(kind, entries) {
  if (!signedInUser) return;
  try {
    const previous = accountSyncQueues.get(kind) || Promise.resolve();
    const current = previous
      .catch(() => {})
      .then(() => accountRequest('/api/account/library', 'PUT', { kind, entries }));
    accountSyncQueues.set(kind, current);
    await current;
  } catch (error) {
    accountStatus.textContent = `Library sync failed: ${error.message}`;
    setMessage(`Account library sync failed: ${error.message}`);
  }
}

function setAccountUser(user) {
  signedInUser = user;
  accountGuestView.hidden = Boolean(user);
  accountSignedInView.hidden = !user;
  accountEmail.textContent = user?.email || '';
  accountModeration.hidden = !user || user.strikeCount === 0;
  accountStrikeList.replaceChildren();
  if (!user || user.strikeCount === 0) return;

  accountModerationHeading.textContent = user.status === 'banned'
    ? 'Account permanently banned'
    : user.status === 'suspended'
      ? 'Account temporarily suspended'
      : 'Account warning and strike history';
  accountModerationSummary.textContent = user.status === 'banned'
    ? 'This account has received three strikes and is permanently banned.'
    : user.status === 'suspended'
      ? `This account is suspended until ${new Date(user.suspendedUntil).toLocaleString()}.`
      : 'Your account is currently active. Review the recorded policy strikes below.';
  for (const strike of user.strikes) {
    const item = document.createElement('li');
    const heading = document.createElement('strong');
    heading.textContent = `Strike ${strike.strike_number}: ${strike.reason}`;
    const outcome = document.createElement('span');
    outcome.textContent = strike.strike_number === 1
      ? 'Formal warning issued'
      : strike.strike_number === 2
        ? 'Seven-day suspension issued'
        : 'Permanent account ban issued';
    const timestamp = document.createElement('time');
    timestamp.dateTime = new Date(strike.created_at).toISOString();
    timestamp.textContent = new Date(strike.created_at).toLocaleString();
    item.append(heading, outcome, timestamp);
    if (strike.details) {
      const details = document.createElement('p');
      details.textContent = strike.details;
      item.append(details);
    }
    accountStrikeList.append(item);
  }
}

function setAccountForm(view) {
  accountAuthForm.hidden = view !== 'auth';
  accountLinks.hidden = view !== 'auth';
  resetRequestForm.hidden = view !== 'request-reset';
  resetPasswordForm.hidden = view !== 'reset-password';
  document.querySelector('#registration-consent').hidden = view !== 'auth' || accountMode !== 'register';
}

function setAccountMode(mode) {
  accountMode = mode;
  accountSubmitButton.textContent = mode === 'login' ? 'Sign in' : 'Create account';
  accountPasswordInput.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  const consent = document.querySelector('#registration-consent');
  const termsAcceptance = document.querySelector('#terms-acceptance');
  const policiesAcceptance = document.querySelector('#policies-acceptance');
  consent.hidden = mode !== 'register';
  termsAcceptance.required = mode === 'register';
  policiesAcceptance.required = mode === 'register';
  if (mode === 'login') {
    termsAcceptance.checked = false;
    policiesAcceptance.checked = false;
  }
  document.querySelector('#toggle-account-mode').textContent = mode === 'login' ? 'Create an account' : 'Back to sign in';
  document.querySelector('#show-reset-request').hidden = mode !== 'login';
}

async function openAccountDialog() {
  accountDialog.showModal();
  accountStatus.textContent = 'Checking account…';
  if (pendingResetToken) {
    setAccountUser(null);
    setAccountForm('reset-password');
    accountStatus.textContent = 'Choose a new password. Reset links expire after one hour.';
    const cleanUrl = new URL(window.location.href);
    cleanUrl.hash = '';
    window.history.replaceState({}, '', cleanUrl);
    return;
  }
  try {
    const { user } = await accountRequest('/api/auth/me');
    if (user) {
      setAccountUser(user);
      if (user.status === 'active') {
        accountStatus.textContent = 'Syncing your library…';
        await syncAccountLibrary(user);
        accountStatus.textContent = 'Your library is up to date.';
      } else {
        accountStatus.textContent = 'Your account is restricted. Review the active strike details below.';
      }
    } else {
      setAccountUser(null);
      setAccountMode('login');
      setAccountForm('auth');
      accountStatus.textContent = '';
    }
  } catch (error) {
    setAccountUser(null);
    setAccountMode('login');
    setAccountForm('auth');
    accountStatus.textContent = error.message;
  }
}

async function finishAuthentication(user) {
  setAccountUser(user);
  if (user.status !== 'active') {
    accountStatus.textContent = 'Your account is restricted. Review the active strike details below.';
    pendingResetToken = '';
    return;
  }
  accountStatus.textContent = 'Syncing your library…';
  try {
    await syncAccountLibrary(user);
    pendingResetToken = '';
    accountStatus.textContent = 'Your library is up to date.';
  } catch (error) {
    accountStatus.textContent = `Signed in, but library sync failed: ${error.message}. Reopen Account to retry.`;
  }
}

function normalizeApiItem(item) {
  const kind = item.id?.kind === 'youtube#playlist' || item.id?.playlistId
    ? 'playlist'
    : item.id?.kind === 'youtube#channel' || item.id?.channelId
      ? 'channel'
      : 'video';
  const id = kind === 'playlist'
    ? item.id?.playlistId
    : kind === 'channel'
      ? item.id?.channelId
      : item.id?.videoId;
  const validId = kind === 'playlist'
    ? /^[A-Za-z0-9_-]{11,128}$/.test(id || '')
    : kind === 'channel'
      ? /^[A-Za-z0-9_-]{20,64}$/.test(id || '')
      : /^[A-Za-z0-9_-]{11}$/.test(id || '');
  if (!validId) {
    return null;
  }
  const thumbnails = item.snippet?.thumbnails || {};
  const thumbnail = thumbnails.high?.url || thumbnails.medium?.url || thumbnails.default?.url || '';
  return {
    id,
    kind,
    title: typeof item.snippet?.title === 'string' ? item.snippet.title : 'Untitled',
    author: typeof item.snippet?.channelTitle === 'string' ? item.snippet.channelTitle : '',
    channelId: typeof item.snippet?.channelId === 'string'
      ? item.snippet.channelId
      : kind === 'channel' ? id : '',
    thumbnail: /^https:\/\/(?:i\.ytimg\.com|yt3\.ggpht\.com)\//.test(thumbnail) ? thumbnail : '',
  };
}

async function requestWithLocalApiFallback(endpoint, fallbackResource, parameters) {
  try {
    return await requestJson(endpoint);
  } catch (serverError) {
    let apiKey = '';
    try {
      apiKey = localStorage.getItem(API_KEY) || '';
    } catch (error) {
      throw new Error(`Search failed, and the saved API key could not be read: ${error.message}`);
    }
    if (!apiKey) throw serverError;
    const url = new URL(`https://www.googleapis.com/youtube/v3/${fallbackResource}`);
    for (const [key, value] of Object.entries(parameters)) {
      if (value) url.searchParams.set(key, value);
    }
    url.searchParams.set('key', apiKey);
    let response;
    try {
      response = await fetch(url, { headers: { accept: 'application/json' } });
    } catch (error) {
      throw new Error(`Server search failed (${serverError.message}); the local API key request also failed: ${error.message}`);
    }
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatYouTubeApiError(result?.error?.message || `YouTube Data API returned HTTP ${response.status}.`));
    }
    if (!Array.isArray(result?.items)) throw new Error('YouTube returned an invalid search response.');
    const items = fallbackResource === 'playlistItems'
      ? result.items.map((item) => {
        const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
        if (!/^[A-Za-z0-9_-]{11}$/.test(videoId || '')) return null;
        return normalizeApiItem({ id: { kind: 'youtube#video', videoId }, snippet: item.snippet });
      }).filter(Boolean)
      : result.items.map(normalizeApiItem).filter(Boolean);
    return { items, nextPageToken: result.nextPageToken || '' };
  }
}

function makeResultCard(item) {
  const card = document.createElement('article');
  card.className = 'search-card';
  const openItem = item.kind === 'playlist'
    ? () => browsePlaylist(item.id, item.title)
    : item.kind === 'channel'
      ? () => openChannel(item.id, item.title, item.thumbnail)
      : () => playVideo(item.id, item.title);
  const thumbnail = document.createElement('button');
  thumbnail.className = 'result-thumb';
  thumbnail.type = 'button';
  thumbnail.setAttribute('aria-label', `${item.kind === 'playlist' ? 'Open playlist' : 'Watch'}: ${item.title}`);
  if (item.thumbnail) {
    const image = document.createElement('img');
    image.src = item.thumbnail;
    image.alt = '';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => image.remove(), { once: true });
    thumbnail.append(image);
  }
  const kind = document.createElement('span');
  kind.className = 'result-kind';
  kind.textContent = item.kind;
  thumbnail.append(kind);
  thumbnail.addEventListener('click', openItem);

  const title = document.createElement('button');
  title.className = 'result-title';
  title.type = 'button';
  title.textContent = item.title;
  title.addEventListener('click', openItem);
  const author = item.channelId
    ? document.createElement('button')
    : document.createElement('p');
  author.className = 'result-author';
  author.textContent = item.author;
  if (item.channelId) {
    author.type = 'button';
    author.setAttribute('aria-label', `Open ${item.author || 'channel'} channel`);
    author.addEventListener('click', () => void openChannel(
      item.channelId,
      item.author,
      '',
    ));
  }
  card.append(thumbnail, title, author);
  const channelId = item.kind === 'channel' ? item.id : item.channelId;
  if (channelId) {
    const subscribe = document.createElement('button');
    subscribe.type = 'button';
    subscribe.className = 'subscribe-button';
    subscribe.textContent = isSubscribed(channelId) ? 'Subscribed' : 'Subscribe';
    subscribe.setAttribute('aria-pressed', String(isSubscribed(channelId)));
    subscribe.addEventListener('click', () => {
      void toggleSubscription({
        channelId,
        title: item.kind === 'channel' ? item.title : item.author,
        thumbnail: item.thumbnail,
      }, subscribe);
    });
    card.append(subscribe);
  }
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'result-action';
  action.textContent = item.kind === 'playlist'
    ? 'Browse playlist'
    : item.kind === 'channel'
      ? 'View channel'
      : 'Watch video';
  action.addEventListener('click', openItem);
  card.append(action);
  return card;
}

function renderResults(items, append) {
  if (!append) searchResults.replaceChildren();
  const fragment = document.createDocumentFragment();
  const startIndex = append ? searchResults.children.length : 0;
  items.forEach((item, offset) => {
    const card = makeResultCard(item);
    card.style.setProperty('--card-index', String(startIndex + offset));
    fragment.append(card);
  });
  searchResults.append(fragment);
}

function renderSkeletonCards(count = 8) {
  if (searchResults.querySelector('.skeleton-card')) return;
  if (!searchResults.children.length) {
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < count; index += 1) {
      const card = document.createElement('article');
      card.className = 'search-card skeleton-card';
      const thumb = document.createElement('div');
      thumb.className = 'skeleton-thumb';
      const line = document.createElement('div');
      line.className = 'skeleton-line';
      const shortLine = document.createElement('div');
      shortLine.className = 'skeleton-line short';
      card.append(thumb, line, shortLine);
      fragment.append(card);
    }
    searchResults.append(fragment);
  }
}

async function loadResultPage(pageToken = '', append = false) {
  const requestId = ++searchRequestId;
  nextPageButton.disabled = true;
  searchStatus.textContent = 'Loading…';
  if (!append) {
    searchResults.replaceChildren();
    renderSkeletonCards();
    nextPageButton.hidden = true;
  }
  const parameters = new URLSearchParams({ pageToken });
  const endpoint = resultMode === 'playlist'
    ? `/api/playlists/${encodeURIComponent(resultPlaylistId)}?${parameters}`
    : (() => {
      parameters.set('q', resultQuery);
      parameters.set('type', resultType);
      return `/api/search?${parameters}`;
    })();

  try {
    const fallbackParameters = resultMode === 'playlist'
      ? { part: 'snippet,contentDetails', playlistId: resultPlaylistId, maxResults: '50', pageToken }
      : {
        part: 'snippet', q: resultQuery,
        type: resultType === 'all' ? 'video,playlist' : resultType,
        maxResults: '20', pageToken,
      };
    const result = await requestWithLocalApiFallback(
      endpoint,
      resultMode === 'playlist' ? 'playlistItems' : 'search',
      fallbackParameters,
    );
    if (requestId !== searchRequestId) return;
    renderResults(result.items, append);
    nextPageToken = result.nextPageToken || '';
    nextPageButton.hidden = !nextPageToken;
    searchStatus.textContent = result.items.length
      ? `${searchResults.children.length} result${searchResults.children.length === 1 ? '' : 's'}`
      : 'No results found.';
  } catch (error) {
    if (requestId !== searchRequestId) return;
    searchStatus.textContent = error.message;
    nextPageButton.hidden = true;
  } finally {
    if (requestId === searchRequestId) nextPageButton.disabled = false;
  }
}

function startSearch(query, type = searchType.value, updateAddress = true) {
  const trimmed = query.trim();
  if (!trimmed) return;
  if (trimmed.length > 160) {
    resultsPanel.hidden = false;
    searchStatus.textContent = 'Search terms must be 160 characters or fewer.';
    return;
  }
  resultsPanel.hidden = false;
  resultMode = 'search';
  resultQuery = trimmed;
  resultType = type;
  resultPlaylistId = '';
  recordSearch(trimmed, type);
  playlistControls.hidden = true;
  resultsTitle.textContent = `Results for “${trimmed}”`;
  loadResultPage();
  if (updateAddress) {
    const shareUrl = new URL(window.location.href);
    shareUrl.search = '';
    shareUrl.searchParams.set('q', trimmed);
    if (type !== 'all') shareUrl.searchParams.set('type', type);
    window.history.replaceState({}, '', shareUrl);
  }
}

function recordSearch(query, type) {
  const normalizedQuery = query.toLocaleLowerCase();
  const searches = readLocalList(SEARCHES_KEY)
    .filter((entry) => typeof entry.query === 'string' && ['all', 'video', 'playlist', 'channel'].includes(entry.type))
    .filter((entry) => entry.query.toLocaleLowerCase() !== normalizedQuery);
  searches.unshift({ query, type });
  const recent = searches.slice(0, 8);
  if (writeLocalList(SEARCHES_KEY, recent)) {
    renderRecentSearches();
    void syncAccountList('searches', recent);
  }
}

function renderRecentSearches() {
  const searches = readLocalList(SEARCHES_KEY)
    .filter((entry) => typeof entry.query === 'string' && ['all', 'video', 'playlist', 'channel'].includes(entry.type))
    .slice(0, 8);
  recentSearchList.replaceChildren();
  recentSearches.hidden = searches.length === 0;
  for (const entry of searches) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'recent-search';
    button.textContent = entry.query;
    button.setAttribute('aria-label', `Search again for ${entry.query}${entry.type === 'all' ? '' : `, ${entry.type === 'video' ? 'videos' : 'playlists'}`}`);
    button.addEventListener('click', () => {
      input.value = entry.query;
      searchType.value = entry.type;
      startSearch(entry.query, entry.type);
    });
    recentSearchList.append(button);
  }
}

function browsePlaylist(playlistId, title, updateAddress = true) {
  resultsPanel.hidden = false;
  resultMode = 'playlist';
  resultQuery = '';
  resultPlaylistId = playlistId;
  playlistControls.hidden = false;
  resultsTitle.textContent = title;
  loadResultPage();
  if (updateAddress) {
    const shareUrl = new URL(window.location.href);
    shareUrl.search = '';
    shareUrl.searchParams.set('list', playlistId);
    window.history.replaceState({}, '', shareUrl);
  }
}

function currentEntry() {
  if (currentPlaylistId) return { kind: 'playlist', id: currentPlaylistId, title: currentTitle };
  if (currentVideoId) return { kind: 'video', id: currentVideoId, title: currentTitle };
  if (currentMediaUrl) return { kind: 'media', url: currentMediaUrl, title: currentTitle };
  return null;
}

function recordPlayback() {
  const entry = currentEntry();
  if (!entry) return;
  const key = entry.kind === 'media' ? entry.url : `${entry.kind}:${entry.id}`;
  const history = readLocalList(HISTORY_KEY).filter((item) => item.key !== key);
  history.unshift({ ...entry, key, playedAt: Date.now() });
  const recentHistory = history.slice(0, 50);
  if (writeLocalList(HISTORY_KEY, recentHistory)) void syncAccountList('history', recentHistory);
  renderLibrary();
  renderQuickAccess();
}

function isSaved(entry) {
  const key = entry.kind === 'media' ? entry.url : `${entry.kind}:${entry.id}`;
  return readLocalList(SAVED_KEY).some((item) => item.key === key);
}

function cleanDirectMediaTitle(url, fallbackTitle = '') {
  if (fallbackTitle) return fallbackTitle;
  const name = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || url.hostname)
    .replace(/\.(mp4|m3u8)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return name || url.hostname;
}

function openQuickEntry(entry) {
  closeLibrary();
  if (entry.kind === 'video') playVideo(entry.id, entry.title);
  else if (entry.kind === 'playlist') playPlaylist(entry.id, entry.title);
  else if (entry.kind === 'media') playMedia(entry.url, entry.title, true);
}

function renderQuickAccess() {
  const recentContainer = document.querySelector('#recently-watched-list');
  const playlistContainer = document.querySelector('#saved-playlists-list');
  if (!recentContainer || !playlistContainer) return;
  recentContainer.replaceChildren();
  playlistContainer.replaceChildren();

  const history = readLocalList(HISTORY_KEY).slice(0, 8);
  if (!history.length) {
    const empty = document.createElement('span');
    empty.className = 'quick-empty';
    empty.textContent = 'No recent videos';
    recentContainer.append(empty);
  } else {
    for (const entry of history) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quick-card';
      button.textContent = entry.title || entry.id || entry.url;
      button.addEventListener('click', () => openQuickEntry(entry));
      recentContainer.append(button);
    }
  }

  const playlists = readLocalList(SAVED_KEY)
    .filter((entry) => entry.kind === 'playlist')
    .slice(0, 8);
  if (!playlists.length) {
    const empty = document.createElement('span');
    empty.className = 'quick-empty';
    empty.textContent = 'Save a playlist';
    playlistContainer.append(empty);
  } else {
    for (const entry of playlists) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quick-card';
      button.textContent = entry.title || entry.id;
      button.addEventListener('click', () => openQuickEntry(entry));
      playlistContainer.append(button);
    }
  }
}

function renderPlaylistQueue(items) {
  const queue = document.querySelector('#playlist-queue');
  const list = document.querySelector('#playlist-queue-list');
  const count = document.querySelector('#playlist-queue-count');
  const watcher = document.querySelector('#watcher');
  if (!queue || !list || !count) return;
  playlistQueue = items;
  list.replaceChildren();
  queue.hidden = items.length === 0;
  watcher.classList.toggle('has-queue', items.length > 0);
  count.textContent = `${items.length} track${items.length === 1 ? '' : 's'}`;
  items.forEach((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'queue-item';
    button.dataset.queueIndex = String(index);
    const image = document.createElement('img');
    image.src = item.thumbnail;
    image.alt = '';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    const title = document.createElement('span');
    title.textContent = item.title;
    button.append(image, title);
    button.addEventListener('click', () => playVideo(item.id, item.title));
    list.append(button);
  });
}

async function loadPlaylistQueue(playlistId) {
  try {
    const result = await requestWithLocalApiFallback(
      `/api/playlists/${encodeURIComponent(playlistId)}?pageToken=`,
      'playlistItems',
      { part: 'snippet,contentDetails', playlistId, maxResults: '50' },
    );
    renderPlaylistQueue(result.items || []);
  } catch (error) {
    renderPlaylistQueue([]);
    setMessage(error.message);
  }
}

function updateFavoriteButton() {
  const entry = currentEntry();
  favoriteButton.disabled = !entry;
  favoriteButton.setAttribute('aria-pressed', String(entry ? isSaved(entry) : false));
  favoriteButton.textContent = entry && isSaved(entry) ? 'Saved' : 'Save';
}

function renderLibraryList(container, entries, saved) {
  container.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement('p');
    empty.className = 'library-empty';
    empty.textContent = saved ? 'Nothing saved yet.' : 'No watch history yet.';
    container.append(empty);
    return;
  }
  for (const entry of entries) {
    const row = document.createElement('div');
    row.className = 'library-row';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'library-entry';
    open.textContent = entry.title || entry.id || entry.url;
    open.addEventListener('click', () => {
      closeLibrary();
      if (entry.kind === 'video') playVideo(entry.id, entry.title);
      else if (entry.kind === 'playlist') playPlaylist(entry.id, entry.title);
      else if (entry.kind === 'media') playMedia(entry.url, entry.title, true);
    });
    row.append(open);
    if (saved) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'library-remove';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove ${entry.title || 'saved item'}`);
      remove.addEventListener('click', () => {
        const saved = readLocalList(SAVED_KEY).filter((item) => item.key !== entry.key);
        if (writeLocalList(SAVED_KEY, saved)) void syncAccountList('saved', saved);
        renderLibrary();
        renderQuickAccess();
        updateFavoriteButton();
      });
      row.append(remove);
    }
    container.append(row);
  }
}

function renderLibrary() {
  const subscriptionContainer = document.querySelector('#subscription-items');
  subscriptionContainer.replaceChildren();
  const subscriptions = readSubscriptions();
  if (!subscriptions.length) {
    const empty = document.createElement('p');
    empty.className = 'library-empty';
    empty.textContent = 'No channels subscribed yet.';
    subscriptionContainer.append(empty);
  } else {
    for (const subscription of subscriptions) {
      const row = document.createElement('div');
      row.className = 'library-row';
      const title = document.createElement('strong');
      title.textContent = subscription.title;
      title.className = 'library-entry';
      title.style.cursor = 'pointer';
      title.addEventListener('click', () => {
        closeLibrary();
        void openChannel(subscription.channelId, subscription.title, subscription.thumbnail);
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'library-remove';
      remove.textContent = 'Unsubscribe';
      remove.addEventListener('click', () => {
        void toggleSubscription(subscription);
      });
      row.append(title, remove);
      subscriptionContainer.append(row);
    }
  }
  renderLibraryList(document.querySelector('#saved-items'), readLocalList(SAVED_KEY), true);
  renderLibraryList(document.querySelector('#history-items'), readLocalList(HISTORY_KEY), false);
}

function openLibrary() {
  renderLibrary();
  libraryDrawer.hidden = false;
  drawerBackdrop.hidden = false;
  libraryDrawer.classList.remove('is-closing');
  drawerBackdrop.classList.remove('is-closing');
  libraryDrawer.classList.add('is-open');
  drawerBackdrop.classList.add('is-open');
  libraryButton.setAttribute('aria-expanded', 'true');
}

function closeLibrary() {
  if (libraryDrawer.hidden) return;
  libraryDrawer.classList.remove('is-open');
  drawerBackdrop.classList.remove('is-open');
  libraryDrawer.classList.add('is-closing');
  drawerBackdrop.classList.add('is-closing');
  libraryButton.setAttribute('aria-expanded', 'false');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.setTimeout(() => {
    if (libraryButton.getAttribute('aria-expanded') === 'true') return;
    libraryDrawer.hidden = true;
    drawerBackdrop.hidden = true;
    libraryDrawer.classList.remove('is-closing');
    drawerBackdrop.classList.remove('is-closing');
  }, reduceMotion ? 0 : 180);
}

function updateAddress(parameter, value) {
  const shareUrl = new URL(window.location.href);
  shareUrl.search = '';
  if (value) shareUrl.searchParams.set(parameter, value);
  window.history.replaceState({}, '', shareUrl);
}

function stopDirectPlayback() {
  if (hlsPlayer) {
    if (cancelHlsStartup) cancelHlsStartup(new Error('Playback was replaced.'));
    hlsPlayer.destroy();
    hlsPlayer = null;
  }
  player.pause();
  player.removeAttribute('src');
  player.load();
}

function playMedia(address, title = '', updateUrl = true) {
  miniPlayerDismissed = false;
  const url = parseMediaUrl(address);
  const requestId = ++playbackRequestId;
  const mediaReady = showMedia(url, title, updateUrl);
  void mediaReady.then(async () => {
    if (requestId !== playbackRequestId) return;
    try {
      await player.play();
      setMessage('');
    } catch (error) {
      if (requestId !== playbackRequestId) return;
      if (error.name === 'NotAllowedError') setMessage('Media loaded. Press play to start.');
      else if (error.name !== 'AbortError') setMessage(`Playback could not start: ${error.message}`);
    }
  }).catch((error) => {
    if (requestId === playbackRequestId) setMessage(error.message);
  });
}

function showMedia(url, title = '', updateUrl = true, mediaType = 'mp4') {
  stopDirectPlayback();
  if (youtubeApiPlayer) youtubeApiPlayer.stopVideo();
  if (!youtubeApiPlayer) youtubePlayer.src = 'about:blank';
  youtubePlayer.hidden = true;
  player.hidden = false;
  currentMediaUrl = url.toString();
  currentVideoId = '';
  currentPlaylistId = '';
  hideComments();
  const isHls = mediaType === 'hls' || /\.m3u8$/i.test(url.pathname);
  currentTitle = cleanDirectMediaTitle(url, title);
  loopPlaylistButton.hidden = true;
  videoLabel.textContent = currentTitle;
  sourceLabel.textContent = `${isHls ? 'HLS STREAM' : 'DIRECT MP4'} · ${url.hostname}`;
  setMessage('');
  emptyPlayer.hidden = true;
  playerBar.hidden = false;
  shareButton.disabled = false;
  updateFavoriteButton();
  let mediaReady = Promise.resolve();
  if (isHls && window.Hls?.isSupported()) {
    hlsPlayer = new window.Hls();
    const activeHlsPlayer = hlsPlayer;
    mediaReady = new Promise((resolve, reject) => {
      const timeoutId = window.setTimeout(() => fail(new Error('Timed out while loading the HLS stream.')), 20000);
      const onManifestParsed = () => finish(resolve);
      const onError = (_event, data) => {
        if (data.fatal) fail(new Error('The HLS stream could not be loaded. Check the URL or try another browser.'));
      };
      const finish = (callback, value) => {
        window.clearTimeout(timeoutId);
        activeHlsPlayer.off(window.Hls.Events.MANIFEST_PARSED, onManifestParsed);
        activeHlsPlayer.off(window.Hls.Events.ERROR, onError);
        if (cancelHlsStartup === cancel) cancelHlsStartup = null;
        callback(value);
      };
      const fail = (error) => {
        finish(reject, error);
        if (hlsPlayer === activeHlsPlayer) {
          activeHlsPlayer.destroy();
          hlsPlayer = null;
        }
      };
      const cancel = (error) => finish(reject, error);
      cancelHlsStartup = cancel;
      activeHlsPlayer.on(window.Hls.Events.MANIFEST_PARSED, onManifestParsed);
      activeHlsPlayer.on(window.Hls.Events.ERROR, onError);
    });
    activeHlsPlayer.loadSource(currentMediaUrl);
    activeHlsPlayer.attachMedia(player);
  } else if (isHls && !player.canPlayType('application/vnd.apple.mpegurl')) {
    throw new Error('This browser does not support HLS playback.');
  } else {
    player.src = currentMediaUrl;
    player.load();
  }
  if (updateUrl) updateAddress('url', currentMediaUrl);
  recordPlayback();
  return mediaReady;
}

function initializeYoutubeApiPlayer() {
  if (!window.YT?.Player || youtubeApiPlayer || (!currentVideoId && !currentPlaylistId)) return;
  youtubeApiPlayer = new window.YT.Player(youtubePlayer, {
    events: {
      onReady: (event) => {
        youtubePlayer = event.target.getIframe();
        if (currentVideoId) event.target.loadVideoById(currentVideoId);
        else if (currentPlaylistId) event.target.loadPlaylist({ list: currentPlaylistId });
      },
      onStateChange: (event) => {
        youtubePlaybackState = event.data;
        if (event.target.getPlaylistIndex) playlistQueueIndex = event.target.getPlaylistIndex();
      },
      onError: () => setMessage('The YouTube player could not load this video.'),
    },
  });
}

function showYouTubeVideo(videoId, title = '', updateUrl = true) {
  stopDirectPlayback();
  currentVideoId = videoId;
  currentPlaylistId = '';
  showVideoComments();
  currentMediaUrl = `https://www.youtube.com/watch?v=${videoId}`;
  currentTitle = title || 'YouTube video';
  loopPlaylistButton.hidden = true;
  videoLabel.textContent = currentTitle;
  sourceLabel.textContent = 'YOUTUBE · PRIVACY-ENHANCED EMBED';
  setMessage('');
  emptyPlayer.hidden = true;
  player.hidden = true;
  youtubePlayer.hidden = false;
  youtubePlayer.title = currentTitle;
  if (youtubeApiPlayer) youtubeApiPlayer.loadVideoById(videoId);
  else {
    const params = new URLSearchParams({
      autoplay: '1', controls: '1', playsinline: '1', rel: '0',
      enablejsapi: '1', origin: window.location.origin,
    });
    youtubePlayer.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params}`;
    initializeYoutubeApiPlayer();
  }
  playerBar.hidden = false;
  shareButton.disabled = false;
  updateFavoriteButton();
  recordPlayback();
  if (updateUrl) updateAddress('v', videoId);
}

function playPlaylist(playlistId, title = '', updateUrl = true, scrollToPlayer = true) {
  miniPlayerDismissed = false;
  playbackRequestId += 1;
  stopDirectPlayback();
  currentVideoId = '';
  currentPlaylistId = playlistId;
  hideComments();
  currentMediaUrl = '';
  currentTitle = title || 'YouTube playlist';
  videoLabel.textContent = currentTitle;
  sourceLabel.textContent = 'YOUTUBE · PLAYLIST';
  setMessage('');
  emptyPlayer.hidden = true;
  player.hidden = true;
  youtubePlayer.hidden = false;
  youtubePlayer.title = currentTitle;
  if (youtubeApiPlayer) {
    youtubeApiPlayer.setLoop(playlistLoopEnabled);
    youtubeApiPlayer.loadPlaylist({ list: playlistId });
  } else {
    const parameters = new URLSearchParams({
      list: playlistId, autoplay: '1', controls: '1', playsinline: '1', rel: '0',
      enablejsapi: '1', origin: window.location.origin,
    });
    if (playlistLoopEnabled) {
      parameters.set('loop', '1');
      parameters.set('playlist', playlistId);
    }
    youtubePlayer.src = `https://www.youtube-nocookie.com/embed/videoseries?${parameters}`;
    initializeYoutubeApiPlayer();
  }
  playerBar.hidden = false;
  shareButton.disabled = false;
  loopPlaylistButton.hidden = false;
  loopPlaylistButton.setAttribute('aria-pressed', String(playlistLoopEnabled));
  updateFavoriteButton();
  recordPlayback();
  void loadPlaylistQueue(playlistId);
  if (updateUrl) updateAddress('list', playlistId);
  if (scrollToPlayer) document.querySelector('#watcher').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function playVideo(videoId, title = '', updateUrl = true) {
  playbackRequestId += 1;
  showYouTubeVideo(videoId, title, updateUrl);
  document.querySelector('#watcher').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function clearMedia(updateUrl = true) {
  playbackRequestId += 1;
  document.body.classList.remove('theater-mode');
  theaterButton.setAttribute('aria-pressed', 'false');
  theaterButton.textContent = 'Theater';
  stopDirectPlayback();
  if (youtubeApiPlayer) youtubeApiPlayer.stopVideo();
  if (!youtubeApiPlayer) youtubePlayer.src = 'about:blank';
  youtubePlayer.hidden = true;
  player.hidden = false;
  currentMediaUrl = '';
  currentVideoId = '';
  currentPlaylistId = '';
  hideComments();
  currentTitle = '';
  loopPlaylistButton.hidden = true;
  renderPlaylistQueue([]);
  videoLabel.textContent = 'Open a video';
  sourceLabel.textContent = 'DIRECT MEDIA';
  emptyPlayer.hidden = false;
  playerBar.hidden = true;
  shareButton.disabled = true;
  updateFavoriteButton();
  setMessage('');
  if (updateUrl) updateAddress('', '');
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const value = input.value.trim();
  if (!value) return;
  try {
    const videoId = parseYouTubeVideoId(value);
    if (videoId) {
      playVideo(videoId);
      return;
    }
    const playlistId = parseYouTubePlaylistId(value);
    if (playlistId) {
      browsePlaylist(playlistId, 'YouTube playlist');
      playPlaylist(playlistId);
      return;
    }
    if (/^https?:\/\//i.test(value) && /\.(?:mp4|m3u8)(?:[?#]|$)/i.test(value)) {
      playMedia(value);
      return;
    }
    startSearch(value);
  } catch (error) {
    setMessage(error.message);
    input.focus();
  }
});

let omniboxUrlTimer = 0;
input.addEventListener('paste', (event) => {
  const pasted = event.clipboardData?.getData('text')?.trim();
  if (!pasted) return;
  window.setTimeout(() => {
    const value = input.value.trim();
    try {
      const videoId = parseYouTubeVideoId(value);
      if (videoId) {
        playVideo(videoId);
        return;
      }
      const playlistId = parseYouTubePlaylistId(value);
      if (playlistId) {
        browsePlaylist(playlistId, 'YouTube playlist');
        playPlaylist(playlistId);
        return;
      }
      if (/^https?:\/\//i.test(value) && /\.(?:mp4|m3u8)(?:[?#]|$)/i.test(value)) {
        playMedia(value);
      }
    } catch (error) {
      setMessage(error.message);
    }
  }, 0);
});

input.addEventListener('input', () => {
  window.clearTimeout(omniboxUrlTimer);
  const value = input.value.trim();
  if (!/^https?:\/\//i.test(value)) return;
  omniboxUrlTimer = window.setTimeout(() => {
    try {
      const videoId = parseYouTubeVideoId(value);
      if (videoId) playVideo(videoId);
      else {
        const playlistId = parseYouTubePlaylistId(value);
        if (playlistId) {
          browsePlaylist(playlistId, 'YouTube playlist');
          playPlaylist(playlistId);
        } else if (/\.(?:mp4|m3u8)(?:[?#]|$)/i.test(value)) playMedia(value);
      }
    } catch {
      // Plain text or partial URLs remain editable until Enter.
    }
  }, 600);
});

document.querySelector('#clear-searches-button').addEventListener('click', () => {
  try {
    localStorage.removeItem(SEARCHES_KEY);
    renderRecentSearches();
    void syncAccountList('searches', []);
  } catch (error) {
    setMessage(`Could not clear recent searches: ${error.message}`);
  }
});

nextPageButton.addEventListener('click', () => {
  if (!nextPageToken || nextPageButton.disabled) return;
  loadResultPage(nextPageToken, true);
});
document.querySelector('#channel-close-button').addEventListener('click', () => closeChannelPage());
document.querySelector('#channel-next-button').addEventListener('click', () => {
  if (channelNextPageToken) void loadChannelVideos(channelNextPageToken, true);
});
document.querySelector('#channel-sort').addEventListener('change', () => {
  if (currentChannelId) void loadChannelVideos('', false);
});
document.querySelectorAll('[data-channel-tab]').forEach((tab) => {
  tab.addEventListener('click', () => {
    if (!currentChannelId) return;
    currentChannelTab = tab.dataset.channelTab;
    channelNextPageToken = '';
    const sort = document.querySelector('#channel-sort');
    sort.replaceChildren();
    if (currentChannelTab === 'playlists') {
      sort.append(new Option('Newest', 'date'), new Option('A–Z', 'title'), new Option('Largest', 'itemCount'));
    } else {
      sort.append(
        new Option('Newest', 'date'),
        new Option('Most viewed', 'viewCount'),
        new Option('Highest rated', 'rating'),
        new Option('A–Z', 'title'),
      );
    }
    sort.value = 'date';
    document.querySelectorAll('[data-channel-tab]').forEach((item) => {
      const selected = item === tab;
      item.classList.toggle('is-selected', selected);
      item.setAttribute('aria-pressed', String(selected));
    });
    void loadChannelVideos('', false);
  });
});
playPlaylistButton.addEventListener('click', () => {
  if (resultPlaylistId) playPlaylist(resultPlaylistId, resultsTitle.textContent);
});
loopPlaylistButton.addEventListener('click', () => {
  if (!currentPlaylistId) return;
  playlistLoopEnabled = !playlistLoopEnabled;
  loopPlaylistButton.setAttribute('aria-pressed', String(playlistLoopEnabled));
  if (youtubeApiPlayer) youtubeApiPlayer.setLoop(playlistLoopEnabled);
  else playPlaylist(currentPlaylistId, currentTitle, false, false);
  setMessage(playlistLoopEnabled ? 'Loop enabled.' : 'Loop disabled.');
});

player.addEventListener('error', () => {
  if (currentMediaUrl && !currentVideoId) {
    setMessage('The media could not be played. Check the URL, access permissions, format, and browser support.');
  }
});

shareButton.addEventListener('click', async () => {
  if (!currentMediaUrl && !currentVideoId && !currentPlaylistId) return;
  const shareUrl = new URL(window.location.href);
  shareUrl.search = '';
  if (currentPlaylistId) shareUrl.searchParams.set('list', currentPlaylistId);
  else if (currentVideoId) shareUrl.searchParams.set('v', currentVideoId);
  else shareUrl.searchParams.set('url', currentMediaUrl);
  try {
    await navigator.clipboard.writeText(shareUrl.toString());
    setMessage(currentMediaUrl && !currentVideoId ? 'Anon link copied. It contains the full media URL.' : 'Anon link copied.');
  } catch (error) {
    setMessage(`Could not copy the Anon link: ${error.message}`);
  }
});

favoriteButton.addEventListener('click', () => {
  const entry = currentEntry();
  if (!entry) return;
  const key = entry.kind === 'media' ? entry.url : `${entry.kind}:${entry.id}`;
  const saved = readLocalList(SAVED_KEY);
  if (saved.some((item) => item.key === key)) {
    const updated = saved.filter((item) => item.key !== key);
    if (!writeLocalList(SAVED_KEY, updated)) return;
    void syncAccountList('saved', updated);
    setMessage('Removed from saved items.');
  } else {
    const updated = [{ ...entry, key, savedAt: Date.now() }, ...saved];
    if (!writeLocalList(SAVED_KEY, updated)) return;
    void syncAccountList('saved', updated);
    setMessage('Saved in this browser.');
  }
  updateFavoriteButton();
  renderLibrary();
  renderQuickAccess();
});

clearButton.addEventListener('click', () => clearMedia());
theaterButton.addEventListener('click', () => {
  const enabled = document.body.classList.toggle('theater-mode');
  theaterButton.setAttribute('aria-pressed', String(enabled));
  theaterButton.textContent = enabled ? 'Exit theater' : 'Theater';
});
libraryButton.addEventListener('click', openLibrary);
const howDialog = document.querySelector('#how-it-works-dialog');
document.querySelector('#how-it-works-button').addEventListener('click', () => howDialog.showModal());
document.querySelector('#close-how-button').addEventListener('click', () => howDialog.close());
document.querySelector('#manage-subscriptions-button').addEventListener('click', openLibrary);
document.querySelector('#close-library-button').addEventListener('click', closeLibrary);
drawerBackdrop.addEventListener('click', closeLibrary);
commentsToggle.addEventListener('click', () => {
  const expanded = commentsToggle.getAttribute('aria-expanded') === 'true';
  commentsToggle.setAttribute('aria-expanded', String(!expanded));
  commentsToggle.setAttribute('aria-label', expanded ? 'Expand comments' : 'Collapse comments');
  commentsContent.hidden = expanded;
});
document.querySelector('#clear-data-button').addEventListener('click', () => {
  try {
    localStorage.removeItem(HISTORY_KEY);
    localStorage.removeItem(SAVED_KEY);
    localStorage.removeItem(SEARCHES_KEY);
    localStorage.removeItem(SUBSCRIPTIONS_KEY);
    localStorage.removeItem(API_KEY);
    renderLibrary();
    renderChannelList();
    renderRecentSearches();
    renderQuickAccess();
    updateFavoriteButton();
    apiKeyInput.value = '';
    setMessage('Local data cleared. Synced account data remains in your account.');
  } catch (error) {
    setMessage(`Could not clear local data: ${error.message}`);
  }
});

accountButton.addEventListener('click', () => { void openAccountDialog(); });
document.querySelector('#close-account-button').addEventListener('click', () => accountDialog.close());
document.querySelector('#toggle-account-mode').addEventListener('click', () => {
  setAccountMode(accountMode === 'login' ? 'register' : 'login');
  accountStatus.textContent = '';
});
document.querySelector('#show-reset-request').addEventListener('click', () => {
  resetEmailInput.value = accountEmailInput.value;
  setAccountForm('request-reset');
  accountStatus.textContent = '';
});
document.querySelector('#back-to-sign-in').addEventListener('click', () => {
  setAccountForm('auth');
  accountStatus.textContent = '';
});
accountAuthForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  accountSubmitButton.disabled = true;
  accountStatus.textContent = accountMode === 'login' ? 'Signing in…' : 'Creating account…';
  try {
    const endpoint = accountMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const { user } = await accountRequest(endpoint, 'POST', {
      email: accountEmailInput.value,
      password: accountPasswordInput.value,
      ...(accountMode === 'register' ? { termsVersion: TERMS_VERSION, policiesVersion: POLICIES_VERSION } : {}),
    });
    accountPasswordInput.value = '';
    await finishAuthentication(user);
  } catch (error) {
    accountStatus.textContent = error.message;
  } finally {
    accountSubmitButton.disabled = false;
  }
});
resetRequestForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  accountStatus.textContent = 'Requesting a reset link…';
  try {
    const result = await accountRequest('/api/auth/request-reset', 'POST', { email: resetEmailInput.value });
    accountStatus.textContent = result.message;
  } catch (error) {
    accountStatus.textContent = error.message;
  }
});
resetPasswordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (newPasswordInput.value !== confirmPasswordInput.value) {
    accountStatus.textContent = 'The passwords do not match.';
    confirmPasswordInput.focus();
    return;
  }
  accountStatus.textContent = 'Updating your password…';
  try {
    const { user } = await accountRequest('/api/auth/reset-password', 'POST', {
      token: pendingResetToken,
      password: newPasswordInput.value,
    });
    newPasswordInput.value = '';
    confirmPasswordInput.value = '';
    pendingResetToken = '';
    await finishAuthentication(user);
  } catch (error) {
    accountStatus.textContent = error.message;
  }
});
document.querySelector('#sign-out-button').addEventListener('click', async () => {
  try {
    await accountRequest('/api/auth/logout', 'POST');
    setAccountUser(null);
    setAccountMode('login');
    setAccountForm('auth');
    accountStatus.textContent = 'You are signed out. This device’s local library is unchanged.';
  } catch (error) {
    accountStatus.textContent = error.message;
  }
});
document.querySelector('#settings-button').addEventListener('click', () => {
  try {
    apiKeyInput.value = localStorage.getItem(API_KEY) || '';
    settingsStatus.textContent = '';
    settingsDialog.showModal();
  } catch (error) {
    setMessage(`Could not read the saved API key: ${error.message}`);
  }
});
document.querySelector('#save-settings-button').addEventListener('click', () => {
  try {
    if (apiKeyInput.value.trim()) localStorage.setItem(API_KEY, apiKeyInput.value.trim());
    else localStorage.removeItem(API_KEY);
    settingsStatus.textContent = 'Settings saved in this browser.';
    settingsDialog.close();
  } catch (error) {
    settingsStatus.textContent = `Could not save the API key: ${error.message}`;
  }
});
document.querySelector('#remove-api-key-button').addEventListener('click', () => {
  try {
    localStorage.removeItem(API_KEY);
    apiKeyInput.value = '';
    settingsStatus.textContent = 'Saved API key removed.';
  } catch (error) {
    settingsStatus.textContent = `Could not remove the API key: ${error.message}`;
  }
});

function isTypingTarget(target) {
  return target instanceof HTMLElement
    && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(target.tagName));
}

async function restoreAccountSession() {
  try {
    const { user } = await accountRequest('/api/auth/me');
    if (!user) return;
    setAccountUser(user);
    if (user.status === 'active') await syncAccountLibrary(user);
  } catch (error) {
    accountStatus.textContent = error.message;
  }
}

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === '/') {
    event.preventDefault();
    input.focus();
    input.select();
    return;
  }
  if (isTypingTarget(event.target)) return;
  const key = event.key.toLowerCase();
  if (key === ' ' || event.code === 'Space') {
    if (!currentVideoId && !currentPlaylistId && !currentMediaUrl) return;
    event.preventDefault();
    if (currentVideoId || currentPlaylistId) {
      if (youtubeApiPlayer && youtubePlaybackState === 1) youtubeApiPlayer.pauseVideo();
      else youtubeApiPlayer?.playVideo();
    } else if (player.paused) {
      void player.play().catch((error) => setMessage(`Playback could not start: ${error.message}`));
    } else {
      player.pause();
    }
  } else if (key === 'n') {
    if (!currentPlaylistId) return;
    if (youtubeApiPlayer?.nextVideo) youtubeApiPlayer.nextVideo();
    else if (playlistQueue.length) {
      const nextIndex = (playlistQueueIndex + 1) % playlistQueue.length;
      const item = playlistQueue[nextIndex];
      if (item) playVideo(item.id, item.title);
    }
  } else if (key === 'f') {
    if (currentVideoId || currentPlaylistId || currentMediaUrl) {
      const target = document.querySelector('#player-wrap');
      if (!document.fullscreenElement) void target.requestFullscreen?.();
      else void document.exitFullscreen?.();
    }
  } else if (key === 'm') {
    if (currentVideoId || currentPlaylistId) {
      if (youtubeApiPlayer?.isMuted()) youtubeApiPlayer.unMute();
      else youtubeApiPlayer?.mute();
    } else if (currentMediaUrl) {
      player.muted = !player.muted;
    }
  }
});

window.onYouTubeIframeAPIReady = initializeYoutubeApiPlayer;
const youtubeApiScript = document.createElement('script');
youtubeApiScript.src = 'https://www.youtube.com/iframe_api';
youtubeApiScript.async = true;
document.head.append(youtubeApiScript);

const floatingMiniPlayer = document.querySelector('#floating-mini-player');
const watcherSection = document.querySelector('#watcher');

function setMiniPlayer(enabled) {
  if (!enabled || miniPlayerDismissed) {
    playerWrap.classList.remove('is-mini');
    floatingMiniPlayer.hidden = true;
    return;
  }
  playerWrap.classList.add('is-mini');
  floatingMiniPlayer.hidden = false;
}

document.querySelector('#mini-player-close').addEventListener('click', () => {
  miniPlayerDismissed = true;
  setMiniPlayer(false);
});

document.querySelector('#mini-player-expand').addEventListener('click', () => {
  miniPlayerDismissed = false;
  setMiniPlayer(false);
  watcherSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

window.addEventListener('scroll', () => {
  if (document.body.classList.contains('theater-mode')) return;
  const hasActiveMedia = Boolean(currentVideoId || currentPlaylistId || currentMediaUrl);
  const watcherRect = watcherSection.getBoundingRect?.() || watcherSection.getBoundingClientRect();
  setMiniPlayer(hasActiveMedia && watcherRect.bottom < 0);
}, { passive: true });

const parameters = new URLSearchParams(window.location.search);
const initialVideo = parameters.get('v') || parameters.get('yt');
const initialMedia = parameters.get('url') || parameters.get('video');
const initialPlaylist = parameters.get('list');
const initialQuery = parameters.get('q');
const initialChannel = parameters.get('channel');
if (initialChannel && /^[A-Za-z0-9_-]{20,64}$/.test(initialChannel)) {
  void openChannel(initialChannel);
} else if (initialVideo) {
  try {
    const videoId = parseYouTubeVideoId(initialVideo);
    if (videoId) playVideo(videoId, '', false);
  } catch (error) {
    setMessage(error.message);
  }
} else if (initialMedia) {
  input.value = initialMedia;
  try {
    const videoId = parseYouTubeVideoId(initialMedia);
    if (videoId) playVideo(videoId, '', false);
    else playMedia(initialMedia, '', false);
  } catch (error) {
    setMessage(error.message);
  }
}
if (initialPlaylist && /^[A-Za-z0-9_-]{11,128}$/.test(initialPlaylist)) {
  browsePlaylist(initialPlaylist, 'Playlist', false);
} else if (initialQuery) {
  const initialType = ['all', 'video', 'playlist', 'channel'].includes(parameters.get('type'))
    ? parameters.get('type')
    : 'all';
  input.value = initialQuery;
  startSearch(initialQuery, initialType, false);
}

renderLibrary();
renderRecentSearches();
renderQuickAccess();
renderChannelList();
void findFeaturedChannels();
void checkSubscriptionUpdates();
setInterval(() => void checkSubscriptionUpdates(), 15 * 60 * 1000);
if (pendingResetToken) void openAccountDialog();
else void restoreAccountSession();
