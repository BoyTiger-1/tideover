export const download = (name: string, text: string, type = 'text/csv') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
/** Share sheet on phones, clipboard elsewhere. Says which one happened. */
export async function send(title: string, url: string, text?: string): Promise<'shared' | 'copied' | 'blocked' | 'cancelled'> {
  try { if (navigator.share) { await navigator.share({ title, text, url }); return 'shared'; } await navigator.clipboard.writeText(text ? `${text}\n${url}` : url); return 'copied'; } catch (e) { return (e as Error).name === 'AbortError' ? 'cancelled' : 'blocked'; }
}
export const site = () => location.href.split('#')[0];
export const tel = (p: string) => 'tel:' + p.replace(/[^\d+]/g, '');
