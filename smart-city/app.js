/* Dortmund Air — live Open-Meteo / Copernicus CAMS modelled data.
   Every value shown comes from the API (or the archived GitHub snapshot); nothing is fabricated. */
"use strict";
const LAT=51.5136,LON=7.4653,ZONE="Europe/Berlin";
const AIR="https://air-quality-api.open-meteo.com/v1/air-quality";
const WEATHER="https://api.open-meteo.com/v1/forecast";
const BACKUP="https://raw.githubusercontent.com/vikas56655/dortmund-smart-city-predictor/main/data/latest.json";
const KEYS=["pm2_5","pm10","nitrogen_dioxide","ozone"];
const LABEL={pm2_5:"PM2.5",pm10:"PM10",nitrogen_dioxide:"NO₂",ozone:"O₃"};
// WHO Global Air Quality Guidelines (2021): 24-hour means for PM2.5, PM10, NO2; 8-hour mean for O3 (µg/m³).
const WHO={pm2_5:15,pm10:45,nitrogen_dioxide:25,ozone:100};
// European Environment Agency AQI bands.
const BANDS=[[20,"Good","#50F0E6"],[40,"Fair","#50CCAA"],[60,"Moderate","#F0E641"],[80,"Poor","#FF5050"],[100,"Very poor","#960032"],[Infinity,"Extremely poor","#7D2181"]];

let air=null,weather=null,plots={},map=null,key="pm2_5";
const $=id=>document.getElementById(id);
const n=v=>(v===null||v===undefined||v==="")?null:(Number.isFinite(Number(v))?Number(v):null);
const local=(iso,opts={})=>new Intl.DateTimeFormat("en-GB",{timeZone:ZONE,...opts}).format(new Date(iso.endsWith("Z")?iso:iso+"Z"));
const timeKey=iso=>iso.slice(0,16); // API with timezone=GMT returns UTC without "Z"
const css=name=>getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const col=k=>css("--"+k);
const alpha=(hex,a)=>hex+Math.round(a*255).toString(16).padStart(2,"0");
function mix(a,b,f){const p=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));const A=p(a),B=p(b);return "rgb("+A.map((v,i)=>Math.round(v+(B[i]-v)*f)).join(",")+")"}

function series(data,k){return data.hourly.time.map((t,i)=>({time:t+"Z",value:n(data.hourly[k]?.[i])})).filter(r=>r.value!==null)}
const past=p=>p.filter(x=>Date.parse(x.time)<=Date.now());
const future=p=>p.filter(x=>Date.parse(x.time)>Date.now());
const nice=iso=>local(iso,{weekday:"short",hour:"2-digit",minute:"2-digit"});
const dayLabel=iso=>local(iso,{weekday:"short",day:"numeric"});

function chart(name,id,config){if(!window.Chart)throw Error("Chart.js failed to load");if(plots[name])plots[name].destroy();plots[name]=new Chart($(id),config)}
function opts(extra={}){
  const grid=css("--grid"),muted=css("--muted");
  return {responsive:true,maintainAspectRatio:false,animation:{duration:500},interaction:{mode:"index",intersect:false},
    plugins:{legend:{display:false},tooltip:{backgroundColor:css("--tooltip"),titleColor:css("--tooltip-text"),bodyColor:css("--tooltip-text"),padding:10,cornerRadius:10,displayColors:false}},
    scales:{x:{ticks:{color:muted,maxTicksLimit:7,maxRotation:0,font:{size:11}},grid:{display:false},border:{display:false}},
            y:{ticks:{color:muted,font:{size:11},maxTicksLimit:5},grid:{color:grid},border:{display:false}}},...extra};
}

function band(a){return BANDS.find(b=>a<=b[0])}
function updateHero(){
  const cur=air.current||{},a=n(cur.european_aqi);
  $("aqi").textContent=a===null?"—":Math.round(a);
  if(a===null){$("aqi-text").textContent="Unavailable";return}
  const [,name,c]=band(a);
  $("aqi-text").textContent=name;$("aqi-dot").style.background=c;
  const m=$("aqi-marker");m.style.left=Math.min(a,120)/120*100+"%";m.style.opacity=1;
  $("updated").textContent=cur.time?local(cur.time+"Z",{weekday:"long",hour:"2-digit",minute:"2-digit"})+" in Dortmund":"Source time not provided";
}

function tiles(){
  const cur=air.current||{};
  for(const k of KEYS){
    const v=n(cur[k]);$("v-"+k).textContent=v===null?"—":v.toFixed(1);
    const p=past(series(air,k)),last=p.slice(-24);
    const t=$("t-"+k);t.className="tile__trend";t.textContent="";
    if(p.length>24&&v!==null){const prev=p[p.length-25].value;if(prev>0){const d=(v-prev)/prev*100;
      t.textContent=(d>=0?"↑ ":"↓ ")+Math.abs(d).toFixed(0)+"% vs 24h";t.classList.add(Math.abs(d)<5?"flat":d>0?"up":"down")}}
    chart("s-"+k,"s-"+k,{type:"line",data:{labels:last.map(x=>x.time),datasets:[{data:last.map(x=>x.value),borderColor:col(k),backgroundColor:alpha(col(k),.12),fill:true,tension:.35,pointRadius:0,borderWidth:2}]},
      options:{responsive:true,maintainAspectRatio:false,animation:false,events:[],plugins:{legend:{display:false},tooltip:{enabled:false}},scales:{x:{display:false},y:{display:false}}}});
  }
}

function historyChart(){
  const p=past(series(air,key)).slice(-168);
  chart("history","history-chart",{type:"line",data:{labels:p.map(x=>nice(x.time)),datasets:[{label:LABEL[key],data:p.map(x=>x.value),borderColor:col(key),backgroundColor:alpha(col(key),.10),fill:true,tension:.3,pointRadius:0,borderWidth:2}]},options:opts()});
}

function dailyChart(){
  const p=past(series(air,key)).slice(-168),days={};
  p.forEach(x=>{(days[dayLabel(x.time)]??=[]).push(x.value)});
  const labels=Object.keys(days),vals=labels.map(d=>days[d].reduce((a,b)=>a+b,0)/days[d].length);
  chart("daily","daily-chart",{type:"bar",data:{labels,datasets:[{label:LABEL[key],data:vals.map(v=>+v.toFixed(1)),backgroundColor:col(key),borderRadius:6,maxBarThickness:28}]},options:opts()});
}

function whoBars(){
  const cur=air.current||{};
  let html="";
  for(const k of KEYS){const v=n(cur[k]);const r=v===null?null:v/WHO[k];
    const w=r===null?0:Math.min(r,2)/2*100;
    html+='<div class="who__row"><b>'+LABEL[k]+'</b><div class="who__track"><div class="who__fill" style="width:'+w+'%;background:'+(r!==null&&r>1?"#ff3b30":col(k))+'"></div><i class="who__tick"></i></div><span class="who__pct">'+(r===null?"—":Math.round(r*100)+"%")+'</span></div>'}
  html+='<div class="who__axis"><span></span><span>Guideline</span><span></span></div>';
  $("who").innerHTML=html;
}

function heatmap(){
  const p=past(series(air,"pm2_5")).slice(-168);
  const dayOf=x=>local(x.time,{weekday:"short",day:"numeric"});
  const days=[...new Set(p.map(dayOf))].slice(-7),cells={};
  for(const x of p){const h=Number(local(x.time,{hour:"2-digit",hourCycle:"h23"}));(cells[dayOf(x)+"|"+h]??=[]).push(x.value)}
  const vals=Object.values(cells).flat(),min=Math.min(...vals),max=Math.max(...vals);
  const lo=css("--heat-lo"),hi=css("--heat-hi"),empty=css("--track");
  let html='<div class="heat-grid"><span></span>';
  for(let h=0;h<24;h++)html+='<div class="heat-hour">'+(h%6===0?String(h).padStart(2,"0"):"")+'</div>';
  for(const d of days){html+='<div class="heat-day">'+d+'</div>';
    for(let h=0;h<24;h++){const a=cells[d+"|"+h],v=a?a.reduce((x,y)=>x+y,0)/a.length:NaN;
      const f=Number.isFinite(v)?(v-min)/((max-min)||1):0;
      html+='<div class="heat-cell" style="background:'+(Number.isFinite(v)?mix(lo,hi,f):empty)+'" title="'+d+", "+String(h).padStart(2,"0")+':00 · '+(Number.isFinite(v)?v.toFixed(1)+" µg/m³":"no data")+'"></div>'}}
  $("heatmap").innerHTML=html+"</div>";
}

function forecastChart(){
  const p=series(air,key),before=past(p).slice(-24),after=future(p).slice(0,72),all=[...before,...after];
  const c=col(key);
  chart("forecast","forecast-chart",{type:"line",data:{labels:all.map(x=>nice(x.time)),datasets:[
    {label:"Recent",data:all.map((x,i)=>i<before.length?x.value:null),borderColor:c,borderWidth:2,pointRadius:0,tension:.3},
    {label:"Forecast",data:all.map((x,i)=>i>=before.length-1?x.value:null),borderColor:c,borderDash:[5,5],borderWidth:2,pointRadius:0,tension:.3,backgroundColor:alpha(c,.08),fill:true}]},options:opts()});
}

function weatherChart(){
  const box=$("weather-chart").parentElement;
  if(!weather?.hourly){box.innerHTML='<p class="loading">Weather data unavailable right now.</p>';return}
  const w=new Map(weather.hourly.time.map((t,i)=>[t,n(weather.hourly.temperature_2m[i])]));
  const pts=past(series(air,"pm2_5")).slice(-168).map(x=>({x:w.get(timeKey(x.time)),y:x.value})).filter(p=>p.x!==null&&p.x!==undefined);
  const muted=css("--muted");
  chart("weather","weather-chart",{type:"scatter",data:{datasets:[{data:pts,backgroundColor:alpha(col("pm2_5"),.45),pointRadius:3,pointHoverRadius:5}]},
    options:opts({interaction:{mode:"nearest",intersect:true},scales:{x:{type:"linear",title:{display:true,text:"Temperature °C",color:muted,font:{size:11}},ticks:{color:muted,font:{size:11}},grid:{display:false},border:{display:false}},y:{title:{display:true,text:"PM2.5 µg/m³",color:muted,font:{size:11}},ticks:{color:muted,font:{size:11},maxTicksLimit:5},grid:{color:css("--grid")},border:{display:false}}}})});
}

function addMap(){
  if(!window.L){$("map").innerHTML='<p class="loading" style="padding:24px">Map unavailable.</p>';return}
  if(map)return;
  map=L.map("map",{scrollWheelZoom:false,zoomControl:true}).setView([LAT,LON],11);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  L.circleMarker([LAT,LON],{radius:10,color:"#ffffff",weight:3,fillColor:css("--accent"),fillOpacity:1}).addTo(map).bindPopup("<b>Dortmund model grid point</b><br>51.5136° N, 7.4653° E<br>Not a monitoring station.");
}

function select(k){
  key=k;
  document.querySelectorAll("[data-key]").forEach(b=>{const on=b.dataset.key===k;b.classList.toggle("is-active",on);if(b.getAttribute("role")==="tab")b.setAttribute("aria-selected",on)});
  if(air){historyChart();dailyChart();forecastChart()}
}
function renderAll(){updateHero();tiles();whoBars();historyChart();dailyChart();heatmap();forecastChart();weatherChart()}

async function getJson(url){const r=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(16000)});if(!r.ok)throw Error("HTTP "+r.status);const d=await r.json();if(d.error)throw Error(d.reason||"Provider error");return d}
async function load(){
  $("status").textContent="Requesting the latest modelled CAMS data…";$("refresh").disabled=true;
  try{
    const q=new URLSearchParams({latitude:LAT,longitude:LON,timezone:"GMT",current:"pm2_5,pm10,nitrogen_dioxide,ozone,european_aqi",hourly:"pm2_5,pm10,nitrogen_dioxide,ozone,european_aqi",past_days:7,forecast_days:3,domains:"cams_europe"});
    let archived=null;
    try{air=await getJson(AIR+"?"+q)}catch(e){const s=await getJson(BACKUP+"?v="+Date.now());air={hourly:s.hourly,current:s.current};archived=s.retrieved_at}
    const wq=new URLSearchParams({latitude:LAT,longitude:LON,timezone:"GMT",hourly:"temperature_2m,relative_humidity_2m,wind_speed_10m",past_days:7,forecast_days:3});
    try{weather=await getJson(WEATHER+"?"+wq)}catch(e){weather=null}
    if(window.Chart){Chart.defaults.font.family=css("--font")}
    renderAll();addMap();
    $("status").textContent=archived?"Live data unavailable: showing the archived snapshot from "+archived+".":"Data from Open-Meteo / Copernicus CAMS. Refreshed "+new Date().toLocaleTimeString("en-GB",{timeZone:ZONE,hour:"2-digit",minute:"2-digit"})+" Dortmund time.";
  }catch(e){
    $("status").innerHTML='<span class="error">Data unavailable ('+String(e.message).replace(/[<>]/g,"")+'). Please try again later. No substitute values are shown.</span>';addMap();
  }finally{$("refresh").disabled=false}
}

document.querySelectorAll("[data-key]").forEach(b=>b.addEventListener("click",()=>select(b.dataset.key)));
$("refresh").addEventListener("click",load);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change",()=>{if(air)renderAll()});
load();
