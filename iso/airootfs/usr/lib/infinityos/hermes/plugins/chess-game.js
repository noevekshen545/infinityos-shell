// @name: Шахматы
// @desc: Мини-игра «шахматы»: /chess — доска в модалке, игра против компьютера или вдвоём, история ходов, подсказка, отмена хода
// @version: 1.1
// @author: hermes

(function(){
'use strict';

/* ============================================================
   ДОСКА: стандартный 0x88 (рабочие клетки 0x00..0x77, валидность
   через (sq&0x88)===0). Белые — положительные коды фигур.
   Визуальный индекс v: 0=a8 .. 63=h1.
   ============================================================ */
var EMPTY=0, PAWN=1, KNIGHT=2, BISHOP=3, ROOK=4, QUEEN=5, KING=6;
var WHITE=1, BLACK=-1;
var VAL=[0,100,320,330,500,900,20000];

// 0x88-поля стартовых ладей (снятие прав рокировки при взятии на их поле)
var WA1=0x70, WH1=0x77, A8=0x00, H8=0x07;

var OFF={
  2:[16+2,16-2,32+1,32-1,-16-2,-16+2,-32-1,-32+1],
  3:[17,15,-17,-15],
  4:[16,-16,1,-1],
  5:[17,15,-17,-15,16,-16,1,-1],
  6:[17,15,-17,-15,16,-16,1,-1]
};

function onb(sq){ return sq>=0 && sq<120 && (sq&0x88)===0; }
function idx88(v){ return ((v>>3)<<4) | (v&7); }            // визуальный 0..63 -> 0x88
function visualOf(sq){ return ((sq>>4)<<3) | (sq&7); }      // 0x88 -> визуальный
function sideOf(p){ return p>0?1:-1; }

var G='chess-game.v1.';
var st=null;
var mode='ai', diff='normal', flipped=false;
var ovEl=null, boardEl=null, histEl=null, statusEl=null, cells=[];
var sel=-1, legalNow=[], pendingTimer=null, lastMv=null;

function newState(human){
  var b=new Array(120).fill(EMPTY);
  var back=[ROOK,KNIGHT,BISHOP,QUEEN,KING,BISHOP,KNIGHT,ROOK];
  for(var f=0;f<8;f++){
    b[0x70+f]=back[f]; b[0x60+f]=PAWN;   // 1-я и 2-я горизонтали белых
    b[f]=-back[f];     b[0x10+f]=-PAWN;  // 8-я и 7-я горизонтали чёрных
  }
  return {b:b, side:WHITE, cast:15, ep:-1, hm:0, fm:1, human:human||WHITE,
          snaps:[], hist:[], over:false, result:'', rep:{}};
}

/* ---------- атаки ---------- */
function attacked(b, sq, by){
  var i, s, p;
  var pa = by===WHITE ? [17,15] : [-17,-15]; // пешка, атакующая sq, стоит на диагонали «позади» неё по ходу
  for(i=0;i<2;i++){ s=sq+pa[i]; if(onb(s)&&b[s]===by*PAWN) return true; }
  var ko=OFF[2];
  for(i=0;i<8;i++){ s=sq+ko[i]; if(onb(s)&&b[s]===by*KNIGHT) return true; }
  var go=OFF[6];
  for(i=0;i<8;i++){ s=sq+go[i]; if(onb(s)&&b[s]===by*KING) return true; }
  var dirs=[[17,3],[15,3],[-17,3],[-15,3],[16,4],[-16,4],[1,4],[-1,4]];
  for(var d=0;d<8;d++){
    s=sq; var step=dirs[d][0];
    while(true){
      s+=step; if(!onb(s)) break;
      p=b[s];
      if(p===0) continue;
      var want=Math.abs(p);
      if((want===dirs[d][1]||want===QUEEN) && sideOf(p)===by) return true;
      break;
    }
  }
  return false;
}
function kingSq(b, side){
  var k=side*KING;
  for(var i=0;i<120;i++) if(b[i]===k) return i;
  return -1;
}
function inCheck(b, side){ var k=kingSq(b,side); return k>=0 && attacked(b,k,-side); }

/* ---------- генерация псевдозаконных ходов ---------- */
function genMoves(s, side, capturesOnly){
  var b=s.b, ms=[];
  function add(mv){
    if(capturesOnly){
      var isCap = b[mv.to]!==EMPTY || (mv.flags&2);
      if(!(isCap || mv.promo)) return;
    }
    ms.push(mv);
  }
  var from, p, to, i, s2;
  for(from=0;from<120;from++){
    if((from&0x88)!==0) continue;
    p=b[from]; if(p===EMPTY || sideOf(p)!==side) continue;
    var abs=Math.abs(p);
    if(abs===PAWN){
      var fwd = side===WHITE ? -16 : 16;
      var startRow = side===WHITE ? 6 : 1;
      var promoRow = side===WHITE ? 0 : 7;
      to=from+fwd;
      if(onb(to) && b[to]===EMPTY){
        if((to>>4)===promoRow){
          add({from:from,to:to,promo:QUEEN,flags:0});
          if(!capturesOnly){ add({from:from,to:to,promo:ROOK,flags:0}); add({from:from,to:to,promo:BISHOP,flags:0}); add({from:from,to:to,promo:KNIGHT,flags:0}); }
        } else {
          add({from:from,to:to,promo:0,flags:0});
          if((from>>4)===startRow && b[from+2*fwd]===EMPTY)
            add({from:from,to:from+2*fwd,promo:0,flags:1});
        }
      }
      for(i=-1;i<=1;i+=2){
        to=from+fwd+i;
        if(!onb(to)) continue;
        if(b[to]!==EMPTY && sideOf(b[to])!==side){
          if((to>>4)===promoRow){
            add({from:from,to:to,promo:QUEEN,flags:0});
            if(!capturesOnly){ add({from:from,to:to,promo:ROOK,flags:0}); add({from:from,to:to,promo:BISHOP,flags:0}); add({from:from,to:to,promo:KNIGHT,flags:0}); }
          } else add({from:from,to:to,promo:0,flags:0});
        } else if(s.ep>=0 && to===s.ep){
          add({from:from,to:to,promo:0,flags:2});
        }
      }
      continue;
    }
    if(abs===KING){
      var go=OFF[6];
      for(i=0;i<8;i++){
        to=from+go[i]; if(!onb(to)) continue;
        if(b[to]===EMPTY || sideOf(b[to])!==side) add({from:from,to:to,promo:0,flags:0});
      }
      if(s.cast & (side===WHITE?3:12)){
        var rk = side===WHITE?ROOK:-ROOK;
        if((s.cast&1) && b[from+1]===EMPTY && b[from+2]===EMPTY && b[from+3]===rk &&
           !attacked(b,from,-side) && !attacked(b,from+1,-side) && !attacked(b,from+2,-side))
          add({from:from,to:from+2,promo:0,flags:4});
        if((s.cast&2) && b[from-1]===EMPTY && b[from-2]===EMPTY && b[from-3]===EMPTY && b[from-4]===rk &&
           !attacked(b,from,-side) && !attacked(b,from-1,-side) && !attacked(b,from-2,-side))
          add({from:from,to:from-2,promo:0,flags:8});
      }
      continue;
    }
    var offs=OFF[abs], slide=(abs!==KNIGHT);
    for(i=0;i<offs.length;i++){
      s2=from;
      while(true){
        s2+=offs[i]; if(!onb(s2)) break;
        if(b[s2]===EMPTY){ add({from:from,to:s2,promo:0,flags:0}); if(slide) continue; break; }
        if(sideOf(b[s2])!==side) add({from:from,to:s2,promo:0,flags:0});
        break;
      }
    }
  }
  return ms;
}
function legalMoves(s, side){
  var out=[], ms=genMoves(s, side, false), i;
  for(i=0;i<ms.length;i++){
    var undo=mkv(s, ms[i]);
    if(kingSq(s.b, side)>=0 && !inCheck(s.b, side)) out.push(ms[i]);
    unmkv(s, undo);
  }
  return out;
}

/* ---------- make / unmake (0x88) ---------- */
function mkv(s, mv){
  var b=s.b, p=b[mv.from], side=sideOf(p), abs=Math.abs(p);
  var capSq = (mv.flags&2) ? mv.to - (side===WHITE?-16:16) : mv.to;
  var undo={from:mv.from,to:mv.to,piece:p,cap:b[capSq],cast:s.cast,ep:s.ep,hm:s.hm,fm:s.fm,side:s.side,flags:mv.flags};
  b[mv.from]=EMPTY;
  b[capSq]=EMPTY;
  b[mv.to]= mv.promo ? side*mv.promo : p;
  if(mv.flags&4){ b[mv.to-1]=side*ROOK; b[mv.to+1]=EMPTY; }   // O-O: ладья h->f
  if(mv.flags&8){ b[mv.to+1]=side*ROOK; b[mv.to-2]=EMPTY; }   // O-O-O: ладья a->d
  if(abs===KING){ s.cast &= side===WHITE?~3:~12; }
  if(abs===ROOK && mv.from===WA1) s.cast&=~2;
  if(mv.from===WH1) s.cast&=~1;
  if(mv.from===A8) s.cast&=~8;
  if(mv.from===H8) s.cast&=~4;
  if(mv.to===WA1) s.cast&=~2;
  if(mv.to===WH1) s.cast&=~1;
  if(mv.to===A8) s.cast&=~8;
  if(mv.to===H8) s.cast&=~4;
  s.ep = (mv.flags&1) ? (mv.from + (side===WHITE?-16:16)) : -1;
  s.hm = (abs===PAWN || undo.cap!==EMPTY) ? 0 : s.hm+1;
  if(side===BLACK) s.fm++;
  s.side=-side;
  return undo;
}
function unmkv(s, u){
  var b=s.b, side=sideOf(u.piece);
  s.cast=u.cast; s.ep=u.ep; s.hm=u.hm; s.fm=u.fm; s.side=u.side;
  var capSq = (u.flags&2) ? u.to - (side===WHITE?-16:16) : u.to;
  b[u.from]=u.piece;
  b[u.to]=EMPTY;
  b[capSq]=u.cap;
  if(u.flags&4){ b[u.to-1]=EMPTY; b[u.to+1]=side*ROOK; }
  if(u.flags&8){ b[u.to+1]=EMPTY; b[u.to-2]=side*ROOK; }
}

/* ============================================================
   SAN
   ============================================================ */
function fileCh(f){ return 'abcdefgh'.charAt(f); }
function rankCh(sq){ return String(8-(sq>>4)); }
function sanOf(s, mv, allLegal){
  if(mv.flags&4) return withCheckSuffix(s, mv, 'O-O');
  if(mv.flags&8) return withCheckSuffix(s, mv, 'O-O-O');
  var b=s.b, p=Math.abs(b[mv.from]);
  var dest=fileCh(mv.to&7)+rankCh(mv.to);
  var isCap = b[mv.to]!==EMPTY || (mv.flags&2);
  var out, letters=['','','N','B','R','Q','K'];
  if(p===PAWN){
    out = isCap ? fileCh(mv.from&7)+'x'+dest : dest;
  } else {
    var sameF=0, sameR=0, i;
    for(i=0;i<allLegal.length;i++){
      var m=allLegal[i];
      if(m.to===mv.to && m.from!==mv.from && Math.abs(b[m.from])===p){
        if((m.from&7)===(mv.from&7)) sameF++;
        if((m.from>>4)===(mv.from>>4)) sameR++;
      }
    }
    var dis='';
    if(sameF && sameR) dis=fileCh(mv.from&7)+rankCh(mv.from);
    else if(sameF) dis=rankCh(mv.from);
    else if(sameR) dis=fileCh(mv.from&7);
    out = letters[p] + dis + (isCap?'x':'') + dest;
  }
  if(mv.promo) out += '=' + letters[mv.promo];
  return withCheckSuffix(s, mv, out);
}
function withCheckSuffix(s, mv, base){
  var u=mkv(s,mv);
  var chk=inCheck(s.b,s.side), mate=chk && legalMoves(s,s.side).length===0;
  unmkv(s,u);
  return base + (mate?'#':chk?'+':'');
}

/* ============================================================
   FEN
   ============================================================ */
var FENP={1:'P',2:'N',3:'B',4:'R',5:'Q',6:'K'};
function toFen(s){
  var out='', r, f, p, empty=0;
  for(r=0;r<8;r++){
    empty=0;
    for(f=0;f<8;f++){
      p=s.b[idx88(r*8+f)];
      if(p===EMPTY){ empty++; continue; }
      if(empty){ out+=empty; empty=0; }
      var g=FENP[Math.abs(p)];
      out += p>0 ? g : g.toLowerCase();
    }
    if(empty) out+=empty;
    if(r<7) out+='/';
  }
  var c=(s.cast&1?'K':'')+(s.cast&2?'Q':'')+(s.cast&4?'k':'')+(s.cast&8?'q':'');
  var ep = s.ep>=0 ? fileCh(s.ep&7)+rankCh(s.ep) : '-';
  return out+' '+(s.side===WHITE?'w':'b')+' '+(c||'-')+' '+ep+' '+s.hm+' '+s.fm;
}
function fromFen(fen){
  var parts=String(fen).trim().split(/\s+/);
  var rows=parts[0].split('/');
  if(rows.length!==8) return null;
  var map={p:PAWN,n:KNIGHT,b:BISHOP,r:ROOK,q:QUEEN,k:KING};
  var s=newState();
  s.b=new Array(120).fill(EMPTY);
  for(var r=0;r<8;r++){
    var f=0;
    for(var i=0;i<rows[r].length;i++){
      var ch=rows[r].charAt(i);
      if(ch>='1'&&ch<='8'){ f+=parseInt(ch,10); continue; }
      var code=map[ch.toLowerCase()]; if(!code||f>7) return null;
      s.b[idx88(r*8+f)] = (ch===ch.toUpperCase()&&ch!==ch.toLowerCase()) ? code : -code;
      f++;
    }
  }
  if(kingSq(s.b,WHITE)<0 || kingSq(s.b,BLACK)<0) return null;
  s.side = (parts[1]==='b') ? BLACK : WHITE;
  s.cast = 0;
  var cs=parts[2]||'-';
  if(cs.indexOf('K')>=0)s.cast|=1; if(cs.indexOf('Q')>=0)s.cast|=2;
  if(cs.indexOf('k')>=0)s.cast|=4; if(cs.indexOf('q')>=0)s.cast|=8;
  s.ep = (parts[3] && parts[3]!=='-' && /^[a-h][1-8]$/.test(parts[3]))
    ? idx88((8-parseInt(parts[3].charAt(1),10))*8 + 'abcdefgh'.indexOf(parts[3].charAt(0))) : -1;
  s.hm = parseInt(parts[4],10)||0;
  s.fm = parseInt(parts[5],10)||1;
  return s;
}
function posKey(s){ return toFen(s).split(' ').slice(0,4).join(' '); }

/* ============================================================
   ОЦЕНКА (PST; верхний ряд таблиц ориентирован к рангу 8)
   ============================================================ */
var PST={};
PST[PAWN]=[0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10,
  5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5,
  5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0];
PST[KNIGHT]=[-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30,
  -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30,
  -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50];
PST[BISHOP]=[-20,-10,-10,-10,-10,-10,-10,-20, -10,5,0,0,0,0,5,-10, -10,10,10,10,10,10,10,-10,
  -10,5,10,10,10,10,5,-10, -10,10,10,10,10,10,10,-10, -10,10,10,10,10,10,10,-10,
  -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20];
PST[ROOK]=[0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5,
  -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0];
PST[QUEEN]=[-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10,
  -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10,
  -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20];
PST['6m']=[-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-30,-30,-20,-20,-10,
  1,10,-20,-20,-20,-20,10,1, 20,30,10,0,0,10,30,20];
PST['6e']=[-20,-30,-30,-40,-40,-30,-30,-20, -30,-30,-40,-40,-40,-40,-30,-30, -30,-40,-50,-50,-50,-50,-40,-30,
  -30,-40,-50,-50,-50,-50,-40,-30, -40,-40,-50,-50,-50,-50,-40,-40, -40,-40,-50,-50,-50,-50,-40,-40,
  -40,-40,-50,-50,-50,-50,-40,-40, -40,-40,-50,-50,-50,-50,-40,-40];

function endgameish(b){
  var n=0;
  for(var i=0;i<120;i++){ var p=Math.abs(b[i]); if(p>0&&p<KING) n+=VAL[p]; }
  return n < 2000;
}
function pstIdx(v, white){
  var r=v>>3, f=v&7;
  return white ? (r*8+f) : ((7-r)*8+f); // верх таблицы = ранг 8 для белых
}
function evaluate(s){
  var b=s.b, sc=0, i, p;
  var eg=endgameish(b);
  for(i=0;i<120;i++){
    if((i&0x88)!==0) continue;
    p=b[i]; if(p===EMPTY) continue;
    var abs=Math.abs(p), w=p>0;
    var arr = abs===KING ? (eg?PST['6e']:PST['6m']) : PST[abs];
    var bonus = arr[pstIdx(visualOf(i), w)];
    sc += w ? (VAL[abs]+bonus) : -(VAL[abs]+bonus);
  }
  return s.side===WHITE ? sc : -sc;
}

/* ============================================================
   ПОИСК: negamax + альфа-бета + quiescence + history heuristic
   ============================================================ */
var HV=new Array(120*120).fill(0);
var NODES=0, NODE_CAP=0, STOP=false, QD=5;
function orderMoves(ms, b){
  var i;
  for(i=0;i<ms.length;i++){
    var m=ms[i], sc=0;
    if(b[m.to]!==EMPTY) sc += 10*VAL[Math.abs(b[m.to])] - VAL[Math.abs(b[m.from])];
    if(m.flags&2) sc += 10*VAL[PAWN];
    if(m.promo) sc += VAL[m.promo]-VAL[PAWN];
    if(m.flags&4 || m.flags&8) sc += 60;
    sc += HV[m.from*120+m.to]/1000;
    m._s=sc;
  }
  ms.sort(function(a,c){ return c._s-a._s; });
}
function quiesce(s, alpha, beta, depth){
  if(STOP) return alpha;
  if(++NODES>NODE_CAP){ STOP=true; return alpha; }
  var stand=evaluate(s);
  if(stand>=beta) return beta;
  if(stand>alpha) alpha=stand;
  if(depth<=0) return alpha;
  var ms=genMoves(s, s.side, true);
  orderMoves(ms, s.b);
  for(var i=0;i<ms.length;i++){
    var u=mkv(s,ms[i]);
    var v;
    if(kingSq(s.b, s.side)<0) v = 20000; // корень-потомок потерял короля: взятие для нас выгодно
    else v = -quiesce(s, -beta, -alpha, depth-1);
    unmkv(s,u);
    if(STOP) return alpha;
    if(v>=beta) return beta;
    if(v>alpha) alpha=v;
  }
  return alpha;
}
function search(s, depth, alpha, beta, ply){
  if(STOP) return alpha;
  if(++NODES>NODE_CAP){ STOP=true; return alpha; }
  if(s.hm>=100) return 0;
  var checking=inCheck(s.b, s.side);
  if(depth<=0) return quiesce(s, alpha, beta, QD);
  var ms=legalMoves(s, s.side);
  if(!ms.length) return checking ? -20000+ply : 0;
  orderMoves(ms, s.b);
  var best=-99999;
  for(var i=0;i<ms.length;i++){
    var m=ms[i], u=mkv(s,m);
    var v=-search(s, depth-1, -beta, -alpha, ply+1);
    unmkv(s,u);
    if(STOP) return best>-99999?best:alpha;
    if(v>best){
      best=v;
      if(v>alpha){
        alpha=v;
        HV[m.from*120+m.to] += depth*depth;
      }
      if(alpha>=beta) return beta;
    }
  }
  return best;
}
function depthFor(){ return diff==='easy'?1:(diff==='hard'?3:2); }
function qFor(){ return diff==='easy'?0:4; }
function pickMove(s, depth, cap){
  NODES=0; NODE_CAP=cap||(diff==='hard'?120000:150000); STOP=false; QD=qFor();
  var ms=legalMoves(s, s.side);
  if(!ms.length) return null;
  orderMoves(ms, s.b);
  var bestScore=-99999, bestMs=[], i;
  for(i=0;i<ms.length;i++){
    var m=ms[i], u=mkv(s,m);
    var v=-search(s, depth-1, -99999, 99999, 1);
    unmkv(s,u);
    if(v>bestScore){ bestScore=v; bestMs=[m]; }
    else if(v===bestScore) bestMs.push(m);
    if(STOP) break;
  }
  if(!bestMs.length) bestMs=[ms[0]];
  return bestMs[Math.floor(Math.random()*bestMs.length)];
}

/* ============================================================
   ХОД, КОНЕЦ ПАРТИИ, ИСТОРИЯ
   ============================================================ */
function pushSnap(){ st.snaps.push({fen:toFen(st), last:lastMv}); }
function applyMove(mv){
  var all=legalMoves(st, st.side);
  var san=sanOf(st, mv, all);
  pushSnap();
  mkv(st, mv);
  var k=posKey(st); st.rep[k]=(st.rep[k]||0)+1;
  lastMv={from:mv.from,to:mv.to};
  st.hist.push(san);
  sel=-1; legalNow=[];
  renderBoard(); renderHist();
  checkEndAndContinue();
  saveGame();
}
function checkEndAndContinue(){
  var moves=legalMoves(st, st.side);
  var chk=inCheck(st.b, st.side);
  if(!moves.length){
    st.over=true;
    if(chk){ st.result = st.side===WHITE ? '0-1' : '1-0';
      setStatus('Мат — проиграли '+(st.side===WHITE?'белые':'чёрные')); }
    else { st.result='1/2-1/2'; setStatus('Пат — ничья'); }
    renderBoard(); return;
  }
  if(st.hm>=100){ st.over=true; st.result='1/2-1/2'; setStatus('Ничья по правилу 50 ходов'); renderBoard(); return; }
  if((st.rep[posKey(st)]||0)>=3){ st.over=true; st.result='1/2-1/2'; setStatus('Ничья — троекратное повторение'); renderBoard(); return; }
  if(insufficient(st.b)){ st.over=true; st.result='1/2-1/2'; setStatus('Ничья — недостаточно материала'); renderBoard(); return; }
  setStatus((chk?'Шах! ':'')+'Ход: '+(st.side===WHITE?'белые':'чёрные')+' · ход '+st.fm);
  maybeAiMove();
}
function insufficient(b){
  var w=[], bl=[], i, p;
  for(i=0;i<120;i++){
    if((i&0x88)!==0) continue;
    p=b[i]; if(p===0) continue;
    (p>0?w:bl).push(Math.abs(p));
  }
  function others(a){ return a.filter(function(x){ return x!==KING; }); }
  var wo=others(w), bo=others(bl);
  if(!wo.length && !bo.length) return true;
  if(!wo.length && bo.length===1 && (bo[0]===KNIGHT||bo[0]===BISHOP)) return true;
  if(!bo.length && wo.length===1 && (wo[0]===KNIGHT||wo[0]===BISHOP)) return true;
  return false;
}
function isAiTurn(){ return mode==='ai' && !!st && !st.over && st.side!==st.human; }
function maybeAiMove(){
  if(!isAiTurn()) return;
  if(pendingTimer!==null){ clearTimeout(pendingTimer); pendingTimer=null; }
  setStatus('Компьютер думает…');
  pendingTimer=api.setTimeout(function(){
    pendingTimer=null;
    if(!isAiTurn()) return;
    var mv=pickMove(st, depthFor());
    if(mv) applyMove(mv);
  }, 260);
}
function cancelAi(){ if(pendingTimer!==null){ clearTimeout(pendingTimer); pendingTimer=null; } }
function undoMove(){
  if(!st || !st.snaps.length){ toastMsg('Отменять нечего'); return; }
  cancelAi();
  var guard=0;
  do {
    var snap=st.snaps.pop();
    var k=posKey(st); if(st.rep[k]) st.rep[k]--;
    st.hist.pop();
    var ns=fromFen(snap.fen);
    if(!ns) break;
    ns.rep=st.rep; ns.snaps=st.snaps; ns.human=st.human;
    st=ns; lastMv=snap.last||null;
    guard++;
  } while(mode==='ai' && st.side!==st.human && st.snaps.length && guard<3);
  st.over=false; st.result='';
  sel=-1; legalNow=[];
  renderBoard(); renderHist();
  setStatus('Ход: '+(st.side===WHITE?'белые':'чёрные')+' · ход '+st.fm);
  saveGame();
  toastMsg('Ход отменён');
}
function resign(){
  if(!st || st.over){ toastMsg('Партия уже завершена'); return; }
  cancelAi();
  st.over=true;
  st.result = st.side===WHITE ? '0-1' : '1-0';
  setStatus((st.side===WHITE?'Белые':'Чёрные')+' сдались');
  renderBoard(); saveGame();
}
function hintMove(){
  if(!st || st.over){ toastMsg('Партия завершена'); return; }
  if(isAiTurn()){ toastMsg('Сейчас ход компьютера'); return; }
  var mv=pickMove(st, 2, 200000);
  if(!mv){ toastMsg('Ходов нет'); return; }
  var all=legalMoves(st, st.side);
  toastMsg('Подсказка: '+sanOf(st, mv, all));
  sel=mv.from;
  legalNow=all.filter(function(m){ return m.from===mv.from; });
  renderBoard();
}
function toastMsg(m){ try{ api.toast(m); }catch(e){ api.log(m); } }

/* ============================================================
   UI
   ============================================================ */
var STYLE_ID='chess-game-style';
function ensureStyle(){
  if(document.getElementById(STYLE_ID)) return;
  var css =
  '.cg-overlay{z-index:300}'+
  '.cg-box{width:min(860px,94vw);max-height:92vh}'+
  '.cg-main{display:flex;gap:14px;padding:14px;flex-wrap:wrap}'+
  '.cg-board{display:grid;grid-template-columns:repeat(8,var(--cg-sq));grid-template-rows:repeat(8,var(--cg-sq));border-radius:10px;overflow:hidden;border:1px solid var(--border-2,var(--border));flex:none;--cg-sq:clamp(34px,calc(80vh/8),54px)}'+
  '.cg-sq{position:relative;display:grid;place-items:center;cursor:pointer;font-size:calc(var(--cg-sq)*.74);line-height:1;user-select:none}'+
  '.cg-sq.lt{background:#e9edf2}.cg-sq.dk{background:#93a0b0}'+
  '[data-theme="dark"] .cg-sq.lt{background:#39424f}[data-theme="dark"] .cg-sq.dk{background:#232a35}'+
  '.cg-sq .pc{position:relative;z-index:2;pointer-events:none}'+
  '.cg-sq .pc.w{color:#fbfdff;text-shadow:0 1px 2px rgba(16,24,40,.7),0 0 1px rgba(16,24,40,.95)}'+
  '.cg-sq .pc.b{color:#161d27;text-shadow:0 0 1px rgba(255,255,255,.25)}'+
  '[data-theme="dark"] .cg-sq .pc.w{color:#f4f6f9;text-shadow:0 1px 3px rgba(0,0,0,.9)}'+
  '[data-theme="dark"] .cg-sq .pc.b{color:#0b0f14;text-shadow:0 0 3px rgba(255,255,255,.35)}'+
  '.cg-sq .mk{position:absolute;width:26%;height:26%;border-radius:50%;background:rgba(15,23,42,.32);z-index:1}'+
  '.cg-sq .cap{position:absolute;inset:5%;border:3px solid rgba(205,60,60,.6);border-radius:50%;z-index:1}'+
  '.cg-sq.hl::before{content:"";position:absolute;inset:0;background:rgba(79,70,229,.35);z-index:0}'+
  '.cg-sq.last::before{content:"";position:absolute;inset:0;background:rgba(34,154,90,.30);z-index:0}'+
  '.cg-sq.chk::after{content:"";position:absolute;inset:8%;border-radius:50%;box-shadow:0 0 0 3px var(--err,#d33),inset 0 0 16px var(--err,#d33);z-index:0}'+
  '.cg-side{flex:1;min-width:190px;display:flex;flex-direction:column;gap:8px}'+
  '.cg-status{font-size:12.5px;font-weight:600;color:var(--text-2);padding:8px 10px;border-radius:9px;background:var(--surface-2);border:1px solid var(--border)}'+
  '.cg-hist{flex:1;min-height:90px;max-height:46vh;overflow-y:auto;font-size:12px;background:var(--surface-2);border:1px solid var(--border);border-radius:9px;padding:6px 8px;font-variant-numeric:tabular-nums}'+
  '.cg-hist .hrow{display:grid;grid-template-columns:30px 1fr 1fr;gap:6px;padding:2px}'+
  '.cg-hist .hrow span{color:var(--text-3)}'+
  '.cg-opts{display:flex;flex-wrap:wrap;gap:6px;align-items:center}'+
  '.cg-opts select{width:auto;padding:5px 24px 5px 8px;font-size:11.5px}'+
  '@media (max-width:640px){.cg-board{--cg-sq:min(11vw,52px)}}';
  var el=document.createElement('style');
  el.id=STYLE_ID; el.textContent=css;
  document.head.appendChild(el);
}
function glyphFor(code){
  if(code===EMPTY) return '';
  var set = code>0
    ? {1:'♙',2:'♘',3:'♗',4:'♖',5:'♕',6:'♔'}
    : {1:'♟',2:'♞',3:'♝',4:'♜',5:'♛',6:'♚'};
  return set[Math.abs(code)]||'';
}
function buildModal(){
  if(ovEl) return;
  ensureStyle();
  ovEl=document.createElement('div');
  ovEl.className='overlay cg-overlay';
  ovEl.innerHTML =
    '<div class="modal cg-box">'+
      '<div class="m-head">'+
        '<div class="m-title"><i class="fa-solid fa-chess-knight"></i>Шахматы</div>'+
        '<div class="spacer"></div>'+
        '<button class="icon-btn" id="cgFlip" title="Перевернуть доску"><i class="fa-solid fa-arrows-up-down"></i></button>'+
        '<button class="icon-btn" id="cgClose" title="Закрыть"><i class="fa-solid fa-xmark"></i></button>'+
      '</div>'+
      '<div class="m-body" style="display:block"><div class="cg-main">'+
        '<div class="cg-board" id="cgBoard"></div>'+
        '<div class="cg-side">'+
          '<div class="cg-status" id="cgStatus">—</div>'+
          '<div class="cg-opts">'+
            '<select id="cgMode" class="field"><option value="ai">против компьютера</option><option value="2p">вдвоём</option></select>'+
            '<select id="cgDiff" class="field"><option value="easy">лёгкий</option><option value="normal">средний</option><option value="hard">сложный</option></select>'+
            '<button class="btn sm" id="cgHint"><i class="fa-solid fa-lightbulb"></i>Подсказка</button>'+
            '<button class="btn sm" id="cgUndo"><i class="fa-solid fa-rotate-left"></i>Отменить</button>'+
            '<button class="btn sm danger" id="cgResign"><i class="fa-solid fa-flag"></i>Сдаться</button>'+
            '<button class="btn sm primary" id="cgNew"><i class="fa-solid fa-rotate-right"></i>Новая</button>'+
          '</div>'+
          '<div class="cg-hist" id="cgHist"></div>'+
        '</div>'+
      '</div></div>'+
    '</div>';
  document.body.appendChild(ovEl);
  boardEl=document.getElementById('cgBoard');
  histEl=document.getElementById('cgHist');
  statusEl=document.getElementById('cgStatus');
  cells=[];
  for(var i=0;i<64;i++){
    var d=document.createElement('div');
    d.dataset.sq=i;
    d.innerHTML='<span class="pc"></span>';
    boardEl.appendChild(d);
    cells.push(d);
  }
  boardEl.addEventListener('click',function(e){
    var cell=e.target.closest('.cg-sq'); if(!cell) return;
    onSquareClick(parseInt(cell.dataset.sq,10));
  });
  ovEl.addEventListener('click',function(e){ if(e.target===ovEl) closeModal(); });
  document.getElementById('cgClose').onclick=closeModal;
  document.getElementById('cgFlip').onclick=function(){ flipped=!flipped; saveGame(); renderBoard(); };
  document.getElementById('cgNew').onclick=function(){ newGame(st?st.human:WHITE); };
  document.getElementById('cgUndo').onclick=function(){ undoMove(); };
  document.getElementById('cgResign').onclick=function(){ resign(); };
  document.getElementById('cgHint').onclick=function(){ hintMove(); };
  var modeSel=document.getElementById('cgMode'), diffSel=document.getElementById('cgDiff');
  modeSel.onchange=function(){
    mode=modeSel.value;
    if(mode==='ai'){ if(isAiTurn()) maybeAiMove(); }
    else cancelAi();
    saveGame();
  };
  diffSel.onchange=function(){ diff=diffSel.value; saveGame(); };
}
function vis(sq){ var u=visualOf(sq); return flipped ? 63-u : u; }
function openModal(){
  buildModal();
  document.getElementById('cgMode').value=mode;
  document.getElementById('cgDiff').value=diff;
  renderBoard(); renderHist(); refreshStatus();
  ovEl.classList.add('open');
  maybeAiMove();
}
function closeModal(){ if(ovEl) ovEl.classList.remove('open'); }
function isOpen(){ return !!(ovEl && ovEl.classList.contains('open')); }

function renderBoard(){
  if(!boardEl || !st || !cells.length) return;
  var chkSide = inCheck(st.b, st.side) ? st.side : 0;
  var ksq = chkSide ? kingSq(st.b, chkSide) : -1;
  var dots={}, caps={};
  for(var q=0;q<legalNow.length;q++){
    var tv=vis(legalNow[q].to);
    if(st.b[legalNow[q].to]!==EMPTY || (legalNow[q].flags&2)) caps[tv]=1; else dots[tv]=1;
  }
  var lastFrom = lastMv?vis(lastMv.from):-1, lastTo = lastMv?vis(lastMv.to):-1;
  var selV = sel>=0?vis(sel):-1;
  for(var v=0;v<64;v++){
    var cell=cells[v];
    var dv = flipped ? 63-v : v;         // визуальное поле доски под этой клеткой
    var code=st.b[idx88(dv)];
    var pc=cell.firstChild;
    pc.textContent=glyphFor(code);
    pc.className='pc'+(code===EMPTY?'':(code>0?' w':' b'));
    cell.className='cg-sq '+(((v&7)+(v>>3))%2===0?'lt':'dk');
    if(v===lastFrom||v===lastTo) cell.className+=' last';
    if(v===selV) cell.className+=' hl';
    if(ksq>=0 && v===vis(ksq)) cell.className+=' chk';
    var mark = caps[v] ? 'cap' : (dots[v] ? 'mk' : null);
    var old=cell.querySelector('.mk,.cap'); if(old) old.remove();
    if(mark){ var m=document.createElement('div'); m.className=mark; cell.appendChild(m); }
  }
}
function onSquareClick(v){
  if(!st) loadAll();
  if(st.over){ toastMsg('Партия завершена — «Новая» для новой игры'); return; }
  var dv = flipped ? 63-v : v;
  var sq=idx88(dv);
  var code=st.b[sq];
  if(sel>=0){
    var mvs=legalNow.filter(function(m){ return m.from===sel && m.to===sq; });
    if(mvs.length){
      if(mode==='ai' && st.side!==st.human){ toastMsg('Сейчас ход компьютера'); return; }
      applyMove(mvs[0]);
      return;
    }
  }
  if(code!==EMPTY && sideOf(code)===st.side && !(mode==='ai' && st.side!==st.human)){
    sel=sq;
    legalNow=legalMoves(st, st.side).filter(function(m){ return m.from===sq; });
    renderBoard();
    return;
  }
  sel=-1; legalNow=[]; renderBoard();
}
function setStatus(msg){ if(statusEl) statusEl.textContent=msg; }
function refreshStatus(){
  if(!statusEl || !st) return;
  if(st.over) setStatus('Партия завершена: '+(st.result||'')+' — «Новая» для новой игры');
  else setStatus('Ход: '+(st.side===WHITE?'белые':'чёрные')+' · ход '+st.fm);
}
function renderHist(){
  if(!histEl || !st) return;
  var h='';
  for(var i=0;i<st.hist.length;i+=2){
    h+='<div class="hrow"><span>'+(i/2+1)+'.</span><div>'+(st.hist[i]||'')+'</div><div>'+(st.hist[i+1]||'')+'</div></div>';
  }
  histEl.innerHTML=h||'<div style="color:var(--text-3);padding:4px">Ходов пока нет</div>';
  histEl.scrollTop=histEl.scrollHeight;
}

/* ============================================================
   СОХРАНЕНИЕ / ЗАГРУЗКА
   ============================================================ */
function saveGame(){
  try{
    api.storeSet(G+'state',{ fen:toFen(st), hist:st.hist, snaps:st.snaps.slice(-400), rep:st.rep,
      last:lastMv, over:st.over, result:st.result, human:st.human });
    api.storeSet(G+'mode',mode); api.storeSet(G+'diff',diff); api.storeSet(G+'flip',flipped);
  }catch(e){ api.log('store',e); }
}
function loadAll(){
  mode=api.storeGet(G+'mode','ai'); if(mode!=='2p') mode='ai';
  diff=api.storeGet(G+'diff','normal'); if(['easy','normal','hard'].indexOf(diff)<0) diff='normal';
  flipped=!!api.storeGet(G+'flip',false);
  var d=api.storeGet(G+'state',null);
  st=null; lastMv=null;
  if(d && d.fen){
    var ns=fromFen(d.fen);
    if(ns){
      ns.hist=d.hist||[]; ns.snaps=d.snaps||[]; ns.rep=d.rep||{};
      ns.over=!!d.over; ns.result=d.result||''; ns.human=d.human===BLACK?BLACK:WHITE;
      st=ns; lastMv=d.last||null;
    }
  }
  if(!st){ st=newState(WHITE); st.rep[posKey(st)]=1; }
}
function newGame(human){
  cancelAi();
  if(human!==BLACK) human=WHITE;
  st=newState(human);
  st.rep[posKey(st)]=1;
  lastMv=null; sel=-1; legalNow=[];
  if(human===BLACK) flipped=true;
  if(isOpen()){ renderBoard(); renderHist(); refreshStatus(); maybeAiMove(); }
  saveGame();
  toastMsg('Новая партия'+(mode==='ai' ? (human===BLACK?' — вы играете чёрными':' — вы играете белыми') : ' — режим «вдвоём»'));
}

/* ============================================================
   КОМАНДЫ
   ============================================================ */
function boardText(){
  var w={1:'♙',2:'♘',3:'♗',4:'♖',5:'♕',6:'♔'}, bl={1:'♟',2:'♞',3:'♝',4:'♜',5:'♛',6:'♚'};
  var rows=[], r, f;
  for(r=0;r<8;r++){
    var line=(8-r)+' ';
    for(f=0;f<8;f++){
      var p=st.b[idx88(r*8+f)];
      line += p===EMPTY?' · ':(p>0?' '+w[Math.abs(p)]:' '+bl[Math.abs(p)]);
    }
    rows.push(line);
  }
  rows.push('   a  b  c  d  e  f  g  h');
  rows.push('');
  rows.push((st.side===WHITE?'Ход белых':'Ход чёрных')+(st.over?' · завершено '+(st.result||''):''));
  if(st.hist.length) rows.push('Ходы: '+st.hist.join(' '));
  rows.push('FEN: '+toFen(st));
  return rows.join('\n');
}
function runCommand(rest){
  if(!st) loadAll();
  var sub=String(rest||'').trim().toLowerCase();
  if(!sub){ openModal(); return undefined; }
  if(sub==='new'||sub==='новая'){ newGame(WHITE); openModal(); return undefined; }
  if(sub==='white'||sub==='белыми'){ newGame(WHITE); openModal(); return undefined; }
  if(sub==='black'||sub==='чёрными'||sub==='черными'){ newGame(BLACK); openModal(); return undefined; }
  if(sub==='board'||sub==='доска'){ return {reply:boardText()}; }
  if(sub==='undo'||sub==='отмена'){ undoMove(); return undefined; }
  if(sub==='hint'||sub==='подсказка'){ hintMove(); return undefined; }
  if(sub==='flip'){ flipped=!flipped; saveGame(); if(isOpen()) renderBoard(); return {reply:'Доска перевёрнута'}; }
  if(sub==='resign'||sub==='сдаться'){ resign(); return undefined; }
  if(sub==='ai'||sub==='computer'){ mode='ai'; saveGame(); if(isOpen()) maybeAiMove(); return {reply:'Режим: против компьютера'}; }
  if(sub==='2p'||sub==='вдвоём'){ mode='2p'; cancelAi(); saveGame(); return {reply:'Режим: вдвоём за одним экраном'}; }
  if(sub==='easy'||sub==='normal'||sub==='hard'){ diff=sub; saveGame(); return {reply:'Сложность: '+sub}; }
  if(/^fen\s+\S+/.test(sub)){
    var ns=fromFen(sub.slice(4));
    if(!ns) return {reply:'Не удалось разобрать FEN'};
    cancelAi();
    st=ns; st.rep[posKey(st)]=1; lastMv=null; sel=-1; legalNow=[];
    saveGame();
    if(isOpen()){ renderBoard(); renderHist(); refreshStatus(); maybeAiMove(); }
    return {reply:boardText()};
  }
  if(sub==='help'||sub==='?'){
    return {reply:'Шахматы: /chess — партия против компьютера · /chess black — играть чёрными · /chess 2p — вдвоём за экраном · /chess board — позиция в чате · /chess undo — отменить ход · /chess hint — подсказка · /chess flip — перевернуть доску · /chess resign — сдаться · /chess easy|normal|hard — сложность ИИ · /chess fen <FEN> — задать позицию'};
  }
  openModal();
  return undefined;
}
api.registerCommand({name:'/chess',desc:'шахматы: партия против компьютера или вдвоём',run:runCommand});
api.registerCommand({name:'/шахматы',desc:'то же, по-русски',run:runCommand});

api.on('ready', function(){ loadAll(); });
api.on('dispose', function(){
  cancelAi();
  if(ovEl && ovEl.parentNode) ovEl.parentNode.removeChild(ovEl);
  var sty=document.getElementById(STYLE_ID);
  if(sty && sty.parentNode) sty.parentNode.removeChild(sty);
  ovEl=boardEl=histEl=statusEl=null; cells=[];
});

api.log('шахматы готовы');
})();
