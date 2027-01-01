// В реальном WebView2 только синтетический источник. Звук не идёт на устройство Windows.
internal static class VoiceSongCheck
{
    internal const string InstallInput = """
            (() => {
                const original = window.fetch
                window.fetch = (url, options) => url === '/api/voice/input'
                  ? Promise.resolve(new Response('{"capture":"browser"}')) : original(url,options)
                const NativeSocket = window.WebSocket
                window.voiceCount=0
                window.partialCount=0
                window.WebSocket=class extends NativeSocket {
                  send(data) {
                    if (typeof data === 'string' && this.url.includes('/ws/voice') && data.startsWith('{'))
                      window.voiceContext=JSON.parse(data).context
                    return super.send(data)
                  }
                  constructor(url) {
                    super(url)
                    if (String(url).includes('/ws/voice')) {
                      window.voiceCount++
                      window.voiceSocket=this
                      this.addEventListener('message',e=>{
                        const event=JSON.parse(e.data)
                        if (event.type==='lyrics' && !event.final && event.text) window.partialCount++
                        if (event.type==='transcript') window.gotFinal=true
                      })
                    }
                  }
                }
                localStorage.getItem('efir-voice-autostart') ?? localStorage.setItem('efir-voice-autostart','on')
                window.fakeInput=async () => {
                  const context = new AudioContext({sampleRate:16000})
                  await context.resume()
                  const target = context.createMediaStreamDestination()
                  window.playTest=async () => {
                    const signal=context.createBufferSource()
                    signal.buffer=await context.decodeAudioData(Uint8Array.from(atob(window.localWav),x=>x.charCodeAt(0)).buffer)
                    signal.connect(target)
                    signal.start()
                  }
                  return target.stream
                }
                Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:window.fakeInput})
                Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{value:async()=>[]})
                window.testInput = navigator.mediaDevices.getUserMedia === window.fakeInput
            })()
            """;

    internal static void Run(string wav, Func<string, string> eval, Action<string,string> wait,
                             Action<string> shot, Action<int,int> size)
    {
        void Click(string selector) => eval($"document.querySelector('{selector}').click()");
        void Mode(string mode) => eval($$"""
            (() => {
                const select = document.querySelector('.song-transport select')
                select.value = '{{mode}}'
                select.dispatchEvent(new Event('change', {bubbles:true}))
            })()
            """);
        var bytes = File.ReadAllBytes(wav);
        if (bytes.Length > 2_000_000) throw new Exception("Подайте короткий пример WAV");
        eval($"window.localWav='{Convert.ToBase64String(bytes)}';void 0");
        Click(".song-transport button[aria-expanded]");
        wait("!!document.querySelector('.voice-autostart input:checked')", "Автозапуск включён");
        shot("voice-settings");
        Click(".song-transport button[aria-expanded]");
        var deadline = Environment.TickCount64 + 94000;
        while (eval("!!document.querySelector('.song-level')") != "true")
        {
            if (Environment.TickCount64 >= deadline || eval("!!document.querySelector('.song-controls [role=alert]')") == "true")
                throw new Exception("Запуск локальной модели");
            Application.DoEvents();
            Thread.Sleep(20);
        }
        eval("playTest()");
        wait("window.partialCount > 0", "Промежуточный текст GigaAM");
        wait("!!document.querySelector('.song-marker')", "Слайд по звуку");
        wait("!!window.gotFinal", "Общая расшифровка в режиме Авто");
        wait("document.querySelector('.song-marker').closest('.tile-label') !== null", "Подпись не закрывает слайд");
        wait("window.voiceCount===1 && !!document.querySelector('[aria-controls=output-voice][data-status=active]')", "Один поток для песен и Писания");
        wait("!!document.querySelector('.song-row[data-next=true] button')", "Следующий слайд доступен отдельно");
        shot("voice-match");
        size(1366,768);
        shot("voice-small");
        size(1920,1080);
        Click(".monitor-panel-tabs button");
        wait("!document.querySelector('#output-songs') && !!document.querySelector('.song-marker')", "Метка в фоне");
        shot("voice-background");
        Click("[aria-controls=output-songs]");
        Mode("scripture");
        wait("!document.querySelector('.song-marker') && !document.querySelector('.song-heard')", "Сброс на Писании");
        Mode("songs");
        wait("window.voiceCount === 1 && !!document.querySelector('.song-level')", "Не открывали второй вход");
        eval("window.gotFinal=false;playTest()");
        wait("!!document.querySelector('.song-marker')", "Возврат к песням");
        wait("document.querySelector('.song-signal').dataset.mode==='silent'", "Пауза без входного сигнала");
        wait("!window.gotFinal && !document.querySelector('.song-marker')", "Писание не получает слова песен");
        wait("document.querySelector('.song-info').innerText.includes('Последнее совпадение') && !!document.querySelector('.song-row[data-next=true] button')", "Пауза сохраняет продолжение");
        shot("voice-held");
        Click(".song-row[data-next=true] button");
        wait("document.querySelector('.song-info').innerText.includes('Подготовлен слайд')", "Подготовка следующего слайда");
        eval("readState().then(s => window.nextSafe=s.frame===beforeSearch.frame && s.revision===beforeSearch.revision)");
        wait("window.nextSafe", "Следующий слайд не выходит в эфир");
        eval("""
            window.tileTop = document.querySelector('.slide-tile').getBoundingClientRect().top;
            window.sendVoice = msg => voiceSocket.dispatchEvent(new MessageEvent('message',
              {data:JSON.stringify({...msg,context:voiceContext})}));
            """);
        if (eval("!!sample.starter") == "true")
            EarlySongCheck.Run(eval, wait, shot, size, Mode);
        if (Environment.GetEnvironmentVariable("EFIR_REPEAT_PHRASE") is { } phrase)
        {
            Click(".monitor-panel-tabs button");
            eval("window.testRepeat=" + System.Text.Json.JsonSerializer.Serialize(phrase));
            eval("sendVoice({type:'level',dbfs:-18});sendVoice({type:'lyrics',text:testRepeat,final:false})");
            wait("!!document.querySelector('.deck-notice .song-change') && !document.querySelector('#output-songs')", "Повтор в другой песне при закрытой панели");
            shot("voice-repeat-background");
            Click("[aria-controls=output-songs]");
            wait("document.querySelector('.song-info')?.innerText.includes('другая песня') && document.querySelectorAll('.song-row[data-next=true] button').length>=2", "Выбор вхождения и продолжения");
            wait("!document.querySelector('.song-marker') && document.querySelector('.slide-tile').getBoundingClientRect().top === window.tileTop", "Повтор не выбирает слайд за оператора");
            wait("document.querySelectorAll('.song-guide-result .song-row').length === 2", "Повтор с отличием в пунктуации не дублирует текст");
            eval("""
                window.fitsNotice = () => {
                  const note = document.querySelector('.song-change')
                  const open = note.querySelector('.song-open')
                  const close = note.lastElementChild
                  return note.scrollWidth <= note.clientWidth + 1 && open.scrollWidth <= open.clientWidth + 1 &&
                    close.getBoundingClientRect().right <= note.getBoundingClientRect().right + 1 &&
                    open.querySelector('strong').offsetWidth>0
                }
                """);
            wait("fitsNotice()", "Название и обе кнопки внутри сообщения");
            shot("voice-repeat");
            size(2560,1440);
            shot("voice-repeat-wide");
            size(1366,768);
            wait("fitsNotice()", "Компактная подсказка не перекрывает управление сеткой");
            shot("voice-repeat-small");
            wait("""
                (() => {
                  const note = document.querySelector('.song-change').getBoundingClientRect()
                  const next = document.querySelector('.song-row[data-next=true]').getBoundingClientRect()
                  return note.width > 0 && note.bottom <= document.querySelector('.slide-tile').getBoundingClientRect().top
                    && next.bottom <= document.querySelector('.song-matches').getBoundingClientRect().bottom + 1
                })()
                """, "Подсказка над сеткой и продолжение без прокрутки");
            size(760,700);
            wait("fitsNotice()", "Узкое окно сохраняет команды подсказки");
            shot("voice-repeat-narrow");
            size(1920,1080);
            eval("sendVoice({type:'lyrics',text:'неизвестный фрагмент',final:false})");
            shot("voice-uncertain");
            wait("!!document.querySelector('.song-change')", "Слабое уточнение не стирает совпадение");
            wait("document.querySelector('.song-change')?.dataset.held==='true'", "Последнее совпадение остаётся доступно после паузы");
            shot("voice-repeat-held");
            eval("""
                window.repeatIds=()=>[...document.querySelectorAll('.song-row button')].map(button=>button.innerText).join('|')
                window.expectedIds=repeatIds()
                """);
            var retainUntil = Environment.TickCount64 + 34000;
            var earliest = Environment.TickCount64 + 19000;
            while (eval("!!document.querySelector('.song-change')") == "true")
            {
                if (Environment.TickCount64 >= retainUntil) throw new Exception("Не снято последнее совпадение");
                Application.DoEvents();
                Thread.Sleep(80);
            }
            if (Environment.TickCount64 < earliest) throw new Exception("Плашка исчезла слишком рано");
            wait("expectedIds && repeatIds()===expectedIds && !!document.querySelector('.song-row[data-next=true] button:enabled')",
                 "После 30 секунд доступны прежние варианты и продолжение");
            shot("repeat-long-pause");
            Click(".monitor-panel-tabs button");
            wait("!document.querySelector('#output-songs')", "Вкладка скрыта");
            Click("[aria-controls=output-songs]");
            wait("repeatIds()===expectedIds", "Повторное открытие не теряет варианты");
            Console.WriteLine("После 30 секунд снята верхняя подсказка, в панели сохранены варианты и продолжение.");
            eval("sendVoice({type:'level',dbfs:-18});sendVoice({type:'lyrics',text:testRepeat,final:true})");
            wait("!!document.querySelector('.song-change')", "Повторное определение");
            SongHistoryCheck.Run(eval, wait, shot, size, Mode);
            Mode("scripture");
            wait("!document.querySelector('.song-change') && !document.querySelector('.song-row')", "Сброс при смене режима");
            Mode("songs");
            wait("!!document.querySelector('.song-level')", "Возврат к распознаванию");
        }
        if (eval("!!sample.other") == "true")
        {
            eval("sendVoice({type:'level',dbfs:-18}); sendVoice({type:'lyrics',text:sample.other,final:true})");
            wait("!!document.querySelector('.song-change')", "Смена песни вне плана");
            wait("document.querySelector('.slide-tile').getBoundingClientRect().top === window.tileTop", "Сетка остаётся под курсором");
            shot("voice-other");
            wait("""
                (() => {
                  const box = selector => document.querySelector(selector).getBoundingClientRect()
                  const note = box('.deck-notice .song-change')
                  const area = box('.deck-notice')
                  const gap = area.right - note.right - (note.left - area.left)
                  return note.width > 0 && Math.abs(gap) < 1 &&
                    [...document.querySelectorAll('.deck-notice .song-change button')].every(el =>
                      el.offsetHeight >= 32 && el.offsetWidth >= 32)
                })()
                """, "Сообщение по центру, обе цели от 32 px");
            eval("document.querySelectorAll('.song-change strong').forEach(el=>el.textContent='Очень длинное название песни для проверки расположения подсказки на пульте'.repeat(2))");
            size(1366,768);
            shot("voice-other-small");
            wait("""
                [...document.querySelectorAll('.song-change')].some(el => el.offsetWidth > 0 &&
                  el.scrollWidth <= el.clientWidth + 1 && el.querySelector('strong').offsetWidth > 0)
                """, "Команды доступны с длинным названием");
            size(1920,1080);
            Click(".song-change button:last-child");
            wait("!document.querySelector('.song-change')", "Отказ от смены");
        }
        if (Environment.GetEnvironmentVariable("EFIR_SINGING_CHECK") == "1")
            SingingCheck.Run(eval, wait, shot, Mode);
        Mode("auto");
        Click(".song-power");
        wait("document.querySelector('.song-power')?.textContent==='Включить' && window.voiceSocket.readyState===3", "Стоп");
        Click("[aria-controls=output-voice]");
        wait("!!document.querySelector('.speech-settings-toggle')", "Панель Писания");
        Click(".speech-settings-toggle");
        wait("!!document.querySelector('.speech-settings .voice-autostart input:checked')", "Стоп сохранил автозапуск");
        Click(".speech-settings .voice-autostart input");
        shot("voice-scripture");
        Click("[aria-controls=output-songs]");
        wait("!!document.querySelector('.song-power')", "Возврат к песням");
        Click(".song-transport button[aria-expanded]");
        wait("document.querySelector('.song-options .voice-autostart input')?.checked===false", "Общая настройка");
        Click(".song-options .voice-autostart input");
        Click(".song-transport button[aria-expanded]");
        wait("window.voiceCount===1 && localStorage.getItem('efir-voice-autostart')==='on'", "Вкладки не возобновляют захват");
        eval("window.WebSocket=Object.getPrototypeOf(window.WebSocket)");
        Console.WriteLine("GigaAM: WAV → Web Audio → поток → слайд, один вход, пауза, переключение и остановка.");
    }
}
