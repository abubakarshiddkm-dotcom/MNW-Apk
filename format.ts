const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnNumber(num: number | string): string {
  return String(num).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatRelativeTimeBn(ms?: number): string {
  if (!ms) return 'এইমাত্র';
  const diff = Math.floor((Date.now() - ms) / 60000);
  if (diff < 1) return 'এইমাত্র';
  if (diff < 60) return `${toBnNumber(diff)} মিনিট আগে`;
  const hrs = Math.floor(diff / 60);
  if (hrs < 24) return `${toBnNumber(hrs)} ঘণ্টা আগে`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${toBnNumber(days)} দিন আগে`;
  const date = new Date(ms);
  return date.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function getInitials(name?: string): string {
  const clean = (name || 'আ').trim();
  return clean.charAt(0) || 'আ';
}

export function getChatId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

export function getYoutubeEmbedUrl(url?: string): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? `https://www.youtube.com/embed/${match[1]}` : null;
}
