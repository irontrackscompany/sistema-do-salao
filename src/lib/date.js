export function formatDateBR(value, fallback = '-') {
  try {
    if (value === null || value === undefined) return fallback;

    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) return fallback;
      const dd = String(value.getDate()).padStart(2, '0');
      const mm = String(value.getMonth() + 1).padStart(2, '0');
      const yyyy = String(value.getFullYear());
      return `${dd}-${mm}-${yyyy}`;
    }

    if (typeof value === 'number') {
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? fallback : formatDateBR(d, fallback);
    }

    const s = String(value).trim();
    if (!s) return fallback;

    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (iso) {
      const yyyy = iso[1];
      const mm = iso[2];
      const dd = iso[3];
      return `${dd}-${mm}-${yyyy}`;
    }

    const br = /^(\d{2})[\/-](\d{2})[\/-](\d{4})/.exec(s);
    if (br) {
      const dd = br[1];
      const mm = br[2];
      const yyyy = br[3];
      return `${dd}-${mm}-${yyyy}`;
    }

    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      return formatDateBR(parsed, fallback);
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function formatDateBRForFilename(value, fallback = 'data') {
  const br = formatDateBR(value, '');
  if (!br) return fallback;
  return br.replaceAll('/', '-');
}

export function parseDateBRToISO(value) {
  try {
    const s = String(value ?? '').trim();
    if (!s) return null;

    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (iso) return s;

    const m = /^(\d{2})[\/-](\d{2})[\/-](\d{4})$/.exec(s);
    if (!m) return null;

    const dd = Number(m[1]);
    const mm = Number(m[2]);
    const yyyy = Number(m[3]);

    if (!Number.isFinite(dd) || !Number.isFinite(mm) || !Number.isFinite(yyyy)) return null;
    if (yyyy < 1900 || yyyy > 2100) return null;
    if (mm < 1 || mm > 12) return null;

    const maxDay = new Date(yyyy, mm, 0).getDate();
    if (dd < 1 || dd > maxDay) return null;

    return `${String(yyyy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  } catch {
    return null;
  }
}

export function formatDateTimeBR(value, fallback = '-') {
  try {
    if (value === null || value === undefined) return fallback;
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return fallback;
    const date = formatDateBR(d, fallback);
    const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `${date} ${time}`;
  } catch {
    return fallback;
  }
}
