import{e as o}from"./dom-DVBP1AyA.js";function u(m,i,s){const n="ares:medals:"+m,c=s.filter(e=>e[2]).map(e=>e[0]);let l=i,a=[],d=!1;try{const e=JSON.parse(localStorage.getItem(n)??"null");Number.isFinite(e==null?void 0:e.best)&&(l=Math.max(i,e.best)),a=s.map(r=>r[0]).filter(r=>{var t;return(t=e==null?void 0:e.awards)==null?void 0:t.includes(r)}),localStorage.setItem(n,JSON.stringify({best:l,awards:[...new Set([...a,...c])]})),d=!0}catch{}return`<section class="ares-medals">
    <h3>Replay goals · ${c.length}/${s.length} this run${d?" · Personal best "+l+"/100":""}</h3>
    <div>${s.map(([e,r,t])=>`<article class="${t?"won":""}">
      <svg viewBox="0 0 50 60" aria-hidden="true"><path d="M3 0H19L34 29H18Z M31 0H47L32 29H16Z" fill="#468ad4"/><circle cx="25" cy="35" r="21" fill="#102449" stroke="currentColor" stroke-width="3"/><path d="M25 19L30 29 41 31 33 39 35 50 25 44 15 50 17 39 9 31 20 29Z" fill="currentColor"/></svg>
      <div><b>${o(e)}</b><small>${t?a.includes(e)?"Earned again":"Earned":a.includes(e)?"Earned previously":"Challenge"}</small>
      <p>${o(r)}</p></div></article>`).join("")}</div></section>`}export{u as m};
