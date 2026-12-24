import{useState,useEffect,useRef,useCallback}from"react";
import{BarChart,Bar,AreaChart,Area,LineChart,Line,PieChart,Pie,Cell,XAxis,YAxis,Tooltip,ResponsiveContainer,CartesianGrid,ReferenceLine,RadarChart,PolarGrid,PolarAngleAxis,Radar}from"recharts";
import{supabase}from"./lib/supabaseClient";
import logoPreto from"./assets/logo-preto.png";
import logoBranco from"./assets/logo-branco.png";

// ── CONSTANTES ──────────────────────────────────────────────────────────────
const FICHAS_DEF={"Club Premium - Cabelo (Ilimitado)":30,"Club Basic - Cabelo (Ter/Qua)":30,"Club Black - Cabelo":30,"Club Gold - Cabelo":30,"Retoque - Club Cabelo":30,"Club Premium - Cabelo & Barba (Ilimitado).":50,"Club Premium - Cabelo & Barba (Ilimitado)":50,"Club Basic - Cabelo & Barba (Ter/Qua)":50,"Club Gold - Cabelo & Barba":50,"Retoque - Club Cabelo & Barba":50,"Club - Barba":20,"Club - Pézinho + Barba":25,"Club - Pezinho + Barba":25,"Club - Pezinho":10,"Club - Pézinho":10};
const TIPO_FICHAS={corte:30,barba:20,cortebarba:50,acabbarba:25,pezinho:10};
const SVC_DEF=[{nome:"Corte",v:40},{nome:"Corte e Barba",v:70},{nome:"Corte e Sobrancelha",v:55},{nome:"Corte + Barba e Sobrancelha",v:75},{nome:".Barba",v:30},{nome:"Pezinho e Barba",v:45},{nome:"Pézinho",v:15},{nome:"Corte e Pigmentação",v:60},{nome:"Corte, somente 1 pente.",v:35}];
const EXT_DEF=["Sobrancelha","Depilação Nasal","Hidratação Barba","Hidratação Cabelo","Limpeza de pele","Pigmentação","Camuflagem Barba","Camuflagem Capilar","Selagem Capilar"];
const MESES=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const LogoSVG=({height=48,invert=false})=><img src={invert?logoBranco:logoPreto} alt="Iconic App" className={invert?"":"logo-auto"} style={{height,display:"block",margin:"0 auto",borderRadius:8}}/>;

const uid=()=>Math.random().toString(36).substr(2,8);
const R=v=>(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
// Chave pública VAPID das notificações (a privada fica só no segredo VAPID_PRIVADA do robô).
const VAPID_PUBLICA="BDRu0BVE2knfRY4OQ97MJRU8i2RjqYC5rjmxqAn26JUXLvOYQKnCtT-gOrJRfZt9BQqvQ23C93Lo6mU3Ll8ObQg";
// Data de hoje no fuso do aparelho (AAAA-MM-DD). toISOString() usa UTC e no Brasil
// já virava o dia às 21h, lançando no dia seguinte.
const hj=()=>new Date().toLocaleDateString("en-CA");
const addDias=(dataStr,n)=>{const d=new Date(dataStr+"T12:00:00");d.setDate(d.getDate()+n);return d.toLocaleDateString("en-CA");};
const addMeses=(dataStr,n)=>{const d=new Date(dataStr+"T12:00:00");d.setMonth(d.getMonth()+n);return d.toLocaleDateString("en-CA");};

// ── COR DINÂMICA (vermelho → verde conforme % da meta) ────────────────────────
function interpolateColor(a,b,t){const r=Math.round(a[0]+(b[0]-a[0])*t);const g=Math.round(a[1]+(b[1]-a[1])*t);const bl=Math.round(a[2]+(b[2]-a[2])*t);return`rgb(${r},${g},${bl})`;}
function pctColor(p){const c=Math.max(0,Math.min(100,p||0));if(c<50)return interpolateColor([220,38,38],[217,119,6],c/50);return interpolateColor([217,119,6],[5,150,105],(c-50)/50);}

// ── HELPERS ──────────────────────────────────────────────────────────────────
const normSvc=s=>s?s.trim().replace(/&amp;/g,"&").replace(/\s+/g," "):s;
const getTipoFicha=svc=>{if(!svc)return null;const k=normSvc(svc).toLowerCase();if(k.includes("cabelo & barba")||k.includes("cabelo e barba"))return"cortebarba";if(k.includes("pézinho + barba")||k.includes("pezinho + barba"))return"acabbarba";if(k==="club - barba")return"barba";if(k==="club - pezinho"||k==="club - pézinho")return"pezinho";if(k.includes("club")||k.includes("retoque"))return"corte";return null;};
const getFichasPorTipo=svc=>{const t=getTipoFicha(svc);return t?TIPO_FICHAS[t]:0;};
const isClub=svc=>{if(!svc)return false;const k=normSvc(svc).toLowerCase();return k.startsWith("club ")||k.startsWith("retoque - club");};
// Perfil do serviço avulso/extra (cabelo, barba, cabelo+barba, outros) — pra ticket médio por perfil.
const perfilServico=svc=>{const k=normSvc(svc||"").toLowerCase();const temCabelo=k.includes("cabelo")||k.includes("corte")||k.includes("pigmenta");const temBarba=k.includes("barba")||k.includes("pezinho")||k.includes("pézinho");if(temCabelo&&temBarba)return"Cabelo + Barba";if(temBarba)return"Barba";if(temCabelo)return"Cabelo";return"Outros";};
const EXT_KEYS=["sobrancelha","depilação nasal","hidratação barba","hidratação cabelo","limpeza de pele","pigmentação","camuflagem barba","camuflagem capilar","selagem capilar"];
const SVC_COMP_SOB=["corte e sobrancelha","corte + barba e sobrancelha","corte e barba e sobrancelha"];
const isExtraSob=svc=>{const k=normSvc(svc||"").toLowerCase();if(!k.includes("sobrancelha"))return false;if(SVC_COMP_SOB.some(c=>k.includes(c)))return false;if(k.includes("corte")||k.includes("barba"))return false;return true;};
const isExtra=svc=>{const k=normSvc(svc||"").toLowerCase();if(k.includes("sobrancelha"))return isExtraSob(svc);return EXT_KEYS.some(e=>k.includes(e));};
// Produto do AppBarber ↔ cadastro do Iconic pelas palavras do nome (os nomes
// diferem: "B.urb Shampoo" × "Shampoo B.urb", "Minowax" × "Minoxwax", "350 ML" × "350ML").
const prodTokens=s=>new Set(normSvc(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"")
  .replace(/red\s*nek/g,"rednek").replace(/minowax/g,"minoxwax").replace(/sugafree/g,"sugarfree").replace(/(\d+)\s*ml\b/g,"$1ml")
  .replace(/[^a-z0-9% ]+/g," ").split(/\s+/).filter(Boolean));
const matchProd=(svc,pl)=>{const a=prodTokens(svc);if(!a.size)return null;let best=null,bestSc=0;
  for(const p of pl){const b=prodTokens(p.nome);let inter=0;a.forEach(t=>{if(b.has(t))inter++;});const sc=inter/(a.size+b.size-inter);if(sc>bestSc){bestSc=sc;best=p;}}
  return bestSc>=0.5?best:null;};
// r.ehProd: linha veio do relatório de produtos — nunca vira serviço avulso.
const groupRows=(rows,pl)=>{const fichas=[],avulsos=[],extras=[],produtos=[];rows.forEach(r=>{const sn=normSvc(r.svc);if(r.ehProd){const pd=matchProd(sn,pl);produtos.push({...r,svc:sn,prod:pd?pd.nome:sn,comissao:pd?pd.comissao:0.20});}else if(isClub(sn))fichas.push({...r,svc:sn,fich:getFichasPorTipo(sn)});else if(isExtra(sn))extras.push({...r,svc:sn});else{const pd=matchProd(sn,pl);if(pd)produtos.push({...r,svc:sn,prod:pd.nome,comissao:pd.comissao});else avulsos.push({...r,svc:sn});}});return{fichas,avulsos,extras,produtos,total:rows.length};};
const PDF_BARB_MAP_BASE=[["brendo",1],["ithalo",2],["luís vitor",3],["luis vitor",3],["luís",3],["welton",4],["pedro lucas",5],["pedro",5]];
const findBarbByName=(n,barbs)=>{if(!n)return null;const nl=n.toLowerCase().trim();for(const[palavra,alvo]of PDF_BARB_MAP_BASE){if(nl.includes(palavra)){const b=barbs.find(x=>x.id===alvo);if(b)return b;}}return barbs.find(b=>b.nome.toLowerCase().split(" ").some(p=>p.length>3&&nl.includes(p)))||null;};
function monthsBetween(de,ate){const arr=[];let m=de.m,a=de.a;let guard=0;while((a<ate.a||(a===ate.a&&m<=ate.m))&&guard<36){arr.push({m,a});m++;if(m>11){m=0;a++;}guard++;}return arr;}

const extenso=v=>{const n=Math.round(v*100)/100;const[int,dec]=n.toFixed(2).split(".");const u=["","UM","DOIS","TRÊS","QUATRO","CINCO","SEIS","SETE","OITO","NOVE","DEZ","ONZE","DOZE","TREZE","QUATORZE","QUINZE","DEZESSEIS","DEZESSETE","DEZOITO","DEZENOVE"];const d=["","","VINTE","TRINTA","QUARENTA","CINQUENTA","SESSENTA","SETENTA","OITENTA","NOVENTA"];const c=["","CEM","DUZENTOS","TREZENTOS","QUATROCENTOS","QUINHENTOS","SEISCENTOS","SETECENTOS","OITOCENTOS","NOVECENTOS"];const toH=n=>{if(n===0)return"";if(n<20)return u[n];if(n<100){const r=n%10;return d[Math.floor(n/10)]+(r?" E "+u[r]:"");}const r=n%100;const h=Math.floor(n/100);return(n===100?"CEM":c[h])+(r?" E "+toH(r):"");};const mil=Math.floor(+int/1000);const res=+int%1000;let txt="";if(mil>0)txt+=(mil===1?"UM MIL":toH(mil)+" MIL")+(res>0?" E ":"");txt+=toH(res)||(!mil?"ZERO":"");const dv=+dec;txt+=dv>0?" E "+toH(dv)+" CENTAVOS":" REAIS";if(!txt.includes("CENTAVOS")&&!txt.includes("REAIS"))txt+=" REAIS";return txt;};

// ── CSS ───────────────────────────────────────────────────────────────────────
const CSS=`
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
:root{--pri:#3b5bfd;--pri-d:#2c45d9;--pri-lt:#7c93ff;--pri-bg:#eef1ff;--pri-bd:#c7d2fe;
--ink:#0f1222;--ink-2:#4b5169;--ink-3:#9298ab;--bd:#e7e8f1;--bd-2:#f1f2f8;--bg:#f5f6fb;
--surface:#fff;--surface-2:#fafafe;--surface-in:#fff;--bd-in:#dfe1ee;--sb-bg:#0b1220;
--hero:linear-gradient(135deg,#0d1424 0%,#1a2552 100%);
--sh:0 1px 2px rgba(20,24,60,.05),0 1px 1px rgba(20,24,60,.03);--sh-2:0 10px 28px rgba(20,24,60,.12);--r:20px;--r-sm:14px}
:root[data-theme="dark"]{--pri-lt:#8fa3ff;--pri-bg:#3b5bfd26;--pri-bd:#3b5bfd66;
--ink:#eef1f6;--ink-2:#aab2c0;--ink-3:#7b8496;--bd:#232a38;--bd-2:#1b212c;--bg:#0a0e18;
--surface:#131a2c;--surface-2:#1a2238;--surface-in:#171e30;--bd-in:#2a3248;--sb-bg:#080b11;
--hero:linear-gradient(135deg,#131b36 0%,#232f5e 100%);
--sh:0 1px 2px rgba(0,0,0,.3);--sh-2:0 10px 30px rgba(0,0,0,.45)}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Plus Jakarta Sans',sans-serif;background:var(--bg);color:var(--ink);font-size:14px;-webkit-font-smoothing:antialiased;transition:background .2s,color .2s}
::-webkit-scrollbar{width:6px;height:6px}::-webkit-scrollbar-thumb{background:#d0d5dd;border-radius:3px}::-webkit-scrollbar-thumb:hover{background:#b7bec9}
:root[data-theme="dark"] ::-webkit-scrollbar-thumb{background:#2a3242}:root[data-theme="dark"] ::-webkit-scrollbar-thumb:hover{background:#384158}
.inp{background:var(--surface-in);border:1px solid var(--bd-in);color:var(--ink);padding:9px 13px;font-family:'Plus Jakarta Sans',sans-serif;font-size:13px;border-radius:var(--r-sm);width:100%;outline:none;transition:border .15s,box-shadow .15s}
.inp:focus{border-color:var(--pri);box-shadow:0 0 0 3px #3b5bfd1f}
.btn{background:var(--pri);color:#fff;border:none;padding:10px 20px;font-family:'Plus Jakarta Sans',sans-serif;font-size:12px;font-weight:600;cursor:pointer;border-radius:999px;transition:all .15s;box-shadow:var(--sh)}
.btn:hover{background:var(--pri-d);box-shadow:var(--sh-2);transform:translateY(-1px)}.btn:active{transform:translateY(1px)}
.bsm{padding:6px 15px!important;font-size:11px!important}
.bg{background:var(--surface-in);border:1px solid var(--bd-in);color:var(--ink-2);padding:8px 16px;font-family:'Plus Jakarta Sans',sans-serif;font-size:12px;font-weight:500;cursor:pointer;border-radius:999px;transition:all .15s}
.bg:hover{border-color:var(--pri);color:var(--pri);background:var(--pri-bg)}
.bg.on{border-color:var(--pri);color:var(--pri);background:var(--pri-bg);font-weight:600}
.bdel{background:none;border:none;color:#cbd2dc;cursor:pointer;font-size:15px;padding:2px 4px;border-radius:5px;transition:all .15s}
.bdel:hover{color:#dc2626;background:#fef2f2}
.card{background:var(--surface);border:1px solid var(--bd);border-radius:var(--r);padding:22px;box-shadow:var(--sh);transition:box-shadow .2s,border-color .2s,transform .2s}
.card:hover{box-shadow:var(--sh-2)}
.lbl{font-size:10.5px;font-weight:600;color:var(--ink-3);text-transform:uppercase;letter-spacing:.07em;display:block;margin-bottom:6px}
.st{font-size:10.5px;font-weight:700;color:var(--ink-3);text-transform:uppercase;letter-spacing:.1em;margin-bottom:14px}
.row{display:flex;align-items:center;gap:8px;padding:9px 11px;border-bottom:1px solid var(--bd-2);font-size:13px;transition:background .12s}
.row:hover{background:var(--surface-2)}.row:last-child{border-bottom:none}
.av{border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;flex-shrink:0}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.g3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
.g4{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.shell{display:flex;min-height:100vh}
.sb{width:242px;min-width:242px;background:var(--sb-bg);display:flex;flex-direction:column;position:sticky;top:0;height:100vh;overflow-y:auto;flex-shrink:0;border-right:1px solid #ffffff0d}
.sb::-webkit-scrollbar-thumb{background:#ffffff1a}
.sblogo{padding:24px 20px 20px;text-align:center}
.sblogo img{margin:0 auto}
.brand{font-size:15px;font-weight:700;color:#fff;margin-top:8px;letter-spacing:.02em}.brand span{color:var(--pri-lt)}
.sub{font-size:11px;color:#ffffff4d;margin-top:3px;letter-spacing:.14em;text-transform:uppercase}
.sbnav{flex:1;padding:8px 12px 14px}
.ni{display:flex;align-items:center;gap:11px;padding:10px 13px;margin-bottom:3px;color:#ffffff8a;font-size:13px;font-weight:500;cursor:pointer;border-radius:var(--r-sm);transition:all .15s;white-space:nowrap}
.ni:hover{background:#ffffff0f;color:#fff}
.ni.on{background:var(--pri-bg);color:var(--pri-lt);font-weight:700;box-shadow:inset 0 0 0 1px #3b5bfd55}
.ni svg{width:18px;height:18px;flex-shrink:0;opacity:.65;stroke-width:2}.ni.on svg{opacity:1}
.sbft{padding:12px;border-top:1px solid #ffffff12;margin:0 10px 8px}
.sfui{display:flex;align-items:center;gap:10px;margin-bottom:10px;background:#ffffff0a;border:1px solid #ffffff10;border-radius:var(--r-sm);padding:10px}
.sfav{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;background:#3b5bfd40;color:var(--pri-lt);flex-shrink:0;overflow:hidden}
.sfnm{font-size:12.5px;color:#fff;font-weight:600}
.sfrole{font-size:10px;color:var(--pri-lt);background:#3b5bfd30;border-radius:20px;padding:1px 7px;display:inline-block;margin-top:3px;font-weight:600}
.main{flex:1;min-width:0;display:flex;flex-direction:column}
.tb{background:color-mix(in srgb,var(--surface) 95%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--bd);padding:14px 26px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;position:sticky;top:0;z-index:50}
.tbt{font-size:19px;font-weight:800;letter-spacing:-.02em}
.pb{padding:22px 26px;flex:1}
.toast{position:fixed;bottom:20px;right:20px;background:var(--surface);border:1px solid var(--bd);box-shadow:var(--sh-2);border-radius:var(--r-sm);padding:10px 16px;font-size:12px;color:#059669;z-index:999}
.dp{display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:20px;font-size:11px;font-weight:600}
.grp-hd{display:flex;align-items:center;justify-content:space-between;padding:9px 12px;background:var(--surface-2);border-radius:var(--r-sm);cursor:pointer;margin-bottom:2px;border:1px solid var(--bd);transition:all .15s}
.thtg{background:var(--surface-in);border:1px solid var(--bd-in);color:var(--ink-2);width:30px;height:30px;border-radius:999px;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:14px;transition:all .15s;flex-shrink:0}
.thtg:hover{border-color:var(--pri);color:var(--pri)}
:root[data-theme="dark"] .logo-auto{filter:invert(1) grayscale(1) contrast(.9) brightness(1.6)}
.grp-hd:hover{background:var(--pri-bg);border-color:var(--pri-bd)}
.rel-opc{transition:all .15s}.rel-opc:hover{border-color:var(--pri-bd)!important;box-shadow:var(--sh-2);transform:translateY(-2px)}
.recharts-cartesian-axis-tick text{fill:var(--ink-3);font-size:10.5px}
.recharts-default-tooltip{border-radius:10px!important}
@keyframes pop{0%{transform:scale(.85);opacity:0}60%{transform:scale(1.04)}100%{transform:scale(1);opacity:1}}
.celebrate{animation:pop .5s ease}
@keyframes fadeUp{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.pb>div>*{animation:fadeUp .28s ease both}
@media(max-width:900px){.sb{width:58px;min-width:58px}.ni span,.brand,.sub,.sfnm,.sfrole{display:none}.ni{justify-content:center;padding:11px}.sblogo{padding:14px 8px;display:flex;justify-content:center}.sbnav{padding:6px}.sbft{padding:8px;margin:0 6px 6px}.sfui{justify-content:center;padding:6px;background:none;border:none}.pb{padding:14px 12px}.tb{padding:12px 14px}}
@media(max-width:700px){.g4{grid-template-columns:1fr 1fr}.g3{grid-template-columns:1fr 1fr}}
@media(max-width:480px){.g2,.g3,.g4{grid-template-columns:1fr}}
`;

const ICO={dash:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>,barb:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 7c0 4-3 6-8 6S4 11 4 7"/><circle cx="12" cy="4" r="2"/><path d="M8 17l-3 4m7-4v4m5-4l3 4"/></svg>,lanc:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>,gal:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2c-3 3-5 6-5 10s2 7 5 10M12 2c3 3 5 6 5 10s-2 7-5 10"/></svg>,assi:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>,ext:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>,rel:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>,gest:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,equi:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>,game:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 12h4M8 10v4M15 12h2"/></svg>,intel:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 4v16"/></svg>,pdf:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>,fech:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>,cfg:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>,meu:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,tv:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>,sair:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/></svg>,estoque:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>,pump:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>,insta:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" stroke="none"/></svg>,comis:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"/></svg>,custos:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a1.5 1.5 0 000 3h4v-3z"/></svg>,profit:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>,recup:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.5 8.5 0 01-12.5 7.5L3 20l1-5.5A8.5 8.5 0 1121 11.5z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/></svg>,lucro:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 6.5v11M15 9.3c0-1.4-1.4-2.3-3-2.3s-3 .9-3 2.3 1.3 2 3 2.5 3 1.1 3 2.5-1.4 2.2-3 2.2-3-.9-3-2.2"/></svg>,ticket:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8a2 2 0 012-2h14a2 2 0 012 2v2.5a1.8 1.8 0 000 3V16a2 2 0 01-2 2H5a2 2 0 01-2-2v-2.5a1.8 1.8 0 000-3z"/><line x1="12" y1="6.5" x2="12" y2="17.5" strokeDasharray="2.2 2.2"/></svg>,estrat:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.2"/><path d="M12 2.3V5M12 19v2.7M2.3 12H5M19 12h2.7"/></svg>,reuniao:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M9 16l2 2 4-4"/></svg>};

// ── SMALL COMPONENTS ─────────────────────────────────────────────────────────
function CT({active,payload,label}){if(!active||!payload?.length)return null;return <div style={{background:"#101828",border:"1px solid #1f2a3a",borderRadius:11,padding:"9px 13px",fontSize:12,boxShadow:"0 8px 24px rgba(16,24,40,.18)"}}><div style={{color:"var(--ink-3)",marginBottom:5,fontSize:11,fontWeight:500}}>{label}</div>{payload.map((p,i)=><div key={i} style={{display:"flex",alignItems:"center",gap:7,color:"#fff",fontWeight:600,marginTop:i?3:0}}><span style={{width:7,height:7,borderRadius:"50%",background:p.color||"#3b5bfd",flexShrink:0}}/><span style={{color:"#cbd5e1",fontWeight:500}}>{p.name}:</span> {p.value>200?R(p.value):p.value}</div>)}</div>;}
function DB({v}){const pos=v>=0;return <span className="dp" style={{background:pos?"#dcfce7":"#fef2f2",color:pos?"#059669":"#dc2626"}}>{pos?"▲":"▼"}{Math.abs(v).toFixed(1)}%</span>;}
function PB({val,max,cor,lbl,sub,pct=true,lg=false}){const p=max>0?Math.min(100,(val/max)*100):0;const h=lg?8:5;const[w,setW]=useState(0);useEffect(()=>{const t=setTimeout(()=>setW(p),100);return()=>clearTimeout(t);},[p]);return <div><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>{lbl&&<span style={{fontSize:11,color:"var(--ink-3)"}}>{lbl}</span>}{pct&&<span style={{fontSize:11,fontWeight:600,color:p>=100?"#059669":p>70?"#d97706":"#dc2626"}}>{p.toFixed(1)}%</span>}</div><div style={{background:"var(--bd)",borderRadius:4,height:h}}><div style={{height:h,borderRadius:4,width:w+"%",background:p>=100?"#059669":cor||"#3b5bfd",transition:"width .8s, background .5s"}}/></div>{sub&&<div style={{fontSize:11,color:"var(--ink-3)",marginTop:3}}>{sub}</div>}</div>;}
function KPI({lbl,val,cor,glow=false,delta,sub}){return <div className="card" style={{padding:"15px 16px",borderTop:glow?"3px solid "+(cor||"#3b5bfd"):"1px solid var(--bd)"}}>
  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:6}}>
    <div style={{fontSize:10,color:"var(--ink-3)",fontWeight:600,textTransform:"uppercase",letterSpacing:".07em",lineHeight:1.3}}>{lbl}</div>
    {delta!=null&&<span className="dp" style={{background:delta>=0?"#dcfce7":"#fef2f2",color:delta>=0?"#059669":"#dc2626",flexShrink:0}}>{delta>=0?"▲":"▼"}{Math.abs(delta).toFixed(1)}%</span>}
  </div>
  <div style={{fontSize:23,fontWeight:800,color:cor||"var(--ink)",letterSpacing:"-.02em",lineHeight:1.1}}>{val}</div>
  {sub&&<div style={{fontSize:11,color:"var(--ink-3)",marginTop:4}}>{sub}</div>}
</div>;}
const EMOJI_LIDER_RE=/^(?!▶)(\p{Extended_Pictographic}️?)\s+/u;
function Hd({children,style}){
  const kids=Array.isArray(children)?children:[children];
  const first=kids[0];
  if(typeof first==="string"){
    const m=first.match(EMOJI_LIDER_RE);
    if(m)return <div className="st" style={{display:"flex",alignItems:"center",gap:7,...style}}>
      <span style={{width:19,height:19,borderRadius:6,background:"var(--pri-bg)",color:"var(--pri)",display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:11,flexShrink:0}}>{m[1]}</span>
      <span style={{flex:1,minWidth:0}}>{[first.slice(m[0].length),...kids.slice(1)]}</span>
    </div>;
  }
  return <div className="st" style={style}>{children}</div>;
}
function CatBox({emoji,label,val,sub,cor,bg,bd,lg}){return <div style={{background:bg,border:(lg?"2px":"1px")+" solid "+bd,borderRadius:11,padding:lg?"12px 14px":"9px 11px"}}>
  <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:3}}><span style={{width:18,height:18,borderRadius:6,background:cor+"22",display:"flex",alignItems:"center",justifyContent:"center",fontSize:10.5,flexShrink:0}}>{emoji}</span><span style={{fontSize:10,color:cor,fontWeight:700,letterSpacing:".02em"}}>{label}</span></div>
  <div style={{fontSize:lg?22:18,fontWeight:800,color:cor}}>{val}</div>
  {sub&&<div style={{fontSize:11,color:"var(--ink-3)",marginTop:1}}>{sub}</div>}
</div>;}
function CatBoxesPote({b,lg}){return <>
  <CatBox emoji="💳" label="ASSINATURA" val={R(b.cPote)} sub={b.ftot+"pts · "+(b.pct*100).toFixed(1)+"%"} cor="#d97706" bg="#fffbeb" bd="#fde68a" lg={lg}/>
  <CatBox emoji="✂️" label="AVULSO+EXTRAS" val={R(b.cAv)} sub={R(b.fAv+b.fEx)+" bruto"} cor="#3b5bfd" bg="#eef1ff" bd="#c7d2fe" lg={lg}/>
  <CatBox emoji="🛍️" label="PRODUTOS" val={R(b.fPr)} sub={b.qProd+" unid"} cor="#059669" bg="#f0fdf4" bd="#bbf7d0" lg={lg}/>
</>;}
// ── Cartão escuro de destaque (número grande + variação), estilo "fechamento" ──
function HeroStat({lbl,val,delta,sub,children}){return <div style={{background:"var(--hero)",borderRadius:"var(--r)",padding:"20px 22px",color:"#fff",boxShadow:"var(--sh-2)"}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10,flexWrap:"wrap"}}>
    <div style={{fontSize:10.5,fontWeight:700,color:"var(--pri-lt)",textTransform:"uppercase",letterSpacing:".08em"}}>{lbl}</div>
    {delta!=null&&<span className="dp" style={{background:delta>=0?"#0f3d2a":"#3d1414",color:delta>=0?"#4ade80":"#f87171",flexShrink:0}}>{delta>=0?"▲":"▼"}{Math.abs(delta).toFixed(1)}%</span>}
  </div>
  <div style={{fontSize:34,fontWeight:800,letterSpacing:"-.02em",lineHeight:1.1,marginTop:8}}>{val}</div>
  {sub&&<div style={{fontSize:12,color:"#8a97b8",marginTop:8}}>{sub}</div>}
  {children}
</div>;}
// ── Barra única segmentada, proporcional por categoria (composição de um total) ──
function SegmentedBar({itens,h=10}){const total=itens.reduce((a,i)=>a+Math.max(0,i.val),0)||1;return <div style={{display:"flex",width:"100%",height:h,borderRadius:h/2,overflow:"hidden",background:"var(--bd)"}}>
  {itens.filter(i=>i.val>0).map((i,idx)=><div key={idx} style={{width:(i.val/total*100)+"%",background:i.cor,transition:"width .6s"}}/>)}
</div>;}
// ── Linha de categoria: ícone, título/subtítulo, valor e variação — estilo "comissão por linha" ──
function CatRow({icon,cor,titulo,sub,val,delta}){return <div className="row">
  <span style={{width:30,height:30,borderRadius:8,background:cor+"1a",color:cor,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{icon}</span>
  <div style={{flex:1,minWidth:0}}>
    <div style={{fontWeight:600,fontSize:13}}>{titulo}</div>
    {sub&&<div style={{fontSize:11,color:"var(--ink-3)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{sub}</div>}
  </div>
  <div style={{textAlign:"right",flexShrink:0}}>
    <div style={{fontWeight:700,fontSize:14,color:cor}}>{val}</div>
    {delta!=null&&<span className="dp" style={{background:delta>=0?"#dcfce7":"#fef2f2",color:delta>=0?"#059669":"#dc2626",marginTop:2}}>{delta>=0?"▲":"▼"}{Math.abs(delta).toFixed(1)}%</span>}
  </div>
</div>;}
function BAv({b,size=30,fs=12}){if(b?.foto?.length>50)return <div style={{width:size,height:size,borderRadius:"50%",overflow:"hidden",flexShrink:0,border:"2px solid "+(b.cor||"#888")+"55"}}><img src={b.foto} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/></div>;return <div className="av" style={{width:size,height:size,fontSize:fs,background:((b?.cor)||"#888")+"22",color:(b?.cor)||"#888"}}>{((b?.nome)||"?").charAt(0)}</div>;}
function EditModal({item,fields,barbs,onSave,onClose}){const[tmp,setTmp]=useState({...item});const upd=(k,v)=>setTmp(t=>({...t,[k]:v}));return <div style={{position:"fixed",inset:0,background:"#0008",zIndex:400,display:"flex",alignItems:"center",justifyContent:"center",padding:16}} onClick={onClose}><div style={{background:"var(--surface)",color:"var(--ink)",borderRadius:12,padding:24,width:"100%",maxWidth:440,maxHeight:"90vh",overflowY:"auto"}} onClick={e=>e.stopPropagation()}><div style={{fontWeight:700,fontSize:15,marginBottom:16}}>✏️ Editar</div>{fields.map(f=><div key={f.key} style={{marginBottom:11}}><span className="lbl">{f.label}</span>{f.type==="barbSelect"?<select className="inp" value={tmp[f.key]||1} onChange={e=>upd(f.key,+e.target.value)}>{barbs.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select>:f.type==="select"?<select className="inp" value={tmp[f.key]||""} onChange={e=>upd(f.key,e.target.value)}>{(f.options||[]).map(o=><option key={o}>{o}</option>)}</select>:f.type==="date"?<input type="date" className="inp" value={tmp[f.key]||""} onChange={e=>upd(f.key,e.target.value)}/>:f.type==="number"?<input type="number" className="inp" value={tmp[f.key]||0} onChange={e=>upd(f.key,parseFloat(e.target.value)||0)}/>:<input type="text" className="inp" value={tmp[f.key]||""} onChange={e=>upd(f.key,e.target.value)}/>}</div>)}<div style={{display:"flex",gap:10,marginTop:16}}><button className="btn" onClick={()=>onSave(tmp)}>Salvar</button><button className="bg" onClick={onClose}>Cancelar</button></div></div></div>;}
function GrupoColapsavel({titulo,cor,qt,total,children,acoes,isPts=false}){const[open,setOpen]=useState(false);return <div style={{marginBottom:8}}><div className="grp-hd" onClick={()=>setOpen(o=>!o)}><div style={{display:"flex",alignItems:"center",gap:8}}><span style={{fontSize:13}}>{open?"▼":"▶"}</span><span style={{fontWeight:600,fontSize:13,color:cor||"var(--ink)"}}>{titulo}</span><span style={{background:cor+"18",color:cor,borderRadius:20,padding:"1px 8px",fontSize:11,fontWeight:600}}>{qt}x</span></div><div style={{display:"flex",alignItems:"center",gap:8}}><span style={{fontWeight:700,color:cor||"var(--ink)"}}>{isPts?total+"pts":R(total)}</span>{acoes&&<div onClick={e=>e.stopPropagation()}>{acoes}</div>}</div></div>{open&&<div style={{border:"1px solid var(--bd)",borderTop:"none",borderRadius:"0 0 7px 7px",overflow:"hidden"}}>{children}</div>}</div>;}

// ── LOGIN / CADASTRO (Supabase Auth) ────────────────────────────────────────
function Login({onProvisioned}){
  const[mode,setMode]=useState("login"); // login | signup | check-email | forgot | forgot-sent
  const[email,setEmail]=useState("");const[pw,setPw]=useState("");const[err,setErr]=useState("");const[load,setLoad]=useState(false);const[show,setShow]=useState(false);
  const[shopName,setShopName]=useState("");const[donoNome,setDonoNome]=useState("");

  async function go(){
    setLoad(true);setErr("");
    const{error}=await supabase.auth.signInWithPassword({email:email.trim(),password:pw});
    if(error)setErr(error.message==="Invalid login credentials"?"E-mail ou senha incorretos.":error.message);
    setLoad(false);
  }

  async function forgot(){
    if(!email.trim()){setErr("Digite seu e-mail.");return;}
    setLoad(true);setErr("");
    const redirectTo=window.location.origin+import.meta.env.BASE_URL;
    const{error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo});
    if(error){setErr(error.message);setLoad(false);return;}
    setMode("forgot-sent");setLoad(false);
  }

  async function signup(){
    if(!shopName.trim()||!donoNome.trim()||!email.trim()||!pw){setErr("Preencha todos os campos.");return;}
    if(pw.length<6){setErr("A senha precisa ter pelo menos 6 caracteres.");return;}
    setLoad(true);setErr("");
    // guarda nome da barbearia/dono nos metadados do usuário: se o Supabase exigir
    // confirmação de e-mail, a organização só é criada depois, no primeiro login
    // (ver App > efeito de perfil), usando esses metadados.
    const{data,error}=await supabase.auth.signUp({email:email.trim(),password:pw,options:{data:{shop_name:shopName.trim(),dono_nome:donoNome.trim()}}});
    if(error){setErr(error.message);setLoad(false);return;}
    if(!data.session){
      // e-mail de confirmação exigido nas configurações do projeto
      setMode("check-email");setLoad(false);return;
    }
    onProvisioned&&onProvisioned();
    setLoad(false);
  }

  if(mode==="check-email")return <div style={{minHeight:"100vh",background:"var(--bg)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}><style>{CSS}</style><div style={{width:"100%",maxWidth:360}}>
    <div style={{textAlign:"center",marginBottom:24}}><LogoSVG height={60}/></div>
    <div className="card" style={{padding:24,textAlign:"center"}}>
      <div style={{fontSize:32,marginBottom:10}}>📧</div>
      <div style={{fontWeight:700,marginBottom:8}}>Confirme seu e-mail</div>
      <div style={{fontSize:13,color:"var(--ink-2)",marginBottom:16}}>Enviamos um link de confirmação para <b>{email}</b>. Depois de confirmar, volte aqui e faça login.</div>
      <button className="bg" style={{width:"100%"}} onClick={()=>setMode("login")}>Voltar para login</button>
    </div>
  </div></div>;

  if(mode==="forgot-sent")return <div style={{minHeight:"100vh",background:"var(--bg)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}><style>{CSS}</style><div style={{width:"100%",maxWidth:360}}>
    <div style={{textAlign:"center",marginBottom:24}}><LogoSVG height={60}/></div>
    <div className="card" style={{padding:24,textAlign:"center"}}>
      <div style={{fontSize:32,marginBottom:10}}>📬</div>
      <div style={{fontWeight:700,marginBottom:8}}>Link enviado!</div>
      <div style={{fontSize:13,color:"var(--ink-2)",marginBottom:16}}>Enviamos um link para redefinir sua senha para <b>{email}</b>. Clique nele para escolher uma nova senha.</div>
      <button className="bg" style={{width:"100%"}} onClick={()=>{setMode("login");setErr("");}}>Voltar para login</button>
    </div>
  </div></div>;

  if(mode==="forgot")return <div style={{minHeight:"100vh",background:"var(--bg)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}><style>{CSS}</style><div style={{width:"100%",maxWidth:360}}>
    <div style={{textAlign:"center",marginBottom:24}}><LogoSVG height={60}/></div>
    <form className="card" style={{padding:24}} onSubmit={e=>{e.preventDefault();forgot();}}>
      <div style={{fontWeight:700,marginBottom:4}}>Esqueceu sua senha?</div>
      <div style={{fontSize:12,color:"var(--ink-2)",marginBottom:16}}>Digite seu e-mail e enviamos um link para redefinir.</div>
      <div style={{marginBottom:16}}><span className="lbl">E-mail</span><input type="email" name="email" autoComplete="email" className="inp" value={email} onChange={e=>setEmail(e.target.value)}/></div>
      {err&&<div style={{padding:"7px 11px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:11,marginBottom:13,fontSize:12,color:"#dc2626"}}>{err}</div>}
      <button type="submit" className="btn" style={{width:"100%"}} disabled={load}>{load?"...":"Enviar link"}</button>
      <div style={{textAlign:"center",marginTop:14,fontSize:12,color:"var(--ink-3)"}}><span style={{color:"#3b5bfd",cursor:"pointer",fontWeight:600}} onClick={()=>{setMode("login");setErr("");}}>Voltar para login</span></div>
    </form>
  </div></div>;

  return <div style={{minHeight:"100vh",background:"var(--bg)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}><style>{CSS}</style><div style={{width:"100%",maxWidth:360}}>
    <div style={{textAlign:"center",marginBottom:24}}><LogoSVG height={60}/></div>
    {/* form real com autoComplete correto: assim o navegador oferece salvar a senha e preenche sozinho da próxima vez */}
    <form className="card" style={{padding:24}} autoComplete="on" onSubmit={e=>{e.preventDefault();mode==="signup"?signup():go();}}>
      {mode==="signup"&&<>
        <div style={{marginBottom:13}}><span className="lbl">Nome da barbearia</span><input className="inp" name="organization" autoComplete="organization" value={shopName} onChange={e=>setShopName(e.target.value)}/></div>
        <div style={{marginBottom:13}}><span className="lbl">Seu nome</span><input className="inp" name="name" autoComplete="name" value={donoNome} onChange={e=>setDonoNome(e.target.value)}/></div>
      </>}
      <div style={{marginBottom:13}}><span className="lbl">E-mail</span><input type="email" name="email" autoComplete="email" className="inp" value={email} onChange={e=>setEmail(e.target.value)}/></div>
      <div style={{marginBottom:8}}><span className="lbl">Senha</span><div style={{position:"relative"}}><input type={show?"text":"password"} name="password" autoComplete={mode==="signup"?"new-password":"current-password"} className="inp" value={pw} onChange={e=>setPw(e.target.value)} style={{paddingRight:36}}/><button type="button" onClick={()=>setShow(s=>!s)} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",color:"var(--ink-3)",cursor:"pointer"}}>{show?"🙈":"👁"}</button></div></div>
      {mode==="login"&&<div style={{textAlign:"right",marginBottom:8}}><span style={{fontSize:11,color:"#3b5bfd",cursor:"pointer"}} onClick={()=>{setMode("forgot");setErr("");}}>Esqueceu a senha?</span></div>}
      {err&&<div style={{padding:"7px 11px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:11,marginBottom:13,fontSize:12,color:"#dc2626"}}>{err}</div>}
      <button type="submit" className="btn" style={{width:"100%"}} disabled={load}>{load?"...":mode==="login"?"Entrar":"Criar minha barbearia"}</button>
      <div style={{textAlign:"center",marginTop:14,fontSize:12,color:"var(--ink-3)"}}>{mode==="login"?<>Ainda não tem conta? <span style={{color:"#3b5bfd",cursor:"pointer",fontWeight:600}} onClick={()=>{setMode("signup");setErr("");}}>Criar barbearia</span></>:<>Já tem conta? <span style={{color:"#3b5bfd",cursor:"pointer",fontWeight:600}} onClick={()=>{setMode("login");setErr("");}}>Entrar</span></>}</div>
    </form>
  </div></div>;
}

// ── DEFINIR NOVA SENHA (link de recuperação) ─────────────────────────────────
function ResetPassword(){
  const[pw,setPw]=useState("");const[pw2,setPw2]=useState("");const[err,setErr]=useState("");const[load,setLoad]=useState(false);const[done,setDone]=useState(false);
  async function go(){
    if(pw.length<6){setErr("A senha precisa ter pelo menos 6 caracteres.");return;}
    if(pw!==pw2){setErr("As senhas não coincidem.");return;}
    setLoad(true);setErr("");
    const{error}=await supabase.auth.updateUser({password:pw});
    if(error){setErr(error.message);setLoad(false);return;}
    setDone(true);setLoad(false);
  }
  return <div style={{minHeight:"100vh",background:"var(--bg)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}><style>{CSS}</style><div style={{width:"100%",maxWidth:360}}>
    <div style={{textAlign:"center",marginBottom:24}}><LogoSVG height={60}/></div>
    <form className="card" style={{padding:24}} onSubmit={e=>{e.preventDefault();go();}}>
      {done?<div style={{textAlign:"center"}}><div style={{fontSize:32,marginBottom:10}}>✅</div><div style={{fontWeight:700,marginBottom:8}}>Senha atualizada!</div><div style={{fontSize:13,color:"var(--ink-2)"}}>Já pode continuar usando o app normalmente.</div></div>:<>
        <div style={{fontWeight:700,marginBottom:4}}>Defina sua nova senha</div>
        <div style={{fontSize:12,color:"var(--ink-2)",marginBottom:16}}>Escolha uma senha nova para sua conta.</div>
        <div style={{marginBottom:13}}><span className="lbl">Nova senha</span><input type="password" name="new-password" autoComplete="new-password" className="inp" value={pw} onChange={e=>setPw(e.target.value)}/></div>
        <div style={{marginBottom:16}}><span className="lbl">Confirme a nova senha</span><input type="password" name="new-password-confirm" autoComplete="new-password" className="inp" value={pw2} onChange={e=>setPw2(e.target.value)}/></div>
        {err&&<div style={{padding:"7px 11px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:11,marginBottom:13,fontSize:12,color:"#dc2626"}}>{err}</div>}
        <button type="submit" className="btn" style={{width:"100%"}} disabled={load}>{load?"...":"Salvar nova senha"}</button>
      </>}
    </form>
  </div></div>;
}

// ── COMPLETAR CADASTRO (conta autenticada sem barbearia vinculada ainda) ────
function CompleteSignup({onDone,onLogout}){
  const[shopName,setShopName]=useState("");const[donoNome,setDonoNome]=useState("");const[err,setErr]=useState("");const[load,setLoad]=useState(false);
  async function go(){
    if(!shopName.trim()||!donoNome.trim()){setErr("Preencha os dois campos.");return;}
    setLoad(true);setErr("");
    const{error}=await supabase.rpc("create_my_organization",{org_name:shopName.trim(),dono_nome:donoNome.trim()});
    if(error){setErr(error.message);setLoad(false);return;}
    onDone&&onDone();
  }
  return <div style={{minHeight:"100vh",background:"var(--bg)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}><style>{CSS}</style><div style={{width:"100%",maxWidth:360}}>
    <div style={{textAlign:"center",marginBottom:24}}><LogoSVG height={60}/></div>
    <div className="card" style={{padding:24}}>
      <div style={{fontWeight:700,marginBottom:4}}>Falta pouco!</div>
      <div style={{fontSize:12,color:"var(--ink-2)",marginBottom:16}}>Seu e-mail já está confirmado. Só falta criar sua barbearia.</div>
      <div style={{marginBottom:13}}><span className="lbl">Nome da barbearia</span><input className="inp" value={shopName} onChange={e=>setShopName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&go()}/></div>
      <div style={{marginBottom:16}}><span className="lbl">Seu nome</span><input className="inp" value={donoNome} onChange={e=>setDonoNome(e.target.value)} onKeyDown={e=>e.key==="Enter"&&go()}/></div>
      {err&&<div style={{padding:"7px 11px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:11,marginBottom:13,fontSize:12,color:"#dc2626"}}>{err}</div>}
      <button className="btn" style={{width:"100%"}} onClick={go} disabled={load}>{load?"...":"Criar minha barbearia"}</button>
      <div style={{textAlign:"center",marginTop:14,fontSize:12,color:"var(--ink-3)"}}><span style={{color:"#3b5bfd",cursor:"pointer",fontWeight:600}} onClick={onLogout}>Sair</span></div>
    </div>
  </div></div>;
}

// ── ASSISTENTE DE PRIMEIRO ACESSO ────────────────────────────────────────────
function OnboardingWizard({orgNome,meta,txB,txBar,barbs,setBarbs,onSaveConfig,onFinish,onSkip}){
  const[step,setStep]=useState(0);
  const[metaTmp,setMetaTmp]=useState(String(meta));
  const[txTmp,setTxTmp]=useState(txB);
  const[novoNome,setNovoNome]=useState("");const[novaMeta,setNovaMeta]=useState("5000");
  const CORES=["#3b5bfd","#0284c7","#059669","#dc2626","#d97706","#db2777","#4f46e5"];
  function addBarb(){
    if(!novoNome.trim())return;
    const novoId=(barbs.reduce((max,b)=>Math.max(max,b.id),0))+1;
    const cor=CORES[barbs.length%CORES.length];
    setBarbs(bs=>[...bs,{id:novoId,nome:novoNome.trim(),cor,meta:parseFloat(novaMeta)||5000,metaAssin:0,metaAvulso:0,foto:"",cnpj:""}]);
    setNovoNome("");setNovaMeta("5000");
  }
  function removeBarb(id){setBarbs(bs=>bs.filter(b=>b.id!==id));}
  const steps=["Bem-vindo","Configurações","Equipe","Pronto"];
  return <div style={{minHeight:"100vh",background:"var(--bg)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}><style>{CSS}</style><div style={{width:"100%",maxWidth:460}}>
    <div style={{display:"flex",justifyContent:"center",gap:6,marginBottom:18}}>{steps.map((s,i)=><div key={i} style={{width:i===step?24:8,height:8,borderRadius:4,background:i<=step?"#3b5bfd":"var(--bd)",transition:"all .3s"}}/>)}</div>
    <div className="card" style={{padding:28}}>
      {step===0&&<div style={{textAlign:"center"}}>
        <div style={{fontSize:40,marginBottom:10}}>💈</div>
        <div style={{fontWeight:800,fontSize:19,marginBottom:8}}>Bem-vindo, {orgNome}!</div>
        <div style={{fontSize:13,color:"var(--ink-2)",lineHeight:1.6,marginBottom:20}}>Vamos configurar sua barbearia em 3 passos rápidos: metas e taxas, sua equipe, e pronto — já pode começar a lançar dados.</div>
        <button className="btn" style={{width:"100%"}} onClick={()=>setStep(1)}>Vamos começar</button>
        <div style={{marginTop:12,fontSize:12,color:"var(--ink-3)",cursor:"pointer"}} onClick={onSkip}>Pular e ir direto pro dashboard</div>
      </div>}
      {step===1&&<div>
        <div style={{fontWeight:700,fontSize:16,marginBottom:4}}>💰 Metas e taxas</div>
        <div style={{fontSize:12,color:"var(--ink-2)",marginBottom:18}}>Você pode ajustar isso a qualquer momento em Config.</div>
        <div style={{marginBottom:14}}><span className="lbl">Meta de faturamento mensal</span><input className="inp" type="number" value={metaTmp} onChange={e=>setMetaTmp(e.target.value)}/></div>
        <div style={{marginBottom:14}}><span className="lbl">% de comissão do barbeiro (o resto fica com a barbearia)</span><input className="inp" type="number" value={txTmp} onChange={e=>setTxTmp(+e.target.value||0)}/><div style={{fontSize:11,color:"var(--ink-3)",marginTop:4}}>Barbeiro fica com {txTmp}%, barbearia fica com {100-txTmp}%</div></div>
        <div style={{display:"flex",gap:10,marginTop:10}}><button className="bg" style={{flex:1}} onClick={()=>setStep(0)}>Voltar</button><button className="btn" style={{flex:2}} onClick={()=>{onSaveConfig(parseFloat(metaTmp)||10000,txTmp,100-txTmp);setStep(2);}}>Próximo</button></div>
      </div>}
      {step===2&&<div>
        <div style={{fontWeight:700,fontSize:16,marginBottom:4}}>👥 Sua equipe</div>
        <div style={{fontSize:12,color:"var(--ink-2)",marginBottom:14}}>Adicione seus barbeiros (dá pra adicionar mais depois em Config).</div>
        <div style={{display:"flex",gap:8,marginBottom:12}}>
          <input className="inp" style={{flex:2}} placeholder="Nome do barbeiro" value={novoNome} onChange={e=>setNovoNome(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addBarb()}/>
          <input className="inp" style={{flex:1}} type="number" placeholder="Meta" value={novaMeta} onChange={e=>setNovaMeta(e.target.value)}/>
          <button className="btn bsm" onClick={addBarb}>+</button>
        </div>
        {barbs.length===0?<div style={{color:"var(--ink-3)",fontSize:12,textAlign:"center",padding:"10px 0"}}>Nenhum barbeiro adicionado ainda.</div>:<div style={{marginBottom:10}}>{barbs.map(b=><div key={b.id} className="row"><div style={{width:10,height:10,borderRadius:"50%",background:b.cor,flexShrink:0}}/><span style={{flex:1,fontSize:13}}>{b.nome}</span><span style={{fontSize:11,color:"var(--ink-3)"}}>{R(b.meta)}</span><button className="bdel" onClick={()=>removeBarb(b.id)}>×</button></div>)}</div>}
        <div style={{display:"flex",gap:10,marginTop:14}}><button className="bg" style={{flex:1}} onClick={()=>setStep(1)}>Voltar</button><button className="btn" style={{flex:2}} onClick={()=>setStep(3)}>Próximo</button></div>
      </div>}
      {step===3&&<div style={{textAlign:"center"}}>
        <div style={{fontSize:40,marginBottom:10}}>🎉</div>
        <div style={{fontWeight:800,fontSize:19,marginBottom:8}}>Tudo pronto!</div>
        <div style={{fontSize:13,color:"var(--ink-2)",marginBottom:20}}>{barbs.length>0?`Sua equipe (${barbs.length} barbeiro${barbs.length>1?"s":""}) já está cadastrada. Você pode começar a lançar dados agora.`:"Você pode adicionar sua equipe a qualquer momento em Config → Barbeiros."}</div>
        <button className="btn" style={{width:"100%"}} onClick={onFinish}>Ir para o Dashboard</button>
      </div>}
    </div>
  </div></div>;
}

// ── RECIBO HTML ───────────────────────────────────────────────────────────────
function gerarRecibo(bS,barbs,mes,ano,tPote,txB,cnpjBarbearia,MESES,nomeEmpresa){
  const totalLiq=bS.cLiq;const totalVal=bS.tVale;
  const barbInfo=barbs.find(b=>b.id===bS.id)||{};
  const barbCnpj=barbInfo.cnpj||"";
  const diaFim=new Date(ano,mes+1,0);
  const diaFimStr=diaFim.toLocaleDateString("pt-BR",{day:"numeric",month:"long",year:"numeric"});
  const comSvc=(bS.fAv+bS.fEx)*(txB/100);
  const comAssin=bS.cPote;
  const comProd=bS.fPr;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Recibo ${bS.nome} - ${MESES[mes]} ${ano}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,sans-serif;padding:36px;color:#1a1a2e;max-width:700px;margin:0 auto;font-size:13px}
h1{font-size:17px;font-weight:700;text-align:center;margin-bottom:18px;letter-spacing:1px;text-transform:uppercase}
p{line-height:1.7;margin-bottom:14px;text-align:justify}
table{width:100%;border-collapse:collapse;margin:14px 0}
th{text-align:left;padding:8px 10px;font-size:11px;color:#555;border-bottom:2px solid #1a1a2e;background:#f5f5f5}
th:last-child{text-align:right}
td{padding:9px 10px;border-bottom:1px solid #eee;font-size:13px;vertical-align:middle}
td:last-child{text-align:right;font-weight:600}
.sec td{background:#f0f0f8;font-weight:700;font-size:11px;color:#555;letter-spacing:.5px;padding:5px 10px;text-align:left!important}
.sub td{background:#fafafe;font-weight:700;border-top:1px solid #ddd;color:#3b5bfd}
.tot td{font-weight:800;border-top:3px solid #1a1a2e;border-bottom:none;font-size:15px;color:#059669}
.tot td:last-child{color:#059669}
.neg{color:#dc2626!important}
.box{display:flex;justify-content:space-between;align-items:center;margin:14px 0;padding:14px 16px;border:2px solid #1a1a2e;border-radius:6px;font-size:17px;font-weight:800}
.sigs{display:flex;justify-content:space-between;margin-top:60px;gap:20px}
.sig-box{flex:1;text-align:center}
.sig-line{border-top:1px solid #333;padding-top:8px;font-weight:700;font-size:13px}
.sig-sub{font-size:11px;color:#555;margin-top:3px}
.hdr{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:22px;padding-bottom:14px;border-bottom:2px solid #1a1a2e}
.btn-print{display:block;margin:24px auto 0;background:#1a1a2e;color:#fff;border:none;padding:11px 32px;border-radius:6px;font-size:13px;cursor:pointer;font-weight:600}
@media print{.btn-print{display:none}}
</style></head><body>
  <div class="hdr">
  <div><div style="font-weight:900;font-size:22px">${nomeEmpresa||""}</div>
    <div style="font-size:11px;color:#888;margin-top:2px">CNPJ: ${cnpjBarbearia}</div></div>
  <div style="text-align:right">
    <div style="font-weight:700;font-size:13px">RECIBO DE COMISSÕES</div>
    <div style="font-size:11px;color:#888">${MESES[mes].toUpperCase()} / ${ano}</div>
    <div style="font-size:11px;color:#888">01/${String(mes+1).padStart(2,"0")}/${ano} — ${String(diaFim.getDate()).padStart(2,"0")}/${String(mes+1).padStart(2,"0")}/${ano}</div>
  </div>
</div>
<h1>Recibo de Pagamento de Comissões</h1>
<p>Declaro para os devidos fins o recebimento de honorário no valor líquido de <strong>${R(totalLiq)} (${extenso(totalLiq)})</strong>${totalVal>0?`, sendo já descontado o valor de <strong>${R(totalVal)} (${extenso(totalVal)})</strong> referente a vale adiantamento ou débito de comanda`:""},referente ao período de 01/${String(mes+1).padStart(2,"0")}/${ano} até ${String(diaFim.getDate()).padStart(2,"0")}/${String(mes+1).padStart(2,"0")}/${ano}, da empresa <strong>${nomeEmpresa||""}</strong>.</p>
<table>
  <thead><tr><th>Descrição</th><th style="text-align:right">Comissão</th></tr></thead>
  <tbody>
    <tr class="sec"><td colspan="2">SERVIÇOS AVULSOS E EXTRAS</td></tr>
    <tr><td>Serviços avulsos (${txB}%)</td><td>${R(bS.fAv*(txB/100))}</td></tr>
    <tr><td>Extras / Upsell (${txB}%)</td><td>${R(bS.fEx*(txB/100))}</td></tr>
    <tr class="sub"><td>Subtotal</td><td>${R(comSvc)}</td></tr>
    <tr class="sec"><td colspan="2">ASSINATURA (PACOTES)</td></tr>
    <tr><td>Participação no pote — ${bS.ftot}pts (${(bS.pct*100).toFixed(2)}%) · taxa ${txB}%</td><td>${R(comAssin)}</td></tr>
    <tr class="sub"><td>Subtotal</td><td>${R(comAssin)}</td></tr>
    <tr class="sec"><td colspan="2">PRODUTOS</td></tr>
    <tr><td>Comissão sobre vendas — ${bS.qProd} unid</td><td>${R(comProd)}</td></tr>
    <tr class="sub"><td>Subtotal</td><td>${R(comProd)}</td></tr>
    ${bS.bonTotal>0?`<tr class="sec"><td colspan="2">BONIFICAÇÕES</td></tr><tr><td>Bônus por metas atingidas</td><td>${R(bS.bonTotal)}</td></tr>`:""}
    ${totalVal>0?`<tr><td class="neg">Vales / Adiantamentos</td><td class="neg">- ${R(totalVal)}</td></tr>`:""}
    <tr class="tot"><td>TOTAL A RECEBER</td><td>${R(totalLiq)}</td></tr>
  </tbody>
</table>
<div class="box"><span>Total Líquido</span><span style="color:#059669">${R(totalLiq)}</span></div>
<div class="sigs">
  <div class="sig-box"><div style="margin-bottom:52px"></div><div class="sig-line">${nomeEmpresa||""}</div><div class="sig-sub">CNPJ: ${cnpjBarbearia}</div></div>
  <div style="flex:1;text-align:center;align-self:flex-end;font-size:11px;color:#888;padding-bottom:6px">${diaFimStr}</div>
  <div class="sig-box"><div style="margin-bottom:52px"></div><div class="sig-line">${bS.nome}</div><div class="sig-sub">Colaborador${barbCnpj?`<br>CNPJ: ${barbCnpj}`:""}</div></div>
</div>
<button class="btn-print" onclick="window.print()">🖨️ Imprimir / Salvar como PDF</button>
</body></html>`;
}

// ── SINCRONIZAÇÃO DE LANÇAMENTOS (linha por linha, não mais em bloco único) ────
// Em vez de reescrever o array inteiro no banco a cada mudança, calcula só o
// que foi adicionado/editado desde a última sincronização e envia apenas essa
// diferença. Evita reescrever anos de histórico numa alteração só.
// IMPORTANTE: isto NUNCA infere exclusão a partir do array ter "diminuído" —
// um item sumir daqui pode ser só porque esta aba está com uma foto antiga em
// memória (ex: outra aba/sessão adicionou algo que esta ainda não carregou).
// Exclusão só acontece de forma explícita, chamando excluirRemoto() no exato
// momento em que o usuário clica em excluir.
function useLancamentoSync(tipo,arr,orgId,ready,retryTick,flushRegistry,onSaved,onError){
  const lastRef=useRef(null);const wasReady=useRef(false);const timerRef=useRef(null);const runRef=useRef(null);
  runRef.current=async()=>{
    const prev=lastRef.current||[];
    const prevMap=new Map(prev.map(x=>[x.id,x]));
    const toUpsert=[];
    arr.forEach(item=>{const old=prevMap.get(item.id);if(!old||JSON.stringify(old)!==JSON.stringify(item))toUpsert.push(item);});
    if(!toUpsert.length){lastRef.current=arr;return;}
    // Importar planilha gera centenas de lançamentos de uma vez. Mandar tudo numa
    // requisição só estoura o tempo limite do banco (o lançamento manual, de 1 linha,
    // passava — por isso só a importação falhava). Enviamos em lotes.
    const LOTE=200;const gravados=new Set();
    try{
      for(let i=0;i<toUpsert.length;i+=LOTE){
        const fatia=toUpsert.slice(i,i+LOTE);
        const rows=fatia.map(item=>({org_id:orgId,tipo,app_id:String(item.id),dt:item.dt||null,payload:item,atualizado_em:new Date().toISOString()}));
        const{error}=await supabase.from("org_lancamentos").upsert(rows,{onConflict:"org_id,tipo,app_id"});
        if(error)throw error;
        fatia.forEach(x=>gravados.add(x.id));
      }
      lastRef.current=arr;
      onSaved();
    }catch(err){
      // Guarda o que já foi gravado para a próxima tentativa não repetir tudo.
      if(gravados.size){
        const map=new Map(prev.map(x=>[x.id,x]));
        arr.forEach(x=>{if(gravados.has(x.id))map.set(x.id,x);});
        lastRef.current=[...map.values()];
      }
      onError(err.message||err.code||"Erro desconhecido ao salvar");
    }
  };
  useEffect(()=>{
    if(!flushRegistry)return;
    const fn=()=>{if(timerRef.current){clearTimeout(timerRef.current);timerRef.current=null;runRef.current();}};
    flushRegistry.current.add(fn);
    return()=>flushRegistry.current.delete(fn);
  },[flushRegistry]);
  useEffect(()=>{
    if(!ready||!orgId){wasReady.current=false;lastRef.current=null;return;}
    if(!wasReady.current){wasReady.current=true;lastRef.current=arr;return;}
    if(lastRef.current===arr)return;
    if(timerRef.current)clearTimeout(timerRef.current);
    timerRef.current=setTimeout(()=>{timerRef.current=null;runRef.current();},900);
  },[arr,ready,orgId,retryTick]);
}

// ── APP PRINCIPAL ─────────────────────────────────────────────────────────────
export default function App(){
  const now=new Date();
  const[session,setSession]=useState(null);const[profile,setProfile]=useState(null);const[orgNome,setOrgNome]=useState("");const[orgLogoUrl,setOrgLogoUrl]=useState(null);const[loadAuth,setLoadAuth]=useState(true);
  const[profileTick,setProfileTick]=useState(0);const[passwordRecovery,setPasswordRecovery]=useState(false);
  const[tema,setTema]=useState(()=>{try{return localStorage.getItem("iconic-tema")||"dark";}catch{return"dark";}});
  useEffect(()=>{document.documentElement.setAttribute("data-theme",tema);try{localStorage.setItem("iconic-tema",tema);}catch{}},[tema]);
  useEffect(()=>{
    supabase.auth.getSession().then(({data})=>setSession(data.session));
    const{data:sub}=supabase.auth.onAuthStateChange((event,sess)=>{if(event==="PASSWORD_RECOVERY")setPasswordRecovery(true);setSession(sess);});
    return()=>sub.subscription.unsubscribe();
  },[]);
  useEffect(()=>{(async()=>{
    if(!session){setProfile(null);setLoadAuth(false);return;}
    setLoadAuth(true);
    let{data:prof}=await supabase.from("profiles").select("*").eq("id",session.user.id).single();
    if(!prof){
      // sem perfil ainda: se o cadastro guardou nome da barbearia nos metadados
      // (fluxo com confirmação de e-mail), provisiona a organização agora.
      const meta=session.user.user_metadata;
      if(meta?.shop_name){
        const{error:rpcErr}=await supabase.rpc("create_my_organization",{org_name:meta.shop_name,dono_nome:meta.dono_nome||""});
        if(!rpcErr){
          const retry=await supabase.from("profiles").select("*").eq("id",session.user.id).single();
          prof=retry.data;
        }
      }
    }
    if(prof){
      setProfile(prof);
      const{data:org}=await supabase.from("organizations").select("nome,logo_url").eq("id",prof.org_id).single();
      if(org){setOrgNome(org.nome);setOrgLogoUrl(org.logo_url||null);}
    }
    setLoadAuth(false);
  })();},[session?.user?.id,profileTick]);
  const user=profile?{id:profile.id,nome:profile.nome,role:profile.role,bId:profile.barbeiro_id?+profile.barbeiro_id:null}:null;
  const logout=async()=>{await supabase.auth.signOut();};
  const isDono=user?.role==="dono";const isBarb=user?.role==="barb";
  const orgId=profile?.org_id||null;

  const[barbs,setBarbs]=useState([]);
  const[svcs,setSvcs]=useState([]);const[avul,setAvul]=useState([]);
  const[ext,setExt]=useState([]);const[extAv,setExtAv]=useState([]);
  const[prod,setProd]=useState([]);const[pote,setPote]=useState([]);const[lote,setLote]=useState([]);
  const[assinD,setAssinD]=useState({ativas:0,novas:0,canceladas:0});
  const[assinV,setAssinV]=useState([]);const[vales,setVales]=useState([]);
  const[meta,setMeta]=useState(35000);const[metaI,setMetaI]=useState("35000");
  const[metaCat,setMetaCat]=useState({assin:0,avulso:0,extras:0,prod:0});
  const[metaCatI,setMetaCatI]=useState({assin:"0",avulso:"0",extras:"0",prod:"0"});
  useEffect(()=>{setMetaCatI({assin:String(metaCat.assin||0),avulso:String(metaCat.avulso||0),extras:String(metaCat.extras||0),prod:String(metaCat.prod||0)});},[metaCat]);
  const[mes,setMes]=useState(now.getMonth());const[ano,setAno]=useState(now.getFullYear());
  const[prodLst,setProdLst]=useState([]);
  const[estoque,setEstoque]=useState({});const[niveis,setNiveis]=useState([]);
  const[metasBon,setMetasBon]=useState([]);
  const[txB,setTxB]=useState(45);const[txBar,setTxBar]=useState(55);
  const[cnpj,setCnpj]=useState("");
  const[clt,setClt]=useState([]);const[fClt,setFClt]=useState({nome:"",salario:0,dia:5});
  const[custos,setCustos]=useState([]);const[fCusto,setFCusto]=useState({desc:"",categoria:"",tipo:"fixo",direcao:"saida",valor:0,dia:5});
  const[saldoAtual,setSaldoAtual]=useState(0);
  const[diaPagAssin,setDiaPagAssin]=useState(15);const[diaPagAvulso,setDiaPagAvulso]=useState(30);
  const[comisExcl,setComisExcl]=useState([]);
  const[profitAba,setProfitAba]=useState("itens");const[profitCatSel,setProfitCatSel]=useState(null);
  const[profitPrem,setProfitPrem]=useState({cartao:3.5,taxaFixa:0.2,imposto:5,gerente:0});
  const[profitItens,setProfitItens]=useState({});
  const[ss,setSs]=useState("idle");const[sv,setSv]=useState(null);const[loaded,setLoaded]=useState(false);
  const[onboardingSkipped,setOnboardingSkipped]=useState(false);
  const stRef=useRef(null);
  const[editModal,setEditModal]=useState(null);const[barbSel,setBarbSel]=useState(1);
  const[aba,setAba]=useState("dash");
  const[pdfFile,setPdfFile]=useState(null);const[pdfParsed,setPdfParsed]=useState(null);const[pdfEdit,setPdfEdit]=useState(null);
  const[pdfLoading,setPdfLoading]=useState(false);const[pdfProgress,setPdfProgress]=useState(0);
  const[pdfApplied,setPdfApplied]=useState(false);const[pdfErr,setPdfErr]=useState("");
  const[editQtdOpen,setEditQtdOpen]=useState(false);const[lastImportIds,setLastImportIds]=useState(null);
  const[clientesInativos,setClientesInativos]=useState([]);
  const[inatFile,setInatFile]=useState(null);const[inatLoading,setInatLoading]=useState(false);const[inatProgress,setInatProgress]=useState(0);const[inatErr,setInatErr]=useState("");const[inatParsed,setInatParsed]=useState(null);
  const[inatBusca,setInatBusca]=useState("");const[inatLimite,setInatLimite]=useState(60);
  const[inatMsg,setInatMsg]=useState("Oi {nome}! Faz tempo que a gente não te vê por aqui 💈 Que tal agendar um horário essa semana? Temos vários horários livres te esperando!");
  const[importHistory,setImportHistory]=useState([]);
  const[melhoresDiasOpen,setMelhoresDiasOpen]=useState(false);
  const[editCom,setEditCom]=useState(false);
  useEffect(()=>{setEditCom(false);},[barbSel]);
  const[meusMelhoresDiasOpen,setMeusMelhoresDiasOpen]=useState(false);
  const[fa,setFa]=useState({bId:1,svc:"Corte",val:40,dt:hj(),obs:"",qt:1,nota:5});
  const[flt,setFlt]=useState({bId:1,vb:"",dt:hj(),obs:""});
  const[ff,setFf]=useState({bId:1,svc:"Club Premium - Cabelo (Ilimitado)",dt:hj(),qt:1});
  const[fe,setFe]=useState({bId:1,svc:"Sobrancelha",val:"",dt:hj(),assi:false,qt:1});
  const[fp,setFp]=useState({bId:1,prod:"",val:0,qt:1,dt:hj()});
  const[fpo,setFpo]=useState({val:"",dt:hj(),obs:"",qt:1});
  const[fv,setFv]=useState({bId:1,val:"",dt:hj(),obs:""});
  const[fav2,setFav2]=useState({bId:1,qt:1,dt:hj()});
  const[notifs,setNotifs]=useState([]);const notifRef=useRef([]);
  const[editNm,setEditNm]=useState(false);const[nmsT,setNmsT]=useState([]);const[metT,setMetT]=useState([]);
  const[editTx,setEditTx]=useState(false);const[txTmp,setTxTmp]=useState({b:45,r:55});
  const[editNv,setEditNv]=useState(false);const[nvTmp,setNvTmp]=useState([]);
  const[tvMode,setTvMode]=useState(false);
  const[desafioEdit,setDesafioEdit]=useState(false);
  const[desafio,setDesafio]=useState({servico:"sobrancelhas",qt:10,pontos:50});
  const[desafioTmp,setDesafioTmp]=useState({servico:"sobrancelhas",qt:10,pontos:50});
  const[desafioPessoal,setDesafioPessoal]=useState({});const[desafioPesEdit,setDesafioPesEdit]=useState(false);const[desafioPesTmp,setDesafioPesTmp]=useState({servico:"",qt:5,pontos:20});
  const[coaching,setCoaching]=useState([]);const[coachTxt,setCoachTxt]=useState("");const[coachDt,setCoachDt]=useState(hj());
  const[metaHist,setMetaHist]=useState([]);
  const[horasTrab,setHorasTrab]=useState({});
  const[auditLog,setAuditLog]=useState([]);
  const[simExtra,setSimExtra]=useState(0);const[simProd,setSimProd]=useState(0);const[perfDia,setPerfDia]=useState("");
  // Relatório abre num guia; Extras, Comissões e Profit vivem dentro dele.
  const[relSub,setRelSub]=useState("");const relVer=k=>aba===k||(aba==="rel"&&relSub===k);
  useEffect(()=>{if(aba==="rel")setRelSub("");},[aba]);
  const[brutosDt,setBrutosDt]=useState("");
  function addCusto(){
    if(!fCusto.desc||!fCusto.valor)return;
    setCustos(l=>[...l,{id:uid(),...fCusto,categoria:fCusto.categoria||fCusto.desc}]);
    setFCusto(f=>({desc:"",categoria:"",tipo:f.tipo,direcao:f.direcao,valor:0,dia:5}));
  }
  const[instaMeta,setInstaMeta]=useState({storiesQt:20,storiesBon:50,reelsQt:10,reelsBon:50});
  const[instaMetaTmp,setInstaMetaTmp]=useState({storiesQt:20,storiesBon:50,reelsQt:10,reelsBon:50});
  const[instaEditMeta,setInstaEditMeta]=useState(false);
  const[instaLancamentos,setInstaLancamentos]=useState([]);
  const[instaForm,setInstaForm]=useState({bId:1,tipo:"story",qt:1,dt:hj()});
  const[histDe,setHistDe]=useState({m:(mes-5+12)%12,a:mes-5<0?ano-1:ano});
  const[histAte,setHistAte]=useState({m:mes,a:ano});
  const[filtDe,setFiltDe]=useState(ano+"-"+String(mes+1).padStart(2,"0")+"-01");
  const[filtAte,setFiltAte]=useState(hj());
  const[barbFiltDe,setBarbFiltDe]=useState(ano+"-"+String(mes+1).padStart(2,"0")+"-01");
  const[barbFiltAte,setBarbFiltAte]=useState(hj());
  // Reunião: dois períodos livres (calendário) pra comparar — semana, mês ou
  // qualquer intervalo. Padrão: últimos 7 dias vs os 7 dias anteriores.
  const[reunDe1,setReunDe1]=useState(addDias(hj(),-6));
  const[reunAte1,setReunAte1]=useState(hj());
  const[reunDe2,setReunDe2]=useState(addDias(hj(),-13));
  const[reunAte2,setReunAte2]=useState(addDias(hj(),-7));
  // Aba Barbeiro: comparativo de comissão entre dois períodos (dia, semana ou
  // livre) do mesmo barbeiro selecionado, vs. mês(es) anterior(es).
  const[barbCompDe1,setBarbCompDe1]=useState(addDias(hj(),-6));
  const[barbCompAte1,setBarbCompAte1]=useState(hj());
  const[barbCompDe2,setBarbCompDe2]=useState(addDias(hj(),-13));
  const[barbCompAte2,setBarbCompAte2]=useState(addDias(hj(),-7));

  function exportarBackup(){
    const dados={barbs,svcs,avul,ext,extAv,prod,pote,lote,assinD,assinV,vales,meta,metaCat,prodLst,estoque,niveis,metasBon,txB,txBar,cnpj,coaching,metaHist,horasTrab,auditLog,instaMeta,instaLancamentos,desafioPessoal,clt,custos,saldoAtual,diaPagAssin,diaPagAvulso,comisExcl,importHistory,profitPrem,profitItens,clientesInativos,_backup:new Date().toISOString()};
    const blob=new Blob([JSON.stringify(dados,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");
    a.href=url;a.download="backup-"+hj()+".json";
    document.body.appendChild(a);a.click();setTimeout(()=>{document.body.removeChild(a);URL.revokeObjectURL(url);},1000);
    addNotif("💾","Backup salvo!");
  }
  function importarBackup(e){
    const file=e.target.files[0];if(!file)return;
    if(!window.confirm("Restaurar este backup vai SUBSTITUIR os dados atuais pelo conteúdo do arquivo \""+file.name+"\". Tudo que não estiver no arquivo será apagado. Confirma?")){e.target.value="";return;}
    const reader=new FileReader();
    reader.onload=ev=>{try{
      const d=JSON.parse(ev.target.result);
      // Restaurar backup substitui de verdade (como sempre foi) — por isso apaga
      // explicitamente, no banco, o que não estiver no arquivo restaurado.
      const delDiff=(curr,novo)=>{const keep=new Set((novo||[]).map(x=>x.id));return(curr||[]).filter(x=>!keep.has(x.id)).map(x=>x.id);};
      if(d.barbs)setBarbs(d.barbs);
      if(d.svcs){excluirRemoto("svcs",delDiff(svcs,d.svcs));setSvcs(d.svcs);}
      if(d.avul){excluirRemoto("avul",delDiff(avul,d.avul));setAvul(d.avul);}
      if(d.ext){excluirRemoto("ext",delDiff(ext,d.ext));setExt(d.ext);}
      if(d.extAv){excluirRemoto("extAv",delDiff(extAv,d.extAv));setExtAv(d.extAv);}
      if(d.prod){excluirRemoto("prod",delDiff(prod,d.prod));setProd(d.prod);}
      if(d.pote){excluirRemoto("pote",delDiff(pote,d.pote));setPote(d.pote);}
      if(d.lote){excluirRemoto("lote",delDiff(lote,d.lote));setLote(d.lote);}
      if(d.assinD)setAssinD(d.assinD);
      if(d.assinV){excluirRemoto("assinV",delDiff(assinV,d.assinV));setAssinV(d.assinV);}
      if(d.vales){excluirRemoto("vales",delDiff(vales,d.vales));setVales(d.vales);}
      if(d.meta){setMeta(d.meta);setMetaI(String(d.meta));}
      if(d.metaCat)setMetaCat(mc=>({...mc,...d.metaCat}));
      if(d.clientesInativos)setClientesInativos(d.clientesInativos);
      if(d.prodLst)setProdLst(d.prodLst);if(d.estoque)setEstoque(d.estoque);
      if(d.niveis)setNiveis(d.niveis);if(d.metasBon)setMetasBon(d.metasBon);
      if(d.txB!=null)setTxB(d.txB);if(d.txBar!=null)setTxBar(d.txBar);if(d.cnpj)setCnpj(d.cnpj);
      if(d.coaching){excluirRemoto("coaching",delDiff(coaching,d.coaching));setCoaching(d.coaching);}
      if(d.metaHist)setMetaHist(d.metaHist);if(d.horasTrab)setHorasTrab(d.horasTrab);if(d.auditLog)setAuditLog(d.auditLog);
      if(d.instaMeta)setInstaMeta(d.instaMeta);
      if(d.instaLancamentos){excluirRemoto("instaLancamentos",delDiff(instaLancamentos,d.instaLancamentos));setInstaLancamentos(d.instaLancamentos);}
      if(d.desafioPessoal)setDesafioPessoal(d.desafioPessoal);
      if(d.clt)setClt(d.clt);if(d.custos)setCustos(d.custos);if(d.saldoAtual!=null)setSaldoAtual(d.saldoAtual);
      if(d.diaPagAssin!=null)setDiaPagAssin(d.diaPagAssin);if(d.diaPagAvulso!=null)setDiaPagAvulso(d.diaPagAvulso);
      if(d.comisExcl)setComisExcl(d.comisExcl);if(d.importHistory)setImportHistory(d.importHistory);
      if(d.profitPrem)setProfitPrem(d.profitPrem);if(d.profitItens)setProfitItens(d.profitItens);
      addNotif("✅","Backup restaurado com sucesso!");
    }catch(err){alert("Arquivo inválido!");}};
    reader.readAsText(file);e.target.value="";
  }

  const addNotif=useCallback((icon,msg)=>{const n={id:uid(),icon,msg};notifRef.current=[...notifRef.current.slice(-4),n];setNotifs([...notifRef.current]);setTimeout(()=>{notifRef.current=notifRef.current.filter(x=>x.id!==n.id);setNotifs([...notifRef.current]);},4000);setAuditLog(a=>[{id:n.id,icon,msg,dt:new Date().toLocaleString("pt-BR")},...a].slice(0,200));},[]);
  const findBarb=useCallback(n=>findBarbByName(n,barbs),[barbs]);

  const ABAS_DONO=[["dash","Dashboard"],["pump","PUMP"],["barb","Barbeiro"],["lanc","Lançamento"],["gal","Galaxy Pay"],["taxas","Taxas"],["assi","Assinatura"],["rel","Relatório"],["fech","Fechamento"],["custos","Custos"],["intel","Inteligência"],["recup","Recuperação"],["pdf","Importar Excel"],["cfg","⚙️ Config"]];
  const ABAS_BARB=[["meu","Meu Desempenho"],["perf","🎯 Performance"],["pump","PUMP"],["intel","Inteligência"]];
  // Menu lateral do dono agrupado em categorias (estilo Farol) — reduz 13 itens soltos a poucas linhas.
  const GRUPOS_DONO=[
    {k:"dash"},{k:"rel"},{k:"intel"},{k:"recup"},
    {nome:"Equipe",itens:["barb","pump","lanc"]},
    {nome:"Financeiro",itens:["gal","taxas","assi","custos","fech"]},
    {nome:"Ferramentas",itens:["pdf","cfg"]},
  ];
  useEffect(()=>{setAba(isDono?"dash":"meu");},[isDono]);
  const abas=isDono?ABAS_DONO:ABAS_BARB;
  const[navAberto,setNavAberto]=useState({});
  useEffect(()=>{const grp=GRUPOS_DONO.find(g=>g.itens&&g.itens.includes(aba));if(grp)setNavAberto(n=>n[grp.nome]?n:{...n,[grp.nome]:true});},[aba]);
  const aIcon=k=>({dash:ICO.dash,barb:ICO.barb,lanc:ICO.lanc,gal:ICO.gal,taxas:ICO.fech,assi:ICO.assi,extv:ICO.ext,rel:ICO.rel,fech:ICO.fech,comis:ICO.comis,custos:ICO.custos,profit:ICO.profit,gest:ICO.gest,equi:ICO.equi,equiv:ICO.equi,game:ICO.game,intel:ICO.intel,pdf:ICO.pdf,cfg:ICO.cfg,meu:ICO.meu,estoque:ICO.estoque,pump:ICO.pump,perf:ICO.pump,recup:ICO.recup}[k]||ICO.dash);
  const aTit=k=>({dash:"Dashboard",barb:"Barbeiro",lanc:"Lançamento",gal:"Galaxy Pay",taxas:"💳 Taxas Cel Cash",assi:"Assinatura",extv:"Extras",rel:"Relatório",fech:"Fechamento",comis:"💰 Comissões",custos:"📉 Custos",profit:"📈 Profit",gest:"Gestão",equi:"Equipe",equiv:"Equipe",game:"Gamificação",intel:"Inteligência",pdf:"Importar Excel",cfg:"⚙️ Config",meu:"Meu Desempenho",estoque:"Estoque",pump:"PUMP",perf:"🎯 Centro de Performance",recup:"🔁 Recuperação de clientes"}[k]||k);

  // ── CARREGAR DADOS (Supabase) ────────────────────────────────────────────
  const[loadError,setLoadError]=useState(null);const[loadTick,setLoadTick]=useState(0);
  useEffect(()=>{(async()=>{
    if(!orgId)return;
    setLoadError(null);
    // A API do Supabase corta a resposta em 1000 linhas por requisição, então
    // buscamos em blocos até acabar. Sem isso, quem tem muitos lançamentos
    // carregava só uma fatia arbitrária deles (e os totais vinham errados).
    // A ordenação é por id porque criado_em empata em massa (migração/importação
    // gravam tudo no mesmo instante) e empate torna a paginação instável.
    // Velocidade: conta as linhas e baixa todos os blocos (e o org_data) ao mesmo
    // tempo, em vez de um bloco depois do outro (~15 viagens em fila = 6–8 s).
    const PAG=1000;let lancRows=[];let lancErr=null;
    // Barbeiro não lê o org_data inteiro (salários, custos, saldo — ver schema_v7):
    // recebe só o que as telas dele usam. Sem a função no banco, cai no jeito antigo.
    const orgDataP=isDono?supabase.from("org_data").select("data").eq("org_id",orgId).single():
      supabase.rpc("org_data_barbeiro").then(r=>r.error?supabase.from("org_data").select("data").eq("org_id",orgId).single():{data:{data:r.data},error:null});
    const{count,error:errCount}=await supabase.from("org_lancamentos").select("id",{count:"exact",head:true}).eq("org_id",orgId);
    if(errCount)lancErr=errCount;
    else{
      // +1 bloco de folga: lançamentos gravados entre a contagem e a busca não ficam de fora.
      const blocos=Math.max(1,Math.ceil((count||0)/PAG)+1);
      const partes=await Promise.all(Array.from({length:blocos},(_,i)=>supabase.from("org_lancamentos").select("tipo,payload").eq("org_id",orgId).order("id",{ascending:true}).range(i*PAG,i*PAG+PAG-1)));
      for(const p of partes){if(p.error){lancErr=p.error;break;}lancRows=lancRows.concat(p.data||[]);}
    }
    const{data:row,error}=await orgDataP;
    // Se a busca falhar, NÃO marcamos como carregado — isso evita que o
    // salvamento automático grave dados vazios por cima dos dados reais.
    if(error){setLoadError(error.message);return;}
    if(lancErr){setLoadError(lancErr.message);return;}
    const d=row?.data;
    if(d){
      if(d.barbs)setBarbs(d.barbs);
      if(d.assinD)setAssinD(d.assinD);
      if(d.meta){setMeta(d.meta);setMetaI(String(d.meta));}
      if(d.metaCat)setMetaCat(mc=>({...mc,...d.metaCat}));
      if(d.clientesInativos)setClientesInativos(d.clientesInativos);
      if(d.prodLst)setProdLst(d.prodLst);if(d.estoque)setEstoque(d.estoque);
      if(d.niveis)setNiveis(d.niveis);if(d.metasBon)setMetasBon(d.metasBon);
      if(d.txB!=null)setTxB(d.txB);if(d.txBar!=null)setTxBar(d.txBar);if(d.cnpj)setCnpj(d.cnpj);
      if(d.metaHist)setMetaHist(d.metaHist);if(d.horasTrab)setHorasTrab(d.horasTrab);if(d.auditLog)setAuditLog(d.auditLog);
      if(d.instaMeta)setInstaMeta(d.instaMeta);if(d.desafioPessoal)setDesafioPessoal(d.desafioPessoal);
      if(d.desafio)setDesafio(d.desafio);
      if(d.clt)setClt(d.clt);if(d.custos)setCustos(d.custos);if(d.saldoAtual!=null)setSaldoAtual(d.saldoAtual);
      if(d.diaPagAssin!=null)setDiaPagAssin(d.diaPagAssin);if(d.diaPagAvulso!=null)setDiaPagAvulso(d.diaPagAvulso);
      if(d.comisExcl)setComisExcl(d.comisExcl);if(d.importHistory)setImportHistory(d.importHistory);
      if(d.profitPrem)setProfitPrem(d.profitPrem);if(d.profitItens)setProfitItens(d.profitItens);
      setSv(d._at||null);
    }
    const grupos={svcs:[],avul:[],ext:[],extAv:[],prod:[],pote:[],lote:[],assinV:[],vales:[],coaching:[],instaLancamentos:[]};
    (lancRows||[]).forEach(r=>{if(grupos[r.tipo])grupos[r.tipo].push(r.payload);});
    setSvcs(grupos.svcs);setAvul(grupos.avul);setExt(grupos.ext);setExtAv(grupos.extAv);
    setProd(grupos.prod);setPote(grupos.pote);setLote(grupos.lote);setAssinV(grupos.assinV);
    setVales(grupos.vales);setCoaching(grupos.coaching);setInstaLancamentos(grupos.instaLancamentos);
    setLoaded(true);
  })();},[orgId,loadTick]);

  // Voltou para o app depois de 1+ min fora: recarrega do servidor, para um
  // celular com dados velhos não salvar por cima do que o robô ou outro aparelho
  // gravou. Se houver alteração ainda sendo salva, espera.
  useEffect(()=>{
    let saiuEm=0;
    const onVis=()=>{
      if(document.visibilityState==="hidden"){saiuEm=Date.now();return;}
      if(saiuEm&&Date.now()-saiuEm>60_000&&!stRef.current)setLoadTick(t=>t+1);
    };
    document.addEventListener("visibilitychange",onVis);
    return()=>document.removeEventListener("visibilitychange",onVis);
  },[]);

  // ── AUTO-SAVE (Supabase) ─────────────────────────────────────────────────
  // Nunca salva se o carregamento inicial não foi confirmado (evita sobrescrever dados reais com estado vazio).
  const[saveErrMsg,setSaveErrMsg]=useState("");const[saveRetryTick,setSaveRetryTick]=useState(0);
  const salvarRef=useRef(null);
  salvarRef.current=async()=>{
    if(!loaded||!isDono||!orgId||loadError)return;
    // Os arrays de lançamentos (svcs/avul/ext/extAv/prod/pote/lote/assinV/vales/coaching/instaLancamentos)
    // NÃO entram mais aqui — cada um sincroniza linha a linha via useLancamentoSync, para não reescrever
    // o histórico inteiro a cada mudança (era isso que estourava o tempo limite do banco).
    const payload={barbs,assinD,meta,metaCat,prodLst,estoque,niveis,metasBon,txB,txBar,cnpj,metaHist,horasTrab,auditLog,instaMeta,desafioPessoal,desafio,clt,custos,saldoAtual,diaPagAssin,diaPagAvulso,comisExcl,importHistory,profitPrem,profitItens,clientesInativos,_at:new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})};
    const{error}=await supabase.from("org_data").update({data:payload,atualizado_em:new Date().toISOString()}).eq("org_id",orgId);
    if(error){setSs("err");setSaveErrMsg(error.message||error.code||"Erro desconhecido ao salvar");}else{setSv(payload._at);setSaveErrMsg("");setSs("saved");setTimeout(()=>setSs("idle"),2500);}
  };
  useEffect(()=>{if(!loaded||!isDono||!orgId||loadError)return;if(stRef.current)clearTimeout(stRef.current);setSs("saving");stRef.current=setTimeout(()=>{stRef.current=null;salvarRef.current();},1200);},[barbs,assinD,meta,metaCat,prodLst,estoque,niveis,metasBon,txB,txBar,cnpj,metaHist,horasTrab,auditLog,instaMeta,desafioPessoal,desafio,clt,custos,saldoAtual,diaPagAssin,diaPagAvulso,comisExcl,importHistory,profitPrem,profitItens,clientesInativos,loaded,isDono,orgId,loadError,saveRetryTick]);
  // Sincroniza cada tipo de lançamento linha a linha (só a diferença desde a última vez, nunca o histórico inteiro).
  const lancFlushRegistry=useRef(new Set());
  const lancReady=loaded&&isDono&&!!orgId&&!loadError;
  // Uma falha não pode ser apagada da tela por outro tipo de lançamento que salvou
  // logo depois — senão o erro some antes do usuário ver.
  const lancErrRef=useRef(false);
  const notifyLancSaved=useCallback(()=>{if(lancErrRef.current)return;setSv(new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}));setSaveErrMsg("");setSs("saved");setTimeout(()=>setSs("idle"),2500);},[]);
  const notifyLancErr=useCallback(msg=>{lancErrRef.current=true;setSs("err");setSaveErrMsg(msg);},[]);
  useLancamentoSync("svcs",svcs,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("avul",avul,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("ext",ext,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("extAv",extAv,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("prod",prod,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("pote",pote,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("lote",lote,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("assinV",assinV,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("vales",vales,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("coaching",coaching,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  useLancamentoSync("instaLancamentos",instaLancamentos,orgId,lancReady,saveRetryTick,lancFlushRegistry,notifyLancSaved,notifyLancErr);
  // Salva na hora ao trocar de aba/minimizar, em vez de esperar o debounce (evita perder o ultimo lancamento).
  useEffect(()=>{
    const flush=()=>{if(stRef.current){clearTimeout(stRef.current);stRef.current=null;salvarRef.current();}lancFlushRegistry.current.forEach(fn=>fn());};
    const onVis=()=>{if(document.visibilityState==="hidden")flush();};
    document.addEventListener("visibilitychange",onVis);
    window.addEventListener("pagehide",flush);
    return()=>{document.removeEventListener("visibilitychange",onVis);window.removeEventListener("pagehide",flush);};
  },[]);

  // ── CÁLCULOS ────────────────────────────────────────────────────────────────
  const dim=new Date(ano,mes+1,0).getDate();
  const dAt=now.getMonth()===mes&&now.getFullYear()===ano?now.getDate():dim;
  const hjS=hj();
  const noM=d=>{try{const dt=new Date(d+"T12:00:00");return dt.getMonth()===mes&&dt.getFullYear()===ano;}catch(e){return false;}};
  const noMes=(d,m2,a2)=>{try{const dt=new Date(d+"T12:00:00");return dt.getMonth()===m2&&dt.getFullYear()===a2;}catch(e){return false;}};
  const mA2=mes===0?11:mes-1;const aA2=mes===0?ano-1:ano;const noMA=d=>noMes(d,mA2,aA2);
  const sM=svcs.filter(s=>noM(s.dt));const aM=avul.filter(s=>noM(s.dt));const lM=lote.filter(l=>noM(l.dt));
  const eM=ext.filter(e=>noM(e.dt));const eAM=extAv.filter(e=>noM(e.dt));const pM=prod.filter(p=>noM(p.dt));
  const poM=pote.filter(e=>noM(e.dt));const avVM=assinV.filter(v=>noM(v.dt));
  const aMA=avul.filter(s=>noMA(s.dt));const eMA=[...ext,...extAv].filter(e=>noMA(e.dt));
  const pMA=prod.filter(p=>noMA(p.dt));const poMA=pote.filter(e=>noMA(e.dt));const lMA=lote.filter(l=>noMA(l.dt));
  const tPoteA=poMA.reduce((a,e)=>a+e.val,0);
  const tPote=poM.reduce((a,e)=>a+e.val,0);
  const tSvcU=aM.reduce((a,s)=>a+s.val*s.qt,0)+lM.reduce((a,l)=>a+l.vb,0);
  const tExt=[...eM,...eAM].reduce((a,e)=>a+e.val,0);
  const tProdBruto=pM.reduce((a,p)=>a+p.val*p.qt,0);
  const fat=tPote+tSvcU+tExt+tProdBruto;
  const fatA=tPoteA+aMA.reduce((a,s)=>a+s.val*s.qt,0)+lMA.reduce((a,l)=>a+l.vb,0)+eMA.reduce((a,e)=>a+e.val,0)+pMA.reduce((a,p)=>a+p.val*p.qt,0);
  const cresc=fatA>0?((fat-fatA)/fatA)*100:0;
  const proj=dAt>0?(fat/dAt)*dim:0;const metaDia=meta/dim;
  const ritmo=metaDia*dAt>0?((fat/(metaDia*dAt))*100)-100:0;
  const falta=Math.max(0,meta-fat);
  const tAtS=aM.reduce((a,s)=>a+s.qt,0)+lM.length;const ticketM=tAtS>0?tSvcU/tAtS:0;
  // Ticket médio por categoria (por atendimento/unidade — o Iconic não identifica cliente único por venda).
  const qtdExtrasU=eM.length+eAM.length;const qtdProdU=pM.reduce((a,p)=>a+p.qt,0);
  const ticketCat={
    assin:assinD.ativas>0?tPote/assinD.ativas:0,
    avulso:ticketM,
    extras:qtdExtrasU>0?tExt/qtdExtrasU:0,
    prod:qtdProdU>0?tProdBruto/qtdProdU:0,
  };
  // Ticket médio por perfil de serviço (avulso + extras, classificados por nome).
  const perfilGrupos={};
  [...aM.flatMap(s=>Array(s.qt||1).fill(s)),...eM,...eAM].forEach(s=>{const p=perfilServico(s.svc);if(!perfilGrupos[p])perfilGrupos[p]={perfil:p,qt:0,receita:0};perfilGrupos[p].qt++;perfilGrupos[p].receita+=s.val;});
  const perfilLista=["Cabelo","Barba","Cabelo + Barba","Outros"].map(p=>{const g=perfilGrupos[p]||{perfil:p,qt:0,receita:0};return{...g,ticket:g.qt>0?g.receita/g.qt:0};});
  const maxPerfilTicket=Math.max(...perfilLista.map(p=>p.ticket),1);
  const atendMes=aM.reduce((a,s)=>a+s.qt,0)+[...eM,...eAM].length+lM.length;
  const fatHjVal=poM.filter(e=>e.dt===hjS).reduce((a,e)=>a+e.val,0)+aM.filter(s=>s.dt===hjS).reduce((a,s)=>a+s.val*s.qt,0)+lM.filter(l=>l.dt===hjS).reduce((a,l)=>a+l.vb,0)+[...eM,...eAM].filter(e=>e.dt===hjS).reduce((a,e)=>a+e.val,0)+pM.filter(p=>p.dt===hjS).reduce((a,p)=>a+p.val*p.qt,0);
  const gDia=Array.from({length:dim},(_,i)=>{const d=i+1;const dS=ano+"-"+String(mes+1).padStart(2,"0")+"-"+String(d).padStart(2,"0");return{dia:String(d),pote:poM.filter(e=>e.dt===dS).reduce((a,e)=>a+e.val,0),svc:aM.filter(e=>e.dt===dS).reduce((a,e)=>a+e.val*e.qt,0)+lM.filter(l=>l.dt===dS).reduce((a,l)=>a+l.vb,0),ext:[...eM,...eAM].filter(e=>e.dt===dS).reduce((a,e)=>a+e.val,0),prod:pM.filter(e=>e.dt===dS).reduce((a,e)=>a+e.val*e.qt,0)};}).map(d=>({...d,tot:d.pote+d.svc+d.ext+d.prod}));
  // Faturamento por dia do mês anterior, para comparar o mesmo período.
  const dimA=new Date(aA2,mA2+1,0).getDate();
  const gDiaAnt=Array.from({length:dimA},(_,i)=>{const dS=aA2+"-"+String(mA2+1).padStart(2,"0")+"-"+String(i+1).padStart(2,"0");return{dia:String(i+1),pote:poMA.filter(e=>e.dt===dS).reduce((a,e)=>a+e.val,0),svc:aMA.filter(e=>e.dt===dS).reduce((a,e)=>a+e.val*e.qt,0)+lMA.filter(l=>l.dt===dS).reduce((a,l)=>a+l.vb,0),ext:eMA.filter(e=>e.dt===dS).reduce((a,e)=>a+e.val,0),prod:pMA.filter(e=>e.dt===dS).reduce((a,e)=>a+e.val*e.qt,0)};}).map(d=>({...d,tot:d.pote+d.svc+d.ext+d.prod}));
  const fatAntMesmoPeriodo=gDiaAnt.slice(0,dAt).reduce((a,d)=>a+d.tot,0);
  // Breakdown por categoria do mesmo período (mês atual vs. anterior), pra explicar a diferença.
  const catAtual={pote:gDia.slice(0,dAt).reduce((a,d)=>a+d.pote,0),svc:gDia.slice(0,dAt).reduce((a,d)=>a+d.svc,0),ext:gDia.slice(0,dAt).reduce((a,d)=>a+d.ext,0),prod:gDia.slice(0,dAt).reduce((a,d)=>a+d.prod,0)};
  const catAnt={pote:gDiaAnt.slice(0,dAt).reduce((a,d)=>a+d.pote,0),svc:gDiaAnt.slice(0,dAt).reduce((a,d)=>a+d.svc,0),ext:gDiaAnt.slice(0,dAt).reduce((a,d)=>a+d.ext,0),prod:gDiaAnt.slice(0,dAt).reduce((a,d)=>a+d.prod,0)};

  const fbMap=barbs.map(b=>{const ss2=sM.filter(s=>s.bId===b.id);const ftot=ss2.reduce((acc,s)=>acc+(getFichasPorTipo(s.svc)*(s.qt||1)),0);return{...b,ss2,ftot};});
  const tFich=fbMap.reduce((a,b)=>a+b.ftot,0);const vPt=tFich>0?tPote/tFich:0;
  const getB=id=>barbs.find(b=>b.id===id);

  function calcBon(exB,prB,assinB){let bonTotal=0;const bonDet=[];metasBon.forEach(mb=>{let qt=0;if(mb.tipo==="extra"){if(mb.id==="sob")qt=exB.filter(e=>isExtraSob(e.svc)).length;else if(mb.id==="hid")qt=exB.filter(e=>e.svc.toLowerCase().includes("hidrat")).length;else if(mb.id==="dep")qt=exB.filter(e=>e.svc.toLowerCase().includes("depila")).length;else if(mb.id==="sel")qt=exB.filter(e=>e.svc.toLowerCase().includes("selagem")).length;else if(mb.id==="lim")qt=exB.filter(e=>e.svc.toLowerCase().includes("limpeza")).length;else if(mb.id==="pig")qt=exB.filter(e=>e.svc.toLowerCase().includes("pigmenta")).length;else if(mb.id==="cam")qt=exB.filter(e=>e.svc.toLowerCase().includes("camufla")).length;}else if(mb.tipo==="prod")qt=prB.reduce((a,p)=>a+p.qt,0);else if(mb.tipo==="assin")qt=assinB;const bateu=qt>=mb.meta;if(bateu)bonTotal+=mb.bon;bonDet.push({...mb,qt,bateu});});return{bonTotal,bonDet};}

  const calcB=fbMap.map(b=>{
    // Taxa individual do barbeiro; sem taxa própria, usa a taxa geral da barbearia.
    const txPct=b.com!=null?b.com:txB;
    const tx=txPct/100;const pct=tFich>0?b.ftot/tFich:0;const cPote=tPote*pct*tx;
    const avB=aM.filter(s=>s.bId===b.id);const lotB=lM.filter(l=>l.bId===b.id);
    const fAv=avB.reduce((a,s)=>a+s.val*s.qt,0)+lotB.reduce((a,l)=>a+l.vb,0);
    const exB=[...eM,...eAM].filter(e=>e.bId===b.id);const fEx=exB.reduce((a,e)=>a+e.val,0);
    const prB=pM.filter(p=>p.bId===b.id);
    const fPr=prB.reduce((a,p)=>{const pd=prodLst.find(x=>x.nome===p.prod);return a+p.val*p.qt*(pd?.comissao??0.20);},0);
    const fPrBruto=prB.reduce((a,p)=>a+p.val*p.qt,0);
    const cAv=(fAv+fEx)*tx;const totC=cPote+cAv+fPr;
    const assinB2=avVM.filter(v=>v.bId===b.id).reduce((a,v)=>a+v.qt,0);
    const{bonTotal,bonDet}=calcBon(exB,prB,assinB2);
    const totCBon=totC+bonTotal;
    const tVale=vales.filter(v=>v.bId===b.id&&noM(v.dt)).reduce((a,v)=>a+v.val,0);
    const cLiq=Math.max(0,totCBon-tVale);
    const atend=avB.reduce((a,s)=>a+s.qt,0)+exB.length+lotB.length;
    const atS2=avB.reduce((a,s)=>a+s.qt,0)+lotB.length;const ticket=atS2>0?fAv/atS2:0;
    const metaB=b.meta||7000;const pctM=Math.min(100,(totC/metaB)*100);
    const qExt=exB.length;const qProd=prB.reduce((a,p)=>a+p.qt,0);
    const dtsU=new Set([...avB.map(s=>s.dt),...lotB.map(l=>l.dt),...exB.map(e=>e.dt)]);
    const ssMA=svcs.filter(s=>noMA(s.dt)&&s.bId===b.id);const ftMA=ssMA.reduce((a,s)=>a+(getFichasPorTipo(s.svc)*(s.qt||1)),0);
    const avBMA=aMA.filter(s=>s.bId===b.id);const lotBMA=lMA.filter(l=>l.bId===b.id);const exBMA=eMA.filter(e=>e.bId===b.id);
    const fAvMA=avBMA.reduce((a,s)=>a+s.val*s.qt,0)+lotBMA.reduce((a,l)=>a+l.vb,0);const fExMA=exBMA.reduce((a,e)=>a+e.val,0);
    const tFichA=svcs.filter(s=>noMA(s.dt)).reduce((a,s)=>a+(getFichasPorTipo(s.svc)*(s.qt||1)),0);
    const cAnt=tPoteA*(tFichA>0?ftMA/Math.max(tFichA,1):0)+(fAvMA+fExMA)*tx;
    const crescB=cAnt>0?((totC-cAnt)/cAnt)*100:0;
    const faltaB=Math.max(0,metaB-totC);const dRest=Math.max(1,dim-dAt);const vPD=faltaB/dRest;const projB=dAt>0?(totC/dAt)*dim:0;
    const nvAt=niveis.filter(n=>totC>=n.valor).pop()||null;
    let streak=0;const dts2=[...dtsU].sort().reverse();let prev=new Date(hjS);
    for(const ds of dts2){const dd=new Date(ds+"T12:00:00");if(Math.round((prev-dd)/86400000)<=1){streak++;prev=dd;}else break;}
    const notaMedia=avB.length?avB.reduce((a,s)=>a+(s.nota||5),0)/avB.length:null;
    return{...b,txPct,pct,cPote,cAv,fAv,fEx,fPr,fPrBruto,totC,totCBon,bonTotal,bonDet,tVale,cLiq,atend,ticket,metaB,pctM,crescB,streak,assinB:assinB2,qExt,qProd,notaMedia,clU:dtsU.size,upsell:dtsU.size>0?Math.min(100,([...exB,...prB,...avVM.filter(v=>v.bId===b.id)].length/dtsU.size)*100):0,faltaB,vPD,projB,nvAt,avB,exB,prB,lotB,ss2:b.ss2,ftot:b.ftot};
  }).sort((a,b2)=>b2.totCBon-a.totCBon);

  const tCP=calcB.reduce((a,b)=>a+b.cPote,0);const tCA=calcB.reduce((a,b)=>a+b.cAv,0);
  const tVG=calcB.reduce((a,b)=>a+b.tVale,0);const tCL=calcB.reduce((a,b)=>a+b.cLiq,0);
  const tBon=calcB.reduce((a,b)=>a+b.bonTotal,0);const maxC=calcB[0]?.totCBon||1;
  const bAtSel=calcB.find(b=>b.id===barbSel)||calcB[0];
  const meuB=isBarb?calcB.find(b=>b.id===user.bId):null;
  const meuRk=isBarb?calcB.findIndex(b=>b.id===user.bId)+1:null;


  // ── HISTÓRICO (para aba Inteligência) ─────────────────────────────────────
  function computeMonthTotals(m2,a2){
    const inM=d=>{try{const dt=new Date(d+"T12:00:00");return dt.getMonth()===m2&&dt.getFullYear()===a2;}catch(e){return false;}};
    const sM2=svcs.filter(s=>inM(s.dt));const aM2=avul.filter(s=>inM(s.dt));const lM2=lote.filter(l=>inM(l.dt));
    const eM2=[...ext,...extAv].filter(e=>inM(e.dt));const pM2=prod.filter(p=>inM(p.dt));const poM2=pote.filter(e=>inM(e.dt));
    const tPote2=poM2.reduce((a,e)=>a+e.val,0);
    const fb2=barbs.map(b=>{const ss=sM2.filter(s=>s.bId===b.id);const ftot=ss.reduce((a,s)=>a+(getFichasPorTipo(s.svc)*(s.qt||1)),0);return{...b,ftot};});
    const tFich2=fb2.reduce((a,b)=>a+b.ftot,0);
    const perBarber=fb2.map(b=>{
      const tx=(b.com!=null?b.com:txB)/100;
      const pct=tFich2>0?b.ftot/tFich2:0;const cPote=tPote2*pct*tx;
      const avB=aM2.filter(s=>s.bId===b.id);const lotB=lM2.filter(l=>l.bId===b.id);
      const fAv=avB.reduce((a,s)=>a+s.val*s.qt,0)+lotB.reduce((a,l)=>a+l.vb,0);
      const exB=eM2.filter(e=>e.bId===b.id);const fEx=exB.reduce((a,e)=>a+e.val,0);
      const prB=pM2.filter(p=>p.bId===b.id);
      const fPr=prB.reduce((a,p)=>{const pd=prodLst.find(x=>x.nome===p.prod);return a+p.val*p.qt*(pd?.comissao??0.20);},0);
      return{id:b.id,nome:b.nome,cor:b.cor,total:cPote+(fAv+fEx)*tx+fPr};
    });
    return{total:perBarber.reduce((a,b)=>a+b.total,0),perBarber};
  }
  // Faturamento bruto por categoria de um mês (pra "Comparativo mensal" da Visão Estratégica).
  // TM de assinatura fica de fora: o Iconic só guarda o nº de assinantes ativos atual, não o histórico de meses passados.
  function computeMonthCategorias(m2,a2){
    const inM=d=>{try{const dt=new Date(d+"T12:00:00");return dt.getMonth()===m2&&dt.getFullYear()===a2;}catch(e){return false;}};
    const aM2=avul.filter(s=>inM(s.dt));const lM2=lote.filter(l=>inM(l.dt));
    const eM2=[...ext,...extAv].filter(e=>inM(e.dt));const pM2=prod.filter(p=>inM(p.dt));const poM2=pote.filter(e=>inM(e.dt));
    const pote2=poM2.reduce((a,e)=>a+e.val,0);
    const svc2=aM2.reduce((a,s)=>a+s.val*s.qt,0)+lM2.reduce((a,l)=>a+l.vb,0);
    const ext3=eM2.reduce((a,e)=>a+e.val,0);
    const prod3=pM2.reduce((a,p)=>a+p.val*p.qt,0);
    const qtAv=aM2.reduce((a,s)=>a+s.qt,0)+lM2.length;const qtExt=eM2.length;const qtProd=pM2.reduce((a,p)=>a+p.qt,0);
    const diasSet=new Set([...aM2,...lM2,...eM2,...pM2,...poM2].map(x=>x.dt));
    return{pote:pote2,svc:svc2,ext:ext3,prod:prod3,total:pote2+svc2+ext3+prod3,
      tmAvulso:qtAv>0?svc2/qtAv:0,tmExtras:qtExt>0?ext3/qtExt:0,tmProd:qtProd>0?prod3/qtProd:0,
      atend:qtAv+qtExt,diasTrabalhados:diasSet.size};
  }
  const hist6=Array.from({length:6},(_,i)=>{let m2=mes-i,a2=ano;while(m2<0){m2+=12;a2-=1;}const d=computeMonthTotals(m2,a2);return{label:MESES[m2].slice(0,3)+"/"+String(a2).slice(2),m2,a2,...d};}).reverse();
  const histCat6=Array.from({length:6},(_,i)=>{let m2=mes-i,a2=ano;while(m2<0){m2+=12;a2-=1;}const d=computeMonthCategorias(m2,a2);return{label:MESES[m2].slice(0,3)+"/"+String(a2).slice(2),m2,a2,...d};}).reverse();
  const hist12=Array.from({length:12},(_,i)=>{let m2=mes-i,a2=ano;while(m2<0){m2+=12;a2-=1;}const d=computeMonthTotals(m2,a2);return{label:MESES[m2].slice(0,3)+"/"+String(a2).slice(2),m2,a2,...d};}).reverse();
  const histRange=monthsBetween(histDe,histAte).map(({m,a})=>{const d=computeMonthTotals(m,a);return{label:MESES[m].slice(0,3)+"/"+String(a).slice(2),m,a,...d};});
  // Faturamento bruto dos últimos 6 meses (só para o gráfico do Dashboard).
  const fat6=Array.from({length:6},(_,i)=>{
    let m2=mes-i,a2=ano;while(m2<0){m2+=12;a2-=1;}
    const inM=d=>{try{const dt=new Date(d+"T12:00:00");return dt.getMonth()===m2&&dt.getFullYear()===a2;}catch(e){return false;}};
    const assin=pote.filter(x=>inM(x.dt)).reduce((a,x)=>a+x.val,0);
    const serv=avul.filter(x=>inM(x.dt)).reduce((a,x)=>a+x.val*(x.qt||1),0)+lote.filter(x=>inM(x.dt)).reduce((a,x)=>a+x.vb,0);
    const extras=[...ext,...extAv].filter(x=>inM(x.dt)).reduce((a,x)=>a+x.val,0);
    const prods=prod.filter(x=>inM(x.dt)).reduce((a,x)=>a+x.val*(x.qt||1),0);
    return{label:MESES[m2].slice(0,3)+"/"+String(a2).slice(2),Assinatura:Math.round(assin),Avulso:Math.round(serv+extras),Produtos:Math.round(prods),Total:Math.round(assin+serv+extras+prods)};
  }).reverse();

  // ── AÇÕES ──────────────────────────────────────────────────────────────────
  const lanAvul=()=>{setAvul(s=>[{id:uid(),bId:+fa.bId,svc:fa.svc,val:+fa.val||0,dt:fa.dt,obs:fa.obs,qt:+fa.qt||1,nota:+fa.nota||5},...s]);addNotif("💈",barbs.find(b=>b.id===+fa.bId)?.nome.split(" ")[0]+" · "+fa.svc);setFa(f=>({...f,obs:"",qt:1,nota:5}));};
  const lanLote=()=>{const v=+flt.vb;if(!v)return;setLote(l=>[{id:uid(),bId:+flt.bId,vb:v,dt:flt.dt,obs:flt.obs},...l]);addNotif("📦","Lote · "+R(v));setFlt(f=>({...f,vb:"",obs:""}));};
  const lanFich=()=>{const q=+ff.qt||1;for(let i=0;i<q;i++)setSvcs(s=>[{id:uid(),bId:+ff.bId,svc:ff.svc,dt:ff.dt,qt:1,fich:getFichasPorTipo(ff.svc)},...s]);setFf(f=>({...f,qt:1}));};
  const lanExt=()=>{const v=+fe.val;if(!v)return;const q=+fe.qt||1;for(let i=0;i<q;i++){if(fe.assi)setExt(e=>[{id:uid(),bId:+fe.bId,svc:fe.svc,val:v,dt:fe.dt,assi:true},...e]);else setExtAv(e=>[{id:uid(),bId:+fe.bId,svc:fe.svc,val:v,dt:fe.dt,assi:false},...e]);}addNotif("⭐","Upsell: "+fe.svc);setFe(f=>({...f,val:"",qt:1}));};
  const lanProd=()=>{const v=+fp.val;if(!v)return;const pd=prodLst.find(x=>x.nome===fp.prod);setProd(p=>[{id:uid(),bId:+fp.bId,prod:fp.prod,val:v,qt:+fp.qt||1,dt:fp.dt,comissao:pd?pd.comissao:0.20},...p]);addNotif("🛍️",fp.prod);setEstoque(e=>({...e,[fp.prod]:Math.max(0,(e[fp.prod]||0)-(+fp.qt||1))}));setFp(f=>({...f,val:"",qt:1}));};
  useEffect(()=>{
    const dtPadrao=ano+"-"+String(mes+1).padStart(2,"0")+"-01";
    setFpo(f=>({...f,dt:dtPadrao}));
    setFa(f=>({...f,dt:dtPadrao}));
    setFlt(f=>({...f,dt:dtPadrao}));
    setFf(f=>({...f,dt:dtPadrao}));
    setFe(f=>({...f,dt:dtPadrao}));
    setFp(f=>({...f,dt:dtPadrao}));
    setFv(f=>({...f,dt:dtPadrao}));
    setFav2(f=>({...f,dt:dtPadrao}));
    setInstaForm(f=>({...f,dt:dtPadrao}));
    setFiltDe(dtPadrao);setFiltAte(hj());
    setBarbFiltDe(dtPadrao);setBarbFiltAte(hj());
  },[mes,ano]);
  useEffect(()=>{if(prodLst.length&&!fp.prod)setFp(f=>({...f,prod:prodLst[0].nome,val:prodLst[0].v}));},[prodLst]);
  const lanPote=()=>{const v=+fpo.val;if(!v)return;const q=+fpo.qt||1;for(let i=0;i<q;i++)setPote(e=>[{id:uid(),val:v,dt:fpo.dt,obs:fpo.obs},...e]);addNotif("💳","Galaxy Pay · "+R(v*q));setFpo(f=>({...f,val:"",obs:"",qt:1}));};
  const lanVale=()=>{const v=+fv.val;if(!v)return;setVales(vs=>[{id:uid(),bId:+fv.bId,val:v,dt:fv.dt,obs:fv.obs},...vs]);setFv(f=>({...f,val:"",obs:""}));};
  const lanAssin=()=>{const q=+fav2.qt||1;setAssinV(v=>[{id:uid(),bId:+fav2.bId,qt:q,dt:fav2.dt},...v]);addNotif("🌟","Assinaturas: "+q);setFav2(f=>({...f,qt:1}));};
  const lanInsta=()=>{const q=+instaForm.qt||1;setInstaLancamentos(l=>[{id:uid(),bId:+instaForm.bId,tipo:instaForm.tipo,qt:q,dt:instaForm.dt},...l]);addNotif(instaForm.tipo==="story"?"📸":"🎬",(barbs.find(b=>b.id===+instaForm.bId)?.nome.split(" ")[0]||"")+" · "+q+" "+(instaForm.tipo==="story"?"story(s)":"reel(s)"));setInstaForm(f=>({...f,qt:1}));};
  const salvNomes=()=>{
    setBarbs(bs=>{
      const novo=bs.map((b,i)=>({...b,nome:nmsT[i]||b.nome,meta:parseFloat(metT[i])||b.meta}));
      const changes=novo.filter((b,i)=>b.meta!==bs[i].meta).map(b=>({id:uid(),bId:b.id,valor:b.meta,dt:hj()}));
      if(changes.length){setMetaHist(h=>[...changes,...h]);addNotif("🎯","Meta(s) atualizada(s)");}
      return novo;
    });
    setEditNm(false);
  };
  const CORES_NOVO_BARB=["#3b5bfd","#0284c7","#059669","#dc2626","#d97706","#db2777","#4f46e5"];
  function addBarbeiro(){
    const novoId=(barbs.reduce((max,b)=>Math.max(max,b.id),0))+1;
    const cor=CORES_NOVO_BARB[barbs.length%CORES_NOVO_BARB.length];
    setBarbs(bs=>[...bs,{id:novoId,nome:"Novo Barbeiro",cor,meta:5000,metaAssin:2500,metaAvulso:2500,foto:"",cnpj:""}]);
    setNmsT(n=>[...n,"Novo Barbeiro"]);setMetT(m=>[...m,5000]);
    addNotif("💈","Barbeiro adicionado — edite o nome");
  }
  function removeBarbeiro(id,idx){
    if(!window.confirm("Remover este barbeiro? Lançamentos antigos dele deixam de aparecer nos totais."))return;
    setBarbs(bs=>bs.filter(b=>b.id!==id));
    setNmsT(n=>n.filter((_,j)=>j!==idx));setMetT(m=>m.filter((_,j)=>j!==idx));
  }
  // Exclusão remota explícita — nunca inferida por diferença de array (evita apagar
  // por engano algo que outra aba/sessão adicionou e esta ainda não carregou).
  async function excluirRemoto(tipo,ids){
    if(!ids||!ids.length||!orgId)return;
    // Em lotes: os ids viajam na URL, e apagar uma importação inteira de uma vez
    // gerava uma URL grande demais para o servidor aceitar.
    const LOTE=150;
    for(let i=0;i<ids.length;i+=LOTE){
      const{error}=await supabase.from("org_lancamentos").delete().eq("org_id",orgId).eq("tipo",tipo).in("app_id",ids.slice(i,i+LOTE).map(String));
      if(error){setSs("err");setSaveErrMsg(error.message||"Erro ao excluir");return;}
    }
  }
  function delExtra(id){setExt(v=>v.filter(x=>x.id!==id));setExtAv(v=>v.filter(x=>x.id!==id));excluirRemoto("ext",[id]);excluirRemoto("extAv",[id]);}
  function updExtra(item){setExt(v=>v.map(x=>x.id===item.id?item:x));setExtAv(v=>v.map(x=>x.id===item.id?item:x));}
  // ── FOTOS DOS BARBEIROS ────────────────────────────────────────────────────
  // As fotos vão para o armazenamento (como o logo) e guardamos só o link.
  // Antes eram gravadas embutidas em base64 dentro do bloco de configuração:
  // uma foto de celular virava megabytes de texto que precisavam ser reescritos
  // a cada alteração de meta, taxa ou custo — foi o que travou o salvamento.
  function redimensionarImagem(origem,max=320){
    return new Promise((ok,falha)=>{
      const img=new Image();const url=URL.createObjectURL(origem);
      img.onload=()=>{
        const esc=Math.min(1,max/Math.max(img.width,img.height));
        const c=document.createElement("canvas");
        c.width=Math.max(1,Math.round(img.width*esc));c.height=Math.max(1,Math.round(img.height*esc));
        c.getContext("2d").drawImage(img,0,0,c.width,c.height);
        URL.revokeObjectURL(url);
        c.toBlob(b=>b?ok(b):falha(new Error("Falha ao processar a imagem")),"image/jpeg",0.85);
      };
      img.onerror=()=>{URL.revokeObjectURL(url);falha(new Error("Imagem inválida"));};
      img.src=url;
    });
  }
  async function enviarFoto(bId,blob){
    const path=orgId+"/barbeiro-"+bId+".jpg";
    const{error}=await supabase.storage.from("logos").upload(path,blob,{upsert:true,cacheControl:"3600",contentType:"image/jpeg"});
    if(error)throw error;
    const{data:pub}=supabase.storage.from("logos").getPublicUrl(path);
    return pub.publicUrl+"?t="+Date.now();
  }
  const[fotoUp,setFotoUp]=useState(null);
  async function uploadFoto(bId,e){
    const file=e.target.files[0];e.target.value="";if(!file||!orgId)return;
    setFotoUp(bId);
    try{
      const url=await enviarFoto(bId,await redimensionarImagem(file));
      setBarbs(bs=>bs.map(b=>b.id===bId?{...b,foto:url}:b));
      addNotif("📷","Foto atualizada!");
    }catch(err){addNotif("⚠️","Não deu para enviar a foto: "+(err.message||""));}
    setFotoUp(null);
  }
  // Converte de uma vez as fotos antigas (base64) que ainda estão no bloco.
  const migrouFotos=useRef(false);
  useEffect(()=>{
    if(!loaded||!isDono||!orgId||loadError||migrouFotos.current)return;
    const antigas=barbs.filter(b=>typeof b.foto==="string"&&b.foto.startsWith("data:"));
    if(!antigas.length){migrouFotos.current=true;return;}
    migrouFotos.current=true;
    (async()=>{
      const novas={};
      for(const b of antigas){
        try{
          const blob=await(await fetch(b.foto)).blob();
          novas[b.id]=await enviarFoto(b.id,await redimensionarImagem(blob));
        }catch(err){/* se falhar, mantém a foto atual */}
      }
      if(Object.keys(novas).length){
        setBarbs(bs=>bs.map(b=>novas[b.id]?{...b,foto:novas[b.id]}:b));
        addNotif("🗜️","Fotos otimizadas — o salvamento volta a ficar rápido.");
      }
    })();
  },[loaded,isDono,orgId,loadError,barbs,addNotif]);

  const[logoUploading,setLogoUploading]=useState(false);const[logoErr,setLogoErr]=useState("");
  async function uploadLogo(e){
    const file=e.target.files[0];e.target.value="";if(!file||!orgId)return;
    setLogoUploading(true);setLogoErr("");
    const ext=file.name.split(".").pop();
    const path=orgId+"/logo."+ext;
    const{error:upErr}=await supabase.storage.from("logos").upload(path,file,{upsert:true,cacheControl:"3600"});
    if(upErr){setLogoErr(upErr.message);setLogoUploading(false);return;}
    const{data:pub}=supabase.storage.from("logos").getPublicUrl(path);
    const url=pub.publicUrl+"?t="+Date.now();
    const{error:updErr}=await supabase.from("organizations").update({logo_url:url}).eq("id",orgId);
    if(updErr){setLogoErr(updErr.message);setLogoUploading(false);return;}
    setOrgLogoUrl(url);addNotif("🖼️","Logo atualizado!");
    setLogoUploading(false);
  }

  // ── INTEGRAÇÃO GALAXPAY (Cel Cash) ─────────────────────────────────────────
  const[galaxId,setGalaxId]=useState("");const[galaxHash,setGalaxHash]=useState("");
  const[galaxStatus,setGalaxStatus]=useState(null);const[galaxSaving,setGalaxSaving]=useState(false);
  const[galaxSyncing,setGalaxSyncing]=useState(false);const[galaxErr,setGalaxErr]=useState("");
  const refreshGalaxStatus=useCallback(async()=>{
    const{data,error}=await supabase.rpc("get_galaxpay_status");
    if(!error&&data&&data[0])setGalaxStatus(data[0]);
  },[]);
  useEffect(()=>{if(orgId&&isDono)refreshGalaxStatus();},[orgId,isDono,refreshGalaxStatus]);
  async function salvarGalaxCreds(){
    if(!galaxId.trim()||!galaxHash.trim()){setGalaxErr("Preencha os dois campos.");return;}
    setGalaxSaving(true);setGalaxErr("");
    // RPC em vez de upsert: o upsert exige policy de SELECT quando a linha já existe (ver schema_v5).
    const{error}=await supabase.rpc("set_galaxpay_creds",{p_galax_id:galaxId.trim(),p_galax_hash:galaxHash.trim()});
    if(error){setGalaxErr(error.message);setGalaxSaving(false);return;}
    setGalaxId("");setGalaxHash("");addNotif("🔗","Credenciais GalaxPay salvas!");
    await refreshGalaxStatus();setGalaxSaving(false);
  }
  // Sincroniza só um dia (padrão: hoje no horário local).
  const[galaxDt,setGalaxDt]=useState(()=>new Date().toLocaleDateString("en-CA"));
  const[galaxPrev,setGalaxPrev]=useState(null);
  async function sincronizarGalaxPay(dryRun=false){
    setGalaxSyncing(true);setGalaxErr("");setGalaxPrev(null);
    const{data,error}=await supabase.functions.invoke("galaxpay-sync",{body:{date:galaxDt,dryRun}});
    if(error){
      const msg=await error.context?.json?.().then(j=>j?.error).catch(()=>null);
      setGalaxErr(msg||error.message||"Falha ao sincronizar.");setGalaxSyncing(false);return;
    }
    if(data?.error){setGalaxErr(data.error);setGalaxSyncing(false);return;}
    if(dryRun){setGalaxPrev(data);setGalaxSyncing(false);return;}
    addNotif("🔄",(data?.added||0)+" lançamento(s) importado(s) do Cel Cash!");
    if(data?.added>0){
      const{data:rows}=await supabase.from("org_lancamentos").select("payload").eq("org_id",orgId).eq("tipo","pote").order("criado_em",{ascending:false});
      if(rows)setPote(rows.map(r=>r.payload));
    }
    await refreshGalaxStatus();setGalaxSyncing(false);
  }

  // ── TAXAS CEL CASH (relatório do mês, lido sob demanda da galaxpay-sync) ──
  const[taxRel,setTaxRel]=useState(null);const[taxLoad,setTaxLoad]=useState(false);const[taxErr,setTaxErr]=useState("");const[taxFiltro,setTaxFiltro]=useState("todos");
  async function carregarTaxas(){
    setTaxLoad(true);setTaxErr("");
    const{data,error}=await supabase.functions.invoke("galaxpay-sync",{body:{acao:"taxas",mes:ano+"-"+String(mes+1).padStart(2,"0")}});
    if(error){
      const msg=await error.context?.json?.().then(j=>j?.error).catch(()=>null);
      setTaxErr(msg||error.message||"Falha ao carregar as taxas.");setTaxLoad(false);return;
    }
    if(data?.error){setTaxErr(data.error);setTaxLoad(false);return;}
    setTaxRel(data);setTaxLoad(false);
  }
  useEffect(()=>{if(aba==="taxas"&&isDono&&galaxStatus?.configured)carregarTaxas();},[aba,mes,ano,isDono,galaxStatus?.configured]);// eslint-disable-line react-hooks/exhaustive-deps

  // ── ASSINATURAS (painel do mês, lido sob demanda da galaxpay-sync) ─────────
  const[assiRel,setAssiRel]=useState(null);const[assiLoad,setAssiLoad]=useState(false);const[assiErr,setAssiErr]=useState("");
  async function carregarAssinaturas(){
    setAssiLoad(true);setAssiErr("");
    const{data,error}=await supabase.functions.invoke("galaxpay-sync",{body:{acao:"assinaturas",mes:ano+"-"+String(mes+1).padStart(2,"0")}});
    if(error){
      const msg=await error.context?.json?.().then(j=>j?.error).catch(()=>null);
      setAssiErr(msg||error.message||"Falha ao carregar as assinaturas.");setAssiLoad(false);return;
    }
    if(data?.error){setAssiErr(data.error);setAssiLoad(false);return;}
    setAssiRel(data);setAssiLoad(false);
  }
  // Busca todas as assinaturas do Cel Cash (~1 min): só carrega sozinho quando muda o mês.
  useEffect(()=>{if(aba==="assi"&&isDono&&galaxStatus?.configured&&assiRel?.mes!==ano+"-"+String(mes+1).padStart(2,"0")&&!assiLoad)carregarAssinaturas();},[aba,mes,ano,isDono,galaxStatus?.configured]);// eslint-disable-line react-hooks/exhaustive-deps

  // ── AVISOS (sininho) E NOTIFICAÇÕES NO CELULAR ─────────────────────────────
  // O robô das 6:00 grava o mini relatório em "avisos" e envia Web Push para
  // os aparelhos inscritos em "push_subs" (ver supabase/schema_v6_avisos.sql).
  const[avisos,setAvisos]=useState([]);const[showAvisos,setShowAvisos]=useState(()=>new URLSearchParams(window.location.search).has("avisos"));
  const[pushMsg,setPushMsg]=useState("");const[pushOn,setPushOn]=useState(false);
  const isIOS=/iPhone|iPad|iPod/.test(navigator.userAgent);
  const instalado=window.navigator.standalone===true||window.matchMedia?.("(display-mode: standalone)").matches;
  const meusAvisos=avisos.filter(a=>isDono?a.barbeiro_id==null:String(a.barbeiro_id)===String(user?.bId));
  const naoLidos=meusAvisos.filter(a=>!a.lido).length;
  const carregarAvisos=useCallback(async()=>{
    if(!orgId)return;
    const{data}=await supabase.from("avisos").select("*").order("dt",{ascending:false}).order("criado_em",{ascending:false}).limit(60);
    if(data)setAvisos(data);
  },[orgId]);
  useEffect(()=>{carregarAvisos();},[carregarAvisos]);
  useEffect(()=>{(async()=>{
    if(!("serviceWorker" in navigator)||!("PushManager" in window)||Notification.permission!=="granted")return;
    const reg=await navigator.serviceWorker.getRegistration();const sub=await reg?.pushManager.getSubscription();setPushOn(!!sub);
  })();},[]);
  async function abrirAvisos(){
    const abrir=!showAvisos;setShowAvisos(abrir);
    if(!abrir)return;
    await carregarAvisos();
    const ids=meusAvisos.filter(a=>!a.lido).map(a=>a.id);
    if(ids.length){await supabase.from("avisos").update({lido:true}).in("id",ids);setAvisos(v=>v.map(a=>ids.includes(a.id)?{...a,lido:true}:a));}
  }
  async function ativarNotificacoes(){
    setPushMsg("");
    if(!("serviceWorker" in navigator)||!("PushManager" in window)){
      setPushMsg(isIOS&&!instalado?"No iPhone, primeiro instale o Iconic: toque em Compartilhar (□↑) → \"Adicionar à Tela de Início\", abra o Iconic pelo ícone novo e toque aqui de novo.":"Este navegador não aceita notificações.");return;
    }
    const perm=await Notification.requestPermission();
    if(perm!=="granted"){setPushMsg("Notificações bloqueadas. Libere em Ajustes → Notificações → Iconic e tente de novo.");return;}
    try{
      const reg=await navigator.serviceWorker.ready;
      const chave=Uint8Array.from(atob(VAPID_PUBLICA.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-VAPID_PUBLICA.length%4)%4)),c=>c.charCodeAt(0));
      const sub=(await reg.pushManager.getSubscription())||(await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:chave}));
      const j=sub.toJSON();
      const{error}=await supabase.from("push_subs").upsert({endpoint:j.endpoint,sub:j},{onConflict:"endpoint"});
      if(error)throw error;
      setPushOn(true);setPushMsg("✅ Notificações ativadas neste aparelho.");
    }catch(e){setPushMsg("Não consegui ativar: "+(e.message||e));}
  }

  // Mini relatório de um dia por barbeiro — mesma conta do Centro de Performance
  // (realizado = avulsos + extras + produtos + lotes + parte do pote do dia).
  // "Sem venda" é aproximado: atendimentos − extras − produtos (o relatório do
  // AppBarber não traz o cliente).
  function resumoDia(d){
    const ym=d.slice(0,7);const[a,m]=ym.split("-").map(Number);const dimD=new Date(a,m,0).getDate();
    const svM=svcs.filter(s=>s.dt&&s.dt.slice(0,7)===ym);
    const fichasB=id=>svM.filter(s=>s.bId===id).reduce((t,s)=>t+getFichasPorTipo(s.svc)*(s.qt||1),0);
    const tF=barbs.reduce((t,b)=>t+fichasB(b.id),0);
    const poteDia=pote.filter(e=>e.dt===d).reduce((t,e)=>t+(+e.val||0),0);
    const r2=v=>Math.round(v*100)/100;
    return barbs.map(b=>{
      const doDia=arr=>arr.filter(x=>x.bId===b.id&&x.dt===d);
      const tx=(b.com!=null?b.com:txB)/100;const pct=tF>0?fichasB(b.id)/tF:0;
      const fich=doDia(svcs).reduce((t,s)=>t+(s.qt||1),0);
      const av=doDia(avul);const ex=[...doDia(ext),...doDia(extAv)];const pr=doDia(prod);const lt=doDia(lote);
      // Comissão de verdade (mesma lógica do calcB/Dashboard): avulso+extras+lotes pela
      // taxa de comissão do barbeiro, produtos pela comissão cadastrada de cada um,
      // assinatura pela fatia de fichas — nunca o valor bruto cobrado do cliente.
      const brutoAvEx=av.reduce((t,s)=>t+s.val*(s.qt||1),0)+ex.reduce((t,e)=>t+(+e.val||0),0)+lt.reduce((t,l)=>t+(+l.vb||0),0);
      const comProd=pr.reduce((t,p)=>{const pd=prodLst.find(x=>x.nome===p.prod);return t+p.val*(p.qt||1)*(pd?.comissao??0.20);},0);
      const realizado=poteDia*pct*tx+brutoAvEx*tx+comProd;
      const qAv=av.reduce((t,s)=>t+(s.qt||1),0);const atend=fich+qAv;const qEx=ex.length;const qPr=pr.reduce((t,p)=>t+(p.qt||1),0);
      return{bId:b.id,nome:b.nome,realizado:r2(realizado),metaDia:r2((b.meta||7000)/dimD),atend,fichas:fich,avulsos:qAv,extras:qEx,produtos:qPr,semVenda:Math.max(0,atend-qEx-qPr)};
    }).filter(r=>r.atend||r.realizado);
  }
  // Para o robô (que entra como dono) montar o mini relatório com a mesma lógica do app.
  useEffect(()=>{if(isDono)window.__iconic={pronto:loaded,resumoDia};});
  function limparTudoBarbeiro(bId){
    if(!window.confirm("Excluir TODOS os lançamentos?"))return;
    const match=s=>s.bId===bId&&noM(s.dt);
    excluirRemoto("svcs",svcs.filter(match).map(x=>x.id));excluirRemoto("avul",avul.filter(match).map(x=>x.id));
    excluirRemoto("ext",ext.filter(match).map(x=>x.id));excluirRemoto("extAv",extAv.filter(match).map(x=>x.id));
    excluirRemoto("prod",prod.filter(match).map(x=>x.id));excluirRemoto("lote",lote.filter(match).map(x=>x.id));
    setSvcs(v=>v.filter(s=>!match(s)));setAvul(v=>v.filter(s=>!match(s)));setExt(v=>v.filter(s=>!match(s)));setExtAv(v=>v.filter(s=>!match(s)));setProd(v=>v.filter(s=>!match(s)));setLote(v=>v.filter(s=>!match(s)));
    addNotif("🗑","Lançamentos apagados!");
  }
  function limparTudoPdf(){
    if(!window.confirm("Excluir TUDO importado via Excel?"))return;
    const match=s=>noM(s.dt)&&s.src==="pdf";
    excluirRemoto("svcs",svcs.filter(match).map(x=>x.id));excluirRemoto("avul",avul.filter(match).map(x=>x.id));
    excluirRemoto("ext",ext.filter(match).map(x=>x.id));excluirRemoto("extAv",extAv.filter(match).map(x=>x.id));
    excluirRemoto("prod",prod.filter(match).map(x=>x.id));
    setSvcs(v=>v.filter(s=>!match(s)));setAvul(v=>v.filter(s=>!match(s)));setExt(v=>v.filter(s=>!match(s)));setExtAv(v=>v.filter(s=>!match(s)));setProd(v=>v.filter(s=>!match(s)));
    addNotif("🗑","Importação removida!");
  }
  function hasPdfMes(){return sM.some(s=>s.src==="pdf")||aM.some(s=>s.src==="pdf")||[...eM,...eAM].some(s=>s.src==="pdf")||pM.some(p=>p.src==="pdf");}
  function excluirUltimoImport(){
    if(!lastImportIds||(!lastImportIds.svcs.length&&!lastImportIds.avul.length&&!lastImportIds.extras.length&&!lastImportIds.prod.length)){addNotif("ℹ️","Nenhum lançamento recente para excluir.");return;}
    if(!window.confirm("Excluir apenas o último lançamento aplicado?"))return;
    excluirRemoto("svcs",lastImportIds.svcs);excluirRemoto("avul",lastImportIds.avul);excluirRemoto("extAv",lastImportIds.extras);excluirRemoto("prod",lastImportIds.prod);
    setSvcs(v=>v.filter(x=>!lastImportIds.svcs.includes(x.id)));
    setAvul(v=>v.filter(x=>!lastImportIds.avul.includes(x.id)));
    setExtAv(v=>v.filter(x=>!lastImportIds.extras.includes(x.id)));
    setProd(v=>v.filter(x=>!lastImportIds.prod.includes(x.id)));
    setLastImportIds(null);
    addNotif("🗑","Último lançamento removido!");
  }
  function addCoaching(){if(!coachTxt.trim())return;setCoaching(c=>[{id:uid(),bId:barbSel,texto:coachTxt.trim(),dt:coachDt},...c]);addNotif("📝","Observação adicionada: "+(getB(barbSel)?.nome.split(" ")[0]||""));setCoachTxt("");}

  function exportarRecibo(bS){
    const html=gerarRecibo(bS,barbs,mes,ano,tPote,bS.txPct,cnpj,MESES,orgNome);
    const blob=new Blob([html],{type:"text/html"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;a.download="recibo-"+bS.nome.split(" ")[0].toLowerCase()+"-"+MESES[mes].toLowerCase()+ano+".html";
    document.body.appendChild(a);a.click();
    setTimeout(()=>{document.body.removeChild(a);URL.revokeObjectURL(url);},1000);
    addNotif("🖨️","Recibo baixado!");
  }

  async function parseExcelFile(file,onP){
    if(!window.XLSX){await new Promise((res,rej)=>{const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";s.onload=res;s.onerror=()=>rej(new Error("Falha SheetJS"));document.head.appendChild(s);});}
    const XLSX=window.XLSX;const buf=await file.arrayBuffer();const wb=XLSX.read(buf,{type:"array"});const ws=wb.Sheets[wb.SheetNames[0]];const rows=XLSX.utils.sheet_to_json(ws,{defval:""});onP&&onP(40);
    if(!rows.length)throw new Error("Planilha vazia.");
    const keys=Object.keys(rows[0]);const fc=c=>keys.find(k=>c.some(x=>k.toLowerCase().includes(x.toLowerCase())))||null;
    const colProf=fc(["Profissional","Prof","Barbeiro"]);const colValItem=fc(["Valor Item","ValorItem"]);const colVal=fc(["Valor","Value","Total"]);const colDt=fc(["Data","Date","Dt"]);
    // Relatório "Profissional x Produtos": coluna Produto e Quantidade; o Valor é o total da linha.
    const colProdR=fc(["Produto"]);const colSvc=fc(["Serviço","Servico","Service","Pacote"])||colProdR;const ehProd=!!colProdR&&colSvc===colProdR;const colQtd=ehProd?fc(["Quantidade","Qtd"]):null;
    if(!colProf||!colSvc||!colDt)throw new Error("Colunas não reconhecidas.");
    const pv=v=>{if(!v&&v!==0)return 0;return parseFloat(String(v).replace(/[R$\s]/g,"").replace(",","."))||0;};
    const pd=v=>{const s=String(v);const m=s.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);if(m){let[,d2,mo,y]=m;if(y.length===2)y="20"+y;return y+"-"+mo.padStart(2,"0")+"-"+d2.padStart(2,"0");}if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);if(!isNaN(v)){const dd=new Date(Math.round((+v-25569)*86400*1000));return dd.toISOString().slice(0,10);}return null;};
    const result=[];
    for(const r of rows){const prof=String(r[colProf]||"").trim();const svc=normSvc(String(r[colSvc]||"").trim());const dt=pd(r[colDt]);if(!prof||!svc||!dt)continue;const val=colValItem?pv(r[colValItem]):pv(r[colVal]);if(ehProd){const qt=Math.max(1,Math.round(pv(r[colQtd])||1));result.push({id:uid(),prof,svc,val:Math.round(val/qt*100)/100,qt,dt,ehProd:true});}else result.push({id:uid(),prof,svc,val,dt});}
    onP&&onP(90);if(!result.length)throw new Error("Nenhum registro válido.");return result;
  }

  async function runInatImport(){
    if(!inatFile)return;setInatLoading(true);setInatErr("");setInatParsed(null);setInatProgress(10);
    try{
      const rows=await parseExcelInativos(inatFile,p=>setInatProgress(p));
      setInatProgress(100);setInatParsed(rows);
    }catch(e){setInatErr(e.message||"Erro ao ler a planilha.");}
    setInatLoading(false);
  }
  function aplicarInativos(){
    if(!inatParsed)return;
    setClientesInativos(prev=>{
      const byPhone={};
      prev.forEach(c=>{byPhone[c.celular]=c;});
      inatParsed.forEach(novo=>{const existente=byPhone[novo.celular];byPhone[novo.celular]={...novo,contatado:existente?existente.contatado:false};});
      return Object.values(byPhone).sort((a,b)=>b.dias-a.dias);
    });
    addNotif("📋",inatParsed.length+" clientes inativos importados!");
    setInatParsed(null);setInatFile(null);setInatProgress(0);
  }

  // Normaliza celular BR pro formato que o wa.me/a API do WhatsApp esperam (55 + DDD + número, só dígitos).
  function normPhoneBR(v){
    const d=String(v||"").replace(/\D/g,"");
    if(!d||/^0+$/.test(d))return"";
    if(d.length===10||d.length===11)return"55"+d;
    if((d.length===12||d.length===13)&&d.startsWith("55"))return d;
    return"";
  }

  // Relatório AppBarber "Dias Sem vir (Último Agendamento)": Cliente, Último Serviço, Profissional, Data, Dias, Email, Celular.
  async function parseExcelInativos(file,onP){
    if(!window.XLSX){await new Promise((res,rej)=>{const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";s.onload=res;s.onerror=()=>rej(new Error("Falha SheetJS"));document.head.appendChild(s);});}
    const XLSX=window.XLSX;const buf=await file.arrayBuffer();const wb=XLSX.read(buf,{type:"array"});const ws=wb.Sheets[wb.SheetNames[0]];const rows=XLSX.utils.sheet_to_json(ws,{defval:""});onP&&onP(40);
    if(!rows.length)throw new Error("Planilha vazia.");
    const keys=Object.keys(rows[0]);const fc=c=>keys.find(k=>c.some(x=>k.toLowerCase().includes(x.toLowerCase())))||null;
    const colNome=fc(["Cliente"]);const colSvc=fc(["Último Serviço","Ultimo Servico","Serviço"]);const colProf=fc(["Profissional","Prof","Barbeiro"]);
    const colDt=fc(["Data"]);const colDias=fc(["Dias"]);const colEmail=fc(["Email","E-mail"]);const colCel=fc(["Celular","Telefone","WhatsApp"]);
    if(!colNome||!colCel)throw new Error("Colunas não reconhecidas (preciso de Cliente e Celular).");
    const result=[];let semTel=0;
    for(const r of rows){
      const nome=String(r[colNome]||"").trim();const cel=normPhoneBR(r[colCel]);
      if(!nome)continue;
      if(!cel){semTel++;continue;}
      result.push({id:uid(),nome,servico:colSvc?String(r[colSvc]||"").trim():"",prof:colProf?String(r[colProf]||"").trim():"",
        dt:colDt?String(r[colDt]||"").trim():"",dias:colDias?Math.round(parseFloat(r[colDias])||0):0,
        email:colEmail?String(r[colEmail]||"").trim():"",celular:cel,contatado:false});
    }
    onP&&onP(90);if(!result.length)throw new Error("Nenhum registro válido.");result.semTel=semTel;return result;
  }

  async function runImport(){
    if(!pdfFile)return;setPdfLoading(true);setPdfErr("");setPdfParsed(null);setPdfApplied(false);setPdfProgress(10);
    try{
      const rows=await parseExcelFile(pdfFile,p=>setPdfProgress(p));
      setPdfProgress(90);
      const mapped=rows.map(r=>{const b=findBarb(r.prof);return{...r,bId:b?b.id:null,prof:b?b.nome:r.prof};});
      const parsed=groupRows(mapped,prodLst);
      setPdfParsed(parsed);
      const cloned=JSON.parse(JSON.stringify(parsed));
      ["fichas","avulsos","extras","produtos"].forEach(k=>{if(cloned[k])cloned[k]=cloned[k].map(r=>({...r,qtdEdit:1}));});
      setPdfEdit(cloned);
      setPdfProgress(100);
      addNotif("📊",parsed.total+" registros lidos!");
    }catch(e){setPdfErr(e.message||"Erro");setPdfProgress(0);}
    setPdfLoading(false);
  }

  function applyPdf(){
    const src=pdfEdit||pdfParsed;if(!src)return;
    const expand=(rows,mapFn)=>{const out=[];(rows||[]).forEach(r=>{const n=r.qtdEdit||1;for(let i=0;i<n;i++)out.push(mapFn(r));});return out;};
    const newFichas=expand(src.fichas,r=>({id:uid(),bId:r.bId||1,svc:r.svc,dt:r.dt,qt:1,fich:getFichasPorTipo(r.svc),src:"pdf"}));
    const newAvulsos=expand(src.avulsos,r=>({id:uid(),bId:r.bId||1,svc:r.svc,val:r.val,dt:r.dt,qt:1,src:"pdf"}));
    const newExtras=expand(src.extras,r=>({id:uid(),bId:r.bId||1,svc:r.svc,val:r.val,dt:r.dt,assi:false,src:"pdf"}));
    const newProdutos=expand(src.produtos,r=>({id:uid(),bId:r.bId||1,prod:r.prod||r.svc,val:r.val,qt:r.qt||1,dt:r.dt,comissao:r.comissao||0.20,src:"pdf"}));
    if(newFichas.length)setSvcs(s=>[...newFichas,...s]);
    if(newAvulsos.length)setAvul(s=>[...newAvulsos,...s]);
    if(newExtras.length)setExtAv(s=>[...newExtras,...s]);
    if(newProdutos.length)setProd(s=>[...newProdutos,...s]);
    const ids={svcs:newFichas.map(x=>x.id),avul:newAvulsos.map(x=>x.id),extras:newExtras.map(x=>x.id),prod:newProdutos.map(x=>x.id)};
    setLastImportIds(ids);
    setImportHistory(h=>[{id:uid(),dt:new Date().toLocaleString("pt-BR"),fichas:newFichas.length,avulsos:newAvulsos.length,extras:newExtras.length,produtos:newProdutos.length,ids},...h].slice(0,15));
    setPdfApplied(true);addNotif("✅",(newFichas.length+newAvulsos.length+newExtras.length+newProdutos.length)+" registros aplicados!");
  }
  function excluirImportHist(histId){
    const item=importHistory.find(h=>h.id===histId);if(!item)return;
    const totalItem=item.fichas+item.avulsos+item.extras+item.produtos;
    if(!window.confirm("Excluir os "+totalItem+" registros importados em "+item.dt+"?"))return;
    excluirRemoto("svcs",item.ids.svcs);excluirRemoto("avul",item.ids.avul);excluirRemoto("extAv",item.ids.extras);excluirRemoto("prod",item.ids.prod);
    setSvcs(v=>v.filter(x=>!item.ids.svcs.includes(x.id)));
    setAvul(v=>v.filter(x=>!item.ids.avul.includes(x.id)));
    setExtAv(v=>v.filter(x=>!item.ids.extras.includes(x.id)));
    setProd(v=>v.filter(x=>!item.ids.prod.includes(x.id)));
    setImportHistory(h=>h.filter(x=>x.id!==histId));
    addNotif("🗑","Importação de "+item.dt+" removida!");
  }

  function ERow({item,fields,setter,onDel,tipo,children}){return <div className="row"><div style={{display:"contents"}}>{children}</div><button onClick={()=>setEditModal({item,fields,setter,onSave:(tmp)=>{if(setter)setter(arr=>Array.isArray(arr)?arr.map(x=>x.id===tmp.id?tmp:x):arr);setEditModal(null);}})} style={{background:"none",border:"none",cursor:"pointer",color:"#bbb",flexShrink:0,fontSize:12}}>✏️</button><button className="bdel" onClick={()=>{if(onDel)onDel(item.id);else{if(setter)setter(arr=>Array.isArray(arr)?arr.filter(x=>x.id!==item.id):arr);if(tipo)excluirRemoto(tipo,[item.id]);}}}>×</button></div>;}

  if(passwordRecovery)return <ResetPassword/>;
  if(loadAuth)return <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center"}}><style>{CSS}</style><span style={{color:"var(--ink-3)"}}>Carregando...</span></div>;
  if(!session)return <Login onProvisioned={()=>setProfileTick(t=>t+1)}/>;
  if(!user)return <CompleteSignup onDone={()=>setProfileTick(t=>t+1)} onLogout={logout}/>;
  if(loadError)return <div style={{minHeight:"100vh",background:"var(--bg)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}><style>{CSS}</style><div style={{width:"100%",maxWidth:400}}><div className="card" style={{padding:24,textAlign:"center"}}>
    <div style={{fontSize:32,marginBottom:10}}>⚠️</div>
    <div style={{fontWeight:700,marginBottom:8}}>Não consegui carregar seus dados</div>
    <div style={{fontSize:13,color:"var(--ink-2)",marginBottom:4}}>Isso é proposital: por segurança, o app não salva nada até confirmar que carregou seus dados reais primeiro — assim evitamos apagar algo por engano.</div>
    <div style={{fontSize:11,color:"var(--ink-3)",marginBottom:16,fontFamily:"monospace"}}>{loadError}</div>
    <button className="btn" style={{width:"100%"}} onClick={()=>setLoadTick(t=>t+1)}>Tentar de novo</button>
  </div></div></div>;
  if(isDono&&loaded&&barbs.length===0&&!onboardingSkipped)return <OnboardingWizard orgNome={orgNome} meta={meta} txB={txB} txBar={txBar} barbs={barbs} setBarbs={setBarbs} onSaveConfig={(m,tb,tr)=>{setMeta(m);setMetaI(String(m));setTxB(tb);setTxBar(tr);}} onFinish={()=>setOnboardingSkipped(true)} onSkip={()=>setOnboardingSkipped(true)}/>;

  // ── MODO TV ────────────────────────────────────────────────────────────────
  if(tvMode&&isDono)return <div style={{position:"fixed",inset:0,background:"#0d0d1a",color:"#fff",zIndex:1000,display:"flex",flexDirection:"column"}}><style>{CSS}</style>
    <div style={{padding:"14px 28px",borderBottom:"1px solid #ffffff10",display:"flex",justifyContent:"space-between",alignItems:"center"}}><div style={{fontSize:20,fontWeight:800}}>{orgNome} <span style={{background:"#ff000020",border:"1px solid #ff000060",color:"#ff6b6b",padding:"2px 9px",borderRadius:20,fontSize:10,fontWeight:700,marginLeft:8}}>AO VIVO</span></div><button onClick={()=>setTvMode(false)} style={{background:"#ffffff15",border:"1px solid #ffffff30",color:"#fff",borderRadius:11,padding:"6px 14px",cursor:"pointer",fontSize:12}}>Sair</button></div>
    <div style={{flex:1,display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:16,padding:"16px 28px",overflow:"hidden"}}>
      <div style={{background:"#ffffff0a",border:"1px solid #ffffff15",borderRadius:16,padding:16,gridRow:"span 2",overflowY:"auto"}}><div style={{fontSize:11,color:"#ffffff60",fontWeight:600,textTransform:"uppercase",letterSpacing:1,marginBottom:10}}>🏆 Ranking</div>{calcB.map((b,i)=><div key={b.id} style={{marginBottom:12}}><div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}><span style={{fontSize:18,width:26}}>{i===0?"🥇":i===1?"🥈":i===2?"🥉":i+1}</span><BAv b={getB(b.id)} size={32}/><div style={{flex:1}}><div style={{fontWeight:700,color:"#fff",fontSize:13}}>{b.nome.split(" ")[0]}</div><div style={{fontSize:11,color:"#ffffff60"}}>{b.ftot}pts · {b.atend} atend</div></div><div style={{fontSize:15,fontWeight:800,color:b.cor}}>{R(b.totCBon)}</div></div><div style={{background:"#ffffff10",borderRadius:11,height:4}}><div style={{height:4,borderRadius:11,background:b.cor,width:Math.min(100,(b.totCBon/maxC)*100)+"%"}}/></div></div>)}</div>
      <div style={{background:"#ffffff0a",border:"1px solid #ffffff15",borderRadius:16,padding:16}}><div style={{fontSize:11,color:"#ffffff60",fontWeight:600,textTransform:"uppercase",letterSpacing:1,marginBottom:6}}>💰 Faturamento</div><div style={{fontSize:38,fontWeight:900,color:"#7c93ff"}}>{R(fat)}</div><div style={{fontSize:12,color:fat>=meta?"#4ade80":"#facc15",marginTop:6}}>{((fat/meta)*100).toFixed(1)}% da meta · {falta>0?"Falta "+R(falta):"✅ META BATIDA!"}</div></div>
      <div style={{background:"#ffffff0a",border:"1px solid #ffffff15",borderRadius:16,padding:16}}><div style={{fontSize:11,color:"#ffffff60",fontWeight:600,textTransform:"uppercase",letterSpacing:1,marginBottom:6}}>📅 Hoje</div><div style={{fontSize:38,fontWeight:900,color:"#facc15"}}>{R(fatHjVal)}</div><div style={{fontSize:12,color:"#ffffff60",marginTop:6}}>Meta dia: {R(metaDia)}</div></div>
      <div style={{background:"#ffffff0a",border:"1px solid #ffffff15",borderRadius:16,padding:16}}><div style={{fontSize:11,color:"#ffffff60",fontWeight:600,textTransform:"uppercase",letterSpacing:1,marginBottom:6}}>📈 Projeção</div><div style={{fontSize:38,fontWeight:900,color:proj>=meta?"#4ade80":"#facc15"}}>{R(proj)}</div></div>
      <div style={{background:"#ffffff0a",border:"1px solid #ffffff15",borderRadius:16,padding:16}}><div style={{fontSize:11,color:"#ffffff60",fontWeight:600,textTransform:"uppercase",letterSpacing:1,marginBottom:8}}>⭐ Upsells</div>{calcB.map(b=><div key={b.id} style={{display:"flex",alignItems:"center",gap:6,marginBottom:7}}><BAv b={getB(b.id)} size={20}/><span style={{flex:1,fontSize:12,color:"#ffffffcc"}}>{b.nome.split(" ")[0]}</span><span style={{fontSize:12,fontWeight:700,color:"#0284c7"}}>{b.qExt}ext</span><span style={{fontSize:12,fontWeight:700,color:"#d97706",marginLeft:4}}>{b.qProd}prd</span></div>)}</div>
    </div>
  </div>;

  // ── LAYOUT PRINCIPAL ───────────────────────────────────────────────────────
  return <div className="shell" style={{position:"relative"}}><style>{CSS}</style>
    {editModal&&<EditModal item={editModal.item} fields={editModal.fields} barbs={barbs} onSave={tmp=>{editModal.onSave(tmp);setEditModal(null);}} onClose={()=>setEditModal(null)}/>}
    {ss==="saving"&&<div className="toast" style={{color:"#d97706"}}>Salvando...</div>}
    {ss==="saved"&&<div className="toast">Salvo{sv?" às "+sv:""}</div>}
    {ss==="err"&&<div className="toast" style={{background:"#fef2f2",border:"1px solid #fecaca",color:"#dc2626",display:"flex",alignItems:"center",gap:10,maxWidth:340}}><span>⚠️ Não salvou: {saveErrMsg}</span><button className="btn bsm" style={{background:"#dc2626",flexShrink:0}} onClick={()=>{lancErrRef.current=false;setSs("saving");setSaveRetryTick(t=>t+1);}}>Tentar de novo</button></div>}
    {notifs.length>0&&<div style={{position:"fixed",bottom:20,right:20,zIndex:998,maxWidth:280}}>{notifs.map(n=><div key={n.id} style={{background:"linear-gradient(135deg,#1a1a2e,#2d2d4e)",border:"1px solid #3b5bfd40",color:"#fff",borderRadius:11,padding:"9px 14px",marginTop:7,fontSize:13,fontWeight:600}}>{n.icon} {n.msg}</div>)}</div>}

    <aside className="sb">
      <div className="sblogo">{orgLogoUrl?<img src={orgLogoUrl} alt={orgNome} style={{maxHeight:38,maxWidth:"100%",display:"block",margin:"0 auto"}}/>:<div className="brand" style={{fontSize:17}}>{orgNome}</div>}</div>
      <nav className="sbnav">{isDono?GRUPOS_DONO.map(g=>g.itens?
        <div key={g.nome}>
          <div className="ni" style={{cursor:"pointer"}} onClick={()=>setNavAberto(n=>({...n,[g.nome]:!n[g.nome]}))}>
            {aIcon(g.itens[0])}<span style={{flex:1}}>{g.nome}</span>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" style={{transform:navAberto[g.nome]?"rotate(180deg)":"none",transition:"transform .15s",opacity:.7,flexShrink:0}}><polyline points="6 9 12 15 18 9"/></svg>
          </div>
          {navAberto[g.nome]&&g.itens.map(k=><div key={k} className={"ni"+(aba===k?" on":"")} style={{paddingLeft:40}} onClick={()=>setAba(k)}>{aIcon(k)}<span>{ABAS_DONO.find(([kk])=>kk===k)?.[1]}</span></div>)}
        </div>
        :<div key={g.k} className={"ni"+(aba===g.k?" on":"")} onClick={()=>setAba(g.k)}>{aIcon(g.k)}<span>{ABAS_DONO.find(([kk])=>kk===g.k)?.[1]}</span></div>
      ):ABAS_BARB.map(([k,v])=><div key={k} className={"ni"+(aba===k?" on":"")} onClick={()=>setAba(k)}>{aIcon(k)}<span>{v}</span></div>)}</nav>
      <div className="sbft"><div className="sfui"><div className="sfav">{isBarb&&getB(user.bId)?.foto?.length>50?<img src={getB(user.bId).foto} style={{width:"100%",height:"100%",objectFit:"cover"}} alt=""/>:user.nome.charAt(0)}</div><div><div className="sfnm">{user.nome.split(" ")[0]}</div><div className="sfrole">{isDono?"Dono":"Barbeiro"}</div></div></div><div className="ni" style={{padding:"7px 0",color:"#ff6b6b",cursor:"pointer"}} onClick={logout}>{ICO.sair}<span style={{fontSize:12}}>Sair</span></div></div>
    </aside>

    <div className="main">
      <div className="tb">
        <div className="tbt">{aTit(aba)}</div>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          <select className="inp" style={{width:"auto",fontSize:12,padding:"5px 8px"}} value={mes} onChange={e=>setMes(+e.target.value)}>{MESES.map((m,i)=><option key={i} value={i}>{m}</option>)}</select>
          <select className="inp" style={{width:"auto",fontSize:12,padding:"5px 8px"}} value={ano} onChange={e=>setAno(+e.target.value)}>{[2023,2024,2025,2026,2027].map(a=><option key={a}>{a}</option>)}</select>
          <button className="bg bsm" onClick={abrirAvisos} style={{position:"relative"}} title="Avisos">🔔{naoLidos>0&&<span style={{position:"absolute",top:-5,right:-5,background:"#dc2626",color:"#fff",borderRadius:11,fontSize:10,fontWeight:700,padding:"1px 5px",lineHeight:"14px"}}>{naoLidos}</span>}</button>
          <button className="bg bsm" onClick={()=>window.location.reload()}>🔄</button>
          <button className="thtg" onClick={()=>setTema(t=>t==="dark"?"light":"dark")} title={tema==="dark"?"Tema claro":"Tema escuro"}>{tema==="dark"?"☀️":"🌙"}</button>
          {isDono&&<button className="btn bsm" style={{background:"#1a1a2e"}} onClick={()=>setTvMode(true)}>TV</button>}
        </div>
      </div>
      {showAvisos&&<div className="card" style={{position:"fixed",top:58,right:16,width:"min(400px, calc(100vw - 32px))",maxHeight:"75vh",overflowY:"auto",zIndex:500,boxShadow:"0 10px 40px #0003",padding:16}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}><Hd style={{marginBottom:0}}>🔔 Avisos</Hd><button className="bg bsm" onClick={()=>setShowAvisos(false)}>Fechar</button></div>
        {!pushOn&&<div style={{background:"#eef1ff",border:"1px solid #c7d2fe",borderRadius:11,padding:"10px 12px",marginBottom:12,fontSize:12,color:"#3b5bfd"}}>
          <div style={{fontWeight:700,marginBottom:4}}>Receba o resumo do dia no celular</div>
          {isIOS&&!instalado?<div>No iPhone: toque em <b>Compartilhar (□↑)</b> → <b>Adicionar à Tela de Início</b>. Depois abra o Iconic pelo ícone novo e ative aqui.</div>:<button className="btn bsm" onClick={ativarNotificacoes}>Ativar notificações</button>}
          {pushMsg&&<div style={{marginTop:6}}>{pushMsg}</div>}
        </div>}
        {pushOn&&pushMsg&&<div style={{fontSize:12,color:"#059669",marginBottom:10}}>{pushMsg}</div>}
        {(isDono?avisos:meusAvisos).length===0?<div style={{fontSize:12,color:"var(--ink-3)"}}>Nenhum aviso ainda. O resumo do dia chega todo dia às 6:00.</div>:
          (isDono?avisos:meusAvisos).map(a=><div key={a.id} style={{padding:"10px 0",borderTop:"1px solid #f0f0f0"}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:8}}><div style={{fontWeight:700,fontSize:13}}>{a.titulo}</div><div style={{fontSize:11,color:"var(--ink-3)",whiteSpace:"nowrap"}}>{a.dt.split("-").reverse().slice(0,2).join("/")}</div></div>
            <div style={{fontSize:12,color:"#444",whiteSpace:"pre-line",marginTop:3}}>{a.corpo}</div>
          </div>)}
      </div>}
      <div className="pb">

{/* ─── DASHBOARD ─── */}
{aba==="dash"&&<div style={{display:"flex",flexDirection:"column",gap:14}}>

  {/* ── RESUMO DO MÊS ── */}
  <HeroStat lbl={MESES[mes]+" "+ano+" · dia "+dAt+" de "+dim} val={R(fat)} delta={cresc}>
    <div style={{fontSize:12,color:"#8a97b8",marginTop:4}}>de {R(meta)} de meta</div>
    {isDono&&<div style={{display:"flex",gap:6,alignItems:"flex-end",marginTop:12}}>
      <div><span className="lbl" style={{color:"#8a97b8"}}>Meta do mês</span><input className="inp" type="number" style={{width:120,fontSize:13}} value={metaI} onChange={e=>setMetaI(e.target.value)}/></div>
      <button className="btn bsm" onClick={()=>setMeta(parseFloat(metaI)||meta)}>Salvar</button>
    </div>}
    <div style={{marginTop:16}}><div style={{background:"#ffffff1a",borderRadius:4,height:8}}><div style={{height:8,borderRadius:4,width:Math.min(100,(fat/meta*100)||0)+"%",background:(fat/meta*100)>=100?"#4ade80":"var(--pri-lt)",transition:"width .8s"}}/></div></div>
    <div className="g4" style={{marginTop:16}}>
      {[{l:"Falta para a meta",v:falta===0?"✓ Meta batida":R(falta),c:falta===0?"#4ade80":"#f87171"},
        {l:"Projeção do mês",v:R(proj),c:proj>=meta?"#4ade80":"#fbbf24"},
        {l:"Ritmo",v:(ritmo>=0?"+":"−")+Math.abs(ritmo).toFixed(1)+"%",c:ritmo>=0?"#4ade80":"#f87171"},
        {l:"Meta por dia",v:R(metaDia),c:"#fff"}].map((k,i)=>
        <div key={i} style={{padding:"11px 13px",background:"#ffffff0d",border:"1px solid #ffffff14",borderRadius:11}}>
          <div style={{fontSize:10,color:"#8a97b8",fontWeight:600,textTransform:"uppercase",letterSpacing:".06em"}}>{k.l}</div>
          <div style={{fontSize:17,fontWeight:800,color:k.c,marginTop:4}}>{k.v}</div>
        </div>)}
    </div>
  </HeroStat>

  {/* ── METAS POR CATEGORIA ── */}
  {(()=>{
    const cats=[
      {k:"assin",l:"💳 Assinatura",cor:"#d97706",val:tPote,meta:metaCat.assin,tm:ticketCat.assin},
      {k:"avulso",l:"✂️ Avulso",cor:"#3b5bfd",val:tSvcU,meta:metaCat.avulso,tm:ticketCat.avulso},
      {k:"extras",l:"✨ Extras",cor:"#0284c7",val:tExt,meta:metaCat.extras,tm:ticketCat.extras},
      {k:"prod",l:"🛍️ Produtos",cor:"#059669",val:tProdBruto,meta:metaCat.prod,tm:ticketCat.prod},
    ];
    if(!cats.some(c=>c.meta>0))return null;
    return <div className="card">
      <Hd style={{marginBottom:12}}>Metas por categoria</Hd>
      <div className="g2">
        {cats.map(c=>c.meta>0?
          <div key={c.k}>
            <PB val={c.val} max={c.meta} cor={c.cor} lbl={c.l+" — "+R(c.val)+" / "+R(c.meta)} pct sub={c.val>=c.meta?"✓ Meta batida":"Falta "+R(c.meta-c.val)}/>
            <div style={{fontSize:10.5,color:"var(--ink-3)",marginTop:3}}>Ticket médio por atendimento: <b style={{color:"var(--ink-2)"}}>{R(c.tm)}</b></div>
          </div>
          :<div key={c.k} style={{opacity:.5}}><div style={{fontSize:11,marginBottom:3}}>{c.l}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>Sem meta cadastrada</div></div>
        )}
      </div>
    </div>;
  })()}

  {/* ── COMPOSIÇÃO DO FATURAMENTO ── */}
  <div className="g4">
    <KPI lbl="💳 Assinatura" val={R(tPote)} cor="#d97706" glow sub={fat>0?((tPote/fat)*100).toFixed(0)+"% do faturamento":null}/>
    <KPI lbl="✂️ Avulso + Extras" val={R(tSvcU+tExt)} cor="#3b5bfd" glow sub={fat>0?((tSvcU+tExt)/fat*100).toFixed(0)+"% do faturamento":null}/>
    <KPI lbl="🛍️ Produtos" val={R(tProdBruto)} cor="#059669" glow sub={fat>0?((tProdBruto/fat)*100).toFixed(0)+"% do faturamento":null}/>
    <KPI lbl="🚀 Sem assinatura" val={R(tSvcU+tExt+tProdBruto)} cor="#0284c7" glow sub="avulso + extras + produtos"/>
  </div>

  {/* ── DISTRIBUIÇÃO DO FATURAMENTO ── */}
  {(()=>{
    const dist=[{name:"Assinatura",key:"pote",value:tPote,cor:"#d97706",emoji:"💳"},{name:"Avulso",key:"svc",value:tSvcU,cor:"#3b5bfd",emoji:"✂️"},{name:"Extras",key:"ext",value:tExt,cor:"#0284c7",emoji:"✨"},{name:"Produtos",key:"prod",value:tProdBruto,cor:"#059669",emoji:"🛍️"}].filter(x=>x.value>0);
    if(!dist.length)return null;
    const catDelta=k=>catAnt[k]>0?((catAtual[k]-catAnt[k])/catAnt[k])*100:null;
    return <div className="card">
      <Hd>Distribuição do faturamento</Hd>
      <div style={{marginBottom:16}}><SegmentedBar itens={dist.map(x=>({val:x.value,cor:x.cor}))}/></div>
      <div style={{display:"flex",alignItems:"center",gap:18,flexWrap:"wrap"}}>
        <div style={{width:190,height:190,flexShrink:0,position:"relative"}}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={dist} dataKey="value" nameKey="name" innerRadius={58} outerRadius={86} paddingAngle={2} stroke="none">
                {dist.map(x=><Cell key={x.name} fill={x.cor}/>)}
              </Pie>
              <Tooltip content={<CT/>}/>
            </PieChart>
          </ResponsiveContainer>
          <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",pointerEvents:"none"}}>
            <div style={{fontSize:10,color:"var(--ink-3)",fontWeight:600,textTransform:"uppercase",letterSpacing:".07em"}}>Total</div>
            <div style={{fontSize:17,fontWeight:800,color:"var(--ink)"}}>{R(fat)}</div>
          </div>
        </div>
        <div style={{flex:1,minWidth:220}}>
          {dist.map(x=><CatRow key={x.name} icon={x.emoji} cor={x.cor} titulo={x.name} sub={fat>0?((x.value/fat)*100).toFixed(0)+"% do faturamento":null} val={R(x.value)} delta={catDelta(x.key)}/>)}
        </div>
      </div>
      <div style={{fontSize:10.5,color:"var(--ink-3)",marginTop:8}}>Variação compara o mesmo período (dia 1 a {dAt}) com o mês anterior.</div>
    </div>;
  })()}
  <div className="g4">
    <KPI lbl="Faturado hoje" val={R(fatHjVal)} cor="#0284c7"/>
    <KPI lbl="Ticket médio" val={R(ticketM)}/>
    <KPI lbl="Atendimentos" val={aM.reduce((a,s)=>a+s.qt,0)+[...eM,...eAM].length+lM.length}/>
    <KPI lbl="🎁 Bônus da equipe" val={R(tBon)} cor="#d97706"/>
  </div>

  {/* ── COMPARATIVO COM O MÊS PASSADO (MESMO PERÍODO) ── */}
  {(()=>{
    const dados=Array.from({length:dAt},(_,i)=>({
      dia:String(i+1),
      [MESES[mes]]:Math.round(gDia.slice(0,i+1).reduce((a,x)=>a+x.tot,0)),
      [MESES[mA2]]:Math.round(gDiaAnt.slice(0,i+1).reduce((a,v)=>a+v,0))
    }));
    const dif=fat-fatAntMesmoPeriodo;
    const difPct=fatAntMesmoPeriodo>0?(dif/fatAntMesmoPeriodo)*100:0;
    const cats=[
      {l:"Assinatura",c:"#d97706",at:catAtual.pote,an:catAnt.pote},
      {l:"Avulso + Extras",c:"#3b5bfd",at:catAtual.svc+catAtual.ext,an:catAnt.svc+catAnt.ext},
      {l:"Produtos",c:"#059669",at:catAtual.prod,an:catAnt.prod},
    ].map(c=>({...c,dif:c.at-c.an})).sort((a,b)=>Math.abs(b.dif)-Math.abs(a.dif));
    const principal=cats[0];
    return <div className="card">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:10,marginBottom:14}}>
        <div>
          <Hd style={{marginBottom:2}}>Comparativo com o mês passado</Hd>
          <div style={{fontSize:11.5,color:"var(--ink-3)"}}>Mesmo período: do dia 1 até o dia {dAt}</div>
        </div>
        {fatAntMesmoPeriodo>0&&<div style={{textAlign:"right"}}>
          <div style={{fontSize:20,fontWeight:800,color:dif>=0?"#059669":"#dc2626",letterSpacing:"-.02em"}}>{dif>=0?"+":"−"}{R(Math.abs(dif))}</div>
          <div style={{fontSize:11.5,color:"var(--ink-3)"}}>{difPct>=0?"+":"−"}{Math.abs(difPct).toFixed(1)}% vs {MESES[mA2]}</div>
        </div>}
      </div>
      <div className="g2" style={{marginBottom:14}}>
        <div style={{padding:"12px 14px",background:"#eef1ff",border:"1px solid #c7d2fe",borderRadius:11}}>
          <div style={{display:"flex",alignItems:"center",gap:7}}><span style={{width:9,height:9,borderRadius:3,background:"#3b5bfd"}}/><span style={{fontSize:11,color:"#3b5bfd",fontWeight:700,textTransform:"uppercase",letterSpacing:".05em"}}>{MESES[mes]} (até dia {dAt})</span></div>
          <div style={{fontSize:22,fontWeight:800,color:"#3b5bfd",marginTop:5}}>{R(fat)}</div>
        </div>
        <div style={{padding:"12px 14px",background:"var(--surface-2)",border:"1px solid var(--bd)",borderRadius:11}}>
          <div style={{display:"flex",alignItems:"center",gap:7}}><span style={{width:9,height:9,borderRadius:3,background:"#98a2b3"}}/><span style={{fontSize:11,color:"var(--ink-2)",fontWeight:700,textTransform:"uppercase",letterSpacing:".05em"}}>{MESES[mA2]} (mesmo período)</span></div>
          <div style={{fontSize:22,fontWeight:800,color:"var(--ink-2)",marginTop:5}}>{R(fatAntMesmoPeriodo)}</div>
        </div>
      </div>
      {fatAntMesmoPeriodo>0&&dif!==0&&<div style={{padding:"10px 14px",background:dif>=0?"#f0fdf4":"#fef2f2",border:`1px solid ${dif>=0?"#bbf7d0":"#fecaca"}`,borderRadius:11,fontSize:12.5,color:"#344054",marginBottom:14,lineHeight:1.5}}>
        O faturamento ficou {dif>=0?"maior":"menor"} principalmente por <b style={{color:principal.c}}>{principal.l}</b>, que {principal.dif>=0?"subiu":"caiu"} {R(Math.abs(principal.dif))} vs {MESES[mA2]}.
      </div>}
      <div style={{marginBottom:14}}>
        {cats.map((c,i)=><div key={i} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 0",borderBottom:i<cats.length-1?"1px solid var(--bd)":"none"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={{width:9,height:9,borderRadius:3,background:c.c,flexShrink:0}}/>
            <span style={{fontSize:13,fontWeight:600}}>{c.l}</span>
          </div>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:13,fontWeight:700,color:c.dif>=0?"#059669":"#dc2626"}}>{c.dif>=0?"+":"−"}{R(Math.abs(c.dif))}</div>
            <div style={{fontSize:10.5,color:"var(--ink-3)"}}>{R(c.an)} → {R(c.at)}</div>
          </div>
        </div>)}
      </div>
      <ResponsiveContainer width="100%" height={230}>
        <AreaChart data={dados} margin={{top:6,right:12,left:-14,bottom:0}}>
          <defs><linearGradient id="gCmp" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3b5bfd" stopOpacity={0.24}/><stop offset="100%" stopColor="#3b5bfd" stopOpacity={0}/></linearGradient></defs>
          <CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/>
          <XAxis dataKey="dia" tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} interval={Math.max(0,Math.floor(dAt/10))}/>
          <YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>0?Math.round(v/1000)+"k":"0"}/>
          <Tooltip content={<CT/>} cursor={{stroke:"#cbd5e1",strokeDasharray:"4 4"}}/>
          <Area type="monotone" dataKey={MESES[mA2]} stroke="var(--ink-3)" strokeWidth={2} strokeDasharray="5 4" fill="none" dot={false}/>
          <Area type="monotone" dataKey={MESES[mes]} stroke="#3b5bfd" strokeWidth={2.6} fill="url(#gCmp)" dot={false} activeDot={{r:5,strokeWidth:2,stroke:"#fff"}}/>
        </AreaChart>
      </ResponsiveContainer>
    </div>;
  })()}

  {/* ── META QUINZENAL ── */}
  {(()=>{
    const metaQuinz=meta*0.6;
    const realizadoAte15=gDia.slice(0,15).reduce((a,d)=>a+d.tot,0);
    const bateu=realizadoAte15>=metaQuinz;
    const faltaQuinz=Math.max(0,metaQuinz-realizadoAte15);
    return <div className="card" style={{borderLeft:"4px solid "+(bateu?"#059669":dAt>15?"#dc2626":"#d97706")}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:12}}>
        <Hd style={{marginBottom:0}}>📆 Meta quinzenal (dia 15) — 60% da meta mensal</Hd>
        <span style={{fontSize:11,color:"var(--ink-3)"}}>{dAt<15?"Faltam "+(15-dAt)+" dia(s) até o corte":dAt===15?"Hoje é o corte":"Corte já passou"}</span>
      </div>
      <div className="g3" style={{marginBottom:12}}>
        {[{l:"Meta (60%)",v:R(metaQuinz),c:"#3b5bfd",bg:"#eef1ff"},
          {l:"Realizado até dia 15",v:R(realizadoAte15),c:bateu?"#059669":"#d97706",bg:bateu?"#f0fdf4":"#fffbeb"},
          {l:"Falta",v:bateu?"✓":R(faltaQuinz),c:bateu?"#059669":"#dc2626",bg:bateu?"#f0fdf4":"#fef2f2"}].map((k,i)=>
          <div key={i} style={{padding:"11px 13px",background:k.bg,borderRadius:11}}>
            <div style={{fontSize:10,color:k.c,fontWeight:700,textTransform:"uppercase",letterSpacing:".05em"}}>{k.l}</div>
            <div style={{fontSize:18,fontWeight:800,color:k.c,marginTop:4}}>{k.v}</div>
          </div>)}
      </div>
      <PB val={realizadoAte15} max={metaQuinz} cor={bateu?"#059669":"#3b5bfd"} pct lg/>
    </div>;
  })()}

  {/* ── EVOLUÇÃO ── */}
  {(()=>{
    const ult=fat6[fat6.length-1]?.Total||0;const pen=fat6[fat6.length-2]?.Total||0;
    const varPct=pen>0?((ult-pen)/pen)*100:0;
    return <div className="card">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:10,marginBottom:6}}>
        <Hd style={{marginBottom:0}}>Faturamento — últimos 6 meses</Hd>
        <div style={{display:"flex",alignItems:"center",gap:9}}>
          <span style={{fontSize:19,fontWeight:800,color:"var(--ink)",letterSpacing:"-.02em"}}>{R(ult)}</span>
          {pen>0&&<DB v={varPct}/>}
        </div>
      </div>
      <ResponsiveContainer width="100%" height={215}>
        <AreaChart data={fat6} margin={{top:18,right:12,left:-14,bottom:0}}>
          <defs><linearGradient id="gFat" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3b5bfd" stopOpacity={0.26}/><stop offset="100%" stopColor="#3b5bfd" stopOpacity={0}/></linearGradient></defs>
          <CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/>
          <XAxis dataKey="label" tick={{fill:"var(--ink-3)",fontSize:11}} tickLine={false} axisLine={false} dy={4}/>
          <YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>0?Math.round(v/1000)+"k":"0"}/>
          <Tooltip content={<CT/>} cursor={{stroke:"#cbd5e1",strokeDasharray:"4 4"}}/>
          <Area type="monotone" dataKey="Total" stroke="#3b5bfd" strokeWidth={2.6} fill="url(#gFat)" dot={{r:3.5,fill:"#3b5bfd",strokeWidth:2,stroke:"#fff"}} activeDot={{r:5.5,strokeWidth:2,stroke:"#fff"}} label={{position:"top",fontSize:10,fill:"var(--ink-3)",formatter:v=>v>0?Math.round(v/1000)+"k":""}}/>
        </AreaChart>
      </ResponsiveContainer>
    </div>;
  })()}

  <div className="card">
    <Hd>Faturamento diário de {MESES[mes]}</Hd>
    <ResponsiveContainer width="100%" height={175}>
      <BarChart data={gDia} margin={{top:8,right:4,left:-18,bottom:0}} barCategoryGap="22%">
        <CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/>
        <XAxis dataKey="dia" tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} interval={3}/>
        <YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>0?Math.round(v/1000)+"k":""}/>
        <Tooltip content={<CT/>} cursor={{fill:"#3b5bfd0d"}}/>
        <ReferenceLine y={metaDia} stroke="#dc2626" strokeDasharray="4 2" strokeWidth={1.5}/>
        <Bar dataKey="pote" name="Assinatura" stackId="a" fill="#d97706"/>
        <Bar dataKey="svc" name="Serviços" stackId="a" fill="#3b5bfd"/>
        <Bar dataKey="ext" name="Extras" stackId="a" fill="#0284c7"/>
        <Bar dataKey="prod" name="Produtos" stackId="a" fill="#059669" radius={[4,4,0,0]}/>
      </BarChart>
    </ResponsiveContainer>
    <div style={{display:"flex",gap:14,flexWrap:"wrap",marginTop:8,justifyContent:"center"}}>
      {[["Assinatura","#d97706"],["Serviços","#3b5bfd"],["Extras","#0284c7"],["Produtos","#059669"],["Meta do dia","#dc2626"]].map(([l,c])=>
        <div key={l} style={{display:"flex",alignItems:"center",gap:5,fontSize:11,color:"var(--ink-2)"}}><span style={{width:8,height:8,borderRadius:2,background:c}}/>{l}</div>)}
    </div>
  </div>

  {/* ── FILTRO POR PERÍODO ── */}
  {isDono&&(()=>{
    const inRange=dt=>dt>=filtDe&&dt<=filtAte;
    const pP=pote.filter(e=>inRange(e.dt)).reduce((a,e)=>a+e.val,0);
    const aP=avul.filter(s=>inRange(s.dt)).reduce((a,s)=>a+s.val*s.qt,0)+lote.filter(l=>inRange(l.dt)).reduce((a,l)=>a+l.vb,0);
    const eP=[...ext,...extAv].filter(e=>inRange(e.dt)).reduce((a,e)=>a+e.val,0);
    const prP=prod.filter(p=>inRange(p.dt)).reduce((a,p)=>a+p.val*p.qt,0);
    const totP=pP+aP+eP+prP;
    return <div className="card">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10,marginBottom:14}}>
        <Hd style={{marginBottom:0}}>📅 Faturamento por período</Hd>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          <input type="date" className="inp" style={{width:"auto",fontSize:12,padding:"6px 9px"}} value={filtDe} onChange={e=>setFiltDe(e.target.value)}/>
          <span style={{fontSize:11,color:"var(--ink-3)"}}>até</span>
          <input type="date" className="inp" style={{width:"auto",fontSize:12,padding:"6px 9px"}} value={filtAte} onChange={e=>setFiltAte(e.target.value)}/>
        </div>
      </div>
      <div className="g4">
        {[{l:"💳 Assinatura",v:pP,c:"#d97706",bg:"#fffbeb"},{l:"✂️ Avulso",v:aP,c:"#3b5bfd",bg:"#eef1ff"},
          {l:"⭐ Extras",v:eP,c:"#0284c7",bg:"#f0f9ff"},{l:"🛍️ Produtos",v:prP,c:"#059669",bg:"#f0fdf4"}].map((k,i)=>
          <div key={i} style={{padding:"11px 13px",background:k.bg,borderRadius:11}}>
            <div style={{fontSize:10,color:k.c,fontWeight:700,textTransform:"uppercase",letterSpacing:".05em"}}>{k.l}</div>
            <div style={{fontSize:17,fontWeight:800,color:k.c,marginTop:4}}>{R(k.v)}</div>
          </div>)}
      </div>
      <div style={{marginTop:12,padding:"12px 14px",background:"#101828",borderRadius:11,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <span style={{fontSize:11,color:"var(--ink-3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em"}}>Total no período</span>
        <span style={{fontSize:20,fontWeight:800,color:"#fff"}}>{R(totP)}</span>
      </div>
    </div>;
  })()}

  {/* ── EQUIPE ── */}
  <div className="g2">
    <div className="card">
      <Hd>🏆 Ranking da equipe</Hd>
      <div style={{fontSize:10.5,color:"var(--ink-3)",marginBottom:12}}>Barra: comissão por linha — assinatura, avulso+extras, produtos e bônus.</div>
      {calcB.map((b,i)=>{
        const segs=[{v:b.cPote,c:"#d97706"},{v:b.cAv,c:"#3b5bfd"},{v:b.fPr,c:"#059669"},{v:b.bonTotal,c:"#7c3aed"}].filter(s=>s.v>0);
        const totSeg=b.totCBon||1;
        return <div key={b.id} style={{marginBottom:13}}>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:6}}>
            <span style={{width:22,height:22,borderRadius:"50%",background:i===0?"#d97706":i===1?"#98a2b3":i===2?"#b45309":"#f2f4f7",color:i<3?"#fff":"#98a2b3",display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700,flexShrink:0}}>{i+1}</span>
            <BAv b={getB(b.id)} size={32} fs={13}/>
            <div style={{flex:1,minWidth:0}}><div style={{fontWeight:600,fontSize:13}}>{b.nome.split(" ")[0]}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>{b.ftot}pts · {b.atend} atend</div></div>
            <div style={{textAlign:"right"}}><div style={{fontSize:15,fontWeight:700,color:b.cor}}>{R(b.totCBon)}</div><DB v={b.crescB}/></div>
          </div>
          <div style={{height:8,borderRadius:4,background:"var(--bd)",overflow:"hidden"}}>
            <div style={{display:"flex",height:"100%",width:Math.min(100,(b.totCBon/maxC)*100)+"%"}}>
              {segs.map((s,si)=><div key={si} style={{width:(s.v/totSeg*100)+"%",background:s.c}}/>)}
            </div>
          </div>
        </div>;
      })}
      <div style={{display:"flex",gap:12,flexWrap:"wrap",marginTop:4}}>
        {[["Assinatura","#d97706"],["Avulso+Extras","#3b5bfd"],["Produtos","#059669"],["Bônus","#7c3aed"]].map(([l,c])=>
          <div key={l} style={{display:"flex",alignItems:"center",gap:5,fontSize:10.5,color:"var(--ink-3)"}}><span style={{width:8,height:8,borderRadius:2,background:c}}/>{l}</div>)}
      </div>
    </div>
    {isDono&&(()=>{
      const partic=calcB.map(b=>{const bruto=tPote*b.pct+b.fAv+b.fEx+b.fPrBruto;return{...b,bruto,pctFat:fat>0?(bruto/fat)*100:0};}).sort((a,b2)=>b2.bruto-a.bruto);
      return <div className="card">
        <Hd>📊 Participação no faturamento</Hd>
        {partic.map(b=><div key={b.id} style={{marginBottom:13}}>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:6}}>
            <BAv b={getB(b.id)} size={30} fs={12}/>
            <span style={{flex:1,fontSize:13,fontWeight:600,minWidth:0}}>{b.nome.split(" ")[0]}</span>
            <span style={{fontSize:11,color:"var(--ink-3)"}}>{R(b.bruto)}</span>
            <span style={{fontSize:15,fontWeight:800,color:b.cor,minWidth:54,textAlign:"right"}}>{b.pctFat.toFixed(1)}%</span>
          </div>
          <PB val={b.pctFat} max={100} cor={b.cor} pct={false}/>
        </div>)}
      </div>;
    })()}
  </div>
</div>}

{/* ─── PUMP ─── */}
{aba==="pump"&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div style={{background:"linear-gradient(135deg,#1a1a2e,#2d1b4e)",borderRadius:12,padding:"16px 20px",display:"flex",alignItems:"center",gap:14}}><div style={{fontSize:34}}>⚡</div><div><div style={{fontSize:17,fontWeight:800,color:"#fff"}}>PUMP <span style={{color:"#7c93ff",fontSize:12,fontWeight:500}}>— Motor de Performance</span></div><div style={{fontSize:12,color:"#ffffff60",marginTop:2}}>Análise completa por barbeiro</div></div></div>
  {isDono&&<div className="card"><Hd>📊 Divisão do pote — {tFich} fichas · {R(tPote)}</Hd>
    <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:380}}><thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["Barbeiro","Fichas","% Pote","Bruto","Comissão ("+txB+"%)"].map(h=><th key={h} style={{textAlign:"left",padding:"5px 8px",fontSize:10,color:"var(--ink-3)",fontWeight:600}}>{h}</th>)}</tr></thead>
      <tbody>{calcB.map(b=><tr key={b.id} style={{borderBottom:"1px solid var(--bd-2)"}}><td style={{padding:"7px 8px"}}><div style={{display:"flex",alignItems:"center",gap:6}}><BAv b={getB(b.id)} size={22} fs={10}/><span style={{fontWeight:600}}>{b.nome.split(" ")[0]}</span></div></td><td style={{padding:"7px 8px",color:"#d97706",fontWeight:700}}>{b.ftot}pts</td><td style={{padding:"7px 8px",color:"var(--ink-3)"}}>{(b.pct*100).toFixed(2)}%</td><td style={{padding:"7px 8px"}}>{R(tPote*b.pct)}</td><td style={{padding:"7px 8px",fontWeight:600,color:"#3b5bfd"}}>{R(b.cPote)}</td></tr>)}
        <tr style={{borderTop:"2px solid var(--bd)",background:"var(--surface-2)"}}><td style={{padding:"7px 8px",fontWeight:700}}>TOTAL</td><td style={{padding:"7px 8px",fontWeight:700,color:"#d97706"}}>{tFich}pts</td><td style={{padding:"7px 8px",fontWeight:700}}>100%</td><td style={{padding:"7px 8px",fontWeight:700}}>{R(tPote)}</td><td style={{padding:"7px 8px",fontWeight:700,color:"#3b5bfd"}}>{R(tCP)}</td></tr>
      </tbody></table></div>
  </div>}
  {(isBarb?[meuB].filter(Boolean):calcB).map(b=>b&&<div key={b.id} style={{background:"var(--surface-2)",border:"2px solid "+(isBarb&&b.id===user.bId?"#3b5bfd":"var(--bd)"),borderRadius:12,padding:18}}>
    <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:12,flexWrap:"wrap"}}>
      <BAv b={getB(b.id)} size={44} fs={18}/>
      <div style={{flex:1}}><div style={{fontWeight:700,fontSize:16}}>{b.nome.split(" ")[0]}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>{b.nvAt?b.nvAt.icon+" "+b.nvAt.nome+" · ":""}<span style={{color:"#d97706",fontWeight:700}}>{b.ftot}pts</span>{" · 🔥"+b.streak+"d"}{b.notaMedia!=null?" · ⭐"+b.notaMedia.toFixed(1):""}</div></div>
      <div style={{textAlign:"right"}}><div style={{fontSize:22,fontWeight:800,color:b.cor}}>{R(b.totCBon)}</div><DB v={b.crescB}/></div>
    </div>
    <div className="g3" style={{marginBottom:10}}>
      <CatBoxesPote b={b}/>
    </div>
    <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
      <div style={{flex:1,minWidth:150}}><ResponsiveContainer width="100%" height={110}><RadarChart data={[{m:"Vendas",v:Math.min(100,b.pctM)},{m:"Extras",v:Math.min(100,b.upsell)},{m:"Produtos",v:Math.min(100,(b.qProd/Math.max(metasBon.find(x=>x.id==="prod")?.meta||15,1))*100)},{m:"Streak",v:Math.min(100,b.streak*10)}]}><PolarGrid stroke="var(--bd)"/><PolarAngleAxis dataKey="m" tick={{fill:"var(--ink-3)",fontSize:10.5}}/><Radar dataKey="v" stroke={b.cor} fill={b.cor} fillOpacity={0.25}/></RadarChart></ResponsiveContainer></div>
      <div style={{flex:2,minWidth:160}}><div style={{fontSize:11,fontWeight:700,color:"var(--ink-3)",marginBottom:6,textTransform:"uppercase"}}>Metas de bônus (todas)</div>{b.bonDet.map((m,i)=><div key={i} style={{marginBottom:4}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:1}}><span style={{fontSize:11}}>{m.nome}</span><span style={{fontSize:11,fontWeight:600,color:m.bateu?"#059669":"#888"}}>{m.qt}/{m.meta}{m.bateu&&" ✓"}</span></div><PB val={m.qt} max={m.meta} cor={m.bateu?"#059669":b.cor} pct={false}/></div>)}</div>
    </div>
  </div>)}
</div>}

{/* ─── CENTRO DE PERFORMANCE ─── */}
{aba==="perf"&&(()=>{
  const b=isBarb?meuB:calcB.find(x=>x.id===barbSel)||calcB[0];if(!b)return null;
  // Meta do dia pelo dia que JÁ foi lançado: o robô lança o dia anterior às 6:00,
  // então "hoje" fica sempre zerado. Usa o último dia com lançamento no mês
  // (até hoje) ou o dia escolhido no seletor.
  const mesPref=ano+"-"+String(mes+1).padStart(2,"0");const hojeLocal=new Date().toLocaleDateString("en-CA");
  const diasLanc=[...new Set([...svcs,...avul,...extAv,...prod].map(x=>x.dt).filter(d=>d&&d.startsWith(mesPref)&&d<=hojeLocal))].sort();
  const hjFatD=perfDia&&perfDia.startsWith(mesPref)?perfDia:(diasLanc[diasLanc.length-1]||mesPref+"-01");
  const hjFat=b.avB.filter(s=>s.dt===hjFatD).reduce((a,s)=>a+s.val*s.qt,0)+b.exB.filter(e=>e.dt===hjFatD).reduce((a,e)=>a+e.val,0)+b.prB.filter(p=>p.dt===hjFatD).reduce((a,p)=>a+p.val*p.qt,0)+b.lotB.filter(l=>l.dt===hjFatD).reduce((a,l)=>a+l.vb,0)+(poM.filter(e=>e.dt===hjFatD).reduce((a,e)=>a+e.val,0)*b.pct*(b.txPct/100));
  const metaDiaB=b.metaB/dim;const faltaHj=Math.max(0,metaDiaB-hjFat);const pctHj=metaDiaB>0?Math.min(100,(hjFat/metaDiaB)*100):0;
  const ritmoFech=dAt>0?(b.totC/dAt)*dim:0;const pctMes=b.metaB>0?Math.min(100,(b.totC/b.metaB)*100):0;
  const diasRestantes=Math.max(1,dim-dAt);const faltaMes=Math.max(0,b.metaB-b.totC);const diasParaMeta=b.totC>0&&dAt>0?Math.ceil(b.metaB/(b.totC/dAt))-dAt:diasRestantes;
  // Atendimentos do dia = fichas do clube + avulsos (extra não é um atendimento a mais).
  const atendHj=b.avB.filter(s=>s.dt===hjFatD).reduce((a,s)=>a+(s.qt||1),0)+b.ss2.filter(s=>s.dt===hjFatD).reduce((a,s)=>a+(s.qt||1),0);
  const vendasHj=b.exB.filter(e=>e.dt===hjFatD).length+b.prB.filter(p=>p.dt===hjFatD).reduce((a,p)=>a+(p.qt||1),0);
  const totalAtend=b.avB.reduce((a,s)=>a+(s.qt||1),0)+b.lotB.length+b.ss2.length;
  const totalExtras=b.exB.length;const convExtra=totalAtend>0?Math.min(100,(totalExtras/totalAtend)*100):0;
  const sobQt=b.exB.filter(e=>isExtraSob(e.svc)).length;const hidQt=b.exB.filter(e=>e.svc.toLowerCase().includes("hidrat")).length;const selQt=b.exB.filter(e=>e.svc.toLowerCase().includes("selagem")).length;
  const mediaEquipe=calcB.length>0?calcB.reduce((a,x)=>a+x.totC,0)/calcB.length:0;const diffEquipe=mediaEquipe>0?((b.totC-mediaEquipe)/mediaEquipe)*100:0;
  const ticketB=b.avB.length>0?b.fAv/b.avB.length:0;
  const hoje=new Date(hjS);const d7=new Date(hoje);d7.setDate(hoje.getDate()-7);const d14=new Date(hoje);d14.setDate(hoje.getDate()-14);
  const ext7=b.exB.filter(e=>{const d=new Date(e.dt+"T12:00:00");return d>=d7&&d<=hoje;}).length;
  const ext14=b.exB.filter(e=>{const d=new Date(e.dt+"T12:00:00");return d>=d14&&d<d7;}).length;
  const quedaExtra=ext14>0?((ext7-ext14)/ext14)*100:0;
  const ratioAssin=tFich>0?(b.ftot/tFich)*100:0;const ratioProd=b.qProd>0?b.qProd:0;const ratioExt=b.qExt>0?b.qExt:0;
  // Perfil comparado com a equipe, com números reais. Só é "destaque" quem está
  // acima da média da equipe; sem venda de extra/produto não há especialidade.
  const atendDe=x=>x.avB.reduce((a,s)=>a+(s.qt||1),0)+x.lotB.length+x.ss2.length;
  const atendEq=calcB.reduce((a,x)=>a+atendDe(x),0);
  const taxaExtEq=atendEq>0?calcB.reduce((a,x)=>a+x.qExt,0)/atendEq*100:0;
  const taxaProdEq=atendEq>0?calcB.reduce((a,x)=>a+x.qProd,0)/atendEq*100:0;
  const taxaExtB=totalAtend>0?b.qExt/totalAtend*100:0;const taxaProdB=totalAtend>0?b.qProd/totalAtend*100:0;
  const partePlanoMedia=calcB.length>0?100/calcB.length:0;
  const rels=[
    {k:"extras",rel:taxaExtEq>0?taxaExtB/taxaExtEq:0,desc:`Vende extra em ${taxaExtB.toFixed(0)}% dos atendimentos (equipe: ${taxaExtEq.toFixed(0)}%).`},
    {k:"produtos",rel:taxaProdEq>0?taxaProdB/taxaProdEq:0,desc:`Vende produto em ${taxaProdB.toFixed(0)}% dos atendimentos (equipe: ${taxaProdEq.toFixed(0)}%).`},
    {k:"assinaturas",rel:partePlanoMedia>0?ratioAssin/partePlanoMedia:0,desc:`Faz ${ratioAssin.toFixed(0)}% das fichas do clube (média por barbeiro: ${partePlanoMedia.toFixed(0)}%).`},
  ].sort((x,y)=>y.rel-x.rel);
  const semVendaMes=b.qExt+b.qProd===0;
  const perfil=semVendaMes?"Sem vendas no mês":rels[0].rel>=1.1?"Destaque em "+rels[0].k:"Abaixo da média em vendas";
  const perfilDesc=semVendaMes?`Nenhum extra ou produto vendido em ${totalAtend} atendimentos — cada cliente é uma oportunidade.`:rels[0].rel>=1.1?rels[0].desc:`${taxaExtB.toFixed(0)}% dos atendimentos com extra (equipe: ${taxaExtEq.toFixed(0)}%) e ${taxaProdB.toFixed(0)}% com produto (equipe: ${taxaProdEq.toFixed(0)}%).`;
  const conquistas=[];if(sobQt>=40)conquistas.push({icon:"👑",nome:"Mestre da Sobrancelha",desc:"40+ sobrancelhas no mês"});if(pctMes>=120)conquistas.push({icon:"🚀",nome:"Meta Explodida",desc:"120%+ da meta mensal"});if(b.streak>=7)conquistas.push({icon:"🔥",nome:"Sequência de Fogo",desc:b.streak+" dias seguidos"});if(b.qProd>=15)conquistas.push({icon:"🛍️",nome:"Vendedor Top",desc:"15+ produtos vendidos"});
  const cacaBon=b.bonDet.filter(m=>!m.bateu&&m.faltam<=5);
  const bonPotencial=cacaBon.reduce((a,m)=>a+m.bon,0);
  const clientesSemExtra=Math.max(0,totalAtend-totalExtras);
  const potPerdido=clientesSemExtra*(ticketB*0.3||20);
  const velPct=Math.min(150,b.metaB>0?(ritmoFech/b.metaB)*100:0);
  const velColor=velPct>=100?"#059669":velPct>=80?"#d97706":"#dc2626";

  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
    {/* META DO DIA */}
    <div className="card" style={{borderLeft:"4px solid #3b5bfd"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:12}}>
        <div><div style={{fontWeight:700,fontSize:15}}>📅 Meta do Dia · {hjFatD.split("-").reverse().slice(0,2).join("/")}</div>
          <div style={{fontSize:11,color:"var(--ink-3)"}}>{!perfDia&&hjFatD===diasLanc[diasLanc.length-1]?"Último dia lançado (os lançamentos entram às 6:00 do dia seguinte)":"Dia escolhido"}</div></div>
        <input type="date" className="inp" style={{width:150}} value={hjFatD} min={mesPref+"-01"} max={hojeLocal} onChange={e=>setPerfDia(e.target.value)}/>
      </div>
      <div className="g3" style={{marginBottom:10}}>
        <div style={{background:"#eef1ff",borderRadius:11,padding:"10px 12px",textAlign:"center"}}><div style={{fontSize:10,color:"#3b5bfd",fontWeight:700}}>META</div><div style={{fontSize:20,fontWeight:800,color:"#3b5bfd"}}>{R(metaDiaB)}</div></div>
        <div style={{background:hjFat>=metaDiaB?"#f0fdf4":"#fffbeb",borderRadius:11,padding:"10px 12px",textAlign:"center"}}><div style={{fontSize:10,color:hjFat>=metaDiaB?"#059669":"#d97706",fontWeight:700}}>REALIZADO</div><div style={{fontSize:20,fontWeight:800,color:hjFat>=metaDiaB?"#059669":"#d97706"}}>{R(hjFat)}</div></div>
        <div style={{background:faltaHj===0?"#f0fdf4":"#fef2f2",borderRadius:11,padding:"10px 12px",textAlign:"center"}}><div style={{fontSize:10,color:faltaHj===0?"#059669":"#dc2626",fontWeight:700}}>FALTA</div><div style={{fontSize:20,fontWeight:800,color:faltaHj===0?"#059669":"#dc2626"}}>{faltaHj===0?"✓":R(faltaHj)}</div></div>
      </div>
      <div style={{marginBottom:4,display:"flex",justifyContent:"space-between"}}><span style={{fontSize:11,color:"var(--ink-3)"}}>Progresso do dia</span><span style={{fontSize:11,fontWeight:700,color:pctHj>=100?"#059669":"#3b5bfd"}}>{pctHj.toFixed(1)}%</span></div>
      <div style={{background:"var(--bd)",borderRadius:6,height:10}}><div style={{height:10,borderRadius:6,background:pctColor(pctHj),width:Math.min(100,pctHj)+"%",transition:"width .8s, background .5s"}}/></div>
      <div style={{marginTop:8,fontSize:12,color:"var(--ink-3)"}}>Atendimentos no dia: <b>{atendHj}</b> · Vendas de extra/produto: <b>{vendasHj}</b> · Sem venda: <b>{Math.max(0,atendHj-vendasHj)}</b></div>
      {pctHj>=100&&<div className="celebrate" style={{marginTop:10,padding:"10px 14px",background:"linear-gradient(135deg,#059669,#0284c7)",borderRadius:11,textAlign:"center",color:"#fff",fontWeight:700,fontSize:13}}>🎉 Meta do dia batida! Mandou bem.</div>}
    </div>

    {/* VELOCÍMETRO */}
    <div className="card">
      <div style={{fontWeight:700,fontSize:15,marginBottom:10}}>🏎️ Velocímetro da Meta</div>
      <div style={{display:"flex",alignItems:"center",gap:20,flexWrap:"wrap"}}>
        <div style={{flex:1,minWidth:160}}>
          <svg viewBox="0 0 200 110" style={{width:"100%",maxWidth:200}}>
            <path d="M10 100 A90 90 0 0 1 190 100" fill="none" stroke="var(--bd)" strokeWidth="16" strokeLinecap="round"/>
            <path d="M10 100 A90 90 0 0 1 190 100" fill="none" stroke={velColor} strokeWidth="16" strokeLinecap="round" strokeDasharray={`${Math.min(100,velPct)*2.83} 283`} style={{transition:"stroke-dasharray .8s"}}/>
            <text x="100" y="88" textAnchor="middle" fontSize="22" fontWeight="800" fill={velColor}>{velPct.toFixed(0)}%</text>
            <text x="100" y="104" textAnchor="middle" fontSize="10" fill="#aaa">do ritmo</text>
          </svg>
        </div>
        <div style={{flex:2,minWidth:160}}>
          <div style={{marginBottom:8,padding:"10px 14px",background:velPct>=100?"#f0fdf4":"#fffbeb",borderRadius:11}}><div style={{fontSize:11,color:"var(--ink-3)",marginBottom:2}}>Fechamento previsto</div><div style={{fontSize:22,fontWeight:800,color:velColor}}>{R(ritmoFech)}</div></div>
          <div style={{display:"flex",gap:8}}>
            <div style={{flex:1,padding:"8px 10px",background:"#eef1ff",borderRadius:11,textAlign:"center"}}><div style={{fontSize:10,color:"#3b5bfd"}}>META</div><div style={{fontSize:14,fontWeight:700,color:"#3b5bfd"}}>{R(b.metaB)}</div></div>
            <div style={{flex:1,padding:"8px 10px",background:ritmoFech>=b.metaB?"#f0fdf4":"#fef2f2",borderRadius:11,textAlign:"center"}}><div style={{fontSize:10,color:ritmoFech>=b.metaB?"#059669":"#dc2626"}}>DIFERENÇA</div><div style={{fontSize:14,fontWeight:700,color:ritmoFech>=b.metaB?"#059669":"#dc2626"}}>{ritmoFech>=b.metaB?"+":""}{(((ritmoFech-b.metaB)/b.metaB)*100).toFixed(1)}%</div></div>
          </div>
        </div>
      </div>
    </div>

    {/* TICKET MÉDIO + CONVERSÃO */}
    <div className="g2">
      <div className="card"><div style={{fontWeight:700,fontSize:13,marginBottom:10}}>🎫 Ticket Médio</div><div style={{fontSize:26,fontWeight:800,color:"#3b5bfd"}}>{R(ticketB)}</div><div style={{fontSize:11,color:"var(--ink-3)",marginTop:4}}>{b.avB.length} atendimentos no mês</div></div>
      <div className="card"><div style={{fontWeight:700,fontSize:13,marginBottom:10}}>🔄 Conversão de Extras</div><div style={{fontSize:26,fontWeight:800,color:"#0284c7"}}>{convExtra.toFixed(1)}%</div><div style={{fontSize:11,color:"var(--ink-3)",marginTop:4}}>{totalExtras} extras / {totalAtend} clientes</div><div style={{background:"var(--bd)",borderRadius:4,height:6,marginTop:6}}><div style={{height:6,borderRadius:4,background:"#0284c7",width:Math.min(100,convExtra)+"%"}}/></div></div>
    </div>

    {/* CONQUISTAS */}
    {conquistas.length>0&&<div className="card" style={{borderLeft:"4px solid #d97706",background:"#fffbeb"}}>
      <div style={{fontWeight:700,fontSize:14,marginBottom:10}}>🏆 Conquistas</div>
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>{conquistas.map((c,i)=><div key={i} style={{background:"var(--surface-2)",border:"2px solid #fde68a",borderRadius:11,padding:"10px 14px",textAlign:"center",minWidth:120}}><div style={{fontSize:28}}>{c.icon}</div><div style={{fontWeight:700,fontSize:12,color:"#d97706",marginTop:4}}>{c.nome}</div><div style={{fontSize:10,color:"var(--ink-3)"}}>{c.desc}</div></div>)}</div>
    </div>}

    {/* ANÁLISE RÁPIDA */}
    <div className="card" style={{background:"linear-gradient(135deg,#1a1a2e,#2d1b4e)",border:"none"}}>
      <div style={{fontWeight:700,fontSize:14,color:"#7c93ff",marginBottom:12}}>📊 Análise Rápida</div>
      <div style={{display:"flex",flexDirection:"column",gap:8}}>
        <div style={{padding:"10px 14px",background:"#ffffff10",borderRadius:11,color:"#fff",fontSize:13}}>{diffEquipe>=0?`🚀 Você está ${Math.abs(diffEquipe).toFixed(0)}% acima da média da equipe em vendas.`:`⚠️ Você está ${Math.abs(diffEquipe).toFixed(0)}% abaixo da média da equipe em vendas.`}</div>
        {hidQt<5&&<div style={{padding:"10px 14px",background:"#ffffff10",borderRadius:11,color:"#facc15",fontSize:13}}>💡 Sua maior oportunidade é <b>hidratação</b>. Se converter apenas +1 por dia: <span style={{color:"#4ade80",fontWeight:700}}>+{R(30*dim)}/mês</span></div>}
        <div style={{padding:"10px 14px",background:"#ffffff10",borderRadius:11,color:"#c7d2fe",fontSize:13}}>👤 Perfil: <b>{perfil}</b> — {perfilDesc}</div>
      </div>
    </div>

    {/* MODO CAÇA BÔNUS */}
    {cacaBon.length>0&&<div className="card" style={{borderLeft:"4px solid #3b5bfd",background:"#eef1ff"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}><div style={{fontWeight:700,fontSize:14,color:"#3b5bfd"}}>🎯 Modo Caça Bônus</div><div style={{fontWeight:800,fontSize:16,color:"#059669"}}>+{R(bonPotencial)}</div></div>
      <div style={{fontSize:12,color:"var(--ink-2)",marginBottom:8}}>Faltam poucos para liberar:</div>
      {cacaBon.map((m,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"7px 10px",background:"var(--surface-2)",borderRadius:11,marginBottom:5}}><span style={{fontSize:13}}>{m.faltam} {m.nome.toLowerCase()}{m.faltam>1?"s":""}</span><span style={{fontSize:12,fontWeight:700,color:"#3b5bfd"}}>+{R(m.bon)}</span></div>)}
    </div>}

    {/* POTENCIAL NÃO APROVEITADO */}
    <div className="card" style={{borderLeft:"4px solid #dc2626",background:"#fef2f2"}}>
      <div style={{fontWeight:700,fontSize:14,color:"#dc2626",marginBottom:10}}>💸 Potencial Não Aproveitado</div>
      <div className="g3">
        <div style={{textAlign:"center"}}><div style={{fontSize:22,fontWeight:800,color:"#1a1a2e"}}>{totalAtend}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>Clientes atendidos</div></div>
        <div style={{textAlign:"center"}}><div style={{fontSize:22,fontWeight:800,color:"#059669"}}>{totalExtras}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>Receberam extras</div></div>
        <div style={{textAlign:"center"}}><div style={{fontSize:22,fontWeight:800,color:"#dc2626"}}>{clientesSemExtra}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>Sem extras</div></div>
      </div>
      <div style={{marginTop:10,padding:"10px 14px",background:"var(--surface-2)",borderRadius:11,display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{fontSize:13,color:"#dc2626",fontWeight:600}}>Potencial perdido</span><span style={{fontSize:18,fontWeight:800,color:"#dc2626"}}>{R(potPerdido)}</span></div>
    </div>

    {/* OPORTUNIDADE DE RETOMADA */}
    {quedaExtra<-10&&<div className="card" style={{borderLeft:"4px solid #0284c7",background:"#f0f9ff"}}>
      <div style={{fontWeight:700,fontSize:13,color:"#0284c7",marginBottom:8}}>🔄 Oportunidade de Retomada</div>
      <div style={{fontSize:13,color:"var(--ink-2)"}}>Seus extras desaceleraram <b style={{color:"#0284c7"}}>{Math.abs(quedaExtra).toFixed(0)}%</b> nos últimos 7 dias. Ainda dá tempo de virar o jogo essa semana:</div>
      <div style={{display:"flex",gap:10,marginTop:8}}>
        <div style={{flex:1,padding:"8px",background:"var(--surface-2)",borderRadius:11,textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>Últimos 7 dias</div><div style={{fontSize:18,fontWeight:700,color:"#0284c7"}}>{ext7}</div></div>
        <div style={{flex:1,padding:"8px",background:"var(--surface-2)",borderRadius:11,textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>7 dias anteriores</div><div style={{fontSize:18,fontWeight:700,color:"#059669"}}>{ext14}</div></div>
      </div>
    </div>}
    {quedaExtra>=0&&ext7>0&&<div className="card" style={{borderLeft:"4px solid #059669",background:"#f0fdf4"}}><div style={{fontWeight:700,fontSize:13,color:"#059669"}}>🚀 Excelente performance!</div><div style={{fontSize:12,color:"var(--ink-2)",marginTop:4}}>{ext7} extras nos últimos 7 dias — {quedaExtra>0?"+"+quedaExtra.toFixed(0)+"% vs semana anterior":"mantendo o ritmo"}.</div></div>}

    {/* SIMULADOR DE COMISSÃO */}
    <div className="card" style={{borderLeft:"4px solid #3b5bfd",background:"#f8f7ff"}}>
      <div style={{fontWeight:700,fontSize:14,color:"#3b5bfd",marginBottom:10}}>🧮 Simulador de Comissão — "e se eu vender mais?"</div>
      {(()=>{
        const avgExtraVal=b.qExt>0?b.fEx/b.qExt:30;
        const avgProdVal=b.qProd>0?b.fPrBruto/b.qProd:(prodLst.reduce((a,p)=>a+p.v,0)/Math.max(prodLst.length,1));
        const simGanhoExtra=simExtra*avgExtraVal*(b.txPct/100);
        const simGanhoProd=simProd*avgProdVal*0.20;
        const simTotal=simGanhoExtra+simGanhoProd;
        return <>
          <div className="g2" style={{marginBottom:10}}>
            <div><span className="lbl">+ Extras esse mês</span><input type="number" className="inp" min="0" value={simExtra} onChange={e=>setSimExtra(Math.max(0,+e.target.value||0))}/></div>
            <div><span className="lbl">+ Produtos esse mês</span><input type="number" className="inp" min="0" value={simProd} onChange={e=>setSimProd(Math.max(0,+e.target.value||0))}/></div>
          </div>
          <div style={{fontSize:11,color:"var(--ink-3)",marginBottom:8}}>Baseado no seu valor médio: extra ≈ {R(avgExtraVal)} · produto ≈ {R(avgProdVal)}</div>
          <div style={{padding:"10px 14px",background:"var(--surface-2)",border:"1px solid #c7d2fe",borderRadius:11,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <span style={{fontSize:13,fontWeight:600,color:"#3b5bfd"}}>Comissão extra estimada</span>
            <span style={{fontSize:20,fontWeight:800,color:"#059669"}}>+{R(simTotal)}</span>
          </div>
          {(simExtra>0||simProd>0)&&<div style={{marginTop:8,fontSize:12,color:"var(--ink-2)",textAlign:"center"}}>Novo total estimado: <b style={{color:"#3b5bfd"}}>{R(b.totCBon+simTotal)}</b></div>}
        </>;
      })()}
    </div>

    {/* RELÓGIO DE META */}
    <div className="card"><div style={{fontWeight:700,fontSize:13,marginBottom:10}}>⏱️ Relógio de Meta</div>
      <div style={{position:"relative",width:90,height:90,margin:"0 auto 10px"}}>
        <svg viewBox="0 0 90 90" style={{width:90,height:90}}>
          <circle cx="45" cy="45" r="38" fill="none" stroke="var(--bd)" strokeWidth="8"/>
          <circle cx="45" cy="45" r="38" fill="none" stroke={pctColor(pctMes)} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${pctMes*2.39} 239`} strokeDashoffset="60" style={{transition:"stroke-dasharray .8s, stroke .5s"}}/>
          <text x="45" y="42" textAnchor="middle" fontSize="14" fontWeight="800" fill={pctColor(pctMes)}>{pctMes.toFixed(0)}%</text>
          <text x="45" y="55" textAnchor="middle" fontSize="7" fill="#aaa">da meta</text>
        </svg>
      </div>
      {faltaMes>0?<><div style={{fontSize:12,color:"var(--ink-3)",textAlign:"center"}}>Faltam <b style={{color:"#3b5bfd"}}>{R(faltaMes)}</b></div><div style={{fontSize:11,color:"#059669",textAlign:"center",marginTop:4}}>Meta será batida em <b>{Math.max(0,diasParaMeta)} dias</b></div></>:<div style={{fontSize:13,fontWeight:700,color:"#059669",textAlign:"center"}}>🎉 Meta batida!</div>}
    </div>
  </div>;
})()}

{/* ─── MEU DESEMPENHO ─── */}
{aba==="meu"&&meuB&&(()=>{const b=meuB;
  const diasTrab=b.clU||0;const rDia=diasTrab>0?b.totC/diasTrab:0;
  const brutoAssin=tPote*b.pct;const brutoAvulso=b.fAv;const brutoExtras=b.fEx;const brutoProd=b.fPrBruto;
  const totalBruto=brutoAssin+brutoAvulso+brutoExtras+brutoProd;
  const mix=[{l:"Assinatura",v:brutoAssin,c:"#d97706"},{l:"Avulso",v:brutoAvulso,c:"#3b5bfd"},{l:"Extras",v:brutoExtras,c:"#0284c7"},{l:"Produtos",v:brutoProd,c:"#059669"}].map(x=>({...x,pct:totalBruto>0?(x.v/totalBruto)*100:0}));
  const metaProd=b.bonDet.find(x=>x.id==="prod");
  const prodGroupsMeu=b.prB.reduce((a,p)=>{if(!a[p.prod])a[p.prod]={nome:p.prod,qt:0,val:0};a[p.prod].qt+=p.qt;a[p.prod].val+=p.val*p.qt;return a;},{});
  const prodListMeu=Object.values(prodGroupsMeu).sort((a,b2)=>b2.qt-a.qt);
  const prodCampeaoMeu=prodListMeu[0]||null;
  const prodNaoVendidosMeu=prodLst.filter(p=>!prodListMeu.some(x=>x.nome===p.nome));
  const grpClubMeu=b.ss2.reduce((a,s)=>{const k=s.svc;if(!a[k])a[k]={svc:k,qt:0};a[k].qt+=(s.qt||1);return a;},{});
  const clubListMeu=Object.values(grpClubMeu).sort((a,b2)=>b2.qt-a.qt);const totalClubMeu=clubListMeu.reduce((a,g)=>a+g.qt,0);
  const grpAvMeu=b.avB.reduce((a,s)=>{const k=s.svc;if(!a[k])a[k]={svc:k,qt:0};a[k].qt+=(s.qt||1);return a;},{});
  const avListMeu=Object.values(grpAvMeu).sort((a,b2)=>b2.qt-a.qt);const totalAvMeu=avListMeu.reduce((a,g)=>a+g.qt,0);
  const evoChart=hist6.map(h=>({label:h.label,total:h.perBarber.find(x=>x.id===b.id)?.total||0}));
  const metaDiaB=b.metaB/dim;
  const ritmoB=metaDiaB*dAt>0?((b.totC/(metaDiaB*dAt))*100)-100:0;
  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
  {/* ── RESUMO DO MÊS (mesmo padrão do Dashboard, com projeção automática) ── */}
  <HeroStat lbl={b.nome+" · "+MESES[mes]+" "+ano} val={R(b.totCBon)} delta={b.crescB}>
    <div style={{display:"flex",alignItems:"center",gap:10,marginTop:10,flexWrap:"wrap"}}>
      <BAv b={getB(b.id)} size={36} fs={14}/>
      <div style={{fontSize:12,color:"#8a97b8"}}>{"#"+meuRk+" ranking"+(b.nvAt?" · "+b.nvAt.icon+" "+b.nvAt.nome:"")}{b.notaMedia!=null?" · ⭐"+b.notaMedia.toFixed(1):""}</div>
    </div>
    <div style={{fontSize:12,color:"#8a97b8",marginTop:4}}>de {R(b.metaB)} de meta</div>
    <div style={{marginTop:16}}><div style={{background:"#ffffff1a",borderRadius:4,height:8}}><div style={{height:8,borderRadius:4,width:Math.min(100,b.pctM)+"%",background:b.pctM>=100?"#4ade80":"var(--pri-lt)",transition:"width .8s"}}/></div></div>
    <div className="g4" style={{marginTop:16}}>
      {[{l:"Falta para a meta",v:b.faltaB===0?"✓ Meta batida":R(b.faltaB),c:b.faltaB===0?"#4ade80":"#f87171"},
        {l:"Projeção do mês",v:R(b.projB),c:b.projB>=b.metaB?"#4ade80":"#fbbf24"},
        {l:"Ritmo",v:(ritmoB>=0?"+":"−")+Math.abs(ritmoB).toFixed(1)+"%",c:ritmoB>=0?"#4ade80":"#f87171"},
        {l:"Meta por dia",v:R(metaDiaB),c:"#fff"}].map((k,i)=>
        <div key={i} style={{padding:"11px 13px",background:"#ffffff0d",border:"1px solid #ffffff14",borderRadius:11}}>
          <div style={{fontSize:10,color:"#8a97b8",fontWeight:600,textTransform:"uppercase",letterSpacing:".06em"}}>{k.l}</div>
          <div style={{fontSize:17,fontWeight:800,color:k.c,marginTop:4}}>{k.v}</div>
        </div>)}
    </div>
    {b.pctM>=100&&<div className="celebrate" style={{marginTop:12,padding:"10px 14px",background:"linear-gradient(135deg,#059669,#0284c7)",borderRadius:11,textAlign:"center",color:"#fff",fontWeight:700,fontSize:13}}>🎉 Meta do mês batida! Parabéns.</div>}
  </HeroStat>
  {(()=>{
    const qtAv=b.avB.reduce((a,s)=>a+(s.qt||1),0)+b.lotB.length;
    const comTot=b.cAv;
    const ticketAv=qtAv>0?b.fAv/qtAv:0;
    return <div className="card" style={{borderLeft:"5px solid #3b5bfd",background:"linear-gradient(135deg,#eef1ff,#fff)"}}>
      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:6}}><span style={{fontSize:18}}>🚀</span><span style={{fontSize:12,fontWeight:700,color:"#3b5bfd",textTransform:"uppercase",letterSpacing:".04em"}}>Foco de crescimento — Sua comissão em Avulso</span></div>
      <div style={{fontSize:34,fontWeight:900,color:"#3b5bfd",lineHeight:1.1}}>{R(comTot)}</div>
      <div style={{fontSize:12,color:"var(--ink-2)",marginTop:4}}>{qtAv} atendimento{qtAv!==1?"s":""} avulso{qtAv!==1?"s":""} · ticket médio {R(ticketAv)}</div>
      <div style={{fontSize:12,color:"#3b5bfd",marginTop:8,fontWeight:600}}>É o avulso que está puxando o crescimento da barbearia — todo atendimento avulso a mais conta em dobro.</div>
    </div>;
  })()}
  {(()=>{
    const inRange=dt=>dt>=barbFiltDe&&dt<=barbFiltAte;
    const porDia={};
    b.avB.filter(s=>inRange(s.dt)).forEach(s=>{porDia[s.dt]=(porDia[s.dt]||0)+s.val*s.qt;});
    b.exB.filter(e=>inRange(e.dt)).forEach(e=>{porDia[e.dt]=(porDia[e.dt]||0)+e.val;});
    b.prB.filter(p=>inRange(p.dt)).forEach(p=>{porDia[p.dt]=(porDia[p.dt]||0)+p.val*p.qt;});
    b.lotB.filter(l=>inRange(l.dt)).forEach(l=>{porDia[l.dt]=(porDia[l.dt]||0)+l.vb;});
    const melhores=Object.entries(porDia).map(([dt,val])=>({dt,val})).sort((a,b2)=>b2.val-a.val).slice(0,10);
    const maxDia=melhores[0]?.val||1;
    return <div className="card" style={{borderLeft:"4px solid #d97706"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10,marginBottom:meusMelhoresDiasOpen?12:0,cursor:"pointer"}} onClick={()=>setMeusMelhoresDiasOpen(o=>!o)}>
        <Hd style={{marginBottom:0}}>{meusMelhoresDiasOpen?"▼":"▶"} 🏆 Meus melhores dias <span style={{fontWeight:400,color:"var(--ink-3)"}}>(avulso+extras+produtos)</span></Hd>
        {meusMelhoresDiasOpen&&<div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}} onClick={e=>e.stopPropagation()}>
          <input type="date" className="inp" style={{width:"auto",fontSize:12,padding:"5px 8px"}} value={barbFiltDe} onChange={e=>setBarbFiltDe(e.target.value)}/>
          <span style={{fontSize:11,color:"var(--ink-3)"}}>até</span>
          <input type="date" className="inp" style={{width:"auto",fontSize:12,padding:"5px 8px"}} value={barbFiltAte} onChange={e=>setBarbFiltAte(e.target.value)}/>
        </div>}
      </div>
      {meusMelhoresDiasOpen&&(melhores.length===0?<div style={{color:"var(--ink-3)",fontSize:12,textAlign:"center",padding:10}}>Nenhum lançamento no período selecionado.</div>:melhores.map((d,i)=><div key={d.dt} style={{marginBottom:8}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,fontWeight:600}}>{i+1}º · {new Date(d.dt+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric",weekday:"short"})}</span><span style={{fontSize:13,fontWeight:700,color:"#d97706"}}>{R(d.val)}</span></div><PB val={d.val} max={maxDia} cor="#d97706" pct={false}/></div>))}
    </div>;
  })()}
  <div className="card"><Hd>💰 Breakdown</Hd>
    <div className="g3">
      <CatBoxesPote b={b} lg/>
    </div>
    {b.bonTotal>0&&<div style={{marginTop:8,padding:"7px 12px",background:"#dcfce7",borderRadius:11,display:"flex",justifyContent:"space-between"}}><span style={{fontWeight:700,color:"#059669"}}>🎁 Bônus</span><span style={{fontWeight:800,color:"#059669"}}>+{R(b.bonTotal)}</span></div>}
    <div style={{marginTop:6,padding:"8px 12px",background:"#eef1ff",borderRadius:11,display:"flex",justifyContent:"space-between"}}><span style={{fontWeight:700,color:"#3b5bfd"}}>TOTAL A RECEBER</span><span style={{fontWeight:800,color:"#3b5bfd",fontSize:15}}>{R(b.cLiq)}</span></div>
  </div>
  {metaProd&&<div className="card"><Hd>🎯 Meta de Produtos</Hd><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}><span style={{fontSize:13,color:"var(--ink-2)"}}>Meta {metaProd.meta}, vendeu {metaProd.qt}</span><span style={{fontWeight:800,color:metaProd.meta>0&&(metaProd.qt/metaProd.meta)*100>=100?"#059669":"#d97706"}}>{(metaProd.meta>0?Math.min(100,(metaProd.qt/metaProd.meta)*100):0).toFixed(0)}%</span></div><PB val={metaProd.qt} max={metaProd.meta} cor={pctColor(metaProd.meta>0?(metaProd.qt/metaProd.meta)*100:0)} pct={false}/></div>}
  <div className="card"><Hd>🎁 Metas de bônus</Hd>
    <div className="g3">{b.bonDet.map((m,i)=><div key={i} style={{background:"var(--surface-2)",border:"2px solid "+(m.bateu?"#059669":"var(--bd)"),borderRadius:11,padding:"9px 11px"}}><div style={{fontSize:11,fontWeight:600,color:m.bateu?"#059669":"#888",marginBottom:2}}>{m.nome}</div><div style={{fontSize:16,fontWeight:700,color:m.bateu?"#059669":m.qt>0?"#d97706":"#ccc"}}>{m.qt}<span style={{fontSize:10,color:"var(--ink-3)"}}>/{m.meta}</span></div><PB val={m.qt} max={m.meta} cor={m.bateu?"#059669":"#d97706"} pct={false}/>{m.bateu&&<div style={{fontSize:10,color:"#059669",fontWeight:700,marginTop:3}}>+R$100 ✓</div>}</div>)}</div>
  </div>
  <div className="card">
    <Hd>📋 Serviços realizados</Hd>
    <div className="g2">
      <div><div style={{fontSize:11,fontWeight:700,color:"#d97706",textTransform:"uppercase",marginBottom:6}}>Club ({totalClubMeu})</div>{clubListMeu.length===0?<div style={{color:"var(--ink-3)",fontSize:12}}>Nenhum</div>:clubListMeu.map((g,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"4px 6px",fontSize:12}}><span>{g.svc}</span><span style={{fontWeight:700,color:"#d97706"}}>{g.qt}x</span></div>)}</div>
      <div><div style={{fontSize:11,fontWeight:700,color:"#3b5bfd",textTransform:"uppercase",marginBottom:6}}>Avulso ({totalAvMeu})</div>{avListMeu.length===0?<div style={{color:"var(--ink-3)",fontSize:12}}>Nenhum</div>:avListMeu.map((g,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"4px 6px",fontSize:12}}><span>{g.svc}</span><span style={{fontWeight:700,color:"#3b5bfd"}}>{g.qt}x</span></div>)}</div>
    </div>
    <div style={{marginTop:10,padding:"10px 14px",background:"#1a1a2e",borderRadius:11,textAlign:"center"}}><div style={{fontSize:10,color:"#ffffff80",fontWeight:600}}>TOTAL DE ATENDIMENTOS</div><div style={{fontSize:22,fontWeight:800,color:"#fff"}}>{totalClubMeu+totalAvMeu}</div></div>
  </div>
  <div className="card">
    <Hd>🛍️ Produtos — Resumo</Hd>
    <div className="g4" style={{marginBottom:10}}>
      <div style={{textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>QUANTIDADE</div><div style={{fontSize:18,fontWeight:800}}>{b.qProd}</div></div>
      <div style={{textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>VALOR VENDIDO</div><div style={{fontSize:16,fontWeight:800,color:"#059669"}}>{R(b.fPrBruto)}</div></div>
      <div style={{textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>COMISSÃO</div><div style={{fontSize:16,fontWeight:800,color:"#3b5bfd"}}>{R(b.fPr)}</div></div>
      <div style={{textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>CAMPEÃO</div><div style={{fontSize:13,fontWeight:700,color:"#d97706"}}>{prodCampeaoMeu?prodCampeaoMeu.nome.split(" ").slice(0,2).join(" "):"—"}</div></div>
    </div>
    {prodNaoVendidosMeu.length>0&&<div><div style={{fontSize:11,fontWeight:700,color:"#dc2626",textTransform:"uppercase",marginBottom:5}}>Sem vendas esse mês</div><div style={{display:"flex",flexWrap:"wrap",gap:5}}>{prodNaoVendidosMeu.slice(0,8).map((p,i)=><span key={i} style={{fontSize:11,background:"#fef2f2",color:"#dc2626",padding:"3px 8px",borderRadius:12}}>{p.nome}</span>)}{prodNaoVendidosMeu.length>8&&<span style={{fontSize:11,color:"var(--ink-3)"}}>+{prodNaoVendidosMeu.length-8} outros</span>}</div></div>}
  </div>
  <div className="card"><Hd>🥧 Mix de Venda</Hd>{mix.map((m,i)=><div key={i} style={{marginBottom:8}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,fontWeight:600,color:m.c}}>{m.l}</span><span style={{fontSize:12,fontWeight:700,color:m.c}}>{m.pct.toFixed(0)}%</span></div><div style={{background:"var(--bd)",borderRadius:4,height:8}}><div style={{height:8,borderRadius:4,background:m.c,width:m.pct+"%",transition:"width .8s"}}/></div></div>)}</div>
  <div className="card"><Hd>💼 Receita por dia trabalhado</Hd><div style={{display:"flex",gap:14,flexWrap:"wrap"}}><div style={{flex:1,minWidth:100,textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>DIAS TRABALHADOS</div><div style={{fontSize:20,fontWeight:800,color:"#1a1a2e"}}>{diasTrab}</div></div><div style={{flex:1,minWidth:100,textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>FATUROU</div><div style={{fontSize:20,fontWeight:800,color:"#059669"}}>{R(b.totC)}</div></div><div style={{flex:1,minWidth:100,textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>R$/DIA</div><div style={{fontSize:20,fontWeight:800,color:"#3b5bfd"}}>{R(rDia)}</div></div></div></div>
  <div className="card"><Hd>📈 Evolução — últimos 6 meses</Hd><ResponsiveContainer width="100%" height={140}><BarChart data={evoChart} margin={{top:8,right:4,left:-18,bottom:0}} barCategoryGap="30%"><CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/><XAxis dataKey="label" tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false}/><YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>0?Math.round(v/1000)+"k":""}/><Tooltip content={<CT/>} cursor={{fill:"#3b5bfd0d"}}/><Bar dataKey="total" name="Total" fill={b.cor} radius={[6,6,0,0]} maxBarSize={46}/></BarChart></ResponsiveContainer></div>
</div>;})()}

{/* ─── BARBEIRO ─── */}
{aba==="barb"&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{barbs.map(b=><button key={b.id} className={"bg"+(barbSel===b.id?" on":"")} style={{borderColor:barbSel===b.id?b.cor:"var(--bd)",color:barbSel===b.id?b.cor:"#555",display:"flex",alignItems:"center",gap:6}} onClick={()=>setBarbSel(b.id)}><BAv b={b} size={22} fs={10}/>{b.nome.split(" ")[0]}</button>)}</div>
  {bAtSel&&(()=>{
    const metaDiaB=bAtSel.metaB/dim;
    const ritmoB=metaDiaB*dAt>0?((bAtSel.totC/(metaDiaB*dAt))*100)-100:0;
    return <>
    {/* ── RESUMO DO MÊS DO BARBEIRO (mesmo padrão do Dashboard, com projeção automática) ── */}
    <HeroStat lbl={bAtSel.nome+" · "+MESES[mes]+" "+ano} val={R(bAtSel.totCBon)} delta={bAtSel.crescB}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginTop:10,flexWrap:"wrap"}}>
        <div style={{position:"relative",flexShrink:0}}><BAv b={getB(bAtSel.id)} size={40} fs={15}/><label style={{position:"absolute",bottom:-2,right:-2,background:"#3b5bfd",color:"#fff",borderRadius:"50%",width:16,height:16,display:"flex",alignItems:"center",justifyContent:"center",cursor:fotoUp===bAtSel.id?"wait":"pointer",fontSize:8,border:"2px solid #131a2c"}}>{fotoUp===bAtSel.id?"⏳":"📷"}<input type="file" accept="image/*" disabled={fotoUp===bAtSel.id} style={{display:"none"}} onChange={e=>uploadFoto(bAtSel.id,e)}/></label></div>
        <div style={{fontSize:12,color:"#8a97b8"}}>{bAtSel.ftot}pts · 🔥{bAtSel.streak}d{bAtSel.notaMedia!=null?" · ⭐"+bAtSel.notaMedia.toFixed(1)+" nota média":""}</div>
        <div style={{marginLeft:"auto"}}>
          {(()=>{
            const proprio=getB(bAtSel.id)?.com!=null;
            if(!editCom)return <button onClick={()=>setEditCom(true)} title="Alterar a comissão deste barbeiro"
              style={{background:"none",border:"none",cursor:"pointer",padding:0,fontSize:11,color:proprio?"#7c93ff":"#8a97b8",fontWeight:proprio?700:500}}>
              {bAtSel.txPct}% de comissão{proprio?"":" (geral)"} ⚙</button>;
            return <div style={{display:"flex",alignItems:"center",gap:5,justifyContent:"flex-end"}}>
              <input type="number" min="0" max="100" step="0.5" autoFocus className="inp" style={{width:66,textAlign:"center",fontWeight:700,fontSize:13,padding:"4px 6px"}}
                value={bAtSel.txPct}
                onChange={e=>{const v=e.target.value===""?null:Math.max(0,Math.min(100,+e.target.value||0));setBarbs(bs=>bs.map(x=>x.id===bAtSel.id?{...x,com:v}:x));}}/>
              <span style={{fontSize:12,fontWeight:700,color:"#fff"}}>%</span>
              {proprio&&<button className="bdel" title={"Voltar para a taxa geral ("+txB+"%)"} onClick={()=>setBarbs(bs=>bs.map(x=>x.id===bAtSel.id?{...x,com:null}:x))}>↺</button>}
              <button className="btn bsm" style={{padding:"4px 10px"}} onClick={()=>setEditCom(false)}>ok</button>
            </div>;
          })()}
        </div>
      </div>
      <div style={{fontSize:12,color:"#8a97b8",marginTop:4}}>de {R(bAtSel.metaB)} de meta</div>
      <div style={{marginTop:16}}><div style={{background:"#ffffff1a",borderRadius:4,height:8}}><div style={{height:8,borderRadius:4,width:Math.min(100,bAtSel.pctM)+"%",background:bAtSel.pctM>=100?"#4ade80":"var(--pri-lt)",transition:"width .8s"}}/></div></div>
      <div className="g4" style={{marginTop:16}}>
        {[{l:"Falta para a meta",v:bAtSel.faltaB===0?"✓ Meta batida":R(bAtSel.faltaB),c:bAtSel.faltaB===0?"#4ade80":"#f87171"},
          {l:"Projeção do mês",v:R(bAtSel.projB),c:bAtSel.projB>=bAtSel.metaB?"#4ade80":"#fbbf24"},
          {l:"Ritmo",v:(ritmoB>=0?"+":"−")+Math.abs(ritmoB).toFixed(1)+"%",c:ritmoB>=0?"#4ade80":"#f87171"},
          {l:"Meta por dia",v:R(metaDiaB),c:"#fff"}].map((k,i)=>
          <div key={i} style={{padding:"11px 13px",background:"#ffffff0d",border:"1px solid #ffffff14",borderRadius:11}}>
            <div style={{fontSize:10,color:"#8a97b8",fontWeight:600,textTransform:"uppercase",letterSpacing:".06em"}}>{k.l}</div>
            <div style={{fontSize:17,fontWeight:800,color:k.c,marginTop:4}}>{k.v}</div>
          </div>)}
      </div>
    </HeroStat>

    <div className="card">
      <div className="g3" style={{marginBottom:12}}>
        <CatBoxesPote b={bAtSel}/>
      </div>
      {bAtSel.bonTotal>0&&<div style={{padding:"6px 10px",background:"#dcfce7",borderRadius:11,marginBottom:8,display:"flex",justifyContent:"space-between"}}><span style={{fontSize:12,fontWeight:600,color:"#059669"}}>🎁 Bônus</span><span style={{fontSize:13,fontWeight:700,color:"#059669"}}>+{R(bAtSel.bonTotal)}</span></div>}
      {bAtSel.tVale>0&&<div style={{padding:"6px 10px",background:"#fef2f2",borderRadius:11,marginBottom:8,display:"flex",justifyContent:"space-between"}}><span style={{fontSize:12,fontWeight:600,color:"#dc2626"}}>💸 Vales</span><span style={{fontSize:13,fontWeight:700,color:"#dc2626"}}>-{R(bAtSel.tVale)}</span></div>}
      <div style={{padding:"8px 12px",background:"#1a1a2e",borderRadius:11,display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{fontSize:13,fontWeight:700,color:"#fff"}}>LÍQUIDO A RECEBER</span><span style={{fontSize:18,fontWeight:800,color:"#7c93ff"}}>{R(bAtSel.cLiq)}</span></div>
      <button className="btn bsm" style={{background:"#dc2626",marginTop:10}} onClick={()=>limparTudoBarbeiro(bAtSel.id)}>🗑 Excluir tudo de {bAtSel.nome.split(" ")[0]}</button>
    </div>

    <div className="g2">
    {(()=>{
      // Os lançamentos entram às 6:00 do dia seguinte: usa o último dia lançado
      // (e os 7 dias até ele), não "hoje", que ficaria sempre zerado.
      const hojeL=hj();
      const refDia=[...svcs,...avul,...extAv,...prod].map(x=>x.dt).filter(d=>d&&d<=hojeL).sort().pop()||hojeL;
      const ini7=(()=>{const d=new Date(refDia+"T12:00:00");d.setDate(d.getDate()-6);return d.toLocaleDateString("en-CA");})();
      const na7=d=>d>=ini7&&d<=refDia;
      const txL=bAtSel.txPct/100;
      const comProd=p=>{const pd=prodLst.find(x=>x.nome===p.prod);return p.val*p.qt*(pd?.comissao??0.2);};
      const comDiaB=(bAtSel.avB.filter(s=>s.dt===refDia).reduce((a,s)=>a+s.val*s.qt,0)+bAtSel.exB.filter(e=>e.dt===refDia).reduce((a,e)=>a+e.val,0))*txL+bAtSel.prB.filter(p=>p.dt===refDia).reduce((a,p)=>a+comProd(p),0)+(pote.filter(e=>e.dt===refDia).reduce((a,e)=>a+e.val,0)*bAtSel.pct*txL);
      const com7B=(bAtSel.avB.filter(s=>na7(s.dt)).reduce((a,s)=>a+s.val*s.qt,0)+bAtSel.exB.filter(e=>na7(e.dt)).reduce((a,e)=>a+e.val,0))*txL+bAtSel.prB.filter(p=>na7(p.dt)).reduce((a,p)=>a+comProd(p),0)+pote.filter(e=>na7(e.dt)).reduce((a,e)=>a+e.val,0)*bAtSel.pct*txL;
      const dd=d=>d.split("-").reverse().slice(0,2).join("/");
      return <div className="card"><Hd>💰 Comissão do dia e da semana</Hd><div className="g2"><div style={{background:"#f0fdf4",borderRadius:11,padding:"12px 14px",textAlign:"center"}}><div style={{fontSize:10,color:"#059669",fontWeight:700}}>ÚLTIMO DIA LANÇADO · {dd(refDia)}</div><div style={{fontSize:20,fontWeight:800,color:"#059669"}}>{R(comDiaB)}</div></div><div style={{background:"#eef1ff",borderRadius:11,padding:"12px 14px",textAlign:"center"}}><div style={{fontSize:10,color:"#3b5bfd",fontWeight:700}}>7 DIAS · {dd(ini7)} a {dd(refDia)}</div><div style={{fontSize:20,fontWeight:800,color:"#3b5bfd"}}>{R(com7B)}</div></div></div></div>;
    })()}
    {(()=>{
      const horasKey=bAtSel.id+"-"+ano+"-"+mes;
      const horas=+horasTrab[horasKey]||0;
      const rHora=horas>0?bAtSel.totC/horas:0;
      return <div className="card"><Hd>⏱️ Produtividade por hora</Hd>
        <div className="g2">
          <div><span className="lbl">Horas trabalhadas no mês</span><input type="number" className="inp" min="0" value={horasTrab[horasKey]||""} onChange={e=>setHorasTrab(h=>({...h,[horasKey]:e.target.value}))}/></div>
          <div style={{background:"#eef1ff",borderRadius:11,padding:"10px 12px",textAlign:"center"}}><div style={{fontSize:10,color:"#3b5bfd",fontWeight:700}}>R$/HORA</div><div style={{fontSize:20,fontWeight:800,color:"#3b5bfd"}}>{horas>0?R(rHora):"—"}</div></div>
        </div>
      </div>;
    })()}
    </div>
    {(()=>{
      const inRange=dt=>dt>=barbFiltDe&&dt<=barbFiltAte;
      const porDia={};
      bAtSel.avB.filter(s=>inRange(s.dt)).forEach(s=>{porDia[s.dt]=(porDia[s.dt]||0)+s.val*s.qt;});
      bAtSel.exB.filter(e=>inRange(e.dt)).forEach(e=>{porDia[e.dt]=(porDia[e.dt]||0)+e.val;});
      bAtSel.prB.filter(p=>inRange(p.dt)).forEach(p=>{porDia[p.dt]=(porDia[p.dt]||0)+p.val*p.qt;});
      bAtSel.lotB.filter(l=>inRange(l.dt)).forEach(l=>{porDia[l.dt]=(porDia[l.dt]||0)+l.vb;});
      const melhores=Object.entries(porDia).map(([dt,val])=>({dt,val})).sort((a,b2)=>b2.val-a.val).slice(0,10);
      const maxDia=melhores[0]?.val||1;
      return <div className="card" style={{borderLeft:"4px solid #d97706"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10,marginBottom:melhoresDiasOpen?12:0,cursor:"pointer"}} onClick={()=>setMelhoresDiasOpen(o=>!o)}>
          <Hd style={{marginBottom:0}}>{melhoresDiasOpen?"▼":"▶"} 🏆 Melhores dias de {bAtSel.nome.split(" ")[0]} <span style={{fontWeight:400,color:"var(--ink-3)"}}>(avulso+extras+produtos)</span></Hd>
          {melhoresDiasOpen&&<div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}} onClick={e=>e.stopPropagation()}>
            <input type="date" className="inp" style={{width:"auto",fontSize:12,padding:"5px 8px"}} value={barbFiltDe} onChange={e=>setBarbFiltDe(e.target.value)}/>
            <span style={{fontSize:11,color:"var(--ink-3)"}}>até</span>
            <input type="date" className="inp" style={{width:"auto",fontSize:12,padding:"5px 8px"}} value={barbFiltAte} onChange={e=>setBarbFiltAte(e.target.value)}/>
          </div>}
        </div>
        {melhoresDiasOpen&&(melhores.length===0?<div style={{color:"var(--ink-3)",fontSize:12,textAlign:"center",padding:10}}>Nenhum lançamento no período selecionado.</div>:melhores.map((d,i)=><div key={d.dt} style={{marginBottom:8}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,fontWeight:600}}>{i+1}º · {new Date(d.dt+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric",weekday:"short"})}</span><span style={{fontSize:13,fontWeight:700,color:"#d97706"}}>{R(d.val)}</span></div><PB val={d.val} max={maxDia} cor="#d97706" pct={false}/></div>))}
      </div>;
    })()}
    {(()=>{
      const grpClub=bAtSel.ss2.reduce((a,s)=>{const k=s.svc;if(!a[k])a[k]={svc:k,qt:0};a[k].qt+=(s.qt||1);return a;},{});
      const clubList=Object.values(grpClub).sort((a,b2)=>b2.qt-a.qt);
      const totalClub=clubList.reduce((a,g)=>a+g.qt,0);
      const grpAvulso=bAtSel.avB.reduce((a,s)=>{const k=s.svc;if(!a[k])a[k]={svc:k,qt:0};a[k].qt+=(s.qt||1);return a;},{});
      const avulsoList=Object.values(grpAvulso).sort((a,b2)=>b2.qt-a.qt);
      const totalAvulso=avulsoList.reduce((a,g)=>a+g.qt,0);
      const totalProdutos=bAtSel.prB.reduce((a,p)=>a+(p.qt||1),0);
      const totalServicos=totalClub+totalAvulso;
      return <div className="card">
        <Hd>📋 Resumo de serviços realizados</Hd>
        <div className="g2">
          <div>
            <div style={{fontSize:11,fontWeight:700,color:"#d97706",textTransform:"uppercase",marginBottom:6}}>Club ({totalClub})</div>
            {clubList.length===0?<div style={{color:"var(--ink-3)",fontSize:12,padding:"6px 0"}}>Nenhum</div>:clubList.map((g,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"5px 8px",background:i%2===0?"var(--surface-2)":"transparent",borderRadius:11,fontSize:12}}><span>{g.svc}</span><span style={{fontWeight:700,color:"#d97706"}}>{g.qt}x</span></div>)}
            <div style={{display:"flex",justifyContent:"space-between",padding:"7px 8px",marginTop:6,borderTop:"2px solid #fde68a",fontWeight:800}}><span style={{fontSize:12,color:"#d97706"}}>TOTAL CLUB</span><span style={{color:"#d97706"}}>{totalClub}</span></div>
          </div>
          <div>
            <div style={{fontSize:11,fontWeight:700,color:"#3b5bfd",textTransform:"uppercase",marginBottom:6}}>Avulso ({totalAvulso})</div>
            {avulsoList.length===0?<div style={{color:"var(--ink-3)",fontSize:12,padding:"6px 0"}}>Nenhum</div>:avulsoList.map((g,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"5px 8px",background:i%2===0?"var(--surface-2)":"transparent",borderRadius:11,fontSize:12}}><span>{g.svc}</span><span style={{fontWeight:700,color:"#3b5bfd"}}>{g.qt}x</span></div>)}
            <div style={{display:"flex",justifyContent:"space-between",padding:"7px 8px",marginTop:6,borderTop:"2px solid #c7d2fe",fontWeight:800}}><span style={{fontSize:12,color:"#3b5bfd"}}>TOTAL AVULSO</span><span style={{color:"#3b5bfd"}}>{totalAvulso}</span></div>
          </div>
        </div>
        <div style={{display:"flex",gap:10,marginTop:12,flexWrap:"wrap"}}>
          <div style={{flex:1,minWidth:140,padding:"10px 14px",background:"#1a1a2e",borderRadius:11,textAlign:"center"}}><div style={{fontSize:10,color:"#ffffff80",fontWeight:600}}>TOTAL DE SERVIÇOS</div><div style={{fontSize:22,fontWeight:800,color:"#fff"}}>{totalServicos}</div></div>
          <div style={{flex:1,minWidth:140,padding:"10px 14px",background:"#f0fdf4",border:"1px solid #bbf7d0",borderRadius:11,textAlign:"center"}}><div style={{fontSize:10,color:"#059669",fontWeight:600}}>PRODUTOS VENDIDOS</div><div style={{fontSize:22,fontWeight:800,color:"#059669"}}>{totalProdutos}</div></div>
        </div>
      </div>;
    })()}
    <div className="g2">
    {(()=>{
      const porDia={};
      bAtSel.exB.forEach(e=>{(porDia[e.dt]=porDia[e.dt]||{extras:[],produtos:[]}).extras.push(e);});
      bAtSel.prB.forEach(p=>{(porDia[p.dt]=porDia[p.dt]||{extras:[],produtos:[]}).produtos.push(p);});
      const dias=Object.keys(porDia).sort().reverse();
      const hoje=new Date(hjS);const d7=new Date(hoje);d7.setDate(hoje.getDate()-7);const d14=new Date(hoje);d14.setDate(hoje.getDate()-14);
      const inRange=(dt,ini,fim)=>{const d=new Date(dt+"T12:00:00");return d>ini&&d<=fim;};
      const semAtualExt=bAtSel.exB.filter(e=>inRange(e.dt,d7,hoje)).length;
      const semAntExt=bAtSel.exB.filter(e=>inRange(e.dt,d14,d7)).length;
      const semAtualProd=bAtSel.prB.filter(p=>inRange(p.dt,d7,hoje)).reduce((a,p)=>a+p.qt,0);
      const semAntProd=bAtSel.prB.filter(p=>inRange(p.dt,d14,d7)).reduce((a,p)=>a+p.qt,0);
      return <div className="card">
        <Hd>📅 Extras e produtos por dia</Hd>
        <div style={{maxHeight:220,overflowY:"auto",marginBottom:12}}>
          {dias.length===0?<div style={{color:"var(--ink-3)",fontSize:12,padding:8}}>Nenhum lançamento ainda.</div>:dias.map(dt=>{const info=porDia[dt];const partes=[];if(info.extras.length)partes.push(info.extras.length+"x extra ("+[...new Set(info.extras.map(e=>e.svc))].join(", ")+")");if(info.produtos.length){const qtProd=info.produtos.reduce((a,p)=>a+p.qt,0);partes.push(qtProd+"x produto ("+[...new Set(info.produtos.map(p=>p.prod))].join(", ")+")");}return <div key={dt} style={{display:"flex",gap:8,padding:"5px 6px",fontSize:12,borderBottom:"1px solid #f5f5f8"}}><b style={{minWidth:70}}>Dia {new Date(dt+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</b><span style={{color:"var(--ink-2)"}}>{partes.join(" · ")}</span></div>;})}
        </div>
        <div style={{fontSize:11,fontWeight:700,color:"var(--ink-3)",textTransform:"uppercase",marginBottom:6}}>Semana atual vs. anterior</div>
        <div className="g2">
          <div style={{background:"#f0f9ff",borderRadius:11,padding:"10px 12px"}}><div style={{fontSize:10,color:"#0284c7",fontWeight:700,marginBottom:4}}>EXTRAS</div><div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:12,color:"var(--ink-3)"}}>Anterior: {semAntExt}</span><span style={{fontSize:16,fontWeight:800,color:"#0284c7"}}>{semAtualExt}</span></div></div>
          <div style={{background:"#f0fdf4",borderRadius:11,padding:"10px 12px"}}><div style={{fontSize:10,color:"#059669",fontWeight:700,marginBottom:4}}>PRODUTOS</div><div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:12,color:"var(--ink-3)"}}>Anterior: {semAntProd}</span><span style={{fontSize:16,fontWeight:800,color:"#059669"}}>{semAtualProd}</span></div></div>
        </div>
      </div>;
    })()}
    {(()=>{
      const prodGroups=bAtSel.prB.reduce((a,p)=>{if(!a[p.prod])a[p.prod]={nome:p.prod,qt:0,val:0};a[p.prod].qt+=p.qt;a[p.prod].val+=p.val*p.qt;return a;},{});
      const prodList=Object.values(prodGroups).sort((a,b)=>b.qt-a.qt);
      const prodCampeao=prodList[0]||null;
      const prodNaoVendidos=prodLst.filter(p=>!prodList.some(x=>x.nome===p.nome));
      return <div className="card">
        <Hd>🛍️ Produtos vendidos — Resumo</Hd>
        <div className="g4" style={{marginBottom:10}}>
          <div style={{textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>QUANTIDADE</div><div style={{fontSize:18,fontWeight:800}}>{bAtSel.qProd}</div></div>
          <div style={{textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>VALOR VENDIDO</div><div style={{fontSize:16,fontWeight:800,color:"#059669"}}>{R(bAtSel.fPrBruto)}</div></div>
          <div style={{textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>COMISSÃO</div><div style={{fontSize:16,fontWeight:800,color:"#3b5bfd"}}>{R(bAtSel.fPr)}</div></div>
          <div style={{textAlign:"center"}}><div style={{fontSize:10,color:"var(--ink-3)"}}>CAMPEÃO</div><div style={{fontSize:13,fontWeight:700,color:"#d97706"}}>{prodCampeao?prodCampeao.nome.split(" ").slice(0,2).join(" "):"—"}</div></div>
        </div>
        {prodNaoVendidos.length>0&&<div><div style={{fontSize:11,fontWeight:700,color:"#dc2626",textTransform:"uppercase",marginBottom:5}}>Sem vendas esse mês</div><div style={{display:"flex",flexWrap:"wrap",gap:5}}>{prodNaoVendidos.slice(0,10).map((p,i)=><span key={i} style={{fontSize:11,background:"#fef2f2",color:"#dc2626",padding:"3px 8px",borderRadius:12}}>{p.nome}</span>)}{prodNaoVendidos.length>10&&<span style={{fontSize:11,color:"var(--ink-3)"}}>+{prodNaoVendidos.length-10} outros</span>}</div></div>}
      </div>;
    })()}
    </div>
    <Hd style={{marginTop:6,marginBottom:-6}}>Lançamentos do mês</Hd>
    <div className="g2">
    <div className="card"><Hd>Fichas ({bAtSel.ftot}pts)</Hd>
      {(()=>{const grp=bAtSel.ss2.reduce((a,s)=>{const k=s.svc;if(!a[k])a[k]={svc:k,items:[],pts:0};a[k].items.push(s);a[k].pts+=getFichasPorTipo(s.svc)*(s.qt||1);return a;},{});return Object.values(grp).length===0?<div style={{color:"var(--ink-3)",textAlign:"center",padding:10}}>Nenhuma.</div>:Object.values(grp).map(g=><GrupoColapsavel key={g.svc} titulo={g.svc} cor="#d97706" qt={g.items.length} total={g.pts} isPts acoes={<button className="bdel" style={{color:"#dc2626",fontSize:12}} onClick={()=>{if(window.confirm("Excluir?")){const ids=svcs.filter(x=>x.bId===bAtSel.id&&noM(x.dt)&&x.svc===g.svc).map(x=>x.id);excluirRemoto("svcs",ids);setSvcs(v=>v.filter(x=>!ids.includes(x.id)));}}}>🗑</button>}>{g.items.map(s=><ERow key={s.id} item={s} fields={[{key:"dt",label:"Data",type:"date"}]} setter={setSvcs} tipo="svcs"><div style={{flex:2,fontSize:11}}>{new Date(s.dt+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</div><span style={{color:"#d97706",fontWeight:600}}>{getFichasPorTipo(s.svc)}pts</span></ERow>)}</GrupoColapsavel>);})()}
    </div>
    <div className="card"><Hd>Avulsos</Hd>
      {(()=>{const grp=bAtSel.avB.reduce((a,s)=>{const k=s.svc;if(!a[k])a[k]={svc:k,items:[],total:0};a[k].items.push(s);a[k].total+=s.val*(s.qt||1);return a;},{});return Object.values(grp).length===0?<div style={{color:"var(--ink-3)",textAlign:"center",padding:10}}>Nenhum.</div>:Object.values(grp).map(g=><GrupoColapsavel key={g.svc} titulo={g.svc} cor="#3b5bfd" qt={g.items.length} total={g.total} acoes={<button className="bdel" style={{color:"#dc2626",fontSize:12}} onClick={()=>{if(window.confirm("Excluir?")){const ids=avul.filter(x=>x.bId===bAtSel.id&&noM(x.dt)&&x.svc===g.svc).map(x=>x.id);excluirRemoto("avul",ids);setAvul(v=>v.filter(x=>!ids.includes(x.id)));}}}>🗑</button>}>{g.items.map(s=><ERow key={s.id} item={s} fields={[{key:"svc",label:"Serviço",type:"select",options:SVC_DEF.map(x=>x.nome)},{key:"val",label:"Valor",type:"number"},{key:"qt",label:"Qtd",type:"number"},{key:"dt",label:"Data",type:"date"}]} setter={setAvul} tipo="avul"><div style={{flex:1,fontSize:11}}><b>{new Date(s.dt+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</b> ×{s.qt}{s.nota?" ⭐"+s.nota:""}</div><span style={{fontWeight:600,color:"#3b5bfd"}}>{R(s.val*s.qt)}</span></ERow>)}</GrupoColapsavel>);})()}
    </div>
    </div>
    <div className="g2">
    <div className="card"><Hd>Extras</Hd>
      {(()=>{const grp=bAtSel.exB.reduce((a,e)=>{const k=e.svc;if(!a[k])a[k]={svc:k,items:[],total:0};a[k].items.push(e);a[k].total+=e.val;return a;},{});return Object.values(grp).length===0?<div style={{color:"var(--ink-3)",textAlign:"center",padding:10}}>Nenhum.</div>:Object.values(grp).map(g=><GrupoColapsavel key={g.svc} titulo={g.svc} cor="#0284c7" qt={g.items.length} total={g.total} acoes={<button className="bdel" style={{color:"#dc2626",fontSize:12}} onClick={()=>{const match=x=>x.bId===bAtSel.id&&noM(x.dt)&&x.svc===g.svc;const idsE=ext.filter(match).map(x=>x.id);const idsEA=extAv.filter(match).map(x=>x.id);excluirRemoto("ext",idsE);excluirRemoto("extAv",idsEA);setExt(v=>v.filter(x=>!match(x)));setExtAv(v=>v.filter(x=>!match(x)));}}>🗑</button>}>{g.items.map(e=><ERow key={e.id} item={e} fields={[{key:"svc",label:"Extra",type:"select",options:EXT_DEF},{key:"val",label:"Valor",type:"number"},{key:"dt",label:"Data",type:"date"}]} setter={updExtra} onDel={delExtra}><div style={{flex:1,fontSize:11}}><b>{new Date(e.dt+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</b></div><span style={{fontWeight:600,color:"#0284c7"}}>{R(e.val)}</span></ERow>)}</GrupoColapsavel>);})()}
    </div>
    <div className="card"><Hd>Produtos</Hd>
      {(()=>{const grp=bAtSel.prB.reduce((a,p)=>{const k=p.prod;if(!a[k])a[k]={prod:k,items:[],total:0};a[k].items.push(p);a[k].total+=p.val*p.qt;return a;},{});return Object.values(grp).length===0?<div style={{color:"var(--ink-3)",textAlign:"center",padding:10}}>Nenhum.</div>:Object.values(grp).map(g=><GrupoColapsavel key={g.prod} titulo={g.prod} cor="#059669" qt={g.items.reduce((a,p)=>a+p.qt,0)} total={g.total} acoes={<button className="bdel" style={{color:"#dc2626",fontSize:12}} onClick={()=>{if(window.confirm("Excluir?")){const ids=prod.filter(x=>x.bId===bAtSel.id&&noM(x.dt)&&x.prod===g.prod).map(x=>x.id);excluirRemoto("prod",ids);setProd(v=>v.filter(x=>!ids.includes(x.id)));}}}>🗑</button>}>{g.items.map(p=><ERow key={p.id} item={p} fields={[{key:"prod",label:"Produto",type:"select",options:prodLst.map(x=>x.nome)},{key:"val",label:"Valor",type:"number"},{key:"qt",label:"Qtd",type:"number"},{key:"dt",label:"Data",type:"date"}]} setter={setProd} tipo="prod"><div style={{flex:1,fontSize:11}}><b>{new Date(p.dt+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</b> ×{p.qt}</div><span style={{fontWeight:600,color:"#059669"}}>{R(p.val*p.qt)}</span></ERow>)}</GrupoColapsavel>);})()}
    </div>
    </div>
    {bAtSel.lotB.length>0&&<div className="card"><Hd>Lotes</Hd>{bAtSel.lotB.map(l=><ERow key={l.id} item={l} fields={[{key:"vb",label:"Valor",type:"number"},{key:"dt",label:"Data",type:"date"}]} setter={setLote} tipo="lote"><div style={{flex:1,fontSize:12}}>Lote <span style={{color:"var(--ink-3)",fontSize:11}}>{new Date(l.dt+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</span></div><span style={{fontWeight:600,color:"#d97706"}}>{R(l.vb)}</span></ERow>)}</div>}
    <div className="card"><Hd>📝 Observações / Coaching</Hd>
      <div className="g3" style={{marginBottom:10}}>
        <div style={{gridColumn:"1/3"}}><span className="lbl">Observação</span><input className="inp" value={coachTxt} onChange={e=>setCoachTxt(e.target.value)} placeholder="Ex: conversamos sobre pontualidade..."/></div>
        <div><span className="lbl">Data</span><input type="date" className="inp" value={coachDt} onChange={e=>setCoachDt(e.target.value)}/></div>
      </div>
      <button className="btn bsm" onClick={addCoaching}>+ Adicionar observação</button>
      <div style={{marginTop:10}}>{coaching.filter(c=>c.bId===bAtSel.id).length===0?<div style={{color:"var(--ink-3)",textAlign:"center",padding:10}}>Nenhuma observação registrada.</div>:coaching.filter(c=>c.bId===bAtSel.id).sort((a,b2)=>b2.dt.localeCompare(a.dt)).map(c=><div key={c.id} className="row"><div style={{flex:1}}><div style={{fontSize:12}}>{c.texto}</div><div style={{fontSize:10,color:"var(--ink-3)",marginTop:2}}>{new Date(c.dt+"T12:00:00").toLocaleDateString("pt-BR")}</div></div><button className="bdel" onClick={()=>{setCoaching(cs=>cs.filter(x=>x.id!==c.id));excluirRemoto("coaching",[c.id]);}}>×</button></div>)}</div>
    </div>

    {/* ── COMPARATIVO DE COMISSÃO ENTRE PERÍODOS ── */}
    {(()=>{
      function calcPeriodoBarb(de,ate){
        const inR=d=>d>=de&&d<=ate;
        const svcR=svcs.filter(s=>inR(s.dt));
        const ftotGeral=svcR.reduce((a,s)=>a+(getFichasPorTipo(s.svc)*(s.qt||1)),0);
        const ss=svcR.filter(s=>s.bId===bAtSel.id);
        const ftot=ss.reduce((a,s)=>a+(getFichasPorTipo(s.svc)*(s.qt||1)),0);
        const poteR=pote.filter(e=>inR(e.dt)).reduce((a,e)=>a+e.val,0);
        const tx=(bAtSel.com!=null?bAtSel.com:txB)/100;
        const pct=ftotGeral>0?ftot/ftotGeral:0;
        const cPote=poteR*pct*tx;
        const avB=avul.filter(s=>s.bId===bAtSel.id&&inR(s.dt));
        const lotB=lote.filter(l=>l.bId===bAtSel.id&&inR(l.dt));
        const fAv=avB.reduce((a,s)=>a+s.val*s.qt,0)+lotB.reduce((a,l)=>a+l.vb,0);
        const exB=[...ext,...extAv].filter(e=>e.bId===bAtSel.id&&inR(e.dt));
        const fEx=exB.reduce((a,e)=>a+e.val,0);
        const cAv=(fAv+fEx)*tx;
        const prB=prod.filter(p=>p.bId===bAtSel.id&&inR(p.dt));
        const fPr=prB.reduce((a,p)=>{const pd=prodLst.find(x=>x.nome===p.prod);return a+p.val*p.qt*(pd?.comissao??0.20);},0);
        return{cPote,cAv,fPr,totC:cPote+cAv+fPr,atend:avB.reduce((a,s)=>a+(s.qt||1),0)+lotB.length+exB.length};
      }
      const dtBr=d=>{try{return d.split("-").reverse().join("/");}catch(e){return d;}};
      const c1=calcPeriodoBarb(barbCompDe1,barbCompAte1);
      const c2=calcPeriodoBarb(barbCompDe2,barbCompAte2);
      const varTot=c2.totC>0?((c1.totC-c2.totC)/c2.totC)*100:null;
      const cats=[
        {l:"Assinatura",c:"#d97706",v1:c1.cPote,v2:c2.cPote},
        {l:"Avulso + Extras",c:"#3b5bfd",v1:c1.cAv,v2:c2.cAv},
        {l:"Produtos",c:"#059669",v1:c1.fPr,v2:c2.fPr},
      ].map(x=>({...x,dif:x.v1-x.v2,pct:x.v2>0?((x.v1-x.v2)/x.v2)*100:null}));
      const anoBarb=hist12.map(h=>({label:h.label,total:h.perBarber.find(x=>x.id===bAtSel.id)?.total||0}));
      return <>
        <div className="card">
          <Hd>📅 Comparar períodos — {bAtSel.nome.split(" ")[0]}</Hd>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:14}}>
            <button className="bg bsm" onClick={()=>{setBarbCompDe1(hj());setBarbCompAte1(hj());setBarbCompDe2(addDias(hj(),-1));setBarbCompAte2(addDias(hj(),-1));}}>Hoje vs. ontem</button>
            <button className="bg bsm" onClick={()=>{setBarbCompDe1(addDias(hj(),-6));setBarbCompAte1(hj());setBarbCompDe2(addDias(hj(),-13));setBarbCompAte2(addDias(hj(),-7));}}>Semana atual vs. passada</button>
            <button className="bg bsm" onClick={()=>{setBarbCompDe2(addMeses(barbCompDe1,-1));setBarbCompAte2(addMeses(barbCompAte1,-1));}}>vs. mês anterior</button>
            <button className="bg bsm" onClick={()=>{setBarbCompDe2(addMeses(barbCompDe1,-2));setBarbCompAte2(addMeses(barbCompAte1,-2));}}>vs. 2 meses atrás</button>
            <button className="bg bsm" onClick={()=>{setBarbCompDe2(addMeses(barbCompDe1,-3));setBarbCompAte2(addMeses(barbCompAte1,-3));}}>vs. 3 meses atrás</button>
          </div>
          <div className="g2">
            <div><span className="lbl">Período atual</span><div style={{display:"flex",gap:6}}>
              <input type="date" className="inp" value={barbCompDe1} onChange={e=>setBarbCompDe1(e.target.value)}/>
              <input type="date" className="inp" value={barbCompAte1} onChange={e=>setBarbCompAte1(e.target.value)}/>
            </div></div>
            <div><span className="lbl">Período de comparação</span><div style={{display:"flex",gap:6}}>
              <input type="date" className="inp" value={barbCompDe2} onChange={e=>setBarbCompDe2(e.target.value)}/>
              <input type="date" className="inp" value={barbCompAte2} onChange={e=>setBarbCompAte2(e.target.value)}/>
            </div></div>
          </div>
        </div>

        <div className="card">
          <Hd>Comissão de {bAtSel.nome.split(" ")[0]} — {dtBr(barbCompDe1)} a {dtBr(barbCompAte1)}</Hd>
          <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:12}}>Comparado com {dtBr(barbCompDe2)} a {dtBr(barbCompAte2)}.</div>
          <div className="g3" style={{marginBottom:12}}>
            <KPI lbl="Comissão no período" val={R(c1.totC)} cor={bAtSel.cor}/>
            <KPI lbl="Período de comparação" val={R(c2.totC)}/>
            <KPI lbl="Variação" val={varTot==null?"—":(varTot>=0?"+":"")+varTot.toFixed(1)+"%"} cor={varTot==null?undefined:varTot>=0?"#059669":"#dc2626"}/>
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:10}}>
            {cats.map(c=><div key={c.l} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"8px 0",borderBottom:"1px solid var(--bd)"}}>
              <div style={{display:"flex",alignItems:"center",gap:8}}><span style={{width:9,height:9,borderRadius:3,background:c.c,flexShrink:0}}/><span style={{fontSize:13,fontWeight:600}}>{c.l}</span></div>
              <div style={{textAlign:"right"}}>
                <div style={{fontSize:13,fontWeight:700,color:c.dif>=0?"#059669":"#dc2626"}}>{c.dif>=0?"▲ acima":"▼ abaixo"} {R(Math.abs(c.dif))} do período anterior</div>
                <div style={{fontSize:10.5,color:"var(--ink-3)"}}>{R(c.v2)} → {R(c.v1)}{c.pct!=null?" ("+(c.pct>=0?"+":"")+c.pct.toFixed(1)+"%)":""}</div>
              </div>
            </div>)}
          </div>
        </div>

        <div className="card">
          <Hd>📈 Comparativo anual — {bAtSel.nome.split(" ")[0]}</Hd>
          <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:8}}>Comissão total por mês, para acompanhar o crescimento de um mês para o outro.</div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={anoBarb} margin={{top:8,right:4,left:-18,bottom:0}} barCategoryGap="26%">
              <CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/>
              <XAxis dataKey="label" tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false}/>
              <YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>0?Math.round(v/1000)+"k":""}/>
              <Tooltip content={<CT/>} cursor={{fill:"#3b5bfd0d"}}/>
              <Bar dataKey="total" fill={bAtSel.cor} radius={[6,6,0,0]} maxBarSize={40}/>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </>;
    })()}
  </>;
  })()}
  {(()=>{
    const CATS=[["corte","Corte"],["barba","Barba"],["cortebarba","Corte+Barba"],["acabbarba","Acab. Barba"],["pezinho","Pézinho"]];
    const linhas=barbs.map(b=>{
      const cont={corte:0,barba:0,cortebarba:0,acabbarba:0,pezinho:0,outros:0};
      const outrosNomes={};
      sM.filter(s=>s.bId===b.id).forEach(s=>{const t=getTipoFicha(s.svc);const qt=s.qt||1;if(t){cont[t]+=qt;}else{cont.outros+=qt;outrosNomes[s.svc]=(outrosNomes[s.svc]||0)+qt;}});
      const totalB=CATS.reduce((a,[k])=>a+cont[k],0)+cont.outros;
      return{b,cont,outrosNomes,totalB};
    });
    const totCat=k=>linhas.reduce((a,l)=>a+l.cont[k],0);
    const totOutros=linhas.reduce((a,l)=>a+l.cont.outros,0);
    const totGeral=linhas.reduce((a,l)=>a+l.totalB,0);
    const outrosTodos={};linhas.forEach(l=>Object.entries(l.outrosNomes).forEach(([nome,qt])=>{outrosTodos[nome]=(outrosTodos[nome]||0)+qt;}));
    return <div className="card"><Hd>✂️ Conferência da equipe — fichas por categoria em {MESES[mes]}</Hd>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:600}}>
        <thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["Barbeiro",...CATS.map(c=>c[1]),"Não classif.","Total"].map(h=><th key={h} style={{textAlign:"left",padding:"6px 8px",fontSize:10,color:"var(--ink-3)",fontWeight:600}}>{h}</th>)}</tr></thead>
        <tbody>{linhas.map(l=><tr key={l.b.id} style={{borderBottom:"1px solid var(--bd-2)"}}>
          <td style={{padding:"7px 8px"}}><div style={{display:"flex",alignItems:"center",gap:6}}><BAv b={getB(l.b.id)} size={20} fs={9}/><span style={{fontWeight:600}}>{l.b.nome.split(" ")[0]}</span></div></td>
          {CATS.map(c=><td key={c[0]} style={{padding:"7px 8px"}}>{l.cont[c[0]]||"—"}</td>)}
          <td style={{padding:"7px 8px",color:l.cont.outros>0?"#dc2626":"#ccc",fontWeight:l.cont.outros>0?700:400}}>{l.cont.outros||"—"}</td>
          <td style={{padding:"7px 8px",fontWeight:700}}>{l.totalB}</td>
        </tr>)}
        <tr style={{borderTop:"2px solid var(--bd)",background:"var(--surface-2)"}}>
          <td style={{padding:"7px 8px",fontWeight:700}}>TOTAL</td>
          {CATS.map(c=><td key={c[0]} style={{padding:"7px 8px",fontWeight:700}}>{totCat(c[0])}</td>)}
          <td style={{padding:"7px 8px",fontWeight:700,color:totOutros>0?"#dc2626":"#888"}}>{totOutros}</td>
          <td style={{padding:"7px 8px",fontWeight:700}}>{totGeral}</td>
        </tr></tbody></table></div>
      {totOutros>0&&<div style={{marginTop:10,padding:"10px 12px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:11}}>
        <div style={{fontSize:12,fontWeight:700,color:"#dc2626",marginBottom:6}}>⚠️ {totOutros} lançamento{totOutros!==1?"s":""} não entrou em nenhuma categoria — provável causa da diferença com sua planilha:</div>
        {Object.entries(outrosTodos).map(([nome,qt])=><div key={nome} style={{fontSize:12,color:"#7f1d1d",padding:"2px 0"}}>{qt}× "{nome}"</div>)}
      </div>}
    </div>;
  })()}
</div>}

{/* ─── LANÇAMENTO ─── */}
{aba==="lanc"&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  {(()=>{
    // Até que dia o robô das 6:00 já importou (lançamentos vindos do Excel, src "pdf").
    const ultRobo=[...svcs,...avul,...extAv,...prod].filter(x=>x.src==="pdf"&&x.dt).map(x=>x.dt).sort().pop();
    if(!ultRobo)return null;
    return <div className="card" style={{background:"#fffbeb",border:"1px solid #fde68a",padding:"10px 14px",fontSize:12,color:"#92400e"}}>
      🤖 O robô já lançou serviços e produtos até <b>{ultRobo.split("-").reverse().join("/")}</b>. Lance aqui só o que ficou de fora — lançar de novo um dia que o robô já lançou duplica os valores. (O último dia do mês é sempre lançado à mão.)
    </div>;
  })()}
  <div className="card"><Hd>Serviço avulso</Hd><div className="g3" style={{marginBottom:10}}><div><span className="lbl">Barbeiro</span><select className="inp" value={fa.bId} onChange={e=>setFa(f=>({...f,bId:e.target.value}))}>{barbs.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></div><div><span className="lbl">Serviço</span><select className="inp" value={fa.svc} onChange={e=>{const s2=SVC_DEF.find(x=>x.nome===e.target.value);setFa(f=>({...f,svc:e.target.value,val:s2?s2.v:f.val}));}}>{SVC_DEF.map(s=><option key={s.nome}>{s.nome}</option>)}</select></div><div><span className="lbl">Valor</span><input type="number" className="inp" value={fa.val} onChange={e=>setFa(f=>({...f,val:e.target.value}))}/></div><div style={{display:"flex",gap:6}}><div style={{flex:1}}><span className="lbl">Qtd</span><input type="number" className="inp" value={fa.qt} min="1" onChange={e=>setFa(f=>({...f,qt:e.target.value}))}/></div><div style={{flex:2}}><span className="lbl">Data</span><input type="date" className="inp" value={fa.dt} onChange={e=>setFa(f=>({...f,dt:e.target.value}))}/></div></div><div><span className="lbl">Nota do atendimento</span><select className="inp" value={fa.nota} onChange={e=>setFa(f=>({...f,nota:e.target.value}))}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{"⭐".repeat(n)+" ("+n+")"}</option>)}</select></div></div><button className="btn" onClick={lanAvul}>+ Lançar</button></div>
  <div className="card"><Hd>Extra / Upsell</Hd><div className="g3" style={{marginBottom:10}}><div><span className="lbl">Barbeiro</span><select className="inp" value={fe.bId} onChange={e=>setFe(f=>({...f,bId:e.target.value}))}>{barbs.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></div><div><span className="lbl">Extra</span><select className="inp" value={fe.svc} onChange={e=>setFe(f=>({...f,svc:e.target.value}))}>{EXT_DEF.map(s=><option key={s}>{s}</option>)}</select></div><div><span className="lbl">Valor</span><input type="number" className="inp" value={fe.val} onChange={e=>setFe(f=>({...f,val:e.target.value}))}/></div><div style={{display:"flex",gap:6}}><div style={{flex:1}}><span className="lbl">Qtd</span><input type="number" className="inp" value={fe.qt} min="1" onChange={e=>setFe(f=>({...f,qt:e.target.value}))}/></div><div style={{flex:2}}><span className="lbl">Data</span><input type="date" className="inp" value={fe.dt} onChange={e=>setFe(f=>({...f,dt:e.target.value}))}/></div><div style={{display:"flex",alignItems:"flex-end"}}><label style={{display:"flex",alignItems:"center",gap:5,cursor:"pointer",fontSize:12,paddingBottom:10}}><input type="checkbox" checked={fe.assi} onChange={e=>setFe(f=>({...f,assi:e.target.checked}))} style={{accentColor:"#3b5bfd"}}/><span>Assinante</span></label></div></div></div><button className="btn" onClick={lanExt}>+ Lançar extra</button></div>
  <div className="card"><Hd>Produto</Hd><div className="g3" style={{marginBottom:10}}><div><span className="lbl">Barbeiro</span><select className="inp" value={fp.bId} onChange={e=>setFp(f=>({...f,bId:e.target.value}))}>{barbs.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></div><div><span className="lbl">Produto</span><select className="inp" value={fp.prod} onChange={e=>{const pd=prodLst.find(x=>x.nome===e.target.value);setFp(f=>({...f,prod:e.target.value,val:pd?pd.v:f.val}));}}>{prodLst.map(p=><option key={p.nome}>{p.nome}</option>)}</select></div><div><span className="lbl">Valor</span><input type="number" className="inp" value={fp.val} onChange={e=>setFp(f=>({...f,val:e.target.value}))}/></div><div style={{display:"flex",gap:6}}><div style={{flex:1}}><span className="lbl">Qtd</span><input type="number" className="inp" value={fp.qt} min="1" onChange={e=>setFp(f=>({...f,qt:e.target.value}))}/></div><div style={{flex:2}}><span className="lbl">Data</span><input type="date" className="inp" value={fp.dt} onChange={e=>setFp(f=>({...f,dt:e.target.value}))}/></div></div></div>{fp.prod&&estoque[fp.prod]!=null&&<div style={{fontSize:12,color:estoque[fp.prod]>0?"#059669":"#dc2626",marginBottom:8,background:estoque[fp.prod]>0?"#f0fdf4":"#fef2f2",padding:"5px 9px",borderRadius:11}}>Estoque: <b>{estoque[fp.prod]}</b></div>}<button className="btn" onClick={lanProd}>+ Lançar produto</button></div>
</div>}

{/* ─── TAXAS CEL CASH ─── */}
{aba==="taxas"&&isDono&&(()=>{
  const s=taxRel?.resumo;const cob=taxRel?.cobrancas||[];
  const MET={cartao:"Cartão",boleto:"Boleto",pix:"Pix",fora:"Por fora"};
  const dtBr=d=>d?d.split("-").reverse().slice(0,2).join("/"):"";
  const pct=(t,v)=>v?((t/v)*100).toFixed(2).replace(".",",")+"%":"–";
  const lista=taxFiltro==="todos"?cob:cob.filter(c=>c.metodo===taxFiltro);
  const fora=cob.filter(c=>c.metodo==="fora");
  const th={textAlign:"left",padding:"7px 8px",fontSize:11,color:"var(--ink-3)",fontWeight:600,borderBottom:"1px solid #eee",whiteSpace:"nowrap"};
  const td={padding:"7px 8px",fontSize:12,borderBottom:"1px solid #f3f3f3",whiteSpace:"nowrap"};
  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="card" style={{borderLeft:"3px solid #7c3aed"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
      <div><Hd style={{marginBottom:2}}>Taxas Cel Cash · {MESES[mes]} {ano}</Hd>
        <div style={{fontSize:12,color:"var(--ink-3)"}}>Cartão: taxa descontada nos depósitos do mês (igual ao relatório de Conciliação). Boleto/Pix: taxa de cada pagamento. Por fora: sem taxa.</div></div>
      <button className="btn bsm" onClick={carregarTaxas} disabled={taxLoad||!galaxStatus?.configured}>{taxLoad?"Carregando...":"🔄 Atualizar"}</button>
    </div>
    {!galaxStatus?.configured&&<div style={{marginTop:10,fontSize:12,color:"#d97706"}}>Configure as credenciais do Cel Cash na aba Galaxy Pay.</div>}
    {taxErr&&<div style={{marginTop:10,padding:"7px 11px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:11,fontSize:12,color:"#dc2626"}}>{taxErr}</div>}
  </div>
  {s&&<>
    <div className="g3">
      <KPI lbl="Taxa do mês" val={R(s.taxaMes)} cor="#dc2626" glow sub={pct(s.taxaMes,s.recebido)+" do recebido"}/>
      <KPI lbl="Recebido no Cel Cash" val={R(s.recebido)} cor="#3b5bfd" sub={(s.cartao.qtd+s.boleto.qtd+s.pix.qtd)+" pagamento(s)"}/>
      <KPI lbl="Pago por fora" val={R(s.fora.valor)} cor="#d97706" sub={s.fora.qtd+" pagamento(s)"}/>
    </div>
    <div className="card"><Hd>Por forma de pagamento</Hd>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}>
        <thead><tr><th style={th}>Forma</th><th style={th}>Qtd</th><th style={th}>Valor</th><th style={th}>Taxa</th><th style={th}>% taxa</th></tr></thead>
        <tbody>
          <tr><td style={td}>💳 Cartão</td><td style={td}>{s.cartao.qtd}</td><td style={td}>{R(s.cartao.cobrado)}</td><td style={td}>{R(s.cartao.depositos.taxa)}</td><td style={td}>{pct(s.cartao.depositos.taxa,s.cartao.depositos.taxa+s.cartao.depositos.liquido)}</td></tr>
          <tr><td style={td}>🧾 Boleto</td><td style={td}>{s.boleto.qtd}</td><td style={td}>{R(s.boleto.valor)}</td><td style={td}>{R(s.boleto.taxa)}</td><td style={td}>{pct(s.boleto.taxa,s.boleto.valor)}</td></tr>
          <tr><td style={td}>⚡ Pix</td><td style={td}>{s.pix.qtd}</td><td style={td}>{R(s.pix.valor)}</td><td style={td}>{R(s.pix.taxa)}</td><td style={td}>{pct(s.pix.taxa,s.pix.valor)}</td></tr>
          <tr><td style={td}>💵 Por fora</td><td style={td}>{s.fora.qtd}</td><td style={td}>{R(s.fora.valor)}</td><td style={td}>{R(0)}</td><td style={td}>–</td></tr>
        </tbody>
      </table></div>
      <div style={{fontSize:11,color:"var(--ink-3)",marginTop:8}}>Cartão: {s.cartao.depositos.qtd} depósito(s) no mês, líquido {R(s.cartao.depositos.liquido)}. O depósito do cartão cai ~30 dias depois do pagamento, então a taxa do mês é das cobranças do mês anterior.</div>
    </div>
    <div className="card" style={{borderLeft:"3px solid #d97706"}}>
      <Hd>💵 Pagamentos por fora · {R(s.fora.valor)}</Hd>
      {fora.length?<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}>
        <thead><tr><th style={th}>Data</th><th style={th}>Cliente</th><th style={th}>Tipo</th><th style={th}>Valor</th></tr></thead>
        <tbody>{fora.map(c=><tr key={c.id}><td style={td}>{dtBr(c.data)}</td><td style={td}>{c.cliente||"–"}</td><td style={td}>{c.plano?"Plano":"Avulso"}{c.parcela?" · parcela "+c.parcela:""}</td><td style={td}>{R(c.valor)}</td></tr>)}</tbody>
      </table></div>:<div style={{fontSize:12,color:"var(--ink-3)"}}>Nenhum pagamento por fora neste mês.</div>}
    </div>
    <div className="card">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:10}}>
        <Hd style={{marginBottom:0}}>Custo de cada cobrança</Hd>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{["todos","cartao","boleto","pix","fora"].map(f=><button key={f} className={taxFiltro===f?"btn bsm":"bg bsm"} onClick={()=>setTaxFiltro(f)}>{f==="todos"?"Todos":MET[f]}</button>)}</div>
      </div>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse"}}>
        <thead><tr><th style={th}>Data</th><th style={th}>Cliente</th><th style={th}>Tipo</th><th style={th}>Forma</th><th style={th}>Valor</th><th style={th}>Taxa</th><th style={th}>%</th></tr></thead>
        <tbody>{lista.map(c=><tr key={c.id}>
          <td style={td}>{dtBr(c.data)}</td><td style={td}>{c.cliente||"–"}</td><td style={td}>{c.plano?"Plano":"Avulso"}</td><td style={td}>{MET[c.metodo]}</td><td style={td}>{R(c.valor)}</td>
          <td style={td}>{c.taxa===null?<span style={{color:"var(--ink-3)"}} title="O depósito do cartão ainda não caiu">pendente</span>:R(c.taxa)}</td>
          <td style={td}>{c.taxa===null?"":pct(c.taxa,c.valor)}</td>
        </tr>)}</tbody>
      </table></div>
      {!lista.length&&<div style={{fontSize:12,color:"var(--ink-3)"}}>Nada nesta forma de pagamento.</div>}
    </div>
  </>}
  </div>;})()}

{/* ─── GALAXY PAY ─── */}
{aba==="gal"&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="card" style={{borderLeft:"3px solid #0284c7"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:6}}>
      <Hd style={{marginBottom:0}}>🔗 Integração automática com GalaxPay (Cel Cash)</Hd>
      {galaxStatus?.configured&&<span style={{fontSize:11,fontWeight:700,color:"#059669",background:"#dcfce7",padding:"2px 9px",borderRadius:20}}>✓ Conectado</span>}
    </div>
    <div style={{fontSize:12,color:"var(--ink-3)",marginBottom:14}}>Puxa automaticamente os pagamentos recebidos no GalaxPay (Pix/cartão/boleto) e lança direto no pote — sem digitar nada. As credenciais ficam guardadas com segurança e nunca aparecem de novo depois de salvas.</div>
    <div className="g2" style={{marginBottom:10}}>
      <div><span className="lbl">Galax ID</span><input className="inp" name="galax-id" autoComplete="off" inputMode="numeric" placeholder={galaxStatus?.configured?"•••• já salvo":"Ex: 5473"} value={galaxId} onChange={e=>setGalaxId(e.target.value)}/></div>
      <div><span className="lbl">Galax Hash</span><input type="password" className="inp" name="galax-hash" autoComplete="new-password" placeholder={galaxStatus?.configured?"•••• já salvo":"Chave de acesso"} value={galaxHash} onChange={e=>setGalaxHash(e.target.value)}/></div>
    </div>
    {galaxErr&&<div style={{marginBottom:10,padding:"7px 11px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:11,fontSize:12,color:"#dc2626"}}>{galaxErr}</div>}
    <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
      <button className="btn bsm" onClick={salvarGalaxCreds} disabled={galaxSaving}>{galaxSaving?"Salvando...":galaxStatus?.configured?"Atualizar credenciais":"Salvar credenciais"}</button>
      {galaxStatus?.configured&&<input type="date" className="inp" style={{width:150}} value={galaxDt} onChange={e=>{setGalaxDt(e.target.value);setGalaxPrev(null);}}/>}
      {galaxStatus?.configured&&<button className="bg bsm" onClick={()=>sincronizarGalaxPay(true)} disabled={galaxSyncing}>👁 Prévia</button>}
      {galaxStatus?.configured&&<button className="btn bsm" style={{background:"#0284c7"}} onClick={()=>sincronizarGalaxPay(false)} disabled={galaxSyncing}>{galaxSyncing?"Sincronizando...":"🔄 Sincronizar dia"}</button>}
      {galaxStatus?.last_sync_at&&<span style={{fontSize:11,color:"var(--ink-3)"}}>Última sincronização: {new Date(galaxStatus.last_sync_at).toLocaleString("pt-BR")} · {galaxStatus.last_sync_count} novo(s)</span>}
    </div>
    {galaxPrev&&<div style={{marginTop:10,padding:"9px 12px",background:"#f0f9ff",border:"1px solid #bae6fd",borderRadius:11,fontSize:12,color:"#0c4a6e"}}>
      Prévia {galaxPrev.startDate.split("-").reverse().join("/")}: {galaxPrev.total} pagamento(s) · bruto {R(galaxPrev.bruto)} · taxas {R(galaxPrev.taxas)} · líquido {R(galaxPrev.liquido)}
      <br/>{galaxPrev.novas} novo(s) para lançar ({R(galaxPrev.valorNovas)}){galaxPrev.jaLancadas>0&&` · ${galaxPrev.jaLancadas} já lançado(s)`}
    </div>}
  </div>
  <div className="card" style={{borderLeft:"3px solid #d97706"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}><Hd style={{marginBottom:0}}>Taxas</Hd>{editTx?<div style={{display:"flex",gap:8}}><button className="btn bsm" onClick={()=>{setTxB(txTmp.b);setTxBar(txTmp.r);setEditTx(false);}}>Salvar</button><button className="bg bsm" onClick={()=>setEditTx(false)}>Cancelar</button></div>:<button className="bg" onClick={()=>{setTxTmp({b:txB,r:txBar});setEditTx(true);}}>Editar</button>}</div>{editTx?<div style={{display:"flex",gap:12}}><div style={{flex:1}}><span className="lbl">Barbeiro (%)</span><input type="number" className="inp" value={txTmp.b} onChange={e=>{const v=+e.target.value||0;setTxTmp({b:v,r:100-v});}}/></div><div style={{flex:1}}><span className="lbl">Barbearia (%)</span><input type="number" className="inp" value={txTmp.r} onChange={e=>{const v=+e.target.value||0;setTxTmp({r:v,b:100-v});}}/></div></div>:<div style={{display:"flex",gap:12}}><div style={{padding:"12px 18px",background:"#eef1ff",borderRadius:11,textAlign:"center",flex:1}}><div style={{fontSize:11,color:"#3b5bfd",fontWeight:600}}>Barbeiro</div><div style={{fontSize:24,fontWeight:700,color:"#3b5bfd"}}>{txB}%</div></div><div style={{padding:"12px 18px",background:"#dcfce7",borderRadius:11,textAlign:"center",flex:1}}><div style={{fontSize:11,color:"#059669",fontWeight:600}}>Barbearia</div><div style={{fontSize:24,fontWeight:700,color:"#059669"}}>{txBar}%</div></div></div>}</div>
  <div className="card"><Hd>Entrada do pote</Hd><div className="g3" style={{marginBottom:10}}><div><span className="lbl">Valor</span><input type="number" className="inp" value={fpo.val} onChange={e=>setFpo(f=>({...f,val:e.target.value}))}/></div><div style={{display:"flex",gap:6}}><div style={{flex:1}}><span className="lbl">Qtd</span><input type="number" className="inp" value={fpo.qt} min="1" onChange={e=>setFpo(f=>({...f,qt:e.target.value}))}/></div><div style={{flex:2}}><span className="lbl">Data</span><input type="date" className="inp" value={fpo.dt} onChange={e=>setFpo(f=>({...f,dt:e.target.value}))}/></div></div><div><span className="lbl">Obs</span><input type="text" className="inp" value={fpo.obs} onChange={e=>setFpo(f=>({...f,obs:e.target.value}))}/></div></div><button className="btn" onClick={lanPote}>+ Adicionar</button></div>
  <div className="g3"><KPI lbl="Pote" val={R(tPote)} cor="#d97706" glow/><KPI lbl="Total fichas" val={tFich+"pts"} cor="#3b5bfd"/><KPI lbl="Valor ponto" val={R(vPt)} cor="#059669"/></div>
  <div className="card"><Hd>Distribuição</Hd><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:380}}><thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["Barbeiro","Fichas","% Pote","Bruto","Comissão"].map(h=><th key={h} style={{textAlign:"left",padding:"5px 8px",fontSize:10,color:"var(--ink-3)",fontWeight:600}}>{h}</th>)}</tr></thead><tbody>{fbMap.map(b=>{const pct2=tFich>0?b.ftot/tFich:0;return <tr key={b.id} style={{borderBottom:"1px solid var(--bd-2)"}}><td style={{padding:"6px 8px"}}><div style={{display:"flex",alignItems:"center",gap:6}}><BAv b={getB(b.id)} size={20} fs={9}/><span style={{fontWeight:600}}>{b.nome.split(" ")[0]}</span></div></td><td style={{padding:"6px 8px",color:"#d97706",fontWeight:700}}>{b.ftot}pts</td><td style={{padding:"6px 8px"}}>{(pct2*100).toFixed(2)}%</td><td style={{padding:"6px 8px"}}>{R(tPote*pct2)}</td><td style={{padding:"6px 8px",fontWeight:600,color:"#3b5bfd"}}>{R(tPote*pct2*(b.com!=null?b.com:txB)/100)}</td></tr>;})} <tr style={{borderTop:"2px solid var(--bd)",background:"var(--surface-2)"}}><td colSpan={2} style={{padding:"6px 8px",fontWeight:700}}>TOTAL</td><td style={{padding:"6px 8px",fontWeight:700}}>100%</td><td style={{padding:"6px 8px",fontWeight:700}}>{R(tPote)}</td><td style={{padding:"6px 8px",fontWeight:700,color:"#3b5bfd"}}>{R(tCP)}</td></tr></tbody></table></div></div>
  <div className="card"><Hd>Histórico</Hd>{poM.map(e=><ERow key={e.id} item={e} fields={[{key:"val",label:"Valor",type:"number"},{key:"dt",label:"Data",type:"date"},{key:"obs",label:"Obs",type:"text"}]} setter={setPote} tipo="pote"><div style={{flex:1,fontSize:12}}>{e.obs||"Galaxy Pay"} <span style={{fontSize:11,color:"var(--ink-3)"}}>{new Date(e.dt+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</span></div><span style={{fontWeight:600,color:"#d97706"}}>{R(e.val)}</span></ERow>)}</div>
</div>}

{/* ─── ASSINATURA ─── */}
{aba==="assi"&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  {(()=>{
    const s=assiRel?.resumo;
    const atendAssin=sM.reduce((a,x)=>a+(x.qt||1),0);
    const freq=s?.pagantes?atendAssin/s.pagantes:0;
    const lista=(t,arr,cor)=>arr?.length?<div style={{marginTop:6}}>{arr.map(x=><div key={x.id} style={{display:"flex",justifyContent:"space-between",gap:8,padding:"5px 0",borderTop:"1px solid #f5f5f5",fontSize:12}}><span>{x.cliente||"–"}</span><span style={{color:"var(--ink-3)",whiteSpace:"nowrap"}}>{(t==="c"?x.atualizada:x.criada).split("-").reverse().slice(0,2).join("/")} · {R(x.valor)}</span></div>)}</div>:<div style={{fontSize:12,color:"#bbb",marginTop:6}}>Nenhum no mês.</div>;
    return <>
      <div className="card" style={{borderLeft:"3px solid #3b5bfd"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
          <div><Hd style={{marginBottom:2}}>Assinaturas · {MESES[mes]} {ano}</Hd><div style={{fontSize:12,color:"var(--ink-3)"}}>Pagantes, valor, novos, reativações e cancelamentos vêm do Cel Cash; atendimentos vêm das fichas do clube lançadas.</div></div>
          <button className="btn bsm" onClick={carregarAssinaturas} disabled={assiLoad||!galaxStatus?.configured}>{assiLoad?"Carregando (até 1 min)...":"🔄 Atualizar"}</button>
        </div>
        {assiErr&&<div style={{marginTop:10,padding:"7px 11px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:11,fontSize:12,color:"#dc2626"}}>{assiErr}</div>}
      </div>
      {s&&<>
        <div className="g4">
          <KPI lbl="Pagaram no mês" val={s.pagantes} cor="#3b5bfd" glow sub={s.ativasHoje+" ativas hoje no Cel Cash"}/>
          <KPI lbl="Valor que entrou" val={R(s.valor)} cor="#059669"/>
          <KPI lbl="Ticket médio" val={R(s.ticket)} cor="#0284c7"/>
          <KPI lbl="Frequência média" val={freq.toFixed(1).replace(".",",")+"x"} cor="#7c3aed" sub={atendAssin+" atendimentos de assinantes"}/>
        </div>
        <div className="g4">
          <KPI lbl="Novos assinantes" val={s.novos} cor="#059669"/>
          <KPI lbl="Reativações" val={s.reativacoes} cor="#0284c7" sub="voltaram depois de cancelar"/>
          <KPI lbl="Cancelamentos" val={s.cancelamentos} cor="#dc2626" sub={"Saldo do mês: "+(s.novos+s.reativacoes-s.cancelamentos>=0?"+":"")+(s.novos+s.reativacoes-s.cancelamentos)}/>
          <KPI lbl="Trocas de plano" val={s.trocas||0} cor="#7c3aed" sub="não contam como cancelamento"/>
        </div>
        <div className="g2">
          <div className="card"><Hd style={{marginBottom:0}}>🆕 Novos</Hd>{lista("n",assiRel.novos)}</div>
          <div className="card"><Hd style={{marginBottom:0}}>🔁 Reativações</Hd>{lista("r",assiRel.reativacoes)}</div>
          <div className="card"><Hd style={{marginBottom:0}}>❌ Cancelamentos</Hd>{lista("c",assiRel.cancelamentos)}</div>
          <div className="card"><Hd style={{marginBottom:0}}>🔄 Trocas de plano</Hd>{lista("n",assiRel.trocas)}</div>
        </div>
      </>}
    </>;
  })()}
  <div className="card"><Hd>Venda por barbeiro</Hd><div className="g3" style={{marginBottom:10}}><div><span className="lbl">Barbeiro</span><select className="inp" value={fav2.bId} onChange={e=>setFav2(f=>({...f,bId:e.target.value}))}>{barbs.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></div><div style={{display:"flex",gap:6}}><div style={{flex:1}}><span className="lbl">Qtd</span><input type="number" className="inp" value={fav2.qt} min="1" onChange={e=>setFav2(f=>({...f,qt:e.target.value}))}/></div><div style={{flex:2}}><span className="lbl">Data</span><input type="date" className="inp" value={fav2.dt} onChange={e=>setFav2(f=>({...f,dt:e.target.value}))}/></div></div><div style={{display:"flex",alignItems:"flex-end"}}><button className="btn" style={{width:"100%"}} onClick={lanAssin}>+ Registrar</button></div></div></div>
</div>}

{/* ─── EXTRAS ─── */}
{/* ─── RELATÓRIO: guia para escolher o relatório ─── */}
{aba==="rel"&&isDono&&(()=>{
  const OPC=[["geral","dash","#3b5bfd","Visão geral","Faturamento, serviços mais vendidos e evolução do mês"],["extv","ext","#0284c7","Extras","Quantidade, receita e ranking de extras"],["comis","comis","#d97706","Comissões","Comissão de cada barbeiro no mês"],["profit","profit","#059669","Profit","Margem de contribuição por serviço e produto"],["lucro","lucro","#7c3aed","Lucro estimado","Lucro do mês, projeção e lucro por atendimento"],["ticket","ticket","#db2777","Ticket médio","Por categoria e por perfil de serviço"],["estrat","estrat","#4f46e5","Visão Estratégica","Detalhamento diário e comparativo mensal"],["reuniao","reuniao","#0d9488","Reunião","Compara dois períodos (semana, mês ou livre) por categoria e por barbeiro"],["brutos","pdf","#667085","Últimos lançamentos","Lançamentos crus: Cel Cash, Avulsos e Produtos"]];
  if(!relSub)return <div className="card"><Hd>Qual relatório você quer ver?</Hd>
    <div className="g2" style={{gap:10}}>{OPC.map(([k,ic,cor,t,d])=><button key={k} className="rel-opc" onClick={()=>setRelSub(k)} style={{textAlign:"left",background:"var(--surface)",border:"1px solid var(--bd)",borderRadius:"var(--r)",padding:"16px",cursor:"pointer",display:"flex",flexDirection:"column",gap:10}}>
      <div style={{width:40,height:40,borderRadius:12,background:cor+"1a",color:cor,display:"flex",alignItems:"center",justifyContent:"center"}}><div style={{width:20,height:20}}>{ICO[ic]}</div></div>
      <div><div style={{fontWeight:700,fontSize:14}}>{t}</div><div style={{fontSize:12,color:"var(--ink-3)",marginTop:2}}>{d}</div></div>
    </button>)}</div></div>;
  return <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center",marginBottom:14}}>
    <button className="bg bsm" onClick={()=>setRelSub("")}>← Guia</button>
    {OPC.map(([k,ic,cor,t])=><button key={k} className={relSub===k?"btn bsm":"bg bsm"} onClick={()=>setRelSub(k)} style={{display:"inline-flex",alignItems:"center",gap:6}}><div style={{width:14,height:14,color:relSub===k?"#fff":cor}}>{ICO[ic]}</div>{t}</button>)}
  </div>;
})()}

{relVer("extv")&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="g4"><KPI lbl="Total" val={[...eM,...eAM].length} cor="#0284c7" glow/><KPI lbl="Receita" val={R(tExt)} cor="#3b5bfd"/><KPI lbl="TM" val={R([...eM,...eAM].length>0?tExt/[...eM,...eAM].length:0)} cor="#059669"/><KPI lbl="% fatur." val={fat>0?(tExt/fat*100).toFixed(1)+"%":"0%"} cor="#d97706"/></div>
  <div className="card"><Hd>Ranking extras</Hd>{(()=>{const g=[...eM,...eAM].reduce((a,e)=>{if(!a[e.svc])a[e.svc]={nome:e.svc,qt:0,rec:0};a[e.svc].qt++;a[e.svc].rec+=e.val;return a;},{});return Object.values(g).sort((a,b2)=>b2.rec-a.rec).map((e,i)=><div key={i} className="row"><span style={{width:18,height:18,borderRadius:"50%",background:i===0?"#fef3c7":"var(--bd-2)",color:i===0?"#d97706":"#888",display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700,flexShrink:0}}>{i+1}</span><div style={{flex:1,fontSize:13}}>{e.nome}</div><span style={{fontSize:11,color:"var(--ink-3)"}}>{e.qt}x</span><span style={{fontWeight:700,color:"#3b5bfd"}}>{R(e.rec)}</span></div>);})()}</div>
</div>}

{/* ─── LUCRO ESTIMADO ─── */}
{relVer("lucro")&&isDono&&(()=>{
  const custosFixosMes=custos.filter(c=>c.tipo==="fixo"&&c.direcao==="saida").reduce((a,c)=>a+c.valor,0);
  const totalCLTMes=clt.reduce((a,c)=>a+(c.salario||0),0);
  const totalComissoesMes=calcB.reduce((a,b)=>a+b.totCBon,0);
  const custoVarPct=((profitPrem.cartao||0)+(profitPrem.imposto||0)+(profitPrem.gerente||0))/100;
  const custoVarMes=fat*custoVarPct;
  const fixosTotalMes=custosFixosMes+totalCLTMes;
  const lucroAtual=fat-totalComissoesMes-custoVarMes-fixosTotalMes;
  const margemAtual=fat>0?(lucroAtual/fat)*100:0;
  // Projeção pro fim do mês: aplica a mesma proporção de comissão+custo variável de hoje sobre a projeção de faturamento.
  const custoVarComissaoPct=fat>0?(totalComissoesMes+custoVarMes)/fat:custoVarPct+txB/100;
  const lucroProjetado=proj-(proj*custoVarComissaoPct)-fixosTotalMes;
  const margemProjetada=proj>0?(lucroProjetado/proj)*100:0;
  const lucroPorAtend=atendMes>0?lucroAtual/atendMes:0;
  return <div className="card">
    <Hd style={{marginBottom:12}}>Lucro estimado do mês</Hd>
    <div className="g3">
      <div>
        <div style={{fontSize:11,color:"var(--ink-3)"}}>Até dia {dAt} (realizado)</div>
        <div style={{fontSize:24,fontWeight:800,color:lucroAtual>=0?"#059669":"#dc2626"}}>{lucroAtual>=0?"":"−"}{R(Math.abs(lucroAtual))}</div>
        <div style={{fontSize:12,color:"var(--ink-3)"}}>{margemAtual.toFixed(1)}% de margem</div>
      </div>
      <div>
        <div style={{fontSize:11,color:"var(--ink-3)"}}>Projeção pro fim do mês</div>
        <div style={{fontSize:24,fontWeight:800,color:lucroProjetado>=0?"#059669":"#dc2626"}}>{lucroProjetado>=0?"":"−"}{R(Math.abs(lucroProjetado))}</div>
        <div style={{fontSize:12,color:"var(--ink-3)"}}>{margemProjetada.toFixed(1)}% de margem · no ritmo atual</div>
      </div>
      <div>
        <div style={{fontSize:11,color:"var(--ink-3)"}}>Lucro por atendimento</div>
        <div style={{fontSize:24,fontWeight:800,color:lucroPorAtend>=0?"#059669":"#dc2626"}}>{lucroPorAtend>=0?"":"−"}{R(Math.abs(lucroPorAtend))}</div>
        <div style={{fontSize:12,color:"var(--ink-3)"}}>{atendMes} atendimento{atendMes===1?"":"s"} no mês</div>
      </div>
    </div>
    <div style={{fontSize:10.5,color:"var(--ink-3)",marginTop:10}}>Estimativa: desconta comissões, custos fixos, CLT e uma taxa variável aproximada (cartão + imposto + gerente). Pra conta exata item a item, veja o relatório <b>Profit</b>.</div>
  </div>;
})()}

{/* ─── TICKET MÉDIO ─── */}
{relVer("ticket")&&isDono&&(()=>{
  const cats=[
    {k:"assin",l:"💳 Assinatura",cor:"#d97706",v:ticketCat.assin,sub:assinD.ativas+" assinante"+(assinD.ativas===1?"":"s")+" ativo"+(assinD.ativas===1?"":"s")},
    {k:"avulso",l:"✂️ Avulso",cor:"#3b5bfd",v:ticketCat.avulso,sub:tAtS+" atendimento"+(tAtS===1?"":"s")},
    {k:"extras",l:"✨ Extras",cor:"#0284c7",v:ticketCat.extras,sub:qtdExtrasU+" extra"+(qtdExtrasU===1?"":"s")},
    {k:"prod",l:"🛍️ Produtos",cor:"#059669",v:ticketCat.prod,sub:qtdProdU+" unidade"+(qtdProdU===1?"":"s")},
  ];
  return <div className="card">
    <Hd style={{marginBottom:2}}>Ticket médio por categoria</Hd>
    <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:12}}>Valor médio por atendimento/unidade em {MESES[mes]} — o Iconic não identifica cliente único por venda, então não dá pra calcular por cliente.</div>
    <div className="g4" style={{marginBottom:16}}>
      {cats.map(c=><div key={c.k} style={{padding:"11px 13px",background:"var(--surface-2)",border:"1px solid var(--bd)",borderRadius:11}}>
        <div style={{fontSize:10,color:"var(--ink-3)",fontWeight:600,textTransform:"uppercase",letterSpacing:".06em"}}>{c.l}</div>
        <div style={{fontSize:18,fontWeight:800,color:c.cor,marginTop:4}}>{R(c.v)}</div>
        <div style={{fontSize:10.5,color:"var(--ink-3)",marginTop:2}}>{c.sub}</div>
      </div>)}
    </div>
    <Hd style={{marginBottom:2}}>Ticket médio por perfil de serviço</Hd>
    <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:10}}>Avulso + extras, classificados pelo nome do serviço.</div>
    {perfilLista.map(p=><div key={p.perfil} style={{marginBottom:8}}>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:3}}>
        <span style={{color:"var(--ink-2)"}}>{p.perfil}</span>
        <span style={{fontWeight:600}}>{p.qt>0?R(p.ticket)+" · "+p.qt+"x":"—"}</span>
      </div>
      <div style={{background:"var(--bd)",borderRadius:4,height:6}}><div style={{height:6,borderRadius:4,width:(p.ticket/maxPerfilTicket*100||0)+"%",background:"#3b5bfd",transition:"width .8s"}}/></div>
    </div>)}
    <Hd style={{marginBottom:2,marginTop:6}}>Ticket médio por barbeiro</Hd>
    <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:10}}>Avulso por atendimento (mesmo critério do ticket médio geral) — pra comparar entre barbeiros.</div>
    {(()=>{
      const barbTicket=calcB.map(b=>({...b,atsB:b.avB.reduce((a,s)=>a+s.qt,0)+b.lotB.length})).sort((a,b2)=>b2.ticket-a.ticket);
      const maxBarbTicket=Math.max(...barbTicket.map(b=>b.ticket),1);
      return barbTicket.map(b=><div key={b.id} style={{marginBottom:8}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",fontSize:12,marginBottom:3}}>
          <span style={{display:"flex",alignItems:"center",gap:6,color:"var(--ink-2)"}}><BAv b={b} size={18} fs={9}/>{b.nome.split(" ")[0]}</span>
          <span style={{fontWeight:600}}>{b.atsB>0?R(b.ticket)+" · "+b.atsB+"x":"—"}</span>
        </div>
        <div style={{background:"var(--bd)",borderRadius:4,height:6}}><div style={{height:6,borderRadius:4,width:(b.ticket/maxBarbTicket*100||0)+"%",background:b.cor||"#3b5bfd",transition:"width .8s"}}/></div>
      </div>);
    })()}
  </div>;
})()}

{/* ─── VISÃO ESTRATÉGICA ─── */}
{relVer("estrat")&&isDono&&(()=>{
  const atual=computeMonthCategorias(mes,ano);
  const histAno=Array.from({length:mes+1},(_,i)=>{const d=computeMonthCategorias(i,ano);return{label:MESES[i].slice(0,3),...d};});
  const nMesesAno=histAno.length;
  const anoTot={pote:histAno.reduce((a,h)=>a+h.pote,0),svc:histAno.reduce((a,h)=>a+h.svc,0),ext:histAno.reduce((a,h)=>a+h.ext,0),prod:histAno.reduce((a,h)=>a+h.prod,0),total:histAno.reduce((a,h)=>a+h.total,0)};
  const anoMedia={pote:anoTot.pote/nMesesAno,svc:anoTot.svc/nMesesAno,ext:anoTot.ext/nMesesAno,prod:anoTot.prod/nMesesAno,total:anoTot.total/nMesesAno};
  const diasDetalhe=Array.from({length:dim},(_,i)=>{
    const d=i+1;const dS=ano+"-"+String(mes+1).padStart(2,"0")+"-"+String(d).padStart(2,"0");
    const avD=aM.filter(s=>s.dt===dS);const loD=lM.filter(l=>l.dt===dS);const exD=[...eM,...eAM].filter(e=>e.dt===dS);const prD=pM.filter(p=>p.dt===dS);const poD=poM.filter(p=>p.dt===dS);
    const pote=poD.reduce((a,e)=>a+e.val,0);
    const svc=avD.reduce((a,s)=>a+s.val*s.qt,0)+loD.reduce((a,l)=>a+l.vb,0);
    const ext2=exD.reduce((a,e)=>a+e.val,0);
    const prod2=prD.reduce((a,p)=>a+p.val*p.qt,0);
    const atend=avD.reduce((a,s)=>a+s.qt,0)+loD.length+exD.length;
    return{dia:d,pote,svc,ext:ext2,prod:prod2,total:pote+svc+ext2+prod2,atend,tm:atend>0?(svc+ext2)/atend:0};
  });
  const th={textAlign:"left",padding:"6px 8px",fontSize:10,color:"var(--ink-3)",fontWeight:600,whiteSpace:"nowrap"};
  const td={padding:"6px 8px",fontSize:12,whiteSpace:"nowrap"};
  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div className="card">
      <Hd style={{marginBottom:2}}>Visão Estratégica — {MESES[mes]}</Hd>
      <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:12}}>Consolidado do mês atual. Sem clientes únicos, CPC, ocupação ou frequência — o Iconic não tem esses dados (veja o porquê no relatório Ticket médio).</div>
      <div className="g4">
        <KPI lbl="Dias trabalhados" val={atual.diasTrabalhados}/>
        <KPI lbl="TM Avulso" val={R(atual.tmAvulso)} cor="#3b5bfd"/>
        <KPI lbl="TM Extras" val={R(atual.tmExtras)} cor="#0284c7"/>
        <KPI lbl="TM Produtos" val={R(atual.tmProd)} cor="#059669"/>
      </div>
    </div>

    <div className="card">
      <Hd>Visão anual — {ano}</Hd>
      <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:12}}>Soma de {MESES[0]} a {MESES[mes]} de {ano} ({nMesesAno} mês{nMesesAno===1?"":"es"}).</div>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:380}}>
        <thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["Categoria","Total no ano","Média mensal"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {[["Assinatura",anoTot.pote,anoMedia.pote],["Avulso",anoTot.svc,anoMedia.svc],["Extras",anoTot.ext,anoMedia.ext],["Produtos",anoTot.prod,anoMedia.prod],["Total",anoTot.total,anoMedia.total]].map(([lbl,tot,med])=>
            <tr key={lbl} style={{borderBottom:"1px solid var(--bd-2)"}}>
              <td style={{...td,fontWeight:lbl==="Total"?700:600,color:lbl==="Total"?"var(--ink)":"var(--ink-2)"}}>{lbl}</td>
              <td style={{...td,fontWeight:lbl==="Total"?700:400}}>{R(tot)}</td>
              <td style={td}>{R(med)}</td>
            </tr>
          )}
        </tbody>
      </table></div>
      <div style={{marginTop:16}}><ResponsiveContainer width="100%" height={180}><BarChart data={histAno} margin={{top:8,right:4,left:-18,bottom:0}} barCategoryGap="30%">
        <CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/>
        <XAxis dataKey="label" tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false}/>
        <YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>0?Math.round(v/1000)+"k":""}/>
        <Tooltip content={<CT/>} cursor={{fill:"#3b5bfd0d"}}/>
        <Bar dataKey="total" name="Total" fill="#4f46e5" radius={[6,6,0,0]} maxBarSize={46}/>
      </BarChart></ResponsiveContainer></div>
    </div>

    <div className="card">
      <Hd>Comparativo mensal — últimos 6 meses</Hd>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:680}}>
        <thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["Indicador",...histCat6.map(h=>h.label)].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {[["Recorrência",h=>R(h.pote)],["Avulso",h=>R(h.svc)],["Extras",h=>R(h.ext)],["Produtos",h=>R(h.prod)],["Total",h=>R(h.total)],["TM Avulso",h=>R(h.tmAvulso)],["TM Extras",h=>R(h.tmExtras)],["TM Produtos",h=>R(h.tmProd)],["Dias trabalhados",h=>h.diasTrabalhados]].map(([lbl,fn])=>
            <tr key={lbl} style={{borderBottom:"1px solid var(--bd-2)"}}><td style={{...td,fontWeight:600,color:"var(--ink-2)"}}>{lbl}</td>{histCat6.map(h=><td key={h.label} style={td}>{fn(h)}</td>)}</tr>
          )}
        </tbody>
      </table></div>
      <div style={{fontSize:10.5,color:"var(--ink-3)",marginTop:8}}>TM de Recorrência não entra aqui: o Iconic só guarda o nº de assinantes ativos de agora, não o histórico de meses passados.</div>
    </div>

    <div className="card">
      <Hd>Detalhamento diário — {MESES[mes]}</Hd>
      <div style={{overflowX:"auto",maxHeight:420}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:620}}>
        <thead style={{position:"sticky",top:0,background:"var(--surface)"}}><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["Dia","Total","Recorrência","Avulso","Extras","Produtos","Atendimentos","Ticket médio"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>{diasDetalhe.map(d=><tr key={d.dia} style={{borderBottom:"1px solid var(--bd-2)",opacity:d.total>0?1:.45}}>
          <td style={{...td,fontWeight:600}}>{d.dia}</td>
          <td style={{...td,fontWeight:600}}>{d.total>0?R(d.total):"—"}</td>
          <td style={td}>{d.pote>0?R(d.pote):"—"}</td>
          <td style={td}>{d.svc>0?R(d.svc):"—"}</td>
          <td style={td}>{d.ext>0?R(d.ext):"—"}</td>
          <td style={td}>{d.prod>0?R(d.prod):"—"}</td>
          <td style={td}>{d.atend>0?d.atend:"—"}</td>
          <td style={td}>{d.atend>0?R(d.tm):"—"}</td>
        </tr>)}</tbody>
      </table></div>
    </div>
  </div>;
})()}

{/* ─── REUNIÃO (comparar dois períodos — semana, mês ou qualquer intervalo) ─── */}
{relVer("reuniao")&&isDono&&(()=>{
  const th={textAlign:"left",padding:"6px 8px",fontSize:10,color:"var(--ink-3)",fontWeight:600,whiteSpace:"nowrap"};
  const td={padding:"6px 8px",fontSize:12,whiteSpace:"nowrap"};
  const dtBr=d=>{try{return d.split("-").reverse().join("/");}catch(e){return d;}};
  function computeRangeCategorias(de,ate){
    const inR=d=>d>=de&&d<=ate;
    const aM2=avul.filter(s=>inR(s.dt));const lM2=lote.filter(l=>inR(l.dt));
    const eM2=[...ext,...extAv].filter(e=>inR(e.dt));const pM2=prod.filter(p=>inR(p.dt));
    const svc2=aM2.reduce((a,s)=>a+s.val*s.qt,0)+lM2.reduce((a,l)=>a+l.vb,0);
    const ext3=eM2.reduce((a,e)=>a+e.val,0);
    const prod3=pM2.reduce((a,p)=>a+p.val*p.qt,0);
    const qtAv=aM2.reduce((a,s)=>a+s.qt,0)+lM2.length;const qtExt=eM2.length;
    return{svc:svc2,ext:ext3,prod:prod3,atend:qtAv+qtExt};
  }
  function computePorBarbeiroRange(de,ate){
    const inR=d=>d>=de&&d<=ate;
    const svcR=svcs.filter(s=>inR(s.dt));
    const ftotGeral=svcR.reduce((a,s)=>a+(getFichasPorTipo(s.svc)*(s.qt||1)),0);
    const poteR=pote.filter(e=>inR(e.dt)).reduce((a,e)=>a+e.val,0);
    return barbs.map(b=>{
      const ss=svcR.filter(s=>s.bId===b.id);const ftot=ss.reduce((a,s)=>a+(getFichasPorTipo(s.svc)*(s.qt||1)),0);
      const tx=(b.com!=null?b.com:txB)/100;
      const pct=ftotGeral>0?ftot/ftotGeral:0;const cPote=poteR*pct*tx;
      const avB=avul.filter(s=>s.bId===b.id&&inR(s.dt));const lotB=lote.filter(l=>l.bId===b.id&&inR(l.dt));
      const fAv=avB.reduce((a,s)=>a+s.val*s.qt,0)+lotB.reduce((a,l)=>a+l.vb,0);
      const exB=[...ext,...extAv].filter(e=>e.bId===b.id&&inR(e.dt));const fEx=exB.reduce((a,e)=>a+e.val,0);
      const prB=prod.filter(p=>p.bId===b.id&&inR(p.dt));
      const fPr=prB.reduce((a,p)=>{const pd=prodLst.find(x=>x.nome===p.prod);return a+p.val*p.qt*(pd?.comissao??0.20);},0);
      const totC=cPote+(fAv+fEx)*tx+fPr;
      const atsB=avB.reduce((a,s)=>a+s.qt,0)+lotB.length;
      const notaMedia=avB.length?avB.reduce((a,s)=>a+(s.nota||5),0)/avB.length:null;
      return{id:b.id,nome:b.nome,cor:b.cor,totC,atend:atsB+exB.length,ticket:atsB>0?fAv/atsB:0,notaMedia};
    });
  }
  const inicio7=addDias(hj(),-6);
  const cat7=computeRangeCategorias(inicio7,hj());
  const fat7=cat7.svc+cat7.ext+cat7.prod;
  const mediaDiaria7=fat7/7;
  const diasRestantesMes=Math.max(0,dim-dAt);
  const ritmoSemanal=fat+mediaDiaria7*diasRestantesMes;
  const faltaRitmo=meta-ritmoSemanal;
  const p1=computeRangeCategorias(reunDe1,reunAte1);
  const p2=computeRangeCategorias(reunDe2,reunAte2);
  const barbP1=computePorBarbeiroRange(reunDe1,reunAte1);
  const barbP2=computePorBarbeiroRange(reunDe2,reunAte2);
  const comissaoP1=barbP1.reduce((a,b)=>a+b.totC,0),comissaoP2=barbP2.reduce((a,b)=>a+b.totC,0);
  const fatP1=p1.svc+p1.ext+p1.prod,fatP2=p2.svc+p2.ext+p2.prod;
  const varFat=fatP2>0?((fatP1-fatP2)/fatP2)*100:null;
  const linhas=[
    {lbl:"Serviços (avulso)",v1:p1.svc,v2:p2.svc,fmt:R},
    {lbl:"Extras",v1:p1.ext,v2:p2.ext,fmt:R},
    {lbl:"Produtos",v1:p1.prod,v2:p2.prod,fmt:R},
    {lbl:"Comissão",v1:comissaoP1,v2:comissaoP2,fmt:R},
    {lbl:"Atendimentos",v1:p1.atend,v2:p2.atend,fmt:v=>v},
    {lbl:"Ticket médio",v1:p1.atend>0?(p1.svc+p1.ext)/p1.atend:0,v2:p2.atend>0?(p2.svc+p2.ext)/p2.atend:0,fmt:R},
  ];
  const porBarbeiro=barbs.map(b=>{
    const a1=barbP1.find(x=>x.id===b.id)||{totC:0,atend:0,ticket:0};
    const a2=barbP2.find(x=>x.id===b.id)||{totC:0,atend:0,ticket:0};
    return{id:b.id,nome:b.nome,cor:b.cor,atual:a1,anterior:a2,varB:a2.totC>0?((a1.totC-a2.totC)/a2.totC)*100:null};
  }).sort((a,b2)=>b2.atual.totC-a.atual.totC);
  const deltasCat=[["Serviços",p1.svc-p2.svc],["Extras",p1.ext-p2.ext],["Produtos",p1.prod-p2.prod]];
  const maiorDeltaCat=deltasCat.reduce((a,b)=>Math.abs(b[1])>Math.abs(a[1])?b:a);
  const barbComVar=porBarbeiro.filter(b=>b.varB!=null);
  const maiorDeltaBarb=barbComVar.length?barbComVar.reduce((a,b)=>Math.abs(b.atual.totC-b.anterior.totC)>Math.abs(a.atual.totC-a.anterior.totC)?b:a):null;
  const chartData=porBarbeiro.map(b=>({nome:b.nome.split(" ")[0],Atual:b.atual.totC,Anterior:b.anterior.totC}));
  function diasRangeFat(de,ate){
    const dias=[];let d=de;
    while(d<=ate){
      const poteD=pote.filter(e=>e.dt===d).reduce((a,e)=>a+e.val,0);
      const svcD=avul.filter(s=>s.dt===d).reduce((a,s)=>a+s.val*s.qt,0)+lote.filter(l=>l.dt===d).reduce((a,l)=>a+l.vb,0);
      const extD=[...ext,...extAv].filter(e=>e.dt===d).reduce((a,e)=>a+e.val,0);
      const prodD=prod.filter(p=>p.dt===d).reduce((a,p)=>a+p.val*p.qt,0);
      dias.push({dt:d,tot:poteD+svcD+extD+prodD});
      d=addDias(d,1);
    }
    return dias;
  }
  const heatDias=diasRangeFat(reunDe1,reunAte1);
  const maxDia=Math.max(1,...heatDias.map(d=>d.tot));
  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div className="card">
      <Hd>Período</Hd>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:14}}>
        <button className="bg bsm" onClick={()=>{setReunDe1(addDias(hj(),-6));setReunAte1(hj());setReunDe2(addDias(hj(),-13));setReunAte2(addDias(hj(),-7));}}>Semana atual vs. passada</button>
        <button className="bg bsm" onClick={()=>{
          const mAnt=mes===0?11:mes-1,aAnt=mes===0?ano-1:ano;const ultDiaAnt=new Date(aAnt,mAnt+1,0).getDate();
          setReunDe1(ano+"-"+String(mes+1).padStart(2,"0")+"-01");setReunAte1(hj());
          setReunDe2(aAnt+"-"+String(mAnt+1).padStart(2,"0")+"-01");setReunAte2(aAnt+"-"+String(mAnt+1).padStart(2,"0")+"-"+String(ultDiaAnt).padStart(2,"0"));
        }}>Mês atual vs. passado</button>
      </div>
      <div className="g2">
        <div><span className="lbl">Período atual</span><div style={{display:"flex",gap:6}}>
          <input type="date" className="inp" value={reunDe1} onChange={e=>setReunDe1(e.target.value)}/>
          <input type="date" className="inp" value={reunAte1} onChange={e=>setReunAte1(e.target.value)}/>
        </div></div>
        <div><span className="lbl">Período anterior (comparação)</span><div style={{display:"flex",gap:6}}>
          <input type="date" className="inp" value={reunDe2} onChange={e=>setReunDe2(e.target.value)}/>
          <input type="date" className="inp" value={reunAte2} onChange={e=>setReunAte2(e.target.value)}/>
        </div></div>
      </div>
    </div>

    <div className="card">
      <Hd>Ritmo de {MESES[mes]} — baseado nos últimos 7 dias</Hd>
      <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:12}}>Se o resto do mês seguir no ritmo dos últimos 7 dias (média de {R(mediaDiaria7)}/dia), fecha assim — diferente da projeção padrão do Dashboard, que usa a média do mês inteiro até agora.</div>
      <div className="g3">
        <KPI lbl="Projeção do mês nesse ritmo" val={R(ritmoSemanal)} cor={ritmoSemanal>=meta?"#059669":"#dc2626"}/>
        <KPI lbl="Meta do mês" val={R(meta)}/>
        <KPI lbl={faltaRitmo>0?"Falta nesse ritmo":"Sobra nesse ritmo"} val={R(Math.abs(faltaRitmo))} cor={faltaRitmo>0?"#dc2626":"#059669"}/>
      </div>
    </div>

    <div className="card">
      <Hd>Reunião — {dtBr(reunDe1)} a {dtBr(reunAte1)}</Hd>
      <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:12}}>Comparado com {dtBr(reunDe2)} a {dtBr(reunAte2)}.</div>
      <div className="g4" style={{marginBottom:12}}>
        <KPI lbl="Faturamento no período" val={R(fatP1)}/>
        <KPI lbl="vs período anterior" val={varFat==null?"—":(varFat>=0?"+":"")+varFat.toFixed(1)+"%"} cor={varFat==null?undefined:varFat>=0?"#059669":"#dc2626"}/>
        <KPI lbl="Comissão no período" val={R(comissaoP1)} cor="#d97706"/>
        <KPI lbl="Atendimentos" val={p1.atend}/>
      </div>
      <div style={{fontSize:12,color:"var(--ink-2)",display:"flex",flexDirection:"column",gap:4}}>
        <div>{maiorDeltaCat[1]>=0?"▲":"▼"} Categoria que mais {maiorDeltaCat[1]>=0?"subiu":"caiu"}: <b>{maiorDeltaCat[0]}</b> ({maiorDeltaCat[1]>=0?"+":"−"}{R(Math.abs(maiorDeltaCat[1]))})</div>
        {maiorDeltaBarb&&<div>{maiorDeltaBarb.atual.totC-maiorDeltaBarb.anterior.totC>=0?"▲":"▼"} Barbeiro que mais {maiorDeltaBarb.atual.totC-maiorDeltaBarb.anterior.totC>=0?"subiu":"caiu"}: <b>{maiorDeltaBarb.nome.split(" ")[0]}</b> ({maiorDeltaBarb.atual.totC-maiorDeltaBarb.anterior.totC>=0?"+":"−"}{R(Math.abs(maiorDeltaBarb.atual.totC-maiorDeltaBarb.anterior.totC))})</div>}
      </div>
    </div>

    <div className="card">
      <Hd>Comparativo por categoria</Hd>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:460}}>
        <thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["Categoria","Período atual","Período anterior","Variação"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {linhas.map(l=>{
            const varPct=l.v2>0?((l.v1-l.v2)/l.v2)*100:null;
            return <tr key={l.lbl} style={{borderBottom:"1px solid var(--bd-2)"}}>
              <td style={{...td,fontWeight:600,color:"var(--ink-2)"}}>{l.lbl}</td>
              <td style={{...td,fontWeight:700}}>{l.fmt(l.v1)}</td>
              <td style={td}>{l.fmt(l.v2)}</td>
              <td style={td}>{varPct==null?"—":<DB v={varPct}/>}</td>
            </tr>;
          })}
        </tbody>
      </table></div>
      <div style={{fontSize:10.5,color:"var(--ink-3)",marginTop:8}}>Ticket médio é avulso+extras por atendimento.</div>
    </div>

    <div className="card">
      <Hd>Por barbeiro</Hd>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:520}}>
        <thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["#","Barbeiro","Atual","Atend. atual","Nota atual","Anterior","Variação"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {porBarbeiro.map((b,i)=><tr key={b.id} style={{borderBottom:"1px solid var(--bd-2)"}}>
            <td style={td}>{i<3?<span style={{width:20,height:20,borderRadius:"50%",background:i===0?"#d97706":i===1?"#98a2b3":"#b45309",color:"#fff",display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700}}>{i+1}</span>:<span style={{color:"var(--ink-3)"}}>{i+1}</span>}</td>
            <td style={{...td,fontWeight:600}}><span style={{display:"flex",alignItems:"center",gap:6}}><BAv b={getB(b.id)} size={18} fs={9}/>{b.nome.split(" ")[0]}</span></td>
            <td style={{...td,fontWeight:700,color:b.cor}}>{R(b.atual.totC)}</td>
            <td style={td}>{b.atual.atend}</td>
            <td style={td}>{b.atual.notaMedia==null?"—":"⭐"+b.atual.notaMedia.toFixed(1)}</td>
            <td style={td}>{R(b.anterior.totC)}</td>
            <td style={td}>{b.varB==null?"—":<DB v={b.varB}/>}</td>
          </tr>)}
        </tbody>
      </table></div>
      <div style={{fontSize:10.5,color:"var(--ink-3)",marginTop:8}}>Valor é a comissão gerada no período (mesmo critério do relatório de Comissões), não o faturamento bruto do barbeiro. Nota é a média das notas de atendimento (avulso) do período, quando lançada.</div>
    </div>

    <div className="card">
      <Hd>Continuidade de vendas — {dtBr(reunDe1)} a {dtBr(reunAte1)}</Hd>
      <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:12}}>Faturamento diário do período atual — quanto mais escuro, mais forte o dia.</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:5}}>
        {heatDias.map(d=>{
          const op=d.tot>0?Math.max(0.12,Math.min(1,d.tot/maxDia)):0.06;
          return <div key={d.dt} title={dtBr(d.dt)+" — "+R(d.tot)} style={{aspectRatio:"1",borderRadius:6,background:"#3b5bfd",opacity:op,display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,color:op>0.55?"#fff":"var(--ink-3)"}}>{Number(d.dt.slice(-2))}</div>;
        })}
      </div>
      <div style={{display:"flex",justifyContent:"flex-end",alignItems:"center",gap:6,marginTop:10,fontSize:10.5,color:"var(--ink-3)"}}>
        <span>menos</span>
        <span style={{width:11,height:11,borderRadius:3,background:"#3b5bfd",opacity:.15}}/>
        <span style={{width:11,height:11,borderRadius:3,background:"#3b5bfd",opacity:.55}}/>
        <span style={{width:11,height:11,borderRadius:3,background:"#3b5bfd",opacity:1}}/>
        <span>mais</span>
      </div>
    </div>

    <div className="card">
      <Hd>Atual vs. anterior por barbeiro</Hd>
      <ResponsiveContainer width="100%" height={220}><BarChart data={chartData} margin={{top:8,right:4,left:-18,bottom:0}} barCategoryGap="30%">
        <CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/>
        <XAxis dataKey="nome" tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false}/>
        <YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>0?Math.round(v/1000)+"k":""}/>
        <Tooltip content={<CT/>} cursor={{fill:"#3b5bfd0d"}}/>
        <Bar dataKey="Atual" fill="#3b5bfd" radius={[6,6,0,0]} maxBarSize={36}/>
        <Bar dataKey="Anterior" fill="#98a2b3" radius={[6,6,0,0]} maxBarSize={36}/>
      </BarChart></ResponsiveContainer>
    </div>
  </div>;
})()}

{/* ─── ÚLTIMOS LANÇAMENTOS (brutos) ─── */}
{relVer("brutos")&&isDono&&(()=>{
  const dtBr=d=>{try{return d.split("-").reverse().join("/");}catch(e){return d;}}
  const Badge=({auto})=>auto?<span style={{fontSize:9,fontWeight:700,color:"#3b5bfd",background:"#eef1ff",border:"1px solid #c7d2fe",borderRadius:20,padding:"1px 6px",whiteSpace:"nowrap"}}>🤖 auto</span>:<span style={{fontSize:9,fontWeight:700,color:"var(--ink-3)",background:"#f5f5f7",border:"1px solid #eee",borderRadius:20,padding:"1px 6px",whiteSpace:"nowrap"}}>✍️ manual</span>;
  const filtrando=!!brutosDt;
  const poteSrc=filtrando?pote.filter(p=>p.dt===brutosDt):poM;
  const avulSrc=filtrando?avul.filter(s=>s.dt===brutosDt):aM;
  const prodSrc=filtrando?prod.filter(p=>p.dt===brutosDt):pM;
  const loteSrc=filtrando?lote.filter(l=>l.dt===brutosDt):lM;
  const extSrc=filtrando?[...ext,...extAv].filter(e=>e.dt===brutosDt):[...eM,...eAM];
  const poteList=[...poteSrc].sort((a,b)=>b.dt.localeCompare(a.dt)).slice(0,filtrando?999:60);
  const avulList=[...avulSrc].sort((a,b)=>b.dt.localeCompare(a.dt)).slice(0,filtrando?999:60);
  const prodList=[...prodSrc].sort((a,b)=>b.dt.localeCompare(a.dt)).slice(0,filtrando?999:60);
  const assinDia=poteSrc.reduce((a,p)=>a+p.val,0);
  const avulExtDia=avulSrc.reduce((a,s)=>a+s.val*(s.qt||1),0)+loteSrc.reduce((a,l)=>a+l.vb,0)+extSrc.reduce((a,e)=>a+e.val,0);
  const prodDia=prodSrc.reduce((a,p)=>a+p.val*(p.qt||1),0);
  const fatDia=assinDia+avulExtDia+prodDia;
  const qtServicos=avulSrc.reduce((a,s)=>a+(s.qt||1),0)+loteSrc.length;
  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="card" style={{display:"flex",flexDirection:"column",gap:14}}>
    <div style={{display:"flex",gap:14,flexWrap:"wrap",alignItems:"flex-end"}}>
      <div><span className="lbl">Filtrar por data</span><input type="date" className="inp" value={brutosDt} onChange={e=>setBrutosDt(e.target.value)}/></div>
      {filtrando&&<button className="bg bsm" onClick={()=>setBrutosDt("")}>✕ Limpar filtro</button>}
    </div>
    {filtrando&&<div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
      {[["Faturamento · "+dtBr(brutosDt),R(fatDia),"#1a1a2e",true],["Assinatura",R(assinDia),"#d97706"],["Avulso+Extras",R(avulExtDia),"#3b5bfd"],["Produtos",R(prodDia),"#059669"],["Qtd. de serviços",qtServicos,"#7c3aed"]].map(([l,v,c,gl],i)=><div key={i} style={{flex:"1 1 150px"}}><KPI lbl={l} val={v} cor={c} glow={gl}/></div>)}
    </div>}
  </div>
  <div className="g3" style={{alignItems:"start"}}>
    <div className="card">
      <Hd>💳 Cel Cash <span style={{fontWeight:400,color:"var(--ink-3)",fontSize:11}}>· {filtrando?poteList.length+" em "+dtBr(brutosDt):"últimos "+poteList.length}</span></Hd>
      <div style={{maxHeight:420,overflowY:"auto"}}>{poteList.length===0?<div style={{color:"var(--ink-3)",fontSize:12,padding:"10px 0"}}>Nenhum lançamento{filtrando?" em "+dtBr(brutosDt):" em "+MESES[mes]}.</div>:poteList.map(p=><div key={p.id} className="row" style={{alignItems:"flex-start"}}><div style={{flex:1,minWidth:0}}><div style={{fontSize:12,fontWeight:600}}>{R(p.val)}</div><div style={{fontSize:10,color:"var(--ink-3)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.obs||"—"}</div></div><div style={{textAlign:"right",flexShrink:0}}><div style={{fontSize:10,color:"var(--ink-3)"}}>{dtBr(p.dt)}</div><Badge auto={!!p.extId}/></div></div>)}</div>
    </div>
    <div className="card">
      <Hd>✂️ Avulsos <span style={{fontWeight:400,color:"var(--ink-3)",fontSize:11}}>· {filtrando?avulList.length+" em "+dtBr(brutosDt):"últimos "+avulList.length}</span></Hd>
      <div style={{maxHeight:420,overflowY:"auto"}}>{avulList.length===0?<div style={{color:"var(--ink-3)",fontSize:12,padding:"10px 0"}}>Nenhum lançamento{filtrando?" em "+dtBr(brutosDt):" em "+MESES[mes]}.</div>:avulList.map(s=><div key={s.id} className="row" style={{alignItems:"flex-start"}}><BAv b={getB(s.bId)} size={20} fs={9}/><div style={{flex:1,minWidth:0}}><div style={{fontSize:12,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.svc}</div><div style={{fontSize:10,color:"var(--ink-3)"}}>{(getB(s.bId)||{}).nome?.split(" ")[0]||"?"} · {s.qt||1}x {R(s.val)}</div></div><div style={{textAlign:"right",flexShrink:0}}><div style={{fontSize:10,color:"var(--ink-3)"}}>{dtBr(s.dt)}</div><Badge auto={s.src==="pdf"}/></div></div>)}</div>
    </div>
    <div className="card">
      <Hd>🛍️ Produtos <span style={{fontWeight:400,color:"var(--ink-3)",fontSize:11}}>· {filtrando?prodList.length+" em "+dtBr(brutosDt):"últimos "+prodList.length}</span></Hd>
      <div style={{maxHeight:420,overflowY:"auto"}}>{prodList.length===0?<div style={{color:"var(--ink-3)",fontSize:12,padding:"10px 0"}}>Nenhum lançamento{filtrando?" em "+dtBr(brutosDt):" em "+MESES[mes]}.</div>:prodList.map(p=><div key={p.id} className="row" style={{alignItems:"flex-start"}}><BAv b={getB(p.bId)} size={20} fs={9}/><div style={{flex:1,minWidth:0}}><div style={{fontSize:12,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.prod}</div><div style={{fontSize:10,color:"var(--ink-3)"}}>{(getB(p.bId)||{}).nome?.split(" ")[0]||"?"} · {p.qt||1}x {R(p.val)}</div></div><div style={{textAlign:"right",flexShrink:0}}><div style={{fontSize:10,color:"var(--ink-3)"}}>{dtBr(p.dt)}</div><Badge auto={p.src==="pdf"}/></div></div>)}</div>
    </div>
  </div>
  </div>;
})()}

{/* ─── RELATÓRIO ─── */}
{aba==="rel"&&relSub==="geral"&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="card"><div className="g4">{[{l:"Faturamento",v:R(fat),c:"#3b5bfd"},{l:"Assinatura",v:R(tPote),c:"#d97706"},{l:"Avulso+Extras",v:R(tSvcU+tExt),c:"#3b5bfd"},{l:"Produtos",v:R(tProdBruto),c:"#059669"},{l:"Ticket médio",v:R(ticketM),c:"#0284c7"},{l:"% Meta",v:((fat/meta)*100).toFixed(1)+"%",c:(fat/meta)>=1?"#059669":"#d97706"},{l:"Bônus",v:R(tBon),c:"#d97706"},{l:"vs mês ant.",v:(cresc>=0?"+":"")+cresc.toFixed(1)+"%",c:cresc>=0?"#059669":"#dc2626"}].map((k,i)=><KPI key={i} lbl={k.l} val={k.v} cor={k.c}/>)}</div></div>
  <div className="card"><Hd>🏆 Serviços mais vendidos</Hd>{(()=>{const g={};sM.forEach(s=>{g[s.svc]=(g[s.svc]||0)+(s.qt||1);});aM.forEach(s=>{g[s.svc]=(g[s.svc]||0)+(s.qt||1);});const list=Object.entries(g).map(([nome,qt])=>({nome,qt})).sort((a,b)=>b.qt-a.qt).slice(0,10);return list.length===0?<div style={{color:"var(--ink-3)",textAlign:"center",padding:10}}>Nenhum lançamento.</div>:list.map((s,i)=><div key={i} className="row"><span style={{width:18,height:18,borderRadius:"50%",background:i===0?"#fef3c7":"var(--bd-2)",color:i===0?"#d97706":"#888",display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700,flexShrink:0}}>{i+1}</span><div style={{flex:1,fontSize:13}}>{s.nome}</div><span style={{fontWeight:700,color:"#3b5bfd"}}>{s.qt}x</span></div>);})()}</div>
  <div className="card"><Hd>Comissões</Hd><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:540}}><thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["Barbeiro","Fichas","Assinatura","Avulso/Extra","Produtos","Bônus","Total","Vales","Líquido"].map(h=><th key={h} style={{textAlign:"left",padding:"6px 8px",fontSize:10,color:"var(--ink-3)",fontWeight:600}}>{h}</th>)}</tr></thead><tbody>{calcB.map(b=><tr key={b.id} style={{borderBottom:"1px solid var(--bd-2)"}}><td style={{padding:"7px 8px"}}><div style={{display:"flex",alignItems:"center",gap:6}}><BAv b={getB(b.id)} size={20} fs={9}/><span style={{fontWeight:600}}>{b.nome.split(" ")[0]}</span></div></td><td style={{padding:"7px 8px",color:"#d97706",fontWeight:700}}>{b.ftot}pts</td><td style={{padding:"7px 8px",color:"#d97706"}}>{R(b.cPote)}</td><td style={{padding:"7px 8px",color:"#3b5bfd"}}>{R(b.cAv)}</td><td style={{padding:"7px 8px",color:"#059669"}}>{R(b.fPr)}</td><td style={{padding:"7px 8px",color:"#059669"}}>{b.bonTotal>0?"+"+R(b.bonTotal):"—"}</td><td style={{padding:"7px 8px",fontWeight:600,color:b.cor}}>{R(b.totCBon)}</td><td style={{padding:"7px 8px",color:b.tVale>0?"#dc2626":"#aaa"}}>{b.tVale>0?"-"+R(b.tVale):"—"}</td><td style={{padding:"7px 8px"}}><span style={{fontWeight:700,color:"#059669",background:"#dcfce7",padding:"2px 6px",borderRadius:20}}>{R(b.cLiq)}</span></td></tr>)}<tr style={{borderTop:"2px solid var(--bd)",background:"var(--surface-2)"}}><td style={{padding:"7px 8px",fontWeight:700}}>TOTAL</td><td style={{padding:"7px 8px",fontWeight:700,color:"#d97706"}}>{tFich}pts</td><td style={{padding:"7px 8px",fontWeight:700,color:"#d97706"}}>{R(tCP)}</td><td style={{padding:"7px 8px",fontWeight:700,color:"#3b5bfd"}}>{R(tCA)}</td><td style={{padding:"7px 8px",fontWeight:700,color:"#059669"}}>{R(calcB.reduce((a,b)=>a+b.fPr,0))}</td><td style={{padding:"7px 8px",fontWeight:700}}>{R(tBon)}</td><td style={{padding:"7px 8px",fontWeight:700}}>{R(calcB.reduce((a,b)=>a+b.totCBon,0))}</td><td style={{padding:"7px 8px",fontWeight:700,color:"#dc2626"}}>{tVG>0?"-"+R(tVG):"—"}</td><td style={{padding:"7px 8px"}}><span style={{fontWeight:700,color:"#059669",background:"#dcfce7",padding:"2px 6px",borderRadius:20}}>{R(tCL)}</span></td></tr></tbody></table></div></div>
</div>}

{/* ─── FECHAMENTO ─── */}
{aba==="fech"&&isDono&&(()=>{
  const bS=calcB.find(b=>b.id===barbSel)||calcB[0];if(!bS)return null;
  const rec15=bS.cPote;const rec30=Math.max(0,bS.cAv+bS.fPr+bS.bonTotal-bS.tVale);
  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{calcB.map(b=><button key={b.id} className={"bg"+(barbSel===b.id?" on":"")} style={{borderColor:barbSel===b.id?b.cor:"var(--bd)",color:barbSel===b.id?b.cor:"#555",display:"flex",alignItems:"center",gap:6}} onClick={()=>setBarbSel(b.id)}><BAv b={getB(b.id)} size={20} fs={9}/>{b.nome.split(" ")[0]}</button>)}</div>
    <div className="card" style={{padding:"22px 26px"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16,borderBottom:"2px solid var(--bd-2)",paddingBottom:12}}><div><div style={{fontWeight:700,fontSize:18}}>{orgNome}</div><div style={{fontSize:12,color:"var(--ink-3)"}}>Fechamento · {MESES[mes]} {ano}</div></div><div style={{display:"flex",alignItems:"center",gap:10}}><BAv b={getB(bS.id)} size={42} fs={16}/><div style={{fontWeight:600,fontSize:15,color:bS.cor}}>{bS.nome}</div></div></div>
      {[{l:"Fichas",v:bS.ftot+"pts",c:"#d97706",bg:"#fffbeb"},{l:"Assinatura (bruto)",v:R(tPote*bS.pct),c:"#d97706",bg:"#fffbeb"},{l:"Avulsos",v:R(bS.fAv),c:"#3b5bfd",bg:"#eef1ff"},{l:"Extras",v:R(bS.fEx),c:"#0284c7",bg:"#f0f9ff"},{l:"Produtos (bruto)",v:R(bS.fPrBruto),c:"#059669",bg:"#f0fdf4"}].map((k,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"8px 12px",background:k.bg,borderRadius:11,marginBottom:3}}><span style={{fontSize:13}}>{k.l}</span><span style={{fontSize:13,fontWeight:600,color:k.c}}>{k.v}</span></div>)}
      <div style={{margin:"12px 0"}}>{[{l:"Comissão assinatura ("+bS.txPct+"%)",v:R(bS.cPote),c:"#d97706"},{l:"Comissão avulso+extras ("+bS.txPct+"%)",v:R(bS.cAv),c:"#3b5bfd"},{l:"Comissão produtos",v:R(bS.fPr),c:"#059669"},{l:"Bônus metas",v:R(bS.bonTotal),c:"#d97706"},{l:"Vales",v:"-"+R(bS.tVale),c:"#dc2626"}].map((k,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"6px 12px",borderBottom:"1px solid #f8f8f8"}}><span style={{fontSize:12,color:"var(--ink-2)"}}>{k.l}</span><span style={{fontSize:13,fontWeight:600,color:k.c}}>{k.v}</span></div>)}
        <div style={{display:"flex",justifyContent:"space-between",padding:"11px 12px",background:"#f0fdf4",border:"2px solid #bbf7d0",borderRadius:11,marginTop:8}}><span style={{fontSize:14,fontWeight:700,color:"#059669"}}>TOTAL A RECEBER</span><span style={{fontSize:18,fontWeight:800,color:"#059669"}}>{R(bS.cLiq)}</span></div>
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:7,paddingTop:12,borderTop:"2px solid var(--bd-2)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 14px",background:"#fef3c7",border:"1px solid #fde68a",borderRadius:11}}><div style={{fontWeight:700,fontSize:13,color:"#d97706"}}>Dia 15 · Assinatura</div><div style={{fontSize:19,fontWeight:800,color:"#d97706"}}>{R(rec15)}</div></div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 14px",background:"#eef1ff",border:"1px solid #c7d2fe",borderRadius:11}}><div style={{fontWeight:700,fontSize:13,color:"#3b5bfd"}}>Dia 30 · Avulso + Produtos + Bônus</div><div style={{fontSize:19,fontWeight:800,color:"#3b5bfd"}}>{R(rec30)}</div></div>
      </div>
    </div>
    <button className="btn" style={{background:"#1a1a2e",alignSelf:"flex-start",fontSize:13,padding:"10px 24px"}} onClick={()=>exportarRecibo(bS)}>🖨️ Exportar Recibo PDF</button>
  </div>;
})()}

{/* ─── COMISSÕES ─── */}
{relVer("comis")&&isDono&&(()=>{
  const calcBInc=calcB.filter(b=>!comisExcl.includes(b.id));
  const totalCLT=clt.reduce((a,c)=>a+(c.salario||0),0);
  const totalComAssin=calcBInc.reduce((a,b)=>a+b.cPote,0);
  const totalComAvulso=calcBInc.reduce((a,b)=>a+b.fAv*(b.txPct/100),0);
  const totalComExtras=calcBInc.reduce((a,b)=>a+b.fEx*(b.txPct/100),0);
  const totalComProd=calcBInc.reduce((a,b)=>a+b.fPr,0);
  const totalBon=calcBInc.reduce((a,b)=>a+b.bonTotal,0);
  const totalComissoes=calcBInc.reduce((a,b)=>a+b.totCBon,0);
  const totalEquipe=totalComissoes+totalCLT;
  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div className="card"><Hd>💰 Comissões por barbeiro</Hd><div style={{fontSize:11,color:"var(--ink-3)",marginTop:-8,marginBottom:8}}>Clique no ✕ para excluir a comissão de um barbeiro da soma total.</div><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:660}}>
      <thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["","Barbeiro","Assinatura","Avulso","Extras","Produtos","Bônus","Total"].map(h=><th key={h} style={{textAlign:"left",padding:"6px 8px",fontSize:10,color:"var(--ink-3)",fontWeight:600}}>{h}</th>)}</tr></thead>
      <tbody>{calcB.map(b=>{
        const comAvulso=b.fAv*(b.txPct/100);const comExtras=b.fEx*(b.txPct/100);
        const excl=comisExcl.includes(b.id);
        return <tr key={b.id} style={{borderBottom:"1px solid var(--bd-2)",opacity:excl?0.4:1}}>
          <td style={{padding:"7px 8px"}}><button title={excl?"Incluir na soma":"Excluir da soma"} onClick={()=>setComisExcl(l=>excl?l.filter(x=>x!==b.id):[...l,b.id])} style={{width:22,height:22,borderRadius:"50%",border:"1px solid "+(excl?"#dc2626":"var(--bd)"),background:excl?"#fee2e2":"#fff",color:excl?"#dc2626":"#aaa",fontSize:12,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",lineHeight:1}}>✕</button></td>
          <td style={{padding:"7px 8px"}}><div style={{display:"flex",alignItems:"center",gap:6}}><BAv b={getB(b.id)} size={20} fs={9}/><span style={{fontWeight:600,textDecoration:excl?"line-through":"none"}}>{b.nome.split(" ")[0]}</span>{b.com!=null&&<span style={{fontSize:10,fontWeight:700,color:"#3b5bfd",background:"#eef1ff",border:"1px solid #c7d2fe",borderRadius:20,padding:"1px 6px"}}>{b.txPct}%</span>}</div></td>
          <td style={{padding:"7px 8px",color:"#d97706"}}>{R(b.cPote)}</td>
          <td style={{padding:"7px 8px",color:"#3b5bfd"}}>{R(comAvulso)}</td>
          <td style={{padding:"7px 8px",color:"#0284c7"}}>{R(comExtras)}</td>
          <td style={{padding:"7px 8px",color:"#059669"}}>{R(b.fPr)}</td>
          <td style={{padding:"7px 8px",color:"#059669"}}>{b.bonTotal>0?"+"+R(b.bonTotal):"—"}</td>
          <td style={{padding:"7px 8px",fontWeight:700,color:b.cor}}>{R(b.totCBon)}</td>
        </tr>;
      })}
      <tr style={{borderTop:"2px solid var(--bd)",background:"var(--surface-2)"}}>
        <td/>
        <td style={{padding:"7px 8px",fontWeight:700}}>TOTAL</td>
        <td style={{padding:"7px 8px",fontWeight:700,color:"#d97706"}}>{R(totalComAssin)}</td>
        <td style={{padding:"7px 8px",fontWeight:700,color:"#3b5bfd"}}>{R(totalComAvulso)}</td>
        <td style={{padding:"7px 8px",fontWeight:700,color:"#0284c7"}}>{R(totalComExtras)}</td>
        <td style={{padding:"7px 8px",fontWeight:700,color:"#059669"}}>{R(totalComProd)}</td>
        <td style={{padding:"7px 8px",fontWeight:700,color:"#059669"}}>{R(totalBon)}</td>
        <td style={{padding:"7px 8px",fontWeight:700}}>{R(totalComissoes)}</td>
      </tr></tbody></table></div>{comisExcl.length>0&&<div style={{fontSize:11,color:"#dc2626",marginTop:8}}>{comisExcl.length} barbeiro{comisExcl.length!==1?"s":""} excluído{comisExcl.length!==1?"s":""} da soma total.</div>}</div>

    {calcBInc.length>0&&<div className="card">
      <Hd>Composição da comissão por barbeiro</Hd>
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={calcBInc.map(b=>({nome:b.nome.split(" ")[0],Assinatura:b.cPote,Avulso:b.fAv*(b.txPct/100),Extras:b.fEx*(b.txPct/100),Produtos:b.fPr,Bônus:b.bonTotal}))} margin={{top:8,right:4,left:-14,bottom:0}} barCategoryGap="26%">
          <CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/>
          <XAxis dataKey="nome" tick={{fill:"var(--ink-3)",fontSize:11}} tickLine={false} axisLine={false}/>
          <YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>0?Math.round(v/1000)+"k":""}/>
          <Tooltip content={<CT/>} cursor={{fill:"#3b5bfd0d"}}/>
          <Bar dataKey="Assinatura" stackId="c" fill="#d97706"/>
          <Bar dataKey="Avulso" stackId="c" fill="#3b5bfd"/>
          <Bar dataKey="Extras" stackId="c" fill="#0284c7"/>
          <Bar dataKey="Produtos" stackId="c" fill="#059669"/>
          <Bar dataKey="Bônus" stackId="c" fill="#84cc16" radius={[6,6,0,0]}/>
        </BarChart>
      </ResponsiveContainer>
      <div style={{display:"flex",gap:14,flexWrap:"wrap",marginTop:6,justifyContent:"center"}}>
        {[["Assinatura","#d97706"],["Avulso","#3b5bfd"],["Extras","#0284c7"],["Produtos","#059669"],["Bônus","#84cc16"]].map(([l,c])=><div key={l} style={{display:"flex",alignItems:"center",gap:5,fontSize:11,color:"var(--ink-2)"}}><span style={{width:8,height:8,borderRadius:2,background:c}}/>{l}</div>)}
      </div>
    </div>}

    <div className="card"><Hd>👔 CLT (funcionários fixos)</Hd>
      {clt.length===0&&<div style={{color:"var(--ink-3)",textAlign:"center",padding:10,fontSize:12}}>Nenhum funcionário CLT cadastrado.</div>}
      {clt.map(c=><div key={c.id} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8,padding:"8px 10px",background:"var(--surface-2)",borderRadius:11,flexWrap:"wrap"}}>
        <div style={{flex:2,minWidth:100,fontWeight:600,fontSize:13}}>{c.nome}</div>
        <div style={{fontSize:11,color:"var(--ink-3)"}}>Pagamento dia {c.dia}</div>
        <div style={{fontWeight:700,fontSize:14,color:"#0284c7"}}>{R(c.salario)}</div>
        <button className="bg bsm" onClick={()=>setClt(l=>l.filter(x=>x.id!==c.id))}>Remover</button>
      </div>)}
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:8}}>
        <input className="inp" placeholder="Nome" style={{flex:2,minWidth:120}} value={fClt.nome} onChange={e=>setFClt(f=>({...f,nome:e.target.value}))}/>
        <input type="number" className="inp" placeholder="Salário" style={{flex:1,minWidth:100}} value={fClt.salario||""} onChange={e=>setFClt(f=>({...f,salario:+e.target.value||0}))}/>
        <input type="number" className="inp" placeholder="Dia pgto" style={{flex:1,minWidth:80}} value={fClt.dia} onChange={e=>setFClt(f=>({...f,dia:+e.target.value||1}))}/>
        <button className="btn bsm" onClick={()=>{if(!fClt.nome)return;setClt(l=>[...l,{id:uid(),...fClt}]);setFClt({nome:"",salario:0,dia:5});}}>Adicionar</button>
      </div>
      <div style={{marginTop:12,paddingTop:10,borderTop:"1px solid var(--bd-2)",display:"flex",justifyContent:"space-between"}}><span style={{fontWeight:700,fontSize:13}}>Total CLT</span><span style={{fontWeight:800,fontSize:16,color:"#0284c7"}}>{R(totalCLT)}</span></div>
    </div>

    <div className="card" style={{borderLeft:"5px solid #dc2626",background:"linear-gradient(135deg,#fef2f2,#fff)"}}>
      <div style={{fontSize:12,fontWeight:700,color:"#dc2626",textTransform:"uppercase",letterSpacing:".04em",marginBottom:6}}>Total despesas com equipe (Comissões + CLT)</div>
      <div style={{fontSize:30,fontWeight:900,color:"#dc2626"}}>{R(totalEquipe)}</div>
      <div style={{fontSize:12,color:"var(--ink-3)",marginTop:4}}>{R(totalComissoes)} em comissões · {R(totalCLT)} em CLT</div>
    </div>
  </div>;
})()}

{/* ─── CUSTOS ─── */}
{aba==="custos"&&isDono&&(()=>{
  const hoje=new Date().getDate();
  const calcBInc=calcB.filter(b=>!comisExcl.includes(b.id));
  const totalCLT=clt.reduce((a,c)=>a+(c.salario||0),0);
  const totalComissoes=calcBInc.reduce((a,b)=>a+b.totCBon,0);
  const custosFixos=custos.filter(c=>c.tipo==="fixo"&&c.direcao==="saida").reduce((a,c)=>a+c.valor,0);
  const custosVar=custos.filter(c=>c.tipo==="variavel"&&c.direcao==="saida").reduce((a,c)=>a+c.valor,0);
  const totalEntradas=custos.filter(c=>c.direcao==="entrada").reduce((a,c)=>a+c.valor,0);
  const totalSaidas=custosFixos+custosVar;
  const totalGeral=totalComissoes+totalCLT+totalSaidas;
  const pendCom=(hoje<diaPagAssin?calcBInc.reduce((a,b)=>a+b.cPote,0):0)+(hoje<diaPagAvulso?calcBInc.reduce((a,b)=>a+Math.max(0,b.cAv+b.fPr+b.bonTotal-b.tVale),0):0);
  const pendCLT=clt.reduce((a,c)=>a+(hoje<(c.dia||5)?(c.salario||0):0),0);
  const pendSaida=custos.filter(c=>c.direcao==="saida"&&hoje<(c.dia||1)).reduce((a,c)=>a+c.valor,0);
  const pendEntrada=custos.filter(c=>c.direcao==="entrada"&&hoje<(c.dia||1)).reduce((a,c)=>a+c.valor,0);
  const saldoFuturo=saldoAtual-pendCom-pendCLT-pendSaida+pendEntrada;
  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div className="g2">
      <div className="card" style={{borderLeft:"4px solid #059669"}}>
        <Hd>Saldo atual</Hd>
        <input type="number" className="inp" style={{fontSize:20,fontWeight:800,color:"#059669"}} value={saldoAtual} onChange={e=>setSaldoAtual(+e.target.value||0)}/>
        <div style={{fontSize:11,color:"var(--ink-3)",marginTop:4}}>Digite o saldo da conta hoje</div>
      </div>
      <div className="card" style={{borderLeft:"4px solid "+(saldoFuturo>=0?"#0284c7":"#dc2626")}}>
        <Hd>Saldo futuro (após pagamentos do mês)</Hd>
        <div style={{fontSize:26,fontWeight:900,color:saldoFuturo>=0?"#0284c7":"#dc2626"}}>{R(saldoFuturo)}</div>
        <div style={{fontSize:11,color:"var(--ink-3)",marginTop:4}}>Considera comissão assinatura, avulso, CLT e custos ainda não pagos este mês</div>
      </div>
    </div>

    <div className="card"><Hd>📅 Dias de pagamento</Hd><div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
      <div style={{flex:1,minWidth:140}}><span className="lbl">Comissão assinatura — dia</span><input type="number" className="inp" value={diaPagAssin} onChange={e=>setDiaPagAssin(+e.target.value||1)}/></div>
      <div style={{flex:1,minWidth:140}}><span className="lbl">Comissão avulso — dia</span><input type="number" className="inp" value={diaPagAvulso} onChange={e=>setDiaPagAvulso(+e.target.value||1)}/></div>
    </div></div>

    <div className="card"><Hd>➕ Adicionar custo ou entrada</Hd>
      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:10}}>
        {[["🏠","Aluguel","fixo"],["⚡","Energia","fixo"],["💧","Água","fixo"],["🌐","Internet","fixo"],["📱","Aplicativos","fixo"],["📦","Fornecedor","variavel"],["📣","Marketing","variavel"],["🔧","Manutenção","variavel"],["🧼","Limpeza","variavel"],["☕","Copa / café","variavel"]].map(([ic,nome,tipo])=>
          <button key={nome} className={fCusto.desc===nome?"btn bsm":"bg bsm"} onClick={()=>setFCusto(f=>({...f,desc:nome,categoria:nome,tipo,direcao:"saida"}))}>{ic} {nome}</button>)}
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"flex-end"}} onKeyDown={e=>{if(e.key==="Enter")addCusto();}}>
        <div style={{flex:2,minWidth:140}}><span className="lbl">Descrição</span><input className="inp" placeholder="Ex.: Aluguel" value={fCusto.desc} onChange={e=>setFCusto(f=>({...f,desc:e.target.value,categoria:f.categoria||e.target.value}))}/></div>
        <div style={{flex:1,minWidth:100}}><span className="lbl">Valor R$</span><input type="number" className="inp" value={fCusto.valor||""} onChange={e=>setFCusto(f=>({...f,valor:+e.target.value||0}))}/></div>
        <div style={{width:70}}><span className="lbl">Dia</span><input type="number" min="1" max="31" className="inp" value={fCusto.dia} onChange={e=>setFCusto(f=>({...f,dia:Math.min(31,Math.max(1,+e.target.value||1))}))}/></div>
        <div style={{display:"flex",gap:4}}>{[["fixo","Fixo (todo mês)"],["variavel","Variável"]].map(([k,l])=><button key={k} className={fCusto.tipo===k?"btn bsm":"bg bsm"} onClick={()=>setFCusto(f=>({...f,tipo:k}))}>{l}</button>)}</div>
        <div style={{display:"flex",gap:4}}>{[["saida","Saída"],["entrada","Entrada"]].map(([k,l])=><button key={k} className={fCusto.direcao===k?"btn bsm":"bg bsm"} style={fCusto.direcao===k?{background:k==="entrada"?"#059669":"#dc2626"}:{}} onClick={()=>setFCusto(f=>({...f,direcao:k}))}>{l}</button>)}</div>
        <button className="btn" onClick={addCusto} disabled={!fCusto.desc||!fCusto.valor}>Adicionar</button>
      </div>
    </div>

    {[["Custos fixos","fixo","saida","#d97706"],["Custos variáveis","variavel","saida","#dc2626"],["Entradas extras",null,"entrada","#059669"]].map(([titulo,tipo,dir,cor])=>{
      const lista=custos.filter(c=>c.direcao===dir&&(tipo==null||c.tipo===tipo)).sort((x,y)=>(x.dia||1)-(y.dia||1));
      const total=lista.reduce((a,c)=>a+(+c.valor||0),0);
      const edit=(id,campo,v)=>setCustos(l=>l.map(x=>x.id===id?{...x,[campo]:v}:x));
      return <div key={titulo} className="card" style={{borderLeft:"4px solid "+cor}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:lista.length?8:0}}><Hd style={{marginBottom:0}}>{titulo}</Hd><div style={{fontWeight:800,fontSize:16,color:cor}}>{dir==="entrada"?"+":""}{R(total)}</div></div>
        {lista.length===0?<div style={{fontSize:12,color:"#bbb"}}>Nada cadastrado.</div>:lista.map(c=><div key={c.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 0",borderTop:"1px solid #f5f5f5",flexWrap:"wrap"}}>
          <div style={{flex:1,minWidth:120,fontSize:13,fontWeight:600}}>{c.desc}</div>
          <span style={{fontSize:11,color:"var(--ink-3)"}}>dia</span><input type="number" min="1" max="31" className="inp" style={{width:58,padding:"4px 6px",fontSize:12}} value={c.dia||1} onChange={e=>edit(c.id,"dia",Math.min(31,Math.max(1,+e.target.value||1)))}/>
          <input type="number" className="inp" style={{width:110,padding:"4px 6px",fontSize:12,fontWeight:700,color:cor}} value={c.valor} onChange={e=>edit(c.id,"valor",+e.target.value||0)}/>
          <button className="bdel" title="Remover" onClick={()=>setCustos(l=>l.filter(x=>x.id!==c.id))}>×</button>
        </div>)}
      </div>;
    })}

    <div className="card"><Hd>Resumo do mês</Hd>
      {[{l:"Custos fixos",v:R(custosFixos),c:"#d97706"},{l:"Custos variáveis",v:R(custosVar),c:"#dc2626"},{l:"Entradas extras",v:"+"+R(totalEntradas),c:"#059669"}].map((k,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"6px 12px",borderBottom:"1px solid #f8f8f8"}}><span style={{fontSize:12,color:"var(--ink-2)"}}>{k.l}</span><span style={{fontSize:13,fontWeight:600,color:k.c}}>{k.v}</span></div>)}
      <div style={{display:"flex",justifyContent:"space-between",padding:"10px 12px",marginTop:6,background:"#fef2f2",borderRadius:11}}><span style={{fontWeight:700,fontSize:13,color:"#dc2626"}}>Total custos (saídas)</span><span style={{fontWeight:800,fontSize:16,color:"#dc2626"}}>{R(totalSaidas)}</span></div>
    </div>

    {(()=>{
      const comp=[{name:"Comissões",value:totalComissoes,cor:"#3b5bfd"},{name:"CLT",value:totalCLT,cor:"#0284c7"},{name:"Custos fixos",value:custosFixos,cor:"#d97706"},{name:"Custos variáveis",value:custosVar,cor:"#dc2626"}].filter(x=>x.value>0);
      if(!comp.length)return null;
      const somaComp=comp.reduce((a,x)=>a+x.value,0);
      return <div className="card">
        <Hd>Para onde vai o dinheiro</Hd>
        <div style={{display:"flex",alignItems:"center",gap:18,flexWrap:"wrap"}}>
          <div style={{width:190,height:190,flexShrink:0,position:"relative"}}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={comp} dataKey="value" nameKey="name" innerRadius={58} outerRadius={86} paddingAngle={2} stroke="none">
                  {comp.map(x=><Cell key={x.name} fill={x.cor}/>)}
                </Pie>
                <Tooltip content={<CT/>}/>
              </PieChart>
            </ResponsiveContainer>
            <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",pointerEvents:"none"}}>
              <div style={{fontSize:10,color:"var(--ink-3)",fontWeight:600,textTransform:"uppercase",letterSpacing:".07em"}}>Total</div>
              <div style={{fontSize:17,fontWeight:800,color:"var(--ink)"}}>{R(somaComp)}</div>
            </div>
          </div>
          <div style={{flex:1,minWidth:190}}>
            {comp.map(x=><div key={x.name} style={{marginBottom:11}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4,gap:8}}>
                <span style={{display:"flex",alignItems:"center",gap:7,fontSize:12.5,color:"var(--ink-2)"}}><span style={{width:9,height:9,borderRadius:3,background:x.cor}}/>{x.name}</span>
                <span style={{fontSize:12.5,fontWeight:700,color:x.cor}}>{R(x.value)} <span style={{color:"var(--ink-3)",fontWeight:500}}>· {((x.value/somaComp)*100).toFixed(0)}%</span></span>
              </div>
              <div style={{background:"var(--bd-2)",borderRadius:4,height:6}}><div style={{height:6,borderRadius:4,width:((x.value/somaComp)*100)+"%",background:x.cor}}/></div>
            </div>)}
          </div>
        </div>
      </div>;
    })()}

    <div className="card" style={{borderLeft:"5px solid #1a1a2e",background:"linear-gradient(135deg,#f5f5f7,#fff)"}}>
      <div style={{fontSize:12,fontWeight:700,color:"#1a1a2e",textTransform:"uppercase",letterSpacing:".04em",marginBottom:6}}>Tudo somado — Comissões + CLT + Custos</div>
      <div style={{fontSize:32,fontWeight:900,color:"#1a1a2e"}}>{R(totalGeral)}</div>
      <div style={{fontSize:12,color:"var(--ink-3)",marginTop:4}}>{R(totalComissoes)} comissões + {R(totalCLT)} CLT + {R(totalSaidas)} custos</div>
    </div>
  </div>;
})()}

{/* ─── PROFIT ─── */}
{relVer("profit")&&isDono&&(()=>{
  const keyOf=(cat,nome)=>cat+"|"+nome;
  const setOv=(cat,nome,campo,val)=>setProfitItens(p=>({...p,[keyOf(cat,nome)]:{...(p[keyOf(cat,nome)]||{}),[campo]:val}}));

  // Monta os itens a partir das vendas reais do mês (nada é digitado à mão).
  const grupos={};
  const add=(cat,nome,qt,valor)=>{const k=keyOf(cat,nome);if(!grupos[k])grupos[k]={cat,nome,qtd:0,receita:0};grupos[k].qtd+=qt;grupos[k].receita+=valor;};
  aM.forEach(s=>add("Barbearia",s.svc,s.qt||1,s.val*(s.qt||1)));
  lM.forEach(l=>add("Barbearia","Lote / Pacote",1,l.vb));
  [...eM,...eAM].forEach(e=>add("Serviços Extras",e.svc,1,e.val));
  pM.forEach(p=>add("Produtos",p.prod,p.qt||1,p.val*(p.qt||1)));

  const itens=Object.values(grupos).map(g=>{
    const o=profitItens[keyOf(g.cat,g.nome)]||{};
    const preco=g.qtd>0?g.receita/g.qtd:0;
    const comPadrao=g.cat==="Produtos"?((prodLst.find(x=>x.nome===g.nome)?.comissao??0.2)*100):txB;
    const comissao=o.comissao!=null?o.comissao:comPadrao;
    const cartao=o.cartao!=null?o.cartao:profitPrem.cartao;
    const taxaFixa=o.taxaFixa!=null?o.taxaFixa:profitPrem.taxaFixa;
    const imposto=o.imposto!=null?o.imposto:profitPrem.imposto;
    const insumos=o.insumos!=null?o.insumos:0;
    const custoUnit=preco*((comissao+cartao+imposto+(profitPrem.gerente||0))/100)+taxaFixa+insumos;
    const contribUnit=preco-custoUnit;
    return{...g,preco,comissao,cartao,taxaFixa,imposto,insumos,contribUnit,mc:preco>0?(contribUnit/preco)*100:0,contribTotal:contribUnit*g.qtd};
  }).sort((a,b2)=>b2.contribTotal-a.contribTotal);

  const servicos=itens.filter(i=>i.cat!=="Produtos");
  const recServ=servicos.reduce((a,i)=>a+i.receita,0);const contServ=servicos.reduce((a,i)=>a+i.contribTotal,0);
  const qtServ=servicos.reduce((a,i)=>a+i.qtd,0);
  const mcServ=recServ>0?(contServ/recServ)*100:0;

  const cats={};
  itens.forEach(i=>{if(!cats[i.cat])cats[i.cat]={cat:i.cat,receita:0,contrib:0,qtd:0};cats[i.cat].receita+=i.receita;cats[i.cat].contrib+=i.contribTotal;cats[i.cat].qtd+=i.qtd;});
  const catList=Object.values(cats).map(c=>({...c,mc:c.receita>0?(c.contrib/c.receita)*100:0})).sort((a,b2)=>a.mc-b2.mc);
  const maxMc=Math.max(...catList.map(c=>c.mc),1);
  const itensFiltrados=profitCatSel?itens.filter(i=>i.cat===profitCatSel):itens;
  const corMc=m=>m>=50?"#059669":m>=30?"#d97706":"#dc2626";

  // Ponto de equilíbrio — assinatura entra pelo real: receita do pote menos a comissão paga sobre ela
  // e, quando o relatório da aba Taxas foi carregado para este mês, menos as taxas do Cel Cash.
  const mesTaxas=ano+"-"+String(mes+1).padStart(2,"0");
  const taxasCelcash=taxRel?.mes===mesTaxas?taxRel.resumo.taxaMes:0;
  const taxaCartaoReal=taxRel?.mes===mesTaxas&&taxRel.resumo.cartao.depositos.liquido>0?taxRel.resumo.cartao.depositos.taxa/(taxRel.resumo.cartao.depositos.taxa+taxRel.resumo.cartao.depositos.liquido)*100:null;
  const contribAssin=tPote-tCP-taxasCelcash;
  const contribMensal=itens.reduce((a,i)=>a+i.contribTotal,0)+contribAssin;
  const custoVarTotal=fat-contribMensal;
  const mcGeral=fat>0?(contribMensal/fat)*100:0;
  const custosFixosAba=custos.filter(c=>c.tipo==="fixo"&&c.direcao==="saida").reduce((a,c)=>a+c.valor,0);
  const totalCLT=clt.reduce((a,c)=>a+(c.salario||0),0);
  const fixosTotal=custosFixosAba+totalCLT;
  const resultado=contribMensal-fixosTotal;
  const pontoEquilibrio=mcGeral>0?fixosTotal/(mcGeral/100):0;
  const distPct=pontoEquilibrio>0?((fat-pontoEquilibrio)/pontoEquilibrio)*100:0;
  const inpMini={width:62,fontSize:11,padding:"3px 5px",border:"1px solid #e0e0e8",borderRadius:11};

  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div className="card" style={{borderLeft:"4px solid #3b5bfd"}}>
      <div style={{fontWeight:700,fontSize:15}}>Profit</div>
      <div style={{fontSize:12,color:"var(--ink-2)",marginTop:2}}>Descubra quanto realmente sobra em cada serviço e produto — calculado sobre as vendas de {MESES[mes]}.</div>
      <div className="g4" style={{marginTop:12}}>
        {[{l:"Faturamento",v:R(fat),c:"#3b5bfd"},{l:"Contribuição",v:R(contribMensal),c:"#0284c7"},{l:"Margem geral",v:mcGeral.toFixed(1)+"%",c:corMc(mcGeral)},{l:"Resultado do mês",v:(resultado>=0?"+":"−")+" "+R(Math.abs(resultado)),c:resultado>=0?"#059669":"#dc2626"}].map(k=><div key={k.l} style={{background:"var(--surface-2)",borderRadius:11,padding:"10px 12px"}}><div style={{fontSize:10,color:"var(--ink-3)",fontWeight:700,textTransform:"uppercase"}}>{k.l}</div><div style={{fontSize:18,fontWeight:800,color:k.c}}>{k.v}</div></div>)}
      </div>
      <div style={{fontSize:11,color:"var(--ink-3)",marginTop:8}}>{taxasCelcash>0?<>Assinaturas já descontam {R(taxasCelcash)} de taxas do Cel Cash (aba Taxas).</>:<>Taxas do Cel Cash ainda não descontadas das assinaturas — <span style={{color:"#3b5bfd",cursor:"pointer",fontWeight:600}} onClick={carregarTaxas}>{taxLoad?"carregando...":"carregar taxas reais"}</span>.</>}</div>
      <div style={{display:"flex",gap:16,marginTop:12,borderBottom:"1px solid var(--bd-2)"}}>
        {[["itens","Itens (precificar)"],["equil","Ponto de equilíbrio"]].map(([k,v])=><div key={k} onClick={()=>setProfitAba(k)} style={{cursor:"pointer",paddingBottom:8,fontSize:13,fontWeight:profitAba===k?700:500,color:profitAba===k?"#3b5bfd":"#888",borderBottom:profitAba===k?"2px solid #3b5bfd":"2px solid transparent",marginBottom:-1}}>{v}</div>)}
      </div>
    </div>

    {profitAba==="itens"&&<>
      <div className="g2">
        <div className="card" style={{borderLeft:"4px solid "+corMc(mcServ)}}>
          <div style={{fontSize:11,color:"var(--ink-3)",fontWeight:600}}>✂️ MARGEM DE CONTRIB. · SERVIÇOS</div>
          <div style={{fontSize:30,fontWeight:900,color:corMc(mcServ)}}>{mcServ.toFixed(1)}%</div>
          <div style={{fontSize:11,color:"var(--ink-3)"}}>ponderada pela venda · {R(contServ)} de {R(recServ)}</div>
        </div>
        <div className="card" style={{borderLeft:"4px solid #0284c7"}}>
          <div style={{fontSize:11,color:"var(--ink-3)",fontWeight:600}}>💵 CONTRIBUIÇÃO / VENDA · SERVIÇOS</div>
          <div style={{fontSize:30,fontWeight:900,color:"#0284c7"}}>{R(qtServ>0?contServ/qtServ:0)}</div>
          <div style={{fontSize:11,color:"var(--ink-3)"}}>média por serviço · {qtServ} atendimento{qtServ!==1?"s":""}</div>
        </div>
      </div>

      <div className="card">
        <Hd>Margem por categoria</Hd>
        <div style={{fontSize:11,color:"var(--ink-3)",marginTop:-8,marginBottom:10}}>Da menor margem para a maior — clique numa categoria para filtrar a tabela abaixo.</div>
        {catList.length===0?<div style={{color:"var(--ink-3)",textAlign:"center",padding:10,fontSize:12}}>Nenhuma venda lançada em {MESES[mes]}.</div>:catList.map((c,i)=><div key={c.cat} onClick={()=>setProfitCatSel(profitCatSel===c.cat?null:c.cat)} style={{cursor:"pointer",marginBottom:10,padding:"8px 10px",borderRadius:11,background:profitCatSel===c.cat?"#eef1ff":"transparent",border:"1px solid "+(profitCatSel===c.cat?"#c7d2fe":"transparent")}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4,gap:8,flexWrap:"wrap"}}>
            <div style={{display:"flex",alignItems:"center",gap:7}}>
              <span style={{fontSize:13,fontWeight:600}}>{c.cat}</span>
              <span style={{fontSize:11,color:"var(--ink-3)"}}>{c.qtd}x</span>
              {i===0&&catList.length>1&&<span style={{background:"#fee2e2",color:"#dc2626",borderRadius:20,padding:"1px 8px",fontSize:10,fontWeight:700}}>MENOR</span>}
            </div>
            <div style={{display:"flex",alignItems:"center",gap:10}}><span style={{fontSize:13,fontWeight:800,color:corMc(c.mc)}}>{c.mc.toFixed(1)}%</span><span style={{fontSize:12,color:"var(--ink-3)"}}>{R(c.contrib)}</span></div>
          </div>
          <div style={{background:"var(--bd)",borderRadius:4,height:7}}><div style={{height:7,borderRadius:4,width:Math.max(2,(c.mc/maxMc)*100)+"%",background:corMc(c.mc)}}/></div>
        </div>)}
      </div>

      <div className="card">
        <Hd>Premissas do cálculo</Hd>
        <div style={{fontSize:11,color:"var(--ink-3)",marginTop:-8,marginBottom:10}}>Valem como padrão para todos os itens — dá pra ajustar linha a linha na tabela abaixo. A comissão já vem da taxa do barbeiro ({txB}%) e, nos produtos, da comissão cadastrada.</div>
        <div className="g4">
          {[["cartao","Cartão %"],["imposto","Imposto %"],["gerente","Comissão gerente %"],["taxaFixa","Taxa fixa R$"]].map(([k,l])=><div key={k}><span className="lbl">{l}</span><input type="number" step="0.01" className="inp" value={profitPrem[k]} onChange={e=>setProfitPrem(p=>({...p,[k]:+e.target.value||0}))}/></div>)}
        </div>
        {taxaCartaoReal!=null?<div style={{marginTop:10,fontSize:12,color:"var(--ink-2)"}}>Taxa real do cartão no Cel Cash este mês: <b>{taxaCartaoReal.toFixed(2).replace(".",",")}%</b> {Math.abs(taxaCartaoReal-profitPrem.cartao)>0.05&&<button className="bg bsm" style={{marginLeft:6}} onClick={()=>setProfitPrem(p=>({...p,cartao:Math.round(taxaCartaoReal*100)/100}))}>Usar essa taxa</button>}</div>:
          <div style={{marginTop:10,fontSize:12,color:"var(--ink-3)"}}>Quer usar a taxa real do cartão? <span style={{color:"#3b5bfd",cursor:"pointer",fontWeight:600}} onClick={carregarTaxas}>{taxLoad?"carregando...":"Buscar no Cel Cash"}</span></div>}
      </div>

      <div className="card">
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:10}}>
          <Hd style={{marginBottom:0}}>Itens vendidos em {MESES[mes]}{profitCatSel?" · "+profitCatSel:""}</Hd>
          {profitCatSel&&<button className="bg bsm" onClick={()=>setProfitCatSel(null)}>Limpar filtro</button>}
        </div>
        {itensFiltrados.length===0?<div style={{color:"var(--ink-3)",textAlign:"center",padding:14,fontSize:12}}>Nenhuma venda lançada.</div>:
        <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:900}}>
          <thead><tr style={{borderBottom:"2px solid var(--bd-2)"}}>{["Item","Qtd","Preço médio","Comissão %","Cartão %","Taxa fixa R$","Insumos R$","Imposto %","Lucro/unidade R$","MC %","Contribuição R$"].map(h=><th key={h} style={{textAlign:"left",padding:"6px 7px",fontSize:10,color:"var(--ink-3)",fontWeight:600,whiteSpace:"nowrap"}}>{h}</th>)}</tr></thead>
          <tbody>{itensFiltrados.map(i=><tr key={keyOf(i.cat,i.nome)} style={{borderBottom:"1px solid var(--bd-2)"}}>
            <td style={{padding:"6px 7px"}}><div style={{fontWeight:600}}>{i.nome}</div><div style={{fontSize:10,color:"var(--ink-3)"}}>{i.cat}</div></td>
            <td style={{padding:"6px 7px",color:"var(--ink-3)"}}>{i.qtd}</td>
            <td style={{padding:"6px 7px",fontWeight:600}}>{R(i.preco)}</td>
            {[["comissao",1],["cartao",0.1],["taxaFixa",0.01],["insumos",0.01],["imposto",0.1]].map(([campo,step])=><td key={campo} style={{padding:"6px 7px"}}><input type="number" step={step} style={inpMini} value={i[campo]} onChange={e=>setOv(i.cat,i.nome,campo,+e.target.value||0)}/></td>)}
            <td style={{padding:"6px 7px",fontWeight:700,color:i.contribUnit>=0?"#059669":"#dc2626"}}>{R(i.contribUnit)}</td>
            <td style={{padding:"6px 7px"}}><span style={{fontWeight:800,color:corMc(i.mc),background:corMc(i.mc)+"15",padding:"2px 7px",borderRadius:20}}>{i.mc.toFixed(1)}%</span></td>
            <td style={{padding:"6px 7px",fontWeight:700,color:i.contribTotal>=0?"#059669":"#dc2626"}}>{R(i.contribTotal)}</td>
          </tr>)}
          <tr style={{borderTop:"2px solid var(--bd)",background:"var(--surface-2)"}}>
            <td style={{padding:"7px",fontWeight:700}}>TOTAL</td>
            <td style={{padding:"7px",fontWeight:700}}>{itensFiltrados.reduce((a,i)=>a+i.qtd,0)}</td>
            <td colSpan={8}/>
            <td style={{padding:"7px",fontWeight:800}}>{R(itensFiltrados.reduce((a,i)=>a+i.contribTotal,0))}</td>
          </tr></tbody></table></div>}
        <div style={{fontSize:11,color:"var(--ink-3)",marginTop:10}}>💡 Insumos = quanto você gasta de material em cada atendimento/produto (lâmina, toalha, custo de compra). É o único campo que o app não tem como saber sozinho.</div>
      </div>

      {itensFiltrados.length>0&&<div className="card">
        <Hd>Quem mais traz dinheiro pro caixa</Hd>
        <div style={{fontSize:11,color:"var(--ink-3)",marginTop:-10,marginBottom:12}}>Contribuição total no mês — a barra fica verde quando a margem passa de 50%.</div>
        <ResponsiveContainer width="100%" height={Math.max(180,Math.min(10,itensFiltrados.length)*38)}>
          <BarChart data={itensFiltrados.slice(0,10).map(i=>({nome:i.nome.length>22?i.nome.slice(0,21)+"…":i.nome,Contribuição:Math.round(i.contribTotal),mc:i.mc}))} layout="vertical" margin={{top:0,right:16,left:8,bottom:0}} barCategoryGap="28%">
            <CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" horizontal={false}/>
            <XAxis type="number" tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>=1000?Math.round(v/1000)+"k":v}/>
            <YAxis type="category" dataKey="nome" width={130} tick={{fill:"var(--ink-2)",fontSize:11}} tickLine={false} axisLine={false}/>
            <Tooltip content={<CT/>} cursor={{fill:"#3b5bfd0d"}}/>
            <Bar dataKey="Contribuição" radius={[0,6,6,0]} maxBarSize={26}>
              {itensFiltrados.slice(0,10).map((i,idx)=><Cell key={idx} fill={corMc(i.mc)}/>)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>}
    </>}

    {profitAba==="equil"&&<>
      <div className="card" style={{borderLeft:"5px solid "+(resultado>=0?"#059669":"#dc2626"),background:resultado>=0?"linear-gradient(135deg,#f0fdf4,#fff)":"linear-gradient(135deg,#fef2f2,#fff)"}}>
        <div style={{fontSize:11,color:"var(--ink-3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".04em"}}>Resultado mensal · {MESES[mes]}</div>
        <div style={{fontSize:13,color:"var(--ink-2)",marginTop:4}}>Hoje sua contribuição mensal é <b>{R(contribMensal)}</b></div>
        <div style={{fontSize:34,fontWeight:900,color:resultado>=0?"#059669":"#dc2626",lineHeight:1.15,marginTop:4}}>{resultado>=0?"+":"−"} {R(Math.abs(resultado))}</div>
        <div style={{fontSize:12,color:"var(--ink-3)",marginTop:4}}>{resultado>=0?"Sobrou depois de pagar todos os custos fixos.":"Estão faltando "+R(Math.abs(resultado))+" para cobrir os custos fixos do mês."}</div>
      </div>

      <div className="card">
        <Hd>Detalhamento dos resultados</Hd>
        {[{l:"+ Receita total mensal",v:R(fat),c:"#3b5bfd"},{l:"− Custos variáveis (comissões, cartão, imposto, insumos)",v:"-"+R(custoVarTotal),c:"#dc2626"},{l:"= Contribuição mensal",v:R(contribMensal),c:"#0284c7",forte:true},{l:"− Custos fixos (aluguel, contas, CLT…)",v:"-"+R(fixosTotal),c:"#dc2626"},{l:"= Resultado mensal",v:R(resultado),c:resultado>=0?"#059669":"#dc2626",forte:true}].map((k,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",padding:"9px 12px",borderBottom:"1px solid #f8f8f8",background:k.forte?"#fafafe":"transparent",borderRadius:k.forte?6:0,gap:10}}><span style={{fontSize:12,color:k.forte?"#333":"#666",fontWeight:k.forte?700:400}}>{k.l}</span><span style={{fontSize:13,fontWeight:k.forte?800:600,color:k.c,whiteSpace:"nowrap"}}>{k.v}</span></div>)}
      </div>

      <div className="card" style={{borderLeft:"5px solid #1a1a2e"}}>
        <div style={{fontSize:11,color:"var(--ink-3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".04em"}}>Ponto de equilíbrio</div>
        <div style={{fontSize:32,fontWeight:900,color:"#1a1a2e",marginTop:4}}>{R(pontoEquilibrio)}</div>
        <div style={{fontSize:12,color:"var(--ink-3)",marginTop:4}}>É quanto a barbearia precisa faturar no mês só para empatar (margem de {mcGeral.toFixed(1)}%).</div>
        <div style={{fontSize:12,fontWeight:700,color:distPct>=0?"#059669":"#dc2626",marginTop:8}}>{distPct>=0?"✓ Você está "+distPct.toFixed(1)+"% acima do ponto de equilíbrio.":"Você está "+Math.abs(distPct).toFixed(1)+"% abaixo desse ponto — faltam "+R(pontoEquilibrio-fat)+" de faturamento."}</div>
        <div style={{marginTop:10}}><PB val={fat} max={pontoEquilibrio||1} cor={distPct>=0?"#059669":"#d97706"} lbl={"Faturado "+R(fat)} pct/></div>
      </div>

      <div className="card">
        <Hd>Custos fixos considerados</Hd>
        <div style={{fontSize:11,color:"var(--ink-3)",marginTop:-8,marginBottom:10}}>Vêm da aba <b>Custos</b> e do <b>CLT</b> cadastrado em Comissões — edite por lá.</div>
        {custos.filter(c=>c.tipo==="fixo"&&c.direcao==="saida").map(c=><div key={c.id} style={{display:"flex",justifyContent:"space-between",padding:"7px 10px",borderBottom:"1px solid #f8f8f8"}}><span style={{fontSize:12}}>{c.desc}{c.categoria?" · "+c.categoria:""}</span><span style={{fontSize:12,fontWeight:600,color:"#dc2626"}}>{R(c.valor)}</span></div>)}
        {totalCLT>0&&<div style={{display:"flex",justifyContent:"space-between",padding:"7px 10px",borderBottom:"1px solid #f8f8f8"}}><span style={{fontSize:12}}>Folha CLT ({clt.length} funcionário{clt.length!==1?"s":""})</span><span style={{fontSize:12,fontWeight:600,color:"#dc2626"}}>{R(totalCLT)}</span></div>}
        {fixosTotal===0&&<div style={{color:"var(--ink-3)",textAlign:"center",padding:10,fontSize:12}}>Nenhum custo fixo cadastrado ainda — cadastre na aba Custos para o ponto de equilíbrio ficar real.</div>}
        <div style={{display:"flex",justifyContent:"space-between",padding:"10px 12px",marginTop:6,background:"#fef2f2",borderRadius:11}}><span style={{fontWeight:700,fontSize:13,color:"#dc2626"}}>Total de fixos / mês</span><span style={{fontWeight:800,fontSize:16,color:"#dc2626"}}>{R(fixosTotal)}</span></div>
      </div>
    </>}
  </div>;
})()}

{/* ─── GESTÃO ─── */}
{aba==="gest"&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="g4">{[{l:"Faturamento",v:R(fat),c:"#3b5bfd"},{l:"Barbearia ("+txBar+"%)",v:R(fat*txBar/100),c:"#059669"},{l:"Ticket médio",v:R(ticketM),c:"#0284c7"},{l:"Crescimento",v:(cresc>=0?"+":"")+cresc.toFixed(1)+"%",c:cresc>=0?"#059669":"#dc2626"}].map((k,i)=><KPI key={i} lbl={k.l} val={k.v} cor={k.c}/>)}</div>
  <div className="card"><Hd>Metas individuais</Hd><div style={{marginBottom:12}}><PB val={fat} max={meta} cor="#3b5bfd" lbl={"Barbearia — "+R(fat)+" / "+R(meta)} pct lg/></div>{calcB.map(b=><div key={b.id} style={{marginBottom:10}}><PB val={b.totC} max={b.metaB} cor={b.cor} lbl={b.nome.split(" ")[0]+" — "+R(b.totC)+" / "+R(b.metaB)} pct sub={"Falta "+R(b.faltaB)}/></div>)}</div>
  <div className="card"><Hd>Metas de bonificação</Hd>{metasBon.map((m,i)=><div key={i} style={{display:"flex",gap:8,marginBottom:7,alignItems:"center",flexWrap:"wrap"}}><span style={{flex:2,fontSize:12,color:"var(--ink-2)"}}>{m.nome}</span><input type="number" className="inp" style={{flex:1,fontSize:12,padding:"5px 8px"}} value={m.meta} onChange={e=>setMetasBon(l=>l.map((x,j)=>j===i?{...x,meta:+e.target.value||0}:x))}/><input type="number" className="inp" style={{flex:1,fontSize:12,padding:"5px 8px"}} value={m.bon} onChange={e=>setMetasBon(l=>l.map((x,j)=>j===i?{...x,bon:+e.target.value||0}:x))}/><input type="number" className="inp" style={{flex:1,fontSize:12,padding:"5px 8px"}} value={m.vUnit||20} placeholder="R$/unit" onChange={e=>setMetasBon(l=>l.map((x,j)=>j===i?{...x,vUnit:+e.target.value||0}:x))}/></div>)}</div>
  <div className="card" style={{borderLeft:"4px solid #0284c7"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}><Hd style={{marginBottom:0}}>🏅 Desafio da Semana (loja)</Hd>{desafioEdit?<div style={{display:"flex",gap:8}}><button className="btn bsm" onClick={()=>{setDesafio({...desafioTmp});setDesafioEdit(false);addNotif("🏅","Desafio salvo!");}}>Salvar</button><button className="bg bsm" onClick={()=>setDesafioEdit(false)}>Cancelar</button></div>:<button className="bg" onClick={()=>{setDesafioTmp({...desafio});setDesafioEdit(true);}}>Editar</button>}</div>
    {desafioEdit?<div style={{display:"flex",gap:10,flexWrap:"wrap"}}><div style={{flex:3,minWidth:140}}><span className="lbl">Serviço / Descrição</span><input className="inp" value={desafioTmp.servico} onChange={e=>setDesafioTmp(t=>({...t,servico:e.target.value}))}/></div><div style={{flex:1,minWidth:80}}><span className="lbl">Quantidade</span><input type="number" className="inp" value={desafioTmp.qt} onChange={e=>setDesafioTmp(t=>({...t,qt:+e.target.value||0}))}/></div><div style={{flex:1,minWidth:80}}><span className="lbl">Pontos</span><input type="number" className="inp" value={desafioTmp.pontos} onChange={e=>setDesafioTmp(t=>({...t,pontos:+e.target.value||0}))}/></div></div>
    :<div style={{display:"flex",alignItems:"center",gap:16,flexWrap:"wrap"}}><div style={{flex:1}}><div style={{fontSize:11,color:"var(--ink-3)",marginBottom:2}}>Meta</div><div style={{fontWeight:700,fontSize:16,color:"#0284c7"}}>{desafio.qt}× {desafio.servico}</div></div><div style={{padding:"8px 18px",background:"#0284c7",color:"#fff",borderRadius:20,fontWeight:700,fontSize:13}}>+{desafio.pontos} pontos</div></div>}
  </div>
</div>}

{/* ─── EQUIPE ─── */}
{(aba==="equi"||aba==="equiv")&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  {isDono&&<div className="card"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}><Hd style={{marginBottom:0}}>Configurar equipe</Hd>{editNm?<div style={{display:"flex",gap:8}}><button className="btn bsm" onClick={salvNomes}>Salvar</button><button className="bg bsm" onClick={()=>setEditNm(false)}>Cancelar</button></div>:<button className="bg" onClick={()=>{setNmsT(barbs.map(b=>b.nome));setMetT(barbs.map(b=>b.meta));setEditNm(true);}}>Editar</button>}</div>{barbs.map((b,i)=><div key={b.id} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}><BAv b={b} size={26}/>{editNm?<><input className="inp" style={{flex:2,fontSize:12,padding:"5px 8px"}} value={nmsT[i]} onChange={e=>{const n=[...nmsT];n[i]=e.target.value;setNmsT(n);}}/><input className="inp" style={{flex:1,fontSize:12,padding:"5px 8px"}} type="number" value={metT[i]} onChange={e=>{const n=[...metT];n[i]=e.target.value;setMetT(n);}}/></>:<><span style={{fontWeight:600,fontSize:13,flex:1}}>{b.nome}</span><span style={{fontSize:12,color:"var(--ink-3)"}}>Meta: {R(b.meta)}</span></>}</div>)}</div>}
  <div className="g3">{calcB.slice(0,3).map((b,i)=><div key={b.id} className="card" style={{borderLeft:"4px solid "+b.cor}}><div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}><span style={{fontSize:18}}>{i===0?"🥇":i===1?"🥈":"🥉"}</span><BAv b={getB(b.id)} size={30}/><div><div style={{fontWeight:700,color:b.cor}}>{b.nome.split(" ")[0]}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>{b.ftot}pts</div></div></div><div style={{fontSize:18,fontWeight:800,color:b.cor}}>{R(b.totCBon)}</div><PB val={b.totC} max={b.metaB} cor={b.cor} pct/></div>)}</div>
  {calcB.map(b=><div key={b.id} className="card" style={{borderLeft:"4px solid "+b.cor}}><div style={{display:"flex",alignItems:"center",gap:10}}><BAv b={getB(b.id)} size={28}/><div style={{flex:1}}><div style={{fontWeight:600}}>{b.nome}{isBarb&&b.id===user.bId&&" ← você"}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>{b.ftot}pts · {b.atend} atend</div></div><div style={{textAlign:"right"}}><div style={{fontSize:14,fontWeight:700,color:b.cor}}>{R(b.totCBon)}</div><DB v={b.crescB}/></div></div><PB val={b.totC} max={b.metaB} cor={b.cor} pct lg style={{marginTop:8}}/></div>)}
</div>}

{/* ─── GAMIFICAÇÃO ─── */}
{aba==="game"&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  {isDono&&<div className="card"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}><Hd style={{marginBottom:0}}>Níveis</Hd>{editNv?<div style={{display:"flex",gap:8}}><button className="btn bsm" onClick={()=>{setNiveis(nvTmp);setEditNv(false);}}>Salvar</button><button className="bg bsm" onClick={()=>setEditNv(false)}>Cancelar</button></div>:<button className="bg" onClick={()=>{setNvTmp([...niveis]);setEditNv(true);}}>Editar</button>}</div>{editNv?nvTmp.map((n,i)=><div key={i} style={{display:"flex",gap:8,marginBottom:7,alignItems:"center"}}><span style={{fontSize:18}}>{n.icon}</span><input className="inp" style={{flex:1,fontSize:12,padding:"4px 7px"}} value={n.nome} onChange={e=>setNvTmp(l=>l.map((x,j)=>j===i?{...x,nome:e.target.value}:x))}/><input type="number" className="inp" style={{flex:1,fontSize:12,padding:"4px 7px"}} value={n.valor} onChange={e=>setNvTmp(l=>l.map((x,j)=>j===i?{...x,valor:+e.target.value||0}:x))}/></div>):<div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{niveis.map((n,i)=><div key={i} style={{flex:1,minWidth:80,background:n.cor+"12",border:"1px solid "+n.cor+"30",borderRadius:11,padding:10,textAlign:"center"}}><div style={{fontSize:22}}>{n.icon}</div><div style={{fontWeight:700,color:n.cor,fontSize:12}}>{n.nome}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>{R(n.valor)}</div></div>)}</div>}</div>}
  <div className="card"><Hd>Ranking · {MESES[mes]}</Hd>{calcB.map((b,i)=><div key={b.id} style={{marginBottom:12,padding:"10px 12px",background:i===0?b.cor+"08":"#fafafa",borderRadius:11,border:"1px solid "+(i===0?b.cor+"30":"var(--bd-2)")}}><div style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}><span style={{fontSize:20,width:26,textAlign:"center"}}>{i===0?"🥇":i===1?"🥈":i===2?"🥉":i+1}</span><BAv b={getB(b.id)} size={32}/><div style={{flex:1}}><div style={{fontWeight:600}}>{b.nome.split(" ")[0]+(isBarb&&b.id===user.bId?" 👈":"")+(b.nvAt?" "+b.nvAt.icon:"")}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>🔥{b.streak}d · {b.ftot}pts</div></div><div style={{textAlign:"right"}}><div style={{fontSize:15,fontWeight:700,color:b.cor}}>{R(b.totCBon)}</div><DB v={b.crescB}/></div></div><PB val={b.totCBon} max={maxC} cor={b.cor} pct={false}/></div>)}</div>
  <div className="card"><Hd>🚀 Ranking por evolução (vs mês anterior)</Hd>{[...calcB].sort((a,b2)=>b2.crescB-a.crescB).map((b,i)=><div key={b.id} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8,padding:"7px 8px",background:i===0?"#dcfce7":"#fafafa",borderRadius:11}}><span style={{width:22,textAlign:"center",fontSize:15}}>{i===0?"🚀":i+1}</span><BAv b={getB(b.id)} size={28}/><span style={{flex:1,fontSize:13,fontWeight:600}}>{b.nome.split(" ")[0]+(isBarb&&b.id===user.bId?" 👈":"")}</span><DB v={b.crescB}/></div>)}</div>
</div>}

{/* ─── INTELIGÊNCIA ─── */}
{aba==="intel"&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="card"><Hd>Acumulado vs meta</Hd><ResponsiveContainer width="100%" height={150}><AreaChart data={gDia.map((d,i)=>({...d,acum:gDia.slice(0,i+1).reduce((a,x)=>a+x.tot,0),meta2:(meta/dim)*(i+1)}))} margin={{top:4,right:4,left:-20,bottom:0}}><CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/><XAxis dataKey="dia" tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} interval={3}/><YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>Math.round(v/1000)+"k"}/><Tooltip content={<CT/>} cursor={{fill:"#3b5bfd0d"}}/><defs><linearGradient id="gAcum" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3b5bfd" stopOpacity={0.28}/><stop offset="100%" stopColor="#3b5bfd" stopOpacity={0}/></linearGradient></defs><Area type="monotone" dataKey="acum" name="Realizado" stroke="#3b5bfd" fill="url(#gAcum)" strokeWidth={2.4} dot={false} activeDot={{r:4,strokeWidth:2,stroke:"#fff"}}/><Area type="monotone" dataKey="meta2" name="Meta" stroke="#dc2626" fill="none" strokeWidth={1.5} strokeDasharray="4 4"/></AreaChart></ResponsiveContainer></div>
  <div className="card"><Hd>📅 Filtrar período — Evolução por Barbeiro</Hd><div className="g2">
    <div><span className="lbl">De</span><div style={{display:"flex",gap:6}}><select className="inp" value={histDe.m} onChange={e=>setHistDe(h=>({...h,m:+e.target.value}))}>{MESES.map((mm,i)=><option key={i} value={i}>{mm}</option>)}</select><select className="inp" value={histDe.a} onChange={e=>setHistDe(h=>({...h,a:+e.target.value}))}>{[ano-2,ano-1,ano].map(a=><option key={a} value={a}>{a}</option>)}</select></div></div>
    <div><span className="lbl">Até</span><div style={{display:"flex",gap:6}}><select className="inp" value={histAte.m} onChange={e=>setHistAte(h=>({...h,m:+e.target.value}))}>{MESES.map((mm,i)=><option key={i} value={i}>{mm}</option>)}</select><select className="inp" value={histAte.a} onChange={e=>setHistAte(h=>({...h,a:+e.target.value}))}>{[ano-2,ano-1,ano].map(a=><option key={a} value={a}>{a}</option>)}</select></div></div>
  </div></div>
  <div className="card"><Hd>📊 Histórico — período selecionado (Total)</Hd><ResponsiveContainer width="100%" height={150}><BarChart data={histRange} margin={{top:8,right:4,left:-18,bottom:0}} barCategoryGap="30%"><CartesianGrid strokeDasharray="4 4" stroke="var(--bd)" vertical={false}/><XAxis dataKey="label" tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false}/><YAxis tick={{fill:"var(--ink-3)",fontSize:10.5}} tickLine={false} axisLine={false} tickFormatter={v=>v>0?Math.round(v/1000)+"k":""}/><Tooltip content={<CT/>} cursor={{fill:"#3b5bfd0d"}}/><Bar dataKey="total" name="Total" fill="#3b5bfd" radius={[6,6,0,0]} maxBarSize={46}/></BarChart></ResponsiveContainer></div>
  <div className="card"><Hd>Evolução por Barbeiro — início vs fim do período</Hd>{barbs.map(b=>{const atual=histRange[histRange.length-1]?.perBarber.find(x=>x.id===b.id)?.total||0;const antigo=histRange[0]?.perBarber.find(x=>x.id===b.id)?.total||0;const varPct=antigo>0?((atual-antigo)/antigo)*100:0;return <div key={b.id} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8,padding:"6px 8px",background:"var(--surface-2)",borderRadius:11}}><BAv b={b} size={26}/><span style={{flex:1,fontSize:13,fontWeight:600}}>{b.nome.split(" ")[0]}</span><span style={{fontSize:11,color:"var(--ink-3)"}}>{R(antigo)} → {R(atual)}</span><DB v={varPct}/></div>;})}</div>
</div>}

{/* ─── ESTOQUE ─── */}
{aba==="estoque"&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="g3"><KPI lbl="Produtos" val={prodLst.length} cor="#3b5bfd" glow/><KPI lbl="Sem estoque" val={prodLst.filter(p=>p.comissao>0&&(estoque[p.nome]||0)===0).length} cor="#dc2626"/><KPI lbl="Estoque baixo" val={prodLst.filter(p=>p.comissao>0&&(estoque[p.nome]||0)>0&&(estoque[p.nome]||0)<=2).length} cor="#d97706"/></div>
  {[{titulo:"Pomadas",f:p=>p.comissao>0&&p.nome.toLowerCase().includes("pomada")},{titulo:"Grooming",f:p=>p.comissao>0&&p.nome.toLowerCase().includes("grooming")},{titulo:"Cuidados & Cabelo",f:p=>p.comissao>0&&!p.nome.toLowerCase().includes("pomada")&&!p.nome.toLowerCase().includes("grooming")},{titulo:"Bebidas",f:p=>p.comissao===0}].map(({titulo,f})=>{const ps=prodLst.filter(f);if(!ps.length)return null;return <div key={titulo} className="card"><Hd>{titulo}</Hd>{ps.map((p,i)=><div key={i} className="row"><div style={{flex:2,fontSize:12}}>{p.nome}</div><span style={{fontSize:11,color:"var(--ink-3)"}}>{R(p.v)}</span><div style={{display:"flex",alignItems:"center",gap:8}}><button className="bg bsm" style={{padding:"3px 9px",fontWeight:700}} onClick={()=>setEstoque(e=>({...e,[p.nome]:Math.max(0,(e[p.nome]||0)-1)}))} disabled={(estoque[p.nome]||0)===0}>−</button><span style={{minWidth:28,textAlign:"center",fontWeight:700,color:(estoque[p.nome]||0)===0?"#dc2626":(estoque[p.nome]||0)<=2?"#d97706":"#059669",fontSize:14}}>{estoque[p.nome]||0}</span><button className="bg bsm" style={{padding:"3px 9px",fontWeight:700}} onClick={()=>setEstoque(e=>({...e,[p.nome]:(e[p.nome]||0)+1}))}>+</button></div></div>)}</div>;})}
</div>}

{/* ─── RECUPERAÇÃO DE CLIENTES ─── */}
{aba==="recup"&&isDono&&(()=>{
  const naoContatados=clientesInativos.filter(c=>!c.contatado).length;
  const contatados=clientesInativos.filter(c=>c.contatado).length;
  const filtrados=clientesInativos.filter(c=>!inatBusca||c.nome.toLowerCase().includes(inatBusca.toLowerCase()));
  const montarMsg=nome=>inatMsg.replace(/\{nome\}/g,nome.split(" ")[0]);
  const linkWa=c=>"https://wa.me/"+c.celular+"?text="+encodeURIComponent(montarMsg(c.nome));
  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div className="card" style={{borderLeft:"3px solid #3b5bfd"}}>
      <div style={{fontWeight:700,fontSize:15,marginBottom:4}}>🔁 Recuperação de clientes</div>
      <div style={{fontSize:12,color:"var(--ink-2)"}}>Importe o relatório "Dias Sem vir (Último Agendamento)" do AppBarber e mande a mensagem de retorno direto pelo seu WhatsApp — um clique por cliente, sem risco de banir o número (ainda não é automático).</div>
    </div>

    <div className="g3">
      <KPI lbl="Clientes inativos" val={clientesInativos.length} cor="#3b5bfd" glow/>
      <KPI lbl="Não contatados" val={naoContatados} cor="#dc2626"/>
      <KPI lbl="Já contatados" val={contatados} cor="#059669"/>
    </div>

    <div className="card">
      <Hd style={{marginBottom:2}}>Importar planilha</Hd>
      <div style={{fontSize:11.5,color:"var(--ink-3)",marginBottom:10}}>No AppBarber: Relatórios → Agendamentos → Clientes, tipo "Dias Sem vir (Último Agendamento)", 60 dias → Pesquisar → botão Excel.</div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
        <input type="file" accept=".xlsx,.xls" onChange={e=>setInatFile(e.target.files[0])}/>
        <button className="btn bsm" onClick={runInatImport} disabled={!inatFile||inatLoading}>{inatLoading?"Lendo...":"Ler planilha"}</button>
      </div>
      {inatLoading&&<div style={{marginTop:8}}><PB val={inatProgress} max={100} pct={false}/></div>}
      {inatErr&&<div style={{color:"#dc2626",fontSize:12,marginTop:8}}>{inatErr}</div>}
      {inatParsed&&<div style={{marginTop:10,padding:"10px 14px",background:"#f0fdf4",border:"1px solid #bbf7d0",borderRadius:11}}>
        <div style={{fontWeight:700,color:"#059669"}}>✅ {inatParsed.length} clientes com telefone válido</div>
        {inatParsed.semTel>0&&<div style={{fontSize:11,color:"var(--ink-3)",marginTop:2}}>{inatParsed.semTel} linha(s) sem telefone válido foram ignoradas.</div>}
        <button className="btn bsm" style={{marginTop:8}} onClick={aplicarInativos}>Aplicar</button>
      </div>}
    </div>

    {clientesInativos.length>0&&<div className="card">
      <Hd style={{marginBottom:2}}>Mensagem de retorno</Hd>
      <div style={{fontSize:11,color:"var(--ink-3)",marginBottom:8}}>Use {"{nome}"} pra personalizar com o primeiro nome do cliente.</div>
      <textarea className="inp" rows={3} value={inatMsg} onChange={e=>setInatMsg(e.target.value)} style={{resize:"vertical"}}/>
    </div>}

    {clientesInativos.length>0&&<div className="card">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:10}}>
        <Hd style={{marginBottom:0}}>Lista de clientes ({filtrados.length})</Hd>
        <input className="inp" style={{width:220}} placeholder="Buscar por nome..." value={inatBusca} onChange={e=>{setInatBusca(e.target.value);setInatLimite(60);}}/>
      </div>
      {filtrados.slice(0,inatLimite).map(c=><div key={c.id} className="row" style={{alignItems:"center",opacity:c.contatado?0.55:1}}>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontWeight:600,fontSize:13}}>{c.nome}</div>
          <div style={{fontSize:10.5,color:"var(--ink-3)"}}>{c.servico||"—"}{c.prof?" · "+c.prof:""} · {c.dias} dias sem vir</div>
        </div>
        <a href={linkWa(c)} target="_blank" rel="noopener noreferrer" className="btn bsm" style={{background:"#25D366",textDecoration:"none",flexShrink:0}} onClick={()=>setClientesInativos(cs=>cs.map(x=>x.id===c.id?{...x,contatado:true}:x))}>📱 WhatsApp</a>
        <button className="bg bsm" style={{marginLeft:6,flexShrink:0}} onClick={()=>setClientesInativos(cs=>cs.map(x=>x.id===c.id?{...x,contatado:!x.contatado}:x))}>{c.contatado?"Desmarcar":"✓ Contatado"}</button>
      </div>)}
      {filtrados.length>inatLimite&&<button className="bg bsm" style={{marginTop:10}} onClick={()=>setInatLimite(l=>l+60)}>Mostrar mais ({filtrados.length-inatLimite} restantes)</button>}
    </div>}
  </div>;
})()}

{/* ─── IMPORTAR EXCEL ─── */}
{aba==="pdf"&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="card" style={{borderLeft:"3px solid #3b5bfd"}}><div style={{fontWeight:700,fontSize:15,marginBottom:4}}>Importação AppBarber</div><div style={{fontSize:12,color:"var(--ink-2)"}}>Relatório "Ranking Profissional x Serviço" exportado em Excel (.xlsx)</div></div>
  {hasPdfMes()&&<div className="card" style={{borderLeft:"3px solid #dc2626",background:"#fef2f2"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}><div><div style={{fontWeight:700,color:"#dc2626",fontSize:13}}>🗑 Importação de {MESES[mes]} ativa</div></div><div style={{display:"flex",gap:8}}>{lastImportIds&&(lastImportIds.svcs.length||lastImportIds.avul.length||lastImportIds.extras.length||lastImportIds.prod.length)>0&&<button className="btn bsm" style={{background:"#d97706"}} onClick={excluirUltimoImport}>↩️ Excluir só o último</button>}<button className="btn bsm" style={{background:"#dc2626"}} onClick={limparTudoPdf}>Excluir tudo</button></div></div></div>}
  {importHistory.length>0&&<div className="card"><Hd>📋 Relatório das últimas importações</Hd>{importHistory.map(h=>{const totalH=h.fichas+h.avulsos+h.extras+h.produtos;return <div key={h.id} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8,padding:"9px 10px",background:"var(--surface-2)",borderRadius:11,flexWrap:"wrap"}}>
    <div style={{flex:1,minWidth:120}}><div style={{fontWeight:600,fontSize:13}}>{h.dt}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>{totalH} registro{totalH!==1?"s":""}</div></div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap",fontSize:11}}>
      {h.fichas>0&&<span style={{color:"#d97706",fontWeight:600}}>{h.fichas} fichas</span>}
      {h.avulsos>0&&<span style={{color:"#3b5bfd",fontWeight:600}}>{h.avulsos} avulsos</span>}
      {h.extras>0&&<span style={{color:"#0284c7",fontWeight:600}}>{h.extras} extras</span>}
      {h.produtos>0&&<span style={{color:"#059669",fontWeight:600}}>{h.produtos} produtos</span>}
    </div>
    <button className="bg bsm" onClick={()=>excluirImportHist(h.id)}>🗑 Excluir</button>
  </div>;})}</div>}
  <div className="card"><Hd>Selecionar arquivo</Hd>
    <div style={{border:"2px dashed #e0e0f0",borderRadius:11,padding:"22px",textAlign:"center",background:"#fafafe",cursor:"pointer",position:"relative"}} onDragOver={e=>{e.preventDefault();e.currentTarget.style.borderColor="#3b5bfd";}} onDragLeave={e=>{e.currentTarget.style.borderColor="#e0e0f0";}} onDrop={e=>{e.preventDefault();e.currentTarget.style.borderColor="#e0e0f0";const f=e.dataTransfer.files[0];if(f){setPdfFile(f);setPdfParsed(null);setPdfApplied(false);setPdfEdit(null);setPdfErr("");setPdfProgress(0);}}}>
      <input type="file" accept=".xlsx,.xls" style={{position:"absolute",inset:0,opacity:0,cursor:"pointer",width:"100%",height:"100%"}} onChange={e=>{const f=e.target.files[0];if(f){setPdfFile(f);setPdfParsed(null);setPdfApplied(false);setPdfEdit(null);setPdfErr("");setPdfProgress(0);}e.target.value="";}}/>
      {pdfFile?<div><div style={{fontSize:32}}>📊</div><div style={{fontWeight:600,color:"#059669",marginTop:4}}>{pdfFile.name}</div><div style={{fontSize:11,color:"var(--ink-3)"}}>{(pdfFile.size/1024).toFixed(0)} KB</div></div>:<div><div style={{fontSize:32}}>⬆️</div><div style={{fontWeight:600,color:"#3b5bfd",fontSize:14,marginTop:4}}>Excel (.xlsx) — clique ou arraste</div></div>}
    </div>
    {pdfLoading&&<div style={{marginTop:10}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}><span style={{fontSize:12,color:"#3b5bfd",fontWeight:600}}>{pdfProgress<40?"Lendo planilha...":pdfProgress<90?"Classificando registros...":"Finalizando..."}</span><span style={{fontSize:12,color:"#3b5bfd",fontWeight:700}}>{pdfProgress}%</span></div><div style={{background:"var(--bd)",borderRadius:4,height:8}}><div style={{height:8,borderRadius:4,background:"linear-gradient(90deg,#3b5bfd,#0284c7)",width:pdfProgress+"%",transition:"width .4s"}}/></div></div>}
    {pdfErr&&<div style={{marginTop:10,padding:"10px 14px",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:11,fontSize:13,color:"#dc2626"}}>{pdfErr}</div>}
    <div style={{marginTop:12,display:"flex",gap:8}}><button className="btn" disabled={!pdfFile||pdfLoading} onClick={runImport}>{pdfLoading?"Analisando...":"Analisar"}</button>{pdfFile&&!pdfLoading&&<button className="bg" onClick={()=>{setPdfFile(null);setPdfParsed(null);setPdfApplied(false);setPdfEdit(null);setPdfErr("");setPdfProgress(0);}}>Limpar</button>}</div>
  </div>
  {pdfParsed&&!pdfApplied&&<><div className="card" style={{border:"2px solid #bbf7d0",background:"#f0fdf4"}}><div style={{fontWeight:700,color:"#059669",marginBottom:10}}>✅ {pdfParsed.total} registros lidos</div><div className="g4">{[{l:"FICHAS",v:pdfParsed.fichas.length,c:"#d97706"},{l:"AVULSOS",v:pdfParsed.avulsos.length,c:"#3b5bfd"},{l:"EXTRAS",v:pdfParsed.extras.length,c:"#0284c7"},{l:"PRODUTOS",v:(pdfParsed.produtos||[]).length,c:"#059669"}].map((k,i)=><div key={i} style={{background:"var(--surface-2)",border:"1px solid var(--bd)",borderRadius:11,padding:"9px 12px",textAlign:"center"}}><div style={{fontSize:10,color:k.c,fontWeight:700,marginBottom:2}}>{k.l}</div><div style={{fontSize:22,fontWeight:800,color:k.c}}>{k.v}</div></div>)}</div></div>
  <div className="card">
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
      <Hd style={{marginBottom:0}}>🔧 Ajustar quantidades antes de aplicar</Hd>
      <button className="bg bsm" onClick={()=>setEditQtdOpen(o=>!o)}>{editQtdOpen?"Ocultar":"Editar"}</button>
    </div>
    {editQtdOpen&&<div>
      {["fichas","avulsos","extras","produtos"].map(cat=>(pdfEdit?.[cat]||[]).length>0&&<div key={cat} style={{marginBottom:10}}>
        <div style={{fontSize:11,fontWeight:700,color:"var(--ink-3)",textTransform:"uppercase",marginBottom:4}}>{cat}</div>
        {pdfEdit[cat].map((r,idx)=><div key={idx} className="row"><div style={{flex:1,fontSize:12}}>{r.svc||r.prod}{r.prof?" · "+r.prof:""}</div><div style={{display:"flex",alignItems:"center",gap:6}}><button className="bg bsm" onClick={()=>setPdfEdit(pe=>({...pe,[cat]:pe[cat].map((x,j)=>j===idx?{...x,qtdEdit:Math.max(1,(x.qtdEdit||1)-1)}:x)}))}>−</button><span style={{minWidth:20,textAlign:"center",fontWeight:700}}>{r.qtdEdit||1}</span><button className="bg bsm" onClick={()=>setPdfEdit(pe=>({...pe,[cat]:pe[cat].map((x,j)=>j===idx?{...x,qtdEdit:(x.qtdEdit||1)+1}:x)}))}>+</button></div></div>)}
      </div>)}
    </div>}
  </div>
  <div className="card" style={{border:"2px solid #3b5bfd",background:"#eef1ff"}}><div style={{fontWeight:700,color:"#3b5bfd",marginBottom:8}}>Aplicar ao mês de {MESES[mes]} {ano}</div><button className="btn" style={{padding:"10px 28px"}} onClick={applyPdf}>✅ Aplicar todos</button></div></>}
  {pdfApplied&&<div className="card" style={{border:"2px solid #bbf7d0",background:"#f0fdf4",textAlign:"center",padding:24}}><div style={{fontSize:40,marginBottom:8}}>🎉</div><div style={{fontWeight:800,fontSize:17,color:"#059669",marginBottom:4}}>Registros aplicados!</div><div style={{display:"flex",gap:10,justifyContent:"center",marginTop:10}}><button className="btn" onClick={()=>setAba("barb")}>Ver Barbeiro</button><button className="bg" onClick={()=>{setPdfFile(null);setPdfParsed(null);setPdfApplied(false);setPdfEdit(null);setPdfProgress(0);}}>Importar outro</button></div></div>}
</div>}

{/* ─── CONFIG ─── */}
{aba==="cfg"&&isDono&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
  <div className="card" style={{borderLeft:"3px solid #3b5bfd"}}><Hd>🏢 Empresa</Hd><div className="g2"><div><span className="lbl">CNPJ Barbearia</span><input className="inp" value={cnpj} onChange={e=>setCnpj(e.target.value)}/></div><div><span className="lbl">Meta mensal (geral)</span><div style={{display:"flex",gap:6}}><input className="inp" type="number" value={metaI} onChange={e=>setMetaI(e.target.value)}/><button className="btn bsm" onClick={()=>setMeta(parseFloat(metaI)||meta)}>OK</button></div></div></div>
    <div style={{marginTop:14}}>
      <span className="lbl">Metas por categoria (0 = sem meta cadastrada)</span>
      <div className="g4">
        {[["assin","Assinatura"],["avulso","Avulso"],["extras","Extras"],["prod","Produtos"]].map(([k,l])=>
          <div key={k}><span style={{fontSize:10.5,color:"var(--ink-3)",display:"block",marginBottom:4}}>{l}</span><input className="inp" type="number" style={{fontSize:12,padding:"6px 8px"}} value={metaCatI[k]} onChange={e=>setMetaCatI(m=>({...m,[k]:e.target.value}))}/></div>
        )}
      </div>
      <button className="btn bsm" style={{marginTop:10}} onClick={()=>setMetaCat({assin:parseFloat(metaCatI.assin)||0,avulso:parseFloat(metaCatI.avulso)||0,extras:parseFloat(metaCatI.extras)||0,prod:parseFloat(metaCatI.prod)||0})}>Salvar metas por categoria</button>
    </div>
  </div>
  <div className="card" style={{borderLeft:"3px solid #3b5bfd"}}>
    <Hd>🖼️ Logo da barbearia</Hd>
    <div style={{fontSize:12,color:"var(--ink-3)",marginBottom:14}}>Aparece no menu lateral do app. Use uma imagem quadrada ou horizontal, de preferência com fundo transparente.</div>
    <div style={{display:"flex",alignItems:"center",gap:20,flexWrap:"wrap"}}>
      <div style={{width:160,height:160,borderRadius:14,background:"#111",display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",flexShrink:0,border:"1px solid var(--bd)"}}>{orgLogoUrl?<img src={orgLogoUrl} alt="" style={{maxWidth:"85%",maxHeight:"85%"}}/>:<span style={{color:"#fff",fontSize:44,fontWeight:800}}>{orgNome?.charAt(0)}</span>}</div>
      <div style={{flex:1,minWidth:180}}>
        <label className="btn" style={{cursor:"pointer",display:"inline-block"}}>{logoUploading?"Enviando...":"⬆️ Enviar novo logo"}<input type="file" accept="image/*" style={{display:"none"}} onChange={uploadLogo} disabled={logoUploading}/></label>
        {logoErr&&<div style={{marginTop:8,fontSize:12,color:"#dc2626"}}>{logoErr}</div>}
        {!orgLogoUrl&&<div style={{marginTop:8,fontSize:11,color:"var(--ink-3)"}}>Sem logo ainda — mostrando a inicial do nome da barbearia.</div>}
      </div>
    </div>
  </div>
  <div className="card" style={{borderLeft:"3px solid #059669"}}><Hd>💰 Taxas</Hd><div className="g2"><div><span className="lbl">Barbeiro (%)</span><input type="number" className="inp" value={txB} onChange={e=>{const v=+e.target.value||0;setTxB(v);setTxBar(100-v);}}/></div><div><span className="lbl">Barbearia (%)</span><input type="number" className="inp" value={txBar} onChange={e=>{const v=+e.target.value||0;setTxBar(v);setTxB(100-v);}}/></div></div><div style={{marginTop:8,fontSize:12,color:txB+txBar===100?"#059669":"#dc2626",fontWeight:600}}>{txB+txBar===100?"✓ Total 100%":"⚠️ "+( txB+txBar)+"%"}</div></div>
  <div className="card" style={{borderLeft:"3px solid #0284c7"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}><Hd style={{marginBottom:0}}>💈 Barbeiros, metas e CNPJ</Hd>{editNm?<div style={{display:"flex",gap:8}}><button className="btn bsm" onClick={salvNomes}>Salvar</button><button className="bg bsm" onClick={()=>setEditNm(false)}>Cancelar</button></div>:<button className="bg" onClick={()=>{setNmsT(barbs.map(b=>b.nome));setMetT(barbs.map(b=>b.meta));setEditNm(true);}}>Editar</button>}</div>
    {barbs.length===0&&<div style={{color:"var(--ink-3)",fontSize:12,padding:"10px 0"}}>Nenhum barbeiro cadastrado ainda.</div>}
    {barbs.map((b,i)=><div key={b.id} style={{display:"flex",alignItems:"center",gap:8,marginBottom:10,flexWrap:"wrap",padding:"8px 0",borderBottom:"1px solid var(--bd-2)"}}><div style={{width:12,height:12,borderRadius:"50%",background:b.cor,flexShrink:0}}/><BAv b={b} size={24}/>{editNm?<><input className="inp" style={{flex:2,fontSize:12,padding:"5px 8px"}} value={nmsT[i]} onChange={e=>{const n=[...nmsT];n[i]=e.target.value;setNmsT(n);}}/><input className="inp" style={{flex:1,fontSize:12,padding:"5px 8px"}} type="number" value={metT[i]} onChange={e=>{const n=[...metT];n[i]=e.target.value;setMetT(n);}}/><input className="inp" style={{flex:2,fontSize:12,padding:"5px 8px"}} placeholder="CNPJ" value={b.cnpj||""} onChange={e=>setBarbs(bs=>bs.map((x,j)=>j===i?{...x,cnpj:e.target.value}:x))}/><input className="inp" style={{width:44,fontSize:16,padding:"4px 6px"}} type="color" value={b.cor} onChange={e=>setBarbs(bs=>bs.map((x,j)=>j===i?{...x,cor:e.target.value}:x))}/><button className="bdel" onClick={()=>removeBarbeiro(b.id,i)}>×</button></>:<><span style={{fontWeight:600,fontSize:13,flex:1}}>{b.nome}</span><span style={{fontSize:11,color:"var(--ink-3)"}}>Meta: {R(b.meta)}</span><span style={{fontSize:11,color:"#3b5bfd",fontFamily:"monospace"}}>{b.cnpj||"—"}</span></>}</div>)}
    {editNm&&<button className="bg bsm" style={{marginTop:4}} onClick={addBarbeiro}>+ Adicionar barbeiro</button>}
    <div style={{marginTop:8}}><span className="lbl">Histórico de metas (últimas alterações)</span>{metaHist.length===0?<div style={{color:"var(--ink-3)",fontSize:12}}>Nenhuma alteração registrada ainda.</div>:metaHist.slice(0,10).map(h=><div key={h.id} style={{display:"flex",justifyContent:"space-between",padding:"4px 6px",fontSize:12,color:"var(--ink-2)"}}><span>{(getB(h.bId)||{nome:"?"}).nome.split(" ")[0]}</span><span>{R(h.valor)}</span><span style={{color:"var(--ink-3)"}}>{new Date(h.dt+"T12:00:00").toLocaleDateString("pt-BR")}</span></div>)}</div>
  </div>
  <div className="card" style={{borderLeft:"3px solid #059669"}}><Hd>🎁 Metas de bonificação</Hd>{metasBon.map((m,i)=><div key={i} style={{display:"flex",gap:8,marginBottom:8,alignItems:"center",flexWrap:"wrap",padding:"8px 10px",background:"#fafafe",borderRadius:11}}><span style={{flex:2,fontSize:12,fontWeight:600}}>{m.nome}</span><div style={{flex:1,minWidth:60}}><span className="lbl">Meta</span><input type="number" className="inp" style={{fontSize:12,padding:"4px 7px"}} value={m.meta} onChange={e=>setMetasBon(l=>l.map((x,j)=>j===i?{...x,meta:+e.target.value||0}:x))}/></div><div style={{flex:1,minWidth:60}}><span className="lbl">Bônus R$</span><input type="number" className="inp" style={{fontSize:12,padding:"4px 7px"}} value={m.bon} onChange={e=>setMetasBon(l=>l.map((x,j)=>j===i?{...x,bon:+e.target.value||0}:x))}/></div><div style={{flex:1,minWidth:60}}><span className="lbl">R$/unit</span><input type="number" className="inp" style={{fontSize:12,padding:"4px 7px"}} value={m.vUnit||20} onChange={e=>setMetasBon(l=>l.map((x,j)=>j===i?{...x,vUnit:+e.target.value||0}:x))}/></div></div>)}</div>
  <div className="card" style={{borderLeft:"3px solid #059669"}}><Hd>🛍️ Produtos</Hd><div style={{maxHeight:300,overflowY:"auto"}}>{prodLst.map((p,i)=><div key={i} style={{display:"flex",gap:6,marginBottom:6,alignItems:"center",flexWrap:"wrap"}}><input className="inp" style={{flex:3,fontSize:11,padding:"4px 7px"}} value={p.nome} onChange={e=>setProdLst(l=>l.map((x,j)=>j===i?{...x,nome:e.target.value}:x))}/><input type="number" className="inp" style={{flex:1,fontSize:11,padding:"4px 7px"}} value={p.v} onChange={e=>setProdLst(l=>l.map((x,j)=>j===i?{...x,v:+e.target.value||0}:x))}/><span style={{fontSize:11,color:"var(--ink-3)"}}>Com%</span><input type="number" className="inp" style={{flex:1,fontSize:11,padding:"4px 7px"}} value={Math.round(p.comissao*100)} onChange={e=>setProdLst(l=>l.map((x,j)=>j===i?{...x,comissao:(+e.target.value||0)/100}:x))}/><button className="bdel" onClick={()=>setProdLst(l=>l.filter((_,j)=>j!==i))}>×</button></div>)}</div><button className="bg bsm" style={{marginTop:8}} onClick={()=>setProdLst(l=>[...l,{nome:"Novo Produto",v:0,comissao:0.20}])}>+ Adicionar produto</button></div>
  <div className="card" style={{borderLeft:"3px solid #6b7280"}}><Hd>🧾 Log de auditoria (últimas ações)</Hd><div style={{maxHeight:260,overflowY:"auto"}}>{auditLog.length===0?<div style={{color:"var(--ink-3)",fontSize:12}}>Nenhuma ação registrada ainda.</div>:auditLog.slice(0,50).map(a=><div key={a.id} className="row"><span style={{width:20}}>{a.icon}</span><span style={{flex:1,fontSize:12}}>{a.msg}</span><span style={{fontSize:11,color:"var(--ink-3)"}}>{a.dt}</span></div>)}</div></div>
  <div className="card" style={{borderLeft:"3px solid #059669",background:"#f0fdf4"}}><Hd style={{color:"#059669"}}>💾 Backup & Restaurar</Hd><div style={{fontSize:12,color:"var(--ink-2)",marginBottom:10}}>Salve um arquivo JSON com todos os dados. Se perder tudo, restaure aqui.</div><div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}><button className="btn" style={{background:"#059669"}} onClick={exportarBackup}>⬇️ Exportar Backup</button><label className="btn" style={{background:"#0284c7",cursor:"pointer"}}>⬆️ Restaurar Backup<input type="file" accept=".json" style={{display:"none"}} onChange={importarBackup}/></label></div></div>
  <div className="card" style={{borderLeft:"3px solid #dc2626",background:"#fef2f2"}}><Hd style={{color:"#dc2626"}}>⚠️ Zona de risco</Hd><div className="g3"><button className="btn bsm" style={{background:"#dc2626"}} onClick={()=>{if(window.confirm("Zerar TUDO?")){
    excluirRemoto("svcs",svcs.map(x=>x.id));excluirRemoto("avul",avul.map(x=>x.id));excluirRemoto("ext",ext.map(x=>x.id));excluirRemoto("extAv",extAv.map(x=>x.id));excluirRemoto("prod",prod.map(x=>x.id));excluirRemoto("pote",pote.map(x=>x.id));excluirRemoto("lote",lote.map(x=>x.id));excluirRemoto("assinV",assinV.map(x=>x.id));excluirRemoto("vales",vales.map(x=>x.id));
    setSvcs([]);setAvul([]);setExt([]);setExtAv([]);setProd([]);setPote([]);setLote([]);setAssinV([]);setVales([]);addNotif("🗑","Dados apagados!");
  }}}>🗑 Zerar tudo</button><button className="btn bsm" style={{background:"#dc2626"}} onClick={()=>{if(window.confirm("Zerar mês de "+MESES[mes]+"?")){
    excluirRemoto("svcs",svcs.filter(s=>noM(s.dt)).map(x=>x.id));excluirRemoto("avul",avul.filter(s=>noM(s.dt)).map(x=>x.id));excluirRemoto("ext",ext.filter(s=>noM(s.dt)).map(x=>x.id));excluirRemoto("extAv",extAv.filter(s=>noM(s.dt)).map(x=>x.id));excluirRemoto("prod",prod.filter(s=>noM(s.dt)).map(x=>x.id));excluirRemoto("pote",pote.filter(s=>noM(s.dt)).map(x=>x.id));excluirRemoto("lote",lote.filter(s=>noM(s.dt)).map(x=>x.id));excluirRemoto("assinV",assinV.filter(s=>noM(s.dt)).map(x=>x.id));excluirRemoto("vales",vales.filter(s=>noM(s.dt)).map(x=>x.id));
    setSvcs(v=>v.filter(s=>!noM(s.dt)));setAvul(v=>v.filter(s=>!noM(s.dt)));setExt(v=>v.filter(s=>!noM(s.dt)));setExtAv(v=>v.filter(s=>!noM(s.dt)));setProd(v=>v.filter(s=>!noM(s.dt)));setPote(v=>v.filter(s=>!noM(s.dt)));setLote(v=>v.filter(s=>!noM(s.dt)));setAssinV(v=>v.filter(s=>!noM(s.dt)));setVales(v=>v.filter(s=>!noM(s.dt)));addNotif("🗑","Mês apagado!");
  }}}>🗑 Zerar {MESES[mes]}</button><button className="btn bsm" style={{background:"#d97706"}} onClick={()=>{if(window.confirm("Resetar config?")){setNiveis(niveis);setMetasBon(metasBon);setTxB(45);setTxBar(55);addNotif("🔄","Config resetada!");}}}>🔄 Reset taxas</button></div></div>
</div>}

      </div>
    </div>
  </div>;
}
