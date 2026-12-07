// @name: 3D Planet
// @desc: Детализированная 3D-планета в правом верхнем углу (отступ 50px): океаны, материки, горы, льды, облака, без тёмного ореола
// @version: 2.0
// @author: hermes

(function(){
  var SIZE = 220;
  var MARGIN = 50;
  var canvas = null;

  function mount(){
    if(document.body){
      canvas = document.createElement('canvas');
      canvas.width = SIZE;
      canvas.height = SIZE;
      canvas.style.cssText = 'position:fixed;top:'+MARGIN+'px;right:'+MARGIN+'px;z-index:9999;pointer-events:none;';
      document.body.appendChild(canvas);
      return canvas;
    }
    return null;
  }

  // ---------- deterministic 3D value noise (FBM) ----------
  function h3(x, y, z){
    var n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function vnoise(x, y, z){
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    var xf = x - xi, yf = y - yi, zf = z - zi;
    var u = xf * xf * (3 - 2 * xf);
    var v = yf * yf * (3 - 2 * yf);
    var w = zf * zf * (3 - 2 * zf);
    var c000 = h3(xi, yi, zi),     c100 = h3(xi+1, yi, zi);
    var c010 = h3(xi, yi+1, zi),   c110 = h3(xi+1, yi+1, zi);
    var c001 = h3(xi, yi, zi+1),   c101 = h3(xi+1, yi, zi+1);
    var c011 = h3(xi, yi+1, zi+1), c111 = h3(xi+1, yi+1, zi+1);
    var x00 = c000 + (c100 - c000) * u;
    var x10 = c010 + (c110 - c010) * u;
    var x01 = c001 + (c101 - c001) * u;
    var x11 = c011 + (c111 - c011) * u;
    var y0 = x00 + (x10 - x00) * v;
    var y1 = x01 + (x11 - x01) * v;
    return y0 + (y1 - y0) * w;
  }
  function fbm(x, y, z){
    var a = 0, amp = 0.5, f = 1;
    for(var o = 0; o < 5; o++){
      a += amp * vnoise(x * f, y * f, z * f);
      f *= 2; amp *= 0.5;
    }
    return a; // ~[0,1]
  }
  function clamp(v, lo, hi){ return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t){ return a + (b - a) * t; }

  // ---------- geometry: Fibonacci sphere ----------
  var N = 5000;           // terrain points
  var NC = 2200;          // cloud points
  var R = 86;
  var goldenAngle = Math.PI * (3 - Math.sqrt(5));

  var SEA = 0.52;         // sea level in elevation units

  // per-point base color [r,g,b] and water flag
  function terrainColor(u, e){
    var lat = u.y, e2 = fbm(u.x * 7 + 3.1, u.y * 7, u.z * 7 + 9.2);
    var col, water = false;
    var iceEdge = 0.80 + e * 0.07;
    if(Math.abs(lat) > iceEdge){
      col = [225 + e2 * 20, 235, 245];                          // polar ice
    } else if(e < SEA){
      var depth = (SEA - e) / SEA;                             // 0 shore -> 1 deep
      if(depth < 0.06){ col = [64, 168, 186]; }                // shallow shelf
      else { col = [lerp(40, 12, depth), lerp(110, 40, depth), lerp(150, 115, depth)]; }
      water = true;
    } else {
      var t = (e - SEA) / (1 - SEA);                           // 0 coast -> 1 peak
      if(t < 0.06){ col = [205, 190, 140]; }                   // beach
      else if(t < 0.35){ col = [52 + e2*30, 118 + e2*25, 52 + e2*20]; }  // lowlands
      else if(t < 0.62){ col = [40 + e2*25, 92 + e2*25, 45 + e2*18]; }  // forests/hills
      else if(t < 0.80){ col = [118 + e2*20, 100 + e2*15, 78 + e2*12]; }// mountains
      else { col = [150 + e2*25, 142 + e2*20, 132 + e2*18]; }  // high rock
      if(t > 0.86 || (t > 0.55 && Math.abs(lat) > 0.55)){ col = [238, 242, 248]; } // snow
      // fine mottling for texture
      col[0] = col[0] * (0.82 + 0.36 * e2);
      col[1] = col[1] * (0.82 + 0.36 * e2);
      col[2] = col[2] * (0.82 + 0.36 * e2);
    }
    return { c: col, w: water };
  }

  function buildPoints(){
    var terrain = [], clouds = [];
    for(var i = 0; i < N; i++){
      var y = 1 - (i / (N - 1)) * 2;
      var r = Math.sqrt(Math.max(0, 1 - y * y));
      var th = goldenAngle * i;
      var x = Math.cos(th) * r, z = Math.sin(th) * r;
      var e = clamp(fbm(x * 2.3 + 11.7, y * 2.3 + 4.2, z * 2.3 - 7.9), 0, 1);
      var tc = terrainColor({x: x, y: y, z: z}, e);
      terrain.push({ x: x, y: y, z: z, c: tc.c, w: tc.w, size: 0.5 });
    }
    for(var j = 0; j < NC; j++){
      var yy = 1 - (j / (NC - 1)) * 2;
      var rr = Math.sqrt(Math.max(0, 1 - yy * yy));
      var tt = goldenAngle * j + 1.3;
      var xx = Math.cos(tt) * rr, zz = Math.sin(tt) * rr;
      var c = fbm(xx * 3.4 - 21.5, yy * 3.4 + 8.8, zz * 3.4 + 15.3);
      var a = clamp((c - 0.52) * 7, 0, 1);                    // wispy clouds
      if(a > 0.02){
        clouds.push({ x: xx, y: yy, z: zz, c: [255, 255, 255], w: false, size: 1.1, al: a });
      }
    }
    return { terrain: terrain, clouds: clouds };
  }

  function start(cv){
    var ctx = cv.getContext('2d');
    var P = buildPoints();
    var terrain = P.terrain, clouds = P.clouds;
    var NT = terrain.length, NC2 = clouds.length;

    var tiltX = 0.41;                          // axial tilt
    var rotT = 0, rotC = 0;
    var cx = SIZE / 2, cy = SIZE / 2;
    var persp = 420;

    // light direction in VIEW space (fixed), normalized
    var lx = -0.55, ly = 0.38, lz = 0.74;
    var ll = Math.sqrt(lx*lx + ly*ly + lz*lz);
    lx /= ll; ly /= ll; lz /= ll;

    // reusable projection buffers
    var projT = new Array(NT), projC = new Array(NC2);

    function project(pts, out, rotY, radius){
      var cosY = Math.cos(rotY), sinY = Math.sin(rotY);
      var cosX = Math.cos(tiltX), sinX = Math.sin(tiltX);
      for(var i = 0; i < pts.length; i++){
        var p = pts[i];
        var x1 = p.x * cosY - p.z * sinY;
        var z1 = p.x * sinY + p.z * cosY;
        var y1 = p.y;
        var y2 = y1 * cosX - z1 * sinX;
        var z2 = y1 * sinX + z1 * cosX;
        var b = (z2 + 1) / 2;                            // 0 far -> 1 near
        var d = persp / (persp + z2 * radius);
        var dif = x1 * lx + y2 * ly + z2 * lz;           // diffuse, normal = unit view vector
        if(dif < 0) dif = 0;
        var bright = 0.20 + 0.85 * Math.pow(dif, 0.9);
        var spec = p.w ? Math.pow(dif, 26) * 0.9 : 0;    // ocean glint
        out[i] = {
          sx: cx + x1 * radius * d,
          sy: cy - y2 * radius * d,
          b: b,
          size: p.size + b * 1.25,
          r: p.c[0] * bright + spec * 255,
          g: p.c[1] * bright + spec * 255,
          bl: p.c[2] * bright + spec * 255,
          alpha: (0.35 + b * 0.65) * (p.al === undefined ? 1 : p.al)
        };
      }
    }

    // prebuilt additive halo + rim gradients (no dark disc)
    var glowGrad = ctx.createRadialGradient(cx, cy, R * 0.75, cx, cy, R * 1.30);
    glowGrad.addColorStop(0, 'rgba(90,150,255,0.13)');
    glowGrad.addColorStop(0.55, 'rgba(70,130,240,0.06)');
    glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
    var rimGrad = ctx.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.10);
    rimGrad.addColorStop(0, 'rgba(0,0,0,0)');
    rimGrad.addColorStop(0.7, 'rgba(130,190,255,0.15)');
    rimGrad.addColorStop(1, 'rgba(0,0,0,0)');

    function frame(){
      ctx.clearRect(0, 0, SIZE, SIZE);
      rotT += 0.0045;
      rotC += 0.0062;  // clouds drift faster

      // soft blue atmospheric halo (additive, no dark disc)
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.30, 0, Math.PI * 2);
      ctx.fill();

      project(terrain, projT, rotT, R);
      project(clouds, projC, rotC, R * 1.03);

      projT.sort(function(a, b){ return a.b - b.b; });
      projC.sort(function(a, b){ return a.b - b.b; });

      ctx.globalCompositeOperation = 'source-over';

      // terrain
      for(var i = 0; i < NT; i++){
        var pt = projT[i];
        if(pt.sx < -2 || pt.sx > SIZE + 2 || pt.sy < -2 || pt.sy > SIZE + 2) continue;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, pt.size, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + (pt.r | 0) + ',' + (pt.g | 0) + ',' + (pt.bl | 0) + ',' + pt.alpha.toFixed(3) + ')';
        ctx.fill();
      }

      // clouds
      for(var j = 0; j < NC2; j++){
        var cp = projC[j];
        if(cp.sx < -3 || cp.sx > SIZE + 3 || cp.sy < -3 || cp.sy > SIZE + 3) continue;
        ctx.beginPath();
        ctx.arc(cp.sx, cp.sy, cp.size + 0.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,' + cp.alpha.toFixed(3) + ')';
        ctx.fill();
      }

      // bright rim (atmosphere edge), additive
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.10, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    api.setInterval(frame, 33); // ~30 fps
  }

  api.on('ready', function(){
    if(!canvas) canvas = mount();
    if(canvas) start(canvas);
  });

  api.on('dispose', function(){
    if(canvas && canvas.parentNode){
      canvas.parentNode.removeChild(canvas);
      canvas = null;
    }
  });
})();
