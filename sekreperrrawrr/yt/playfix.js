/**
 * Valen-AI YouTube converter helper
 * Path: lib/youtube.valen
 * Node.js >= 20
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const signal = ms => AbortSignal.timeout(ms);

export function extractVideoId(input) {
  const value = String(input || '').trim();
  if (/^[\w-]{11}$/.test(value)) return value;

  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    let id = null;

    if (host === 'youtu.be') {
      id = url.pathname.split('/').filter(Boolean)[0];
    } else if (
      host === 'youtube.com' || host.endsWith('.youtube.com') ||
      host === 'youtube-nocookie.com' || host.endsWith('.youtube-nocookie.com')
    ) {
      id = url.searchParams.get('v');

      if (!id) {
        const parts = url.pathname.split('/').filter(Boolean);
        if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
          id = parts[1];
        }
      }
    }

    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch {
    return null;
  }
}

function withParams(rawUrl, params) {
  const url = new URL(rawUrl);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function jsonResponse(response, label) {
  if (!response.ok) {
    throw new Error(`${label} HTTP ${response.status}`);
  }

  try {
    return JSON.parse(await response.text());
  } catch {
    throw new Error(`${label}: respons JSON tidak valid`);
  }
}

function validUrl(value, label) {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol)) return url.href;
  } catch {}

  throw new Error(`${label}: URL unduhan tidak valid`);
}

// SOURCE 1: convert1s
async function convert1s(videoUrl, format) {
  const headers = {
    Origin: 'https://media.ytmp3.gg',
    Referer: 'https://media.ytmp3.gg/',
    'User-Agent': UA,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain, */*'
  };

  const response = await fetch(
    'https://hub.convert1s.com/api/download',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        url: videoUrl,
        os: 'macos',
        output: {
          type: format === 'mp4' ? 'video' : 'audio',
          format,
          quality: format === 'mp4' ? '720p' : ''
        },
        audio: { bitrate: '128k' }
      }),
      signal: signal(20000)
    }
  );

  const init = await jsonResponse(response, 'convert1s');

  if (!init?.statusUrl) {
    throw new Error('convert1s: statusUrl tidak ditemukan');
  }

  const statusUrl = validUrl(init.statusUrl, 'convert1s');

  for (let i = 0; i < 24; i++) {
    await sleep(1500);

    const poll = await fetch(statusUrl, {
      headers,
      signal: signal(10000)
    });

    const state = await jsonResponse(poll, 'convert1s status');
    const status = String(state?.status || '').toLowerCase();

    if (['completed', 'complete', 'finished', 'success'].includes(status)) {
      return validUrl(
        state.downloadUrl || state.download_url,
        'convert1s'
      );
    }

    if (['error', 'failed', 'failure'].includes(status)) {
      throw new Error(state.message || 'convert1s gagal mengonversi');
    }
  }

  throw new Error('convert1s timeout');
}

// SOURCE 2: ytmp3.mobi
async function convertMobi(videoId, format) {
  const headers = {
    Origin: 'https://ytmp3.mobi',
    Referer: 'https://ytmp3.mobi/en8/',
    'User-Agent': UA,
    Accept: '*/*'
  };

  const getJson = async (url, label) => jsonResponse(
    await fetch(url, {
      headers,
      signal: signal(15000)
    }),
    label
  );

  const random = () => Math.random();

  const init = await getJson(
    `https://a.ymcdn.org/api/v1/init?p=y&23=1llum1n471&_=${random()}`,
    'ytmp3.mobi init'
  );

  if (!init?.convertURL) {
    throw new Error('ytmp3.mobi: convertURL kosong');
  }

  let result = await getJson(
    withParams(init.convertURL, {
      v: videoId,
      f: format,
      _: random()
    }),
    'ytmp3.mobi convert'
  );

  for (let i = 0; i < 5 && Number(result?.redirect) > 0; i++) {
    if (!result.redirectURL) {
      throw new Error('ytmp3.mobi: redirectURL kosong');
    }

    result = await getJson(
      withParams(result.redirectURL, {
        v: videoId,
        f: format,
        _: random()
      }),
      'ytmp3.mobi redirect'
    );
  }

  if (!result || result.error) {
    throw new Error(
      result?.message || 'ytmp3.mobi menolak konversi'
    );
  }

  let downloadUrl = result.downloadURL || null;
  let progress = Number(result.progress || 0);

  if (result.progressURL) {
    for (let i = 0; i < 20 && progress < 3 && progress < 100; i++) {
      await sleep(2000);

      try {
        const state = await getJson(
          withParams(result.progressURL, { _: random() }),
          'ytmp3.mobi progress'
        );

        if (state.downloadURL) {
          downloadUrl = state.downloadURL;
        }

        progress = Number(state.progress ?? progress);

        const status = String(state.status || '').toLowerCase();

        if (['completed', 'complete', 'finished', 'success'].includes(status)) {
          progress = 100;
        }

        if (['error', 'failed', 'failure'].includes(status)) {
          throw new Error(
            state.message || 'ytmp3.mobi gagal memproses'
          );
        }
      } catch (error) {
        if (/gagal memproses/.test(error.message)) throw error;
      }
    }
  }

  if (!downloadUrl) {
    throw new Error('ytmp3.mobi: downloadURL tidak ditemukan');
  }

  if (result.progressURL && progress < 3 && progress < 100) {
    throw new Error('ytmp3.mobi timeout');
  }

  if (downloadUrl.startsWith('//')) {
    downloadUrl = `https:${downloadUrl}`;
  }

  return validUrl(downloadUrl, 'ytmp3.mobi');
}

// DOWNLOAD BUFFER
async function downloadBuffer(url, maxBytes) {
  const response = await fetch(url, {
    headers: { 'User-Agent': UA },
    signal: signal(120000)
  });

  if (!response.ok) {
    throw new Error(`Unduh audio HTTP ${response.status}`);
  }

  const type = (
    response.headers.get('content-type') || ''
  ).toLowerCase();

  if (
    type.includes('text/html') ||
    type.includes('application/json')
  ) {
    throw new Error('Server memberikan halaman web, bukan file audio');
  }

  const size = Number(
    response.headers.get('content-length') || 0
  );

  if (size > maxBytes) {
    throw new Error('File melebihi batas ukuran');
  }

  const buffer = Buffer.from(await response.arrayBuffer());

  if (buffer.length < 1024) {
    throw new Error('File hasil konversi terlalu kecil');
  }

  if (buffer.length > maxBytes) {
    throw new Error('File melebihi batas ukuran');
  }

  return buffer;
}

// MAIN EXPORT
export async function unduhYoutube(
  videoId,
  format = 'mp3',
  maksMB = 50
) {
  const id = extractVideoId(videoId);

  if (!id) {
    throw new Error('Video ID / URL YouTube tidak valid');
  }

  format = String(format).toLowerCase();

  if (!['mp3', 'mp4'].includes(format)) {
    throw new Error('Format hanya mendukung mp3 atau mp4');
  }

  maksMB = Number(maksMB);

  if (!Number.isFinite(maksMB) || maksMB <= 0 || maksMB > 500) {
    throw new Error('Batas ukuran file tidak valid (maksimal 500 MB)');
  }

  const maxBytes = Math.floor(maksMB * 1024 * 1024);
  const videoUrl = `https://www.youtube.com/watch?v=${id}`;

  const sources = [
    {
      name: 'convert1s',
      run: () => convert1s(videoUrl, format)
    },
    {
      name: 'ytmp3.mobi',
      run: () => convertMobi(id, format)
    }
  ];

  const errors = [];

  for (const source of sources) {
    try {
      const downloadUrl = await source.run();
      const buffer = await downloadBuffer(downloadUrl, maxBytes);

      return {
        buffer,
        sumber: source.name
      };
    } catch (error) {
      const message = String(error?.message || error);

      console.error(`[YT] ${source.name} gagal:`, message);
      errors.push(`${source.name}: ${message}`);
    }
  }

  throw new Error(
    `Semua converter gagal:\n${errors.join('\n')}`
  );
}
