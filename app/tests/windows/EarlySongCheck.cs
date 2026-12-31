internal static class EarlySongCheck
{
    internal static void Run(Func<string,string> eval, Action<string,string> wait, Action<string> shot,
                             Action<int,int> size, Action<string> mode)
    {
        mode("scripture");
        wait("!document.querySelector('.song-row')", "Сброс прошлого фрагмента");
        mode("songs");
        wait("!!document.querySelector('.song-level')", "Вход для ранней подсказки");
        eval("""
            window.originalSongFetch = window.fetch
            window.delayedQueries = []
            window.fetch = (url,opts) => url !== '/api/songs/search' ? originalSongFetch(url,opts) :
              new Promise(resolve => delayedQueries.push(() => resolve(originalSongFetch(url,{...opts,signal:undefined}))))
            window.partial = text => {
              sendVoice({type:'level',dbfs:-18})
              sendVoice({type:'lyrics',text,final:false})
            }
            window.firstTile = document.getElementById('deck-slide-' + sample.starter[0])
            window.firstWords = sample.starter[1]
            window.markTimes = []
            window.probe = n => {
              const start = performance.now()
              const observer = new MutationObserver(() => {
                if (!firstTile.querySelector('.song-marker') ||
                    !document.querySelector('.song-heading')?.innerText.includes(n+'/'+n)) return
                observer.disconnect()
                markTimes.push(Math.round((performance.now()-start)*10)/10)
              })
              observer.observe(document.querySelector('.presentation-console'),{childList:true,subtree:true,characterData:true})
              partial(firstWords.slice(0,n).join(' '))
            }
            window.noSongHint = () => !document.querySelector('.song-marker,.song-change,.song-matches')
            partial(firstWords[0])
            """);
        wait("document.querySelector('.song-heard')?.innerText===firstWords[0]", "Получено уникальное слово");
        shot("one-unique");
        wait("noSongHint() && !delayedQueries.length", "Одно слово без меток и выдачи");
        if (eval("!!sample.common") == "true")
        {
            eval("partial(sample.common[0])");
            wait("document.querySelector('.song-heard')?.innerText===sample.common[0]", "Получено общее слово");
            shot("one-common");
            wait("noSongHint() && !delayedQueries.length", "Общее слово не подсвечивает сетку");
        }
        if (eval("!!sample.single") == "true")
        {
            eval("window.soloTile=document.getElementById('deck-slide-'+sample.single[0]);partial(sample.single[1])");
            wait("!!soloTile.querySelector('.song-marker') && document.querySelectorAll('.song-marker').length===1",
                 "Отдельное слово не подсвечивает длинные строки");
            wait("document.querySelector('.song-heading')?.innerText.includes('1/1') && !delayedQueries.length",
                 "Точное совпадение однословного слайда без каталога");
            eval("window.beforeSolo=document.querySelector('.deck-scroll').scrollTop;soloTile.scrollIntoView({block:'nearest'})");
            shot("one-slide");
            eval("document.querySelector('.deck-scroll').scrollTop=beforeSolo");
        }
        eval("partial(firstWords[0].slice(0,-1)+' '+firstWords[1])");
        wait("!!firstTile.querySelector('.song-marker[data-approximate=true]')", "Пара с одной потерянной буквой");
        wait("document.querySelector('.song-info').innerText.includes('Похожая фраза')", "Неточность обозначена");
        shot("pair-close");
        wait("!firstTile.querySelector('.song-marker')", "Предварительная метка погасла");
        wait("!!document.querySelector('.song-row') && document.querySelector('.song-info').innerText.includes('Последнее совпадение')",
             "Неточная пара осталась доступной");
        eval("probe(2)");
        wait("markTimes.length===1 && !firstTile.querySelector('[data-approximate=true]') && !delayedQueries.length",
             "Точная пара до ответа библиотеки");
        shot("pair-exact");
        eval("probe(3)");
        wait("markTimes.length===2 && delayedQueries.length>0", "Три слова и параллельный запрос");
        Console.WriteLine("От текста до изменения DOM (мс), два и три слова: " + eval("markTimes"));
        shot("early-three");
        if (eval("!!sample.common") == "true")
        {
            eval("partial(sample.common.join(' '))");
            wait("document.querySelectorAll('.song-marker').length>=2", "Варианты только для пары");
            wait("!document.querySelector('.song-row[data-next=true]')", "Нет повторяющихся продолжений");
            shot("pair-choices");
            size(1366,768);
            shot("pair-small");
            size(1920,1080);
        }
        eval("""
            window.rowIds = () => Array.from(document.querySelectorAll('.song-row button'), b=>b.innerText.split('№').at(-1)).join(',')
            window.keptIds = rowIds()
            document.querySelector('#output-songs input').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))
            window.selectedId = () => document.querySelector('.song-row button[data-active=true]')?.id
            window.fetch=originalSongFetch
            delayedQueries.forEach(release=>release())
            partial('и')
            """);
        wait("!document.querySelector('.song-marker')", "Короткое слово не отмечает сетку");
        if (eval("!!sample.common") == "true")
            wait("selectedId()==='song-match-1' && document.querySelector('.song-row b').innerText==='Вариант'",
                 "Не сбросили выбор и подпись при паузе");
        shot("phrase-held");
        wait("keptIds && rowIds()===keptIds && !document.querySelector('.song-marker,.song-change')",
             "Обрывок и запоздалый ответ не заменили варианты");
        eval("partial('аааааааааа')");
        wait("document.querySelector('.song-heard')?.innerText==='аааааааааа' && rowIds()===keptIds", "Долгая гласная");
        if (eval("!!sample.common") == "true")
        {
            eval("partial(firstWords.slice(0,2).join(' '))");
            wait("rowIds()!==keptIds && selectedId()==='song-match-0' && !!firstTile.querySelector('.song-marker')", "Новая строка сразу заменила варианты");
            eval("window.currentIds=rowIds();partial(firstWords[0].slice(0,-1)+' '+firstWords[1])");
            wait("document.querySelector('.song-heard')?.innerText.startsWith(firstWords[0].slice(0,-1)+' ')", "Пришло слабое уточнение");
            wait("rowIds()===currentIds && !document.querySelector('.song-heading').innerText.includes('неточно')",
                 "Слабое уточнение не понизило точное совпадение");
        }
        eval("readState().then(s => window.earlySafe=s.frame===beforeSearch.frame && s.revision===beforeSearch.revision)");
        wait("window.earlySafe", "Ранние подсказки не меняют пульт и эфир");
        mode("scripture");
        wait("!document.querySelector('.song-row')", "Снятие ранних подсказок");
        mode("songs");
        wait("!!document.querySelector('.song-level')", "Возврат после проверки");
    }
}
