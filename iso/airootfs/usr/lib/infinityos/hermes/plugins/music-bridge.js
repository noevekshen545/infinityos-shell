// @name Music Bridge
// @desc Агент включает музыку в приложении: читает команды [music:...] из ответов агента и говорит с плеерами по протоколу media.playback/media.command
// @version 1.0.0
// @author Hermes Agent
(function(){
'use strict';
/* Участник протокола media_playback.js под владельцем 'agent'.
   Источники команд:
   1) маркеры в ответах агента: [music:play:<track_id>], [music:stop],
      [music:pause], [music:resume], [music:next], [music:prev],
      [music:seek:<sec>], [music:vol:<0-1>]
   2) чат-команда /music <действие> [запрос]
   3) media.command от мини-плеера/палитры (когда владелец — мы)
   Мы публикуем media.playback heartbeat, поэтому мини-плеер и /media
   зеркалят то, что играет агент. Если играет другой плеер — уважаем его
   (по свежему media.playback с чужим playing встаём в тень). */

var OWNER='agent',PKEY='media.playback',CKEY='media.command',
    VOLKEY='mediaVolume',FRESH=3000,TTL=5000,BEAT=1000,CAT_TTL=300000;

var audio=null,cur=null,cat=null,catAt=0,catPromise=null,
    processed={},processedN=0,lastLocal=0,stopped=true,dead=false;

function b64url(s){
  return btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function now(){return Date.now()}
function lsGet(k){try{return localStorage.getItem(k)}catch(e){return null}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function lsGetObj(k){try{var r=localStorage.getItem(k);return r?JSON.parse(r):null}catch(e){return null}}
function vol(){var v=parseFloat(lsGet(VOLKEY));return isFinite(v)?Math.max(0,Math.min(1,v)):1}

/* ---------- каталог ---------- */
function loadCat(force){
  if(!force&&cat&&now()-catAt<CAT_TTL)return Promise.resolve(cat);
  if(catPromise)return catPromise;
  catPromise=fetch('/api/media/music-index?limit=1000&offset=0')
    .then(function(r){return r.json()})
    .then(function(d){cat=(d&&d.tracks)||[];catAt=now();catPromise=null;return cat})
    .catch(function(e){catPromise=null;api.log('music-index load failed: '+e);return cat||[]});
  return catPromise;
}
function findTrack(idOrQuery){
  return loadCat().then(function(list){
    var i,t;
    for(i=0;i<list.length;i++)if(String(list[i].id)===String(idOrQuery))return list[i];
    var q=String(idOrQuery||'').toLowerCase();
    if(q)for(i=0;i<list.length;i++){
      t=list[i];
      if((String(t.artist)+' '+String(t.title)).toLowerCase().indexOf(q)>=0)return t;
    }
    return null;
  });
}

/* ---------- протокол ---------- */
function isOwner(){
  var st=lsGetObj(PKEY);
  return !!(st&&st.owner===OWNER&&(st.ts?now()-st.ts:FRESH)<FRESH);
}
function publish(playing){
  if(!cur)return;
  lsSet(PKEY,{owner:OWNER,ts:now(),playing:playing,
    track:{id:cur.id,artist:cur.artist,title:cur.title,album:cur.album,duration:cur.duration},
    position:audio&&isFinite(audio.currentTime)?audio.currentTime:0,
    duration:(audio&&isFinite(audio.duration))?audio.duration:(cur.duration||0),
    volume:audio?audio.volume:vol(),queue:[],queueIndex:-1});
}
function remoteLive(){
  var st=lsGetObj(PKEY);
  if(!st||st.owner===OWNER)return null;
  if(st.ts&&now()-st.ts>FRESH)return null;
  return st;
}
function ensureAudio(){
  if(audio)return audio;
  audio=new Audio();audio.preload='auto';
  audio.addEventListener('ended',function(){step(1)});
  audio.addEventListener('error',function(){
    if(!cur)return;
    api.toast('Не удалось загрузить: '+cur.title);
    stopped=true;publish(false);
  });
  return audio;
}

/* ---------- воспроизведение ---------- */
function playTrack(t){
  if(!t){api.toast('Трек не найден в медиатеке');return}
  var a=ensureAudio();lastLocal=now();
  cur=t;stopped=false;
  a.src='/api/media/stream/'+b64url(t.filepath);
  a.volume=vol();
  var p=a.play();
  if(p&&p.catch)p.catch(function(e){api.toast('Не удалось начать воспроизведение: '+e.message)});
  publish(true);
  api.toast('▶ '+(t.artist||'')+' — '+(t.title||''));
}
function step(dir){
  if(!cur){api.toast('Сейчас нечего переключать');return}
  loadCat(true).then(function(list){
    var i=-1;
    for(var k=0;k<list.length;k++)if(String(list[k].id)===String(cur.id)){i=k;break}
    if(i<0){playTrack(cur);return}
    var j=(i+dir+list.length)%list.length;
    playTrack(list[j]);
  });
}
function pause(){lastLocal=now();if(audio)audio.pause();stopped=true;publish(false)}
function resume(){
  if(!audio||!cur){api.toast('Нет текущего трека — включите что-нибудь: /music play <запрос>');return}
  lastLocal=now();stopped=false;
  var p=audio.play();if(p&&p.catch)p.catch(function(){});
  publish(true);
}

/* ---------- команды ---------- */
function doAction(act,arg){
  act=String(act||'').toLowerCase();
  if(act==='play'){
    if(!arg){if(cur){resume()}else{api.toast('Укажите трек: /music play <запрос>')}return}
    findTrack(arg).then(function(t){if(t)playTrack(t);else api.toast('Ничего не найдено по запросу: '+arg)});return}
  if(act==='stop'){pause();cur=null;return}
  if(act==='pause'){pause();return}
  if(act==='resume'||act==='unpause'||act==='toggle'){resume();return}
  if(act==='next'){step(1);return}
  if(act==='prev'){step(-1);return}
  if(act==='seek'){var s=parseFloat(arg);if(audio&&isFinite(s)){audio.currentTime=s;lastLocal=now();publish(true)}return}
  if(act==='vol'){var v=Math.max(0,Math.min(1,parseFloat(arg)));if(audio&&isFinite(v)){audio.volume=v;lastLocal=now();publish(!audio.paused)}return}
  api.toast('Неизвестное действие: '+act);
}
function handleCommand(cmd){
  if(!cmd||cmd.from===OWNER)return;
  if(cmd.ts&&now()-cmd.ts>TTL)return;
  if(!isOwner())return; // управляем только пока мы — текущий плеер
  if(cmd.action==='handoff'){publish(!audio.paused);return}
  doAction(cmd.action,cmd.index!=null?(''+cmd.index):cmd.value);
}

/* ---------- маркеры в ответах агента ---------- */
var MARK=/\[music:(play|stop|pause|resume|next|prev|seek|vol)(?::([^\]\s]*))?\]/g;
function scanChat(){
  if(dead)return;
  var msgs=document.querySelectorAll('.msg[data-id]');
  for(var i=0;i<msgs.length;i++){
    var mid=msgs[i].getAttribute('data-id'),txt=msgs[i].textContent,m;
    MARK.lastIndex=0;var k=0;
    while((m=MARK.exec(txt))){
      var key=mid+'#'+(k++);
      if(processed[key])continue;
      processed[key]=1;processedN++;
      doAction(m[1],m[2]||'');
    }
  }
  if(processedN>4000){processed={};processedN=0}
}
/* При загрузке плагина помечаем все старые сообщения, кроме последнего,
   как уже обработанные — история чата не запускает музыку заново. */
function initSnapshot(){
  if(dead)return;
  var msgs=document.querySelectorAll('.msg[data-id]');
  for(var i=0;i<msgs.length-1;i++){
    var mid=msgs[i].getAttribute('data-id'),txt=msgs[i].textContent,m;
    MARK.lastIndex=0;var k=0;
    while((m=MARK.exec(txt))){processed[mid+'#'+(k++)]=1;processedN++}
  }
}

/* ---------- чужой плеер: уступаем ---------- */
function onStorage(e){
  if(e.key===CKEY&&e.newValue){handleCommand(lsGetObj(CKEY));return}
  if(e.key===PKEY&&e.newValue){
    var st=lsGetObj(PKEY);
    if(st&&st.owner!==OWNER&&st.playing&&st.ts&&now()-st.ts<FRESH){
      if(audio&&!audio.paused&&now()-lastLocal>2000){audio.pause();stopped=true;api.log('уступаем плееру '+st.owner)}
    }
  }
}

/* ---------- запуск ---------- */
window.addEventListener('storage',onStorage);
var mo=null,scanTimer=0;try{
  mo=new MutationObserver(function(){
    if(scanTimer)return;
    scanTimer=setTimeout(function(){scanTimer=0;scanChat()},300);
  });
  mo.observe(document.body,{childList:true,subtree:true});
}catch(e){}

api.setInterval(function(){
  scanChat();
  if(audio&&!audio.paused)publish(true);
},BEAT);

api.registerCommand({name:'music',desc:'/music play|pause|resume|next|prev|stop|seek|vol [запрос|число]',run:function(arg){
  var parts=String(arg||'').trim().split(/\s+/),act=parts.shift();
  doAction(act,parts.join(' '));
}});
api.registerCommand({name:'музыка',desc:'то же по-русски: /музыка play <запрос>',run:function(arg){
  var parts=String(arg||'').trim().split(/\s+/),act=parts.shift();
  doAction(act,parts.join(' '));
}});

/* снимок истории: сейчас, и ещё раз после готовности страницы */
initSnapshot();
api.on('ready',initSnapshot);
if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',initSnapshot)}

api.on('dispose',function(){
  dead=true;
  if(scanTimer){try{clearTimeout(scanTimer)}catch(e){}scanTimer=0}
  window.removeEventListener('storage',onStorage);
  if(mo)try{mo.disconnect()}catch(e){}
  if(audio){try{audio.pause();audio.src=''}catch(e){}}
  audio=null;cur=null;
});

api.log('music-bridge: готов, владелец протокола "'+OWNER+'"');
})();
