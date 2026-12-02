import { linkedInDetail, get, strip } from './search';
import { db } from './db';

// Portais que mandam só um resumo (ou nada) na lista, mas trazem a descrição completa na página da vaga,
// em dados estruturados (JSON-LD "JobPosting"). Só estes endereços são baixados: nunca um link qualquer.
const PAGE_HOSTS = /^https:\/\/(www\.)?(catho\.com\.br|vagas\.com\.br)\//;
const pageCache = new Map(); // url → descrição (memória do processo; some ao reiniciar)

async function pageDescription(url) {
  if (pageCache.has(url)) return pageCache.get(url);
  let desc = '';
  try {
    const html = await get(url, false);
    for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
      let data;
      try { data = JSON.parse(m[1]); } catch { continue; }
      const posting = (Array.isArray(data) ? data : [data]).find((x) => x && x['@type'] === 'JobPosting');
      if (posting?.description) {
        // O texto vem com HTML escapado (&lt;p&gt;): desfaz e limpa, mantendo as quebras de linha
        const raw = String(posting.description).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        desc = raw.split(/<\/p>|<br\s*\/?>|<\/li>|<\/h\d>|\n/i).map((s) => strip(s)).filter(Boolean).join('\n').slice(0, 8000);
        break;
      }
    }
  } catch { /* página fora do ar: fica com o que já temos */ }
  if (pageCache.size > 500) pageCache.delete(pageCache.keys().next().value);
  if (desc) pageCache.set(url, desc);
  return desc;
}

/** Descrição completa da vaga: usa a que veio na busca ou baixa da origem quando faltar. */
export async function jobDescription(job) {
  const have = job?.desc || '';
  const url = typeof job?.url === 'string' ? job.url : '';
  const indexed = url ? await db.get('SELECT description FROM index_jobs WHERE url = ?', [url]) : null;
  if (indexed?.description && indexed.description.length > have.length) return indexed.description;
  if (have.length >= 1200) return have;
  if (PAGE_HOSTS.test(url)) {
    const full = await pageDescription(url);
    return full.length > have.length ? full : have;
  }
  if (job?.source !== 'LinkedIn' || !job?.id) return have;
  try { return (await linkedInDetail(job.id)).desc || have; }
  catch { return have; }
}
