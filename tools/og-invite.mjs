// Draws the picture a shared "Learning with" invite link shows in WhatsApp,
// Messages and the rest: icons/og-invite.png, 1200 × 630, used by with/index.html.
// Run:  cd tools && node og-invite.mjs
import { chromium } from 'playwright';
import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const F = new URL('../fonts/', import.meta.url).href;
const C=['#E0A030','#3F6FC0','#8B54B0','#5E8A3C'];
const ring=(f,sz,w,txt,dark)=>{const r=sz/2-w/2-2,c=2*Math.PI*r,seg=c/4,gap=8;return `<div style="position:relative;width:${sz}px;height:${sz}px"><svg width="${sz}" height="${sz}" style="position:absolute;inset:0;transform:rotate(-90deg)">${C.map((k,i)=>`<circle cx="${sz/2}" cy="${sz/2}" r="${r}" fill="none" stroke="${k}" stroke-opacity="${i/4<f?1:.22}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${seg-gap-w*.9} ${c}" stroke-dashoffset="${-(i*seg)-gap/2}"/>`).join('')}</svg><div style="position:absolute;inset:${w+14}px;border-radius:50%;background:${dark?'rgba(255,255,255,.12)':'#E8DFCC'};display:flex;align-items:center;justify-content:center;font:800 ${sz*.3}px B;color:${dark?'#fff':'#1F1B16'}">${txt}</div></div>`;};
const css=`@font-face{font-family:B;src:url(${F}BricolageGrotesque-ExtraBold.ttf)}@font-face{font-family:D;src:url(${F}DMSans-SemiBold.ttf)}*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;overflow:hidden}`;
const lab=(t,dark)=>`<p style="font:600 24px D;color:${dark?'rgba(255,255,255,.75)':'#6B6155'};text-align:center;margin-top:12px">${t}</p>`;
const pair=(dark,sz)=>`<div style="display:flex;align-items:flex-start;gap:26px"><div>${ring(1,sz,16,'✓',dark)}${lab('Your friend',dark)}</div><div style="width:${sz*.42}px;height:${sz*.42}px;border-radius:50%;background:${dark?'rgba(255,255,255,.12)':'#E8DFCC'};display:flex;align-items:center;justify-content:center;font-size:${sz*.22}px;margin-top:${sz*.29}px">👏</div><div>${ring(.75,sz,16,'',dark)}${lab('You',dark)}</div></div>`;
const A=`<html><head><style>${css}</style></head><body style="background:#F3ECDD;color:#1F1B16;display:flex;align-items:center;padding:0 80px;gap:60px">
<div style="flex:1"><p style="font:600 26px D;color:#A9781D;letter-spacing:.5px">You\'re invited</p><h1 style="font:800 74px/1.02 B;letter-spacing:-2px;margin-top:14px">Keep up Chitas with a friend</h1><p style="font:600 30px/1.3 D;color:#6B6155;margin-top:22px">See when each other finishes today</p></div>
<div>${pair(false,190)}</div></body></html>`;
const b=await chromium.launch(existsSync('/opt/pw-browsers/chromium')?{executablePath:'/opt/pw-browsers/chromium'}:{});const p=await b.newPage({viewport:{width:1200,height:630}});
const page = join(tmpdir(), 'og-invite.html');
writeFileSync(page, A);
await p.goto('file://' + page); await p.waitForTimeout(500);
await p.screenshot({ path: new URL('../icons/og-invite.png', import.meta.url).pathname });
await b.close();
console.log('icons/og-invite.png');
