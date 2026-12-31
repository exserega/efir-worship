// Регрессия с локальной репетиционной базой. После WAV подаём фрагменты
// расшифровки, чтобы проверить именно выбор слайда при ошибках вокала.
internal static class SingingCheck
{
    internal static void Run(Func<string, string> eval, Action<string,string> wait,
                             Action<string> shot, Action<string> mode)
    {
        mode("scripture");
        wait("!document.querySelector('.song-row')", "Сброс прошлого совпадения");
        eval("""
            (() => {
              const input = document.querySelector('.song-field input')
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Слава в вышних Бог всего')
              input.dispatchEvent(new Event('input',{bubbles:true}))
              window.bridge = () => document.querySelectorAll('.song-marker').length===1 &&
                document.querySelector('.song-marker')?.closest('.slide-tile').querySelector('.tile-number').innerText==='15'
              window.sing = text => {
                sendVoice({type:'level',dbfs:-18})
                sendVoice({type:'lyrics',text,final:false})
              }
            })()
            """);
        wait("document.querySelector('#song-match-0')?.ariaLabel.includes('слайд 15')", "Найден бридж в библиотеке");
        eval("document.querySelector('#song-match-0').click()");
        wait("!!document.querySelector('.song-history')", "Подготовлена другая песня");
        eval("document.querySelector('.song-field button')?.click()");
        mode("songs");
        wait("!!document.querySelector('.song-level') && !document.querySelector('.song-row')", "Вход для вокала");
        eval("sing('всего')");
        wait("document.querySelector('.song-heard')?.innerText==='всего' && !document.querySelector('.song-marker,.song-row')",
             "Без контекста одного слова мало");
        foreach (var text in new[] { "слава вышних", "слава вышний", "слава вышли" })
        {
            eval($"sing('{text}')");
            wait($"document.querySelector('.song-heard')?.innerText==='{text}' && bridge() && !!document.querySelector('.song-marker[data-approximate=true]')",
                 $"Потеря предлога или окончания — {text}");
        }
        shot("singing-phrase");
        eval("sing('всего')");
        wait("bridge() && document.querySelector('.song-heading')?.innerText.includes('По контексту')",
             "После потери первого слова сохранён слайд");
        shot("singing-context");
        mode("scripture");
        eval("document.querySelector('.song-history button').click()");
        wait("!document.querySelector('.song-history')", "Возврат к плану");
        mode("songs");
        wait("!!document.querySelector('.song-level')", "Вход для проверки повтора");
        eval("""
            window.chorus = 'алле алле аллилуйя вся хвала тебе мой царь'
            window.chorusVersion = () => [...document.querySelectorAll('.song-matches button')]
              .find(el => el.ariaLabel?.includes('футаж, слайд 18,'))
            sing(chorus)
            """);
        wait("!!chorusVersion()", "Обе версии припева доступны в каталоге");
        wait("document.querySelectorAll('.song-matches button').length===3 && !document.querySelector('.song-matches').innerText.includes('всегда')",
             "При выборе версии видны только три равных совпадения");
        shot("chorus-library");
        eval("chorusVersion().click()");
        wait("!!document.querySelector('.song-history')", "Открыта версия с футажом");
        mode("scripture");
        wait("!document.querySelector('.song-marker,.song-row')", "Очистка перед началом припева");
        mode("songs");
        wait("!!document.querySelector('.song-level')", "Проверка повторов на странице");
        eval("""
            window.repeats = () => [...document.querySelectorAll('.song-marker')]
              .map(el=>el.closest('.slide-tile').querySelector('.tile-number').innerText).join(',')
            sing('але але')
            """);
        wait("repeats()==='18,19,26,27'", "Пара слогов находит повторы");
        eval("sing(chorus)");
        wait("repeats()==='18,26' && document.querySelectorAll('.song-row:not([data-next=true]) button').length===2",
             "Продолжение уточнило припев без ложного выбора слайда 7");
        shot("chorus-repeat");
        mode("scripture");
        eval("document.querySelector('.song-history button').click()");
        wait("!document.querySelector('.song-history')", "Возврат после припева");
        eval("""
            window.searchRevision=0
            readState().then(s => {
              if (s.frame===beforeSearch.frame && s.library.item_id===beforeSearch.library.item_id)
                window.searchRevision=s.revision
            })
            """);
        wait("window.searchRevision>beforeSearch.revision", "Вокальная подсказка не меняет кадр и план");
        Console.WriteLine("Пение с неясными окончаниями и пропусками, продолжение по контексту и возврат проверены.");
    }
}
