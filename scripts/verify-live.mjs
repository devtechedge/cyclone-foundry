const url = process.argv[2] || "https://cyclone-foundry.vercel.app/";
const res = await fetch(url);
const html = await res.text();
const title = html.match(/<title>(.*?)<\/title>/)?.[1] ?? null;
const hasRoot = html.includes('id="root"');
console.log(JSON.stringify({ status: res.status, title, hasRoot, bytes: html.length }));
