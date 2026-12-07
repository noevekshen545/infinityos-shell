// @name: Счётчик слов
// @desc: Показывает длину ответа агента
// @version: 1.0
// @author: sample

api.on('reply', function(ctx){
  var msgs=(ctx.session&&ctx.session.messages)||[];
  var last=msgs.filter(function(m){return m.role==='agent'&&m.kind==='text'}).pop();
  if(last){ api.toast('Ответ: '+String(last.content).split(/\s+/).filter(Boolean).length+' слов'); }
});