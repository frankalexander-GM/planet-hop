

const PORT = Number(process.env.PORT || 8901);

function filePathFromUrl(u: URL): string {
  let p = u.pathname;
  try { p = decodeURIComponent(p); } catch {   }
  if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
  return p;
}

const server = Bun.serve({
  port: PORT,
  hostname: '0.0.0.0',
  async fetch(req) {
    const path = new URL(req.url).pathname;
    const file = path === '/' ? '/index.html' : path;

    const safe = file.replace(/\/+/g, '/').replace(/\.\./g, '');
    const target = new URL('../public' + safe, import.meta.url);
    const file2 = Bun.file(filePathFromUrl(target));
    if (await file2.exists()) {
      return new Response(file2, {
        headers: {
          'Content-Type': file2.type || 'application/octet-stream',

          'Cache-Control': 'no-store',
        },
      });
    }
    return new Response('Not found', { status: 404 });
  },
});

console.log(`[planet-hop] game on port ${PORT}`);
console.log(`[planet-hop] phone: http://<this-pc-ip>:${PORT}`);
console.log(`[planet-hop] net server: bun run net  (port 8902)`);