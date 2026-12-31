internal static class SongHistoryCheck
{
    internal static void Run(Func<string,string> eval, Action<string,string> wait, Action<string> shot,
                             Action<int,int> size, Action<string> mode)
    {
        void Click(string selector) => eval($"document.querySelector('{selector}').click()");
        void Verify(string condition, string label)
        {
            eval("window.checkedPlace=false;readState().then(s => window.checkedPlace=" +
                 "s.frame===beforeSearch.frame && JSON.stringify(s.library.items)===JSON.stringify(beforeSearch.library.items) && " + condition + ")");
            wait("window.checkedPlace", label);
        }
        void OpenBanner()
        {
            wait("!!document.querySelector('.song-open:enabled strong')", "Доступно название рекомендации");
            eval("""
                (() => {
                  const box = document.querySelector('.song-open strong').getBoundingClientRect()
                  document.elementFromPoint(box.left + box.width/2, box.top + box.height/2).click()
                })()
                """);
        }
        void Outside()
        {
            mode("scripture");
            wait("!document.querySelector('.song-row') && !document.querySelector('.song-change')", "Сброс текста");
            mode("songs");
            wait("!!document.querySelector('.song-level')", "Готовность входа");
            eval("sendVoice({type:'level',dbfs:-18});sendVoice({type:'lyrics',text:sample.other,final:true})");
            OpenBanner();
            wait("!!document.querySelector('.song-history button:nth-child(2)')", "Доступен прямой возврат");
            wait("!!document.querySelector('.slide-tile[aria-pressed=true] .song-marker')", "Подготовлен распознанный слайд");
            Verify("!s.library.item_id", "Вне плана без вставки и показа");
        }

        eval("document.querySelector('.section-toggle[aria-expanded=false]')?.click()");
        wait("!!document.querySelector('.deck-filter')", "Разделы открыты");
        eval("""
            window.selectedTile = () => document.querySelector('.slide-tile[aria-pressed=true]')?.id;
            window.sourceTile = selectedTile();
            window.sourceTop = document.querySelector('.deck-scroll').scrollTop;
            window.setField = (selector, value) => {
              const field=document.querySelector(selector)
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,value)
              field.dispatchEvent(new Event('input',{bubbles:true}))
            };
            window.scaleSelector='.deck-view-controls input[type=range]';
            window.oldScale=document.querySelector(scaleSelector).value;
            setField(scaleSelector,'550');
            const filter=document.querySelector('.deck-filter');
            window.section=filter.options[filter.options.length-1].value;
            filter.value=section;
            filter.dispatchEvent(new Event('change',{bubbles:true}));
            setField('#find-slide',section)
            """);
        wait("document.querySelector('.deck-filter').value===section && !!section && !!sourceTile", "Исходная позиция");
        eval("document.querySelector('.deck-scroll').scrollTop=213;window.topBefore=document.querySelector('.deck-scroll').scrollTop");
        wait("topBefore>0 || document.querySelector('.deck-scroll').scrollHeight===document.querySelector('.deck-scroll').clientHeight", "Сетка прокручена");
        shot("history-source");
        OpenBanner();
        wait("!!document.querySelector('.song-history') && !document.querySelector('#find-slide').value", "Переход по названию");
        wait("document.querySelectorAll('.song-marker').length>=2 && !!document.querySelector('.slide-tile[aria-pressed=true] .song-marker')",
             "Отмечены варианты повторяющейся строки");
        Verify("s.library.presentation_id!==beforeSearch.library.presentation_id", "Другая песня без изменения кадра");
        eval("window.middleTile=selectedTile()");
        shot("history-variants");
        if (eval("!!sample.other") == "true")
        {
            Outside();
            shot("history-outside");
            size(1366,768);
            shot("history-small");
            size(1920,1080);
            Click(".song-history button");
            wait("selectedTile()===middleTile && document.querySelectorAll('.song-history button').length===1", "Шаг назад");
        }
        eval("document.querySelector('.song-history button').focus();window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',altKey:true}))");
        wait("!document.querySelector('.song-history') && document.querySelector('#find-slide').value===section && document.querySelector('.deck-filter').value===section",
             "Возврат с фильтром и запросом");
        wait("document.querySelector('.deck-scroll').scrollTop===topBefore && document.querySelector(scaleSelector).value==='550'", "Восстановлены прокрутка и размер");
        shot("history-return");
        Verify("s.library.item_id===beforeSearch.library.item_id", "Исходная позиция и кадр");
        eval("setField('#find-slide','');const f=document.querySelector('.deck-filter'); f.value='';f.dispatchEvent(new Event('change',{bubbles:true}));setField(scaleSelector,oldScale)");
        wait("selectedTile()===sourceTile", "Сохранён прежний слайд");
        eval("document.querySelector('.deck-scroll').scrollTop=sourceTop");
        if (eval("!!sample.other") == "true")
        {
            mode("scripture");
            wait("!document.querySelector('.song-change')", "Новая цепочка");
            mode("songs");
            eval("sendVoice({type:'level',dbfs:-18});sendVoice({type:'lyrics',text:testRepeat,final:true})");
            OpenBanner();
            wait("!!document.querySelector('.song-history') && !!document.querySelector('.song-row')", "Промежуточная песня");
            Outside();
            Click(".song-history button:nth-child(2)");
            wait("!document.querySelector('.song-history') && selectedTile()===sourceTile", "Сразу к плану");
            Verify("s.library.item_id===beforeSearch.library.item_id", "Прямой возврат без показа");
        }
        eval("readState().then(s => window.searchRevision=s.revision)");
        wait("window.searchRevision>beforeSearch.revision", "Ревизия после навигации");
        Console.WriteLine("История песен, позиция плана, фильтры, выбор, прокрутка и кадр проверены.");
    }
}
