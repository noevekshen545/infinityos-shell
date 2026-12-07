// @name: Быстрые команды
// @desc: /hi и /time — примеры команд плагина
// @version: 1.0
// @author: sample

api.registerCommand({name:'/hi',desc:'проверка плагинов',run:function(){
  return {reply:'Плагины работают! Время: '+new Date().toLocaleTimeString('ru-RU')};
}});
api.registerCommand({name:'/time',desc:'спросить время у агента',run:function(){
  return 'Который сейчас час? Ответь одной короткой строкой.';
}});